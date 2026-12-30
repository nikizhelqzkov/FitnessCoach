import { CATALOG } from '@fc/content';
import type { Profile, SessionRecord } from '@fc/contracts';
import { generatePlan } from '@fc/planner';
import { makeProfile } from '../../../packages/planner/src/test-fixtures';
import session from '../../../packages/contracts/fixtures/session.strength.v1.json';
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Alert, Text, TextInput, type AlertButton } from 'react-native';
import {
  AppRoot,
  BackupCryptoError,
  MemoryStorage,
  Repository,
  toBackupEnvelope,
  type BackupCrypto,
  type Clock,
  type FileExchange,
  type PdfExporter,
} from '@fc/app';
import { buildBackup, encryptBackup, readBackupData } from '../../../packages/app/src/domain/backup';

const clock: Clock = { nowUtcMs: () => Date.parse('2027-01-04T08:00:00Z'), timezone: () => 'Europe/Sofia' };
const OTHER_PROFILE_ID = '9d7e6f5a-4b3c-4d2e-8f1a-0b9c8d7e6f5a';
const PASSPHRASE = 'зелена ябълка 42';

type Node = ReactTestRenderer.ReactTestInstance;
const label = (n: Node) => [].concat(n.props.children).join('');
const texts = (root: Node) => root.findAllByType(Text).map(label);

async function settle() {
  await ReactTestRenderer.act(async () => {
    await new Promise<void>((resolve) => setTimeout(() => resolve(), 0));
  });
}

async function press(root: Node, text: string) {
  const target = root.findAll((n) => typeof n.props.onPress === 'function' && n.findAllByType(Text).some((t) => label(t) === text)).at(-1);
  if (!target) throw new Error(`nothing to press: ${text}`);
  await ReactTestRenderer.act(async () => target.props.onPress());
  await settle();
}

async function type(root: Node, field: string, value: string) {
  const input = root.findAllByType(TextInput).find((n) => n.props.accessibilityLabel === field);
  if (!input) throw new Error(`no field: ${field}`);
  await ReactTestRenderer.act(async () => input.props.onChangeText(value));
}

async function seeded(overrides: Partial<Profile> = {}): Promise<Repository> {
  const repository = new Repository(new MemoryStorage());
  const profile = makeProfile(overrides);
  const res = generatePlan({
    profile,
    catalog: CATALOG,
    startDate: '2027-01-04',
    seed: 'jest',
    planId: '6a0c2f3e-1b4d-4e5f-8a9b-0c1d2e3f4a5b',
    createdAtUtc: '2027-01-04T08:00:00.000Z',
  });
  if (res.status !== 'ok') throw new Error(res.status);
  await repository.save('profiles', profile);
  await repository.save('plans', res.plan);
  if (profile.id === session.profileId) await repository.save('sessions', session as SessionRecord);
  return repository;
}

async function render(el: React.ReactElement) {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(el);
  });
  await settle();
  return tree;
}

/** Keeps plaintexts in memory; checks the passphrase like the real adapters. */
function fakeCrypto(): BackupCrypto {
  const sealed = new Map<string, { plaintext: string; passphrase: string }>();
  return {
    encrypt: async (plaintext, passphrase) => {
      const id = `sealed-${sealed.size}`;
      sealed.set(id, { plaintext, passphrase });
      return toBackupEnvelope({ iterations: 600_000, saltB64: 'AAAAAAAAAAAAAAAAAAAAAA==', ivB64: 'AAAAAAAAAAAAAAAA', ciphertextB64: id });
    },
    decrypt: async (envelope, passphrase) => {
      const entry = sealed.get(envelope.ciphertextB64);
      if (!entry || entry.passphrase !== passphrase) throw new BackupCryptoError();
      return entry.plaintext;
    },
  };
}

function fakeFiles() {
  const saved: { name: string; mime: string; content: string }[] = [];
  const files: FileExchange = {
    save: async (name, mime, content) => {
      saved.push({ name, mime, content });
      return true;
    },
    open: async () => saved.at(-1)?.content,
  };
  return { files, saved };
}

