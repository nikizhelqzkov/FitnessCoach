import type { BackupEnvelope, BackupPayload } from '@fc/contracts';
import { localDateOf } from '@fc/planner';
import React, { useRef, useState } from 'react';
import { ActivityIndicator, Alert } from 'react-native';
import { SecretField } from '../components/forms';
import { Banner, Body, Button, Card, Heading } from '../components/ui';
import { useDocumentPorts } from '../documentPorts';
import {
  BACKUP_MIME,
  backupFileName,
  checkNewPassphrase,
  decryptBackup,
  encryptBackup,
  isBackupFormatError,
  MIN_PASSPHRASE_LENGTH,
  parseEnvelope,
  passphraseStrength,
} from '../domain/backup';
import { useI18n } from '../i18n';
import { isBackupCryptoError, type BackupCrypto, type FileExchange } from '../ports';
import { useAppState } from '../state';
import { colors } from '../theme';

type Mode = { kind: 'idle' } | { kind: 'create' } | { kind: 'unlock'; envelope: BackupEnvelope };
interface Notice {
  key: string;
  error: boolean;
}

function unlockFailure(error: unknown): string {
  if (isBackupCryptoError(error)) return 'backup.badPassphrase';
  if (isBackupFormatError(error)) return 'backup.invalidContent';
  return 'backup.readFailed';
}

const openFailure = (error: unknown) => (isBackupFormatError(error) ? 'backup.notBackup' : 'backup.readFailed');
const restoreFailure = (error: unknown) => (isBackupFormatError(error) ? 'backup.invalidContent' : 'backup.restoreFailed');

/** "Архив"; hidden unless the platform provides both encryption and file exchange. */
export function BackupSection({ appVersion, onRestored }: Readonly<{ appVersion: string; onRestored?: () => void }>) {
  const { backupCrypto, fileExchange } = useDocumentPorts();
  if (!backupCrypto || !fileExchange) return null;
  return <BackupCard appVersion={appVersion} crypto={backupCrypto} files={fileExchange} onRestored={onRestored} />;
}

function BackupCard({
  appVersion,
  crypto,
  files,
  onRestored,
}: Readonly<{ appVersion: string; crypto: BackupCrypto; files: FileExchange; onRestored: (() => void) | undefined }>) {
  const { t } = useI18n();
  const { profile, backupPayload, restoreFromBackup, today, clock } = useAppState();
  const [mode, setMode] = useState<Mode>({ kind: 'idle' });
  // The passphrase lives only in this component's state while the form is open; it is never stored.
  const [passphrase, setPassphrase] = useState('');
  const [repeat, setRepeat] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>();
  // Bumped by every close, so a file dialog that answers after "Cancel" cannot reopen or overwrite anything.
  const attempt = useRef(0);

  const close = (next?: Notice) => {
    attempt.current += 1;
    setMode({ kind: 'idle' });
    setPassphrase('');
    setRepeat('');
    setBusy(false);
    setNotice(next);
  };

  const run = async (work: (isCurrent: () => boolean) => Promise<void>, failure: (error: unknown) => string) => {
    const mine = attempt.current;
    const isCurrent = () => attempt.current === mine;
    setBusy(true);
    setNotice(undefined);
    try {
      await work(isCurrent);
    } catch (error) {
      if (isCurrent()) setNotice({ key: failure(error), error: true });
    } finally {
      if (isCurrent()) setBusy(false);
    }
  };

  const startCreate = () => {
    close();
    setMode({ kind: 'create' });
  };

  const create = () => {
    const issue = checkNewPassphrase(passphrase, repeat);
    if (issue) {
      setNotice({ key: `backup.${issue}`, error: true });
      return;
    }
    void run(async (isCurrent) => {
      const payload = await backupPayload(appVersion);
      if (!payload) throw new Error('no profile');
      const content = await encryptBackup(crypto, payload, passphrase);
      const saved = await files.save(backupFileName(today()), BACKUP_MIME, content);
      if (isCurrent()) close({ key: saved ? 'backup.saved' : 'backup.saveCancelled', error: !saved });
    }, () => 'backup.saveFailed');
  };

  // No busy state while the system picker is open: a browser may never report a cancelled pick.
  const pick = () => {
    close();
    files
      .open(BACKUP_MIME)
      .then((text) => {
        if (text !== undefined) setMode({ kind: 'unlock', envelope: parseEnvelope(text) });
      })
      .catch((error: unknown) => setNotice({ key: openFailure(error), error: true }));
  };

  const confirmRestore = (payload: BackupPayload) =>
    Alert.alert(
      t('backup.restoreTitle'),
      t('backup.restoreConfirm', { date: localDateOf(Date.parse(payload.createdAtUtc), clock.timezone()), sessions: payload.sessions.length }),
      [
        { text: t('common.cancel'), style: 'cancel', onPress: () => close() },
        {
          text: t('backup.restoreAction'),
          style: 'destructive',
          onPress: () =>
            void run(async () => {
              await restoreFromBackup(payload);
              close({ key: 'backup.restored', error: false });
              onRestored?.();
            }, restoreFailure),
        },
      ],
    );

  const unlock = (envelope: BackupEnvelope) =>
    void run(async () => {
      const payload = await decryptBackup(crypto, envelope, passphrase);
      setPassphrase('');
      confirmRestore(payload);
    }, unlockFailure);

  return (
    <Card>
      <Heading>{t('backup.title')}</Heading>
      <Body muted>{t('backup.intro')}</Body>
      {mode.kind === 'idle' && (
        <>
          {profile && <Button variant="secondary" label={t('backup.create')} disabled={busy} onPress={startCreate} />}
          <Button variant="secondary" label={t('backup.restore')} disabled={busy} onPress={pick} />
        </>
      )}
      {mode.kind === 'create' && (
        <>
          <Banner>{t('backup.lostWarning')}</Banner>
          <SecretField
            label={t('backup.passphrase')}
            value={passphrase}
            onChangeText={setPassphrase}
            hint={t('backup.hint', { min: MIN_PASSPHRASE_LENGTH })}
          />
          <Body muted>{t('backup.strength', { value: t(`backup.strengths.${passphraseStrength(passphrase)}`) })}</Body>
          <SecretField label={t('backup.repeat')} value={repeat} onChangeText={setRepeat} />
          <Button label={t('backup.save')} disabled={busy} onPress={create} />
          <Button variant="secondary" label={t('common.cancel')} onPress={() => close()} />
        </>
      )}
      {mode.kind === 'unlock' && (
        <>
          <SecretField label={t('backup.unlockTitle')} value={passphrase} onChangeText={setPassphrase} />
          <Button label={t('backup.unlock')} disabled={busy || passphrase.length === 0} onPress={() => unlock(mode.envelope)} />
          <Button variant="secondary" label={t('common.cancel')} disabled={busy} onPress={() => close()} />
        </>
      )}
      {busy && (
        <>
          <ActivityIndicator color={colors.primary} />
          <Body muted>{t('backup.working')}</Body>
        </>
      )}
      {notice && (notice.error ? <Banner>{t(notice.key, { min: MIN_PASSPHRASE_LENGTH })}</Banner> : <Body>{t(notice.key)}</Body>)}
    </Card>
  );
}
