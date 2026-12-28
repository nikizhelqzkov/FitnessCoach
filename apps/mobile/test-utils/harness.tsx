import { CATALOG } from '@fc/content';
import type { Plan, Profile, SessionRecord, SetSessionStep } from '@fc/contracts';
import { generatePlan } from '@fc/planner';
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Alert, Text, TextInput, type AlertButton } from 'react-native';
import { AppRoot, MemoryStorage, Repository, type Clock, type SessionPlatform } from '@fc/app';
import { GYM, PLAN_ID, day, makeProfile } from '../../../packages/planner/src/test-fixtures';

export type Node = ReactTestRenderer.ReactTestInstance;

export const MIN = 60_000;

export const label = (n: Node): string => [].concat(n.props.children).join('');
export const texts = (root: Node): string[] => root.findAllByType(Text).map(label);

/** Lets promise chains started by a press (storage writes, state updates) finish inside act. */
export async function settle(): Promise<void> {
  await ReactTestRenderer.act(async () => {
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  });
}

async function fire(target: Node | undefined, what: string): Promise<void> {
  if (!target) throw new Error(`nothing to press: ${what}`);
  if (target.props.disabled === true) throw new Error(`disabled: ${what}`);
  await ReactTestRenderer.act(async () => target.props.onPress());
  await settle();
}

/** Presses the last (top-most screen, deepest) pressable whose subtree shows exactly `text`. */
export async function press(root: Node, text: string): Promise<void> {
  const matches = root.findAll((n) => typeof n.props.onPress === 'function' && n.findAllByType(Text).some((t) => label(t) === text));
  await fire(matches.at(-1), text);
}

/** Presses a control by its accessibility label, e.g. the stepper buttons "Повторения +". */
export async function tap(root: Node, accessibilityLabel: string, times = 1): Promise<void> {
  for (let i = 0; i < times; i++) {
    const matches = root.findAll((n) => n.props.accessibilityLabel === accessibilityLabel && typeof n.props.onPress === 'function');
    await fire(matches.at(-1), accessibilityLabel);
  }
}

export async function typeInto(root: Node, field: string, value: string): Promise<void> {
  const input = root.findAllByType(TextInput).filter((n) => n.props.accessibilityLabel === field).at(-1);
  if (!input) throw new Error(`no field: ${field}`);
  await ReactTestRenderer.act(async () => input.props.onChangeText(value));
}

/** Wall clock and monotonic clock of one process; both move only when the test advances them. */
export function fakeDevice(wallIso: string, mono = 1_000) {
  let wall = Date.parse(wallIso);
  let monoNow = mono;
  const spoken: string[] = [];
  const clock: Clock = { nowUtcMs: () => wall, timezone: () => 'Europe/Sofia' };
  const platform: SessionPlatform = {
    monotonicNow: () => monoNow,
    speak: (text) => void spoken.push(text),
    beep: () => undefined,
    vibrate: () => undefined,
    keepAwake: () => undefined,
    speechAvailable: async () => true,
  };
  const advance = (ms: number) => {
    wall += ms;
    monoNow += ms;
  };
  return { clock, platform, spoken, advance };
}

export const gymProfile = (): Profile =>
  makeProfile({
    locations: [GYM],
    trainingStyle: 'fitness',
    weightExperience: 'regular',
    schedule: [day(1, 'gym', 30), day(3, 'gym', 30), day(5, 'gym', 30)],
  });

export async function seed(profile: Profile): Promise<{ repository: Repository; plan: Plan }> {
  const repository = new Repository(new MemoryStorage());
  const res = generatePlan({ profile, catalog: CATALOG, startDate: '2027-01-04', seed: 'jest', planId: PLAN_ID, createdAtUtc: '2027-01-04T07:00:00.000Z' });
  if (res.status !== 'ok') throw new Error(res.status);
  await repository.save('profiles', profile);
  await repository.save('plans', res.plan);
  return { repository, plan: res.plan };
}

export async function renderApp(repository: Repository, device: { clock: Clock; platform: SessionPlatform }) {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(<AppRoot appVersion="test" repository={repository} clock={device.clock} platform={device.platform} />);
  });
  await settle();
  return tree;
}

export async function unmount(tree: ReactTestRenderer.ReactTestRenderer): Promise<void> {
  await ReactTestRenderer.act(async () => tree.unmount());
}

export interface CapturedAlert {
  title: string | null | undefined;
  message: string | null | undefined;
  buttons: AlertButton[];
}

export function captureAlerts(): CapturedAlert[] {
  const alerts: CapturedAlert[] = [];
  jest.spyOn(Alert, 'alert').mockImplementation((title, message, buttons) => {
    alerts.push({ title, message, buttons: buttons ?? [] });
  });
  return alerts;
}

/** A button without a handler (e.g. "Отказ") just dismisses the alert. */
export async function choose(alert: CapturedAlert | undefined, text: string): Promise<void> {
  const button = alert?.buttons.find((b) => b.text === text);
  if (!button) throw new Error(`no alert button: ${text}`);
  const onPress = button.onPress;
  if (onPress) await ReactTestRenderer.act(async () => onPress());
  await settle();
}

export const setSteps = (record: SessionRecord): SetSessionStep[] => record.steps.filter((s): s is SetSessionStep => s.type === 'set');

/** Presses "Пропусни" on the warm-up/cool-down runner until `visible` shows up. */
export async function skipUntil(root: Node, visible: string, max = 10): Promise<void> {
  for (let i = 0; i < max && !texts(root).includes(visible); i++) await press(root, 'Пропусни');
  if (!texts(root).includes(visible)) throw new Error(`still not visible: ${visible}`);
}