afterEach(() => jest.restoreAllMocks());

test('Plan tab prints day, week and 8 weeks without personal data; hidden without a PdfExporter', async () => {
  const jobs: { html: string; jobName: string }[] = [];
  const pdfExporter: PdfExporter = { print: async (html, jobName) => void jobs.push({ html, jobName }) };
  const tree = await render(<AppRoot appVersion="test" repository={await seeded({ weightKg: 87.5 })} clock={clock} pdfExporter={pdfExporter} />);
  await press(tree.root, 'План');
  expect(texts(tree.root)).toContain('PDF за печат');
  await press(tree.root, 'PDF за седмицата');
  await press(tree.root, 'PDF за днес');
  await press(tree.root, 'PDF за 8 седмици');
  expect(jobs.map((j) => j.jobName)).toEqual(['FitnessCoach – седмица от 2027-01-04', 'FitnessCoach – ден 2027-01-04', 'FitnessCoach – 8 седмици']);
  expect(jobs[0]?.html).toContain('Седмица 1');
  expect(jobs[1]?.html).toContain('Пн 2027-01-04');
  expect(jobs[2]?.html).toContain('Седмица 8');
  for (const { html } of jobs) {
    expect(html).toContain('size: A4');
    expect(html).not.toMatch(/87[.,]5/);
    expect(html).not.toContain('<script');
  }
  await ReactTestRenderer.act(async () => tree.unmount());

  const bare = await render(<AppRoot appVersion="test" repository={await seeded()} clock={clock} />);
  await press(bare.root, 'План');
  expect(texts(bare.root)).not.toContain('PDF за печат');
  await press(bare.root, 'Профил');
  expect(texts(bare.root)).not.toContain('Архив');
  await ReactTestRenderer.act(async () => bare.unmount());
});

test('Profile: encrypted backup with passphrase rules, then restore on another device after confirmation', async () => {
  const crypto = fakeCrypto();
  const { files, saved } = fakeFiles();
  const source = await render(<AppRoot appVersion="1.2.3" repository={await seeded()} clock={clock} backupCrypto={crypto} fileExchange={files} />);
  await press(source.root, 'Профил');
  await press(source.root, 'Създай криптиран архив');
  expect(texts(source.root)).toContain('Ако забравиш паролата, архивът не може да бъде възстановен. Паролата не се пази никъде.');

  await type(source.root, 'Парола за архива', 'кратка');
  await type(source.root, 'Повтори паролата', 'кратка');
  expect(texts(source.root)).toContain('Сила на паролата: твърде кратка');
  await press(source.root, 'Шифровай и запази');
  expect(texts(source.root)).toContain('Паролата трябва да е поне 10 знака.');
  await type(source.root, 'Парола за архива', PASSPHRASE);
  await press(source.root, 'Шифровай и запази');
  expect(texts(source.root)).toContain('Двете пароли не съвпадат.');
  await type(source.root, 'Повтори паролата', PASSPHRASE);
  await press(source.root, 'Шифровай и запази');
  expect(texts(source.root)).toContain('Архивът е запазен.');
  expect(saved).toHaveLength(1);
  expect(saved[0]).toMatchObject({ name: 'fitnesscoach-backup-2027-01-04.fcbackup', mime: 'application/json' });
  expect(JSON.parse(saved[0]?.content ?? '')).toMatchObject({ format: 'fitnesscoach-backup', kdf: { iterations: 600_000 } });
  expect(source.root.findAllByType(TextInput)).toHaveLength(0);
  await ReactTestRenderer.act(async () => source.unmount());

  const target = await seeded({ id: OTHER_PROFILE_ID, age: 30 });
  const alerts: { title?: string | null; message?: string | null; buttons?: AlertButton[] }[] = [];
  jest.spyOn(Alert, 'alert').mockImplementation((title, message, buttons) => void alerts.push({ title, message, buttons }));
  const device = await render(<AppRoot appVersion="test" repository={target} clock={clock} backupCrypto={crypto} fileExchange={files} />);
  await press(device.root, 'Профил');
  await press(device.root, 'Възстанови от архив');
  await type(device.root, 'Въведи паролата на архива', 'грешна парола 1');
  await press(device.root, 'Отключи архива');
  expect(texts(device.root)).toContain('Грешна парола или повреден файл.');
  expect(alerts).toHaveLength(0);

  await type(device.root, 'Въведи паролата на архива', PASSPHRASE);
  await press(device.root, 'Отключи архива');
  expect(alerts).toHaveLength(1);
  expect(alerts[0]?.title).toBe('Да възстановим ли архива?');
  expect(alerts[0]?.message).toContain('Архив от 2027-01-04 с 1 записани тренировки');
  expect(alerts[0]?.message).toContain('Текущите данни на това устройство ще бъдат заменени');
  expect(await target.get('profiles', OTHER_PROFILE_ID)).toBeDefined();

  const replace = alerts[0]?.buttons?.find((b) => b.style === 'destructive');
  await ReactTestRenderer.act(async () => replace?.onPress?.());
  await settle();
  expect(texts(device.root)).toContain('Архивът е възстановен.');
  expect(await target.get('profiles', OTHER_PROFILE_ID)).toBeUndefined();
  expect(await target.listAll('profiles')).toEqual([makeProfile()]);
  expect(await target.list('sessions', session.profileId)).toHaveLength(1);
  await press(device.root, 'Напредък');
  expect(texts(device.root)).toContain('2027-01-05 · Цяло тяло A');
  await ReactTestRenderer.act(async () => device.unmount());
});

test('a save dialog that never answers can be cancelled; the archive buttons come back and a late answer is ignored', async () => {
  let answer: (saved: boolean) => void = () => undefined;
  const files: FileExchange = {
    save: () => new Promise<boolean>((resolve) => (answer = resolve)),
    open: async () => undefined,
  };
  const tree = await render(<AppRoot appVersion="1.2.3" repository={await seeded()} clock={clock} backupCrypto={fakeCrypto()} fileExchange={files} />);
  await press(tree.root, 'Профил');
  await press(tree.root, 'Създай криптиран архив');
  await type(tree.root, 'Парола за архива', PASSPHRASE);
  await type(tree.root, 'Повтори паролата', PASSPHRASE);
  await press(tree.root, 'Шифровай и запази');
  expect(texts(tree.root)).not.toContain('Създай криптиран архив');

  await press(tree.root, 'Отказ');
  expect(texts(tree.root)).toEqual(expect.arrayContaining(['Създай криптиран архив', 'Възстанови от архив']));
  await ReactTestRenderer.act(async () => answer(true));
  await settle();
  expect(texts(tree.root)).not.toContain('Архивът е запазен.');
  expect(texts(tree.root)).toContain('Създай криптиран архив');
  await ReactTestRenderer.act(async () => tree.unmount());
});

test('a fresh device restores from the welcome screen and lands on the plan', async () => {
  const crypto = fakeCrypto();
  const { files, saved } = fakeFiles();
  const data = await readBackupData(await seeded());
  if (!data) throw new Error('no data');
  const payload = buildBackup(data, { createdAtUtc: '2027-01-03T10:00:00.000Z', appVersion: '0.1.0' });
  saved.push({ name: 'backup', mime: 'application/json', content: await encryptBackup(crypto, payload, PASSPHRASE) });
  jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons) => buttons?.find((b) => b.style === 'destructive')?.onPress?.());

  const empty = new Repository(new MemoryStorage());
  const tree = await render(<AppRoot appVersion="test" repository={empty} clock={clock} backupCrypto={crypto} fileExchange={files} />);
  expect(texts(tree.root)).toContain('Възстанови от архив');
  expect(texts(tree.root)).not.toContain('Създай криптиран архив');
  await press(tree.root, 'Възстанови от архив');
  await type(tree.root, 'Въведи паролата на архива', PASSPHRASE);
  await press(tree.root, 'Отключи архива');
  await settle();
  expect(texts(tree.root)).toContain('Пн · Базова сила · 15 мин');
  expect(await empty.listAll('profiles')).toEqual([makeProfile()]);
  await ReactTestRenderer.act(async () => tree.unmount());
});
