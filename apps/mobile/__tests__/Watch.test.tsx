import { CATALOG } from '@fc/content';
import {
  WatchPlanMessage,
  type WatchAckMessage,
  type WatchCommandMessage,
  type WatchMessage,
  type WatchStateMessage,
} from '@fc/contracts';
import { generatePlan } from '@fc/planner';
import { makeProfile } from '../../../packages/planner/src/test-fixtures';
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Text } from 'react-native';
import { AppRoot, MemoryStorage, Repository, type Clock, type WearBridge } from '@fc/app';

const clock: Clock = { nowUtcMs: () => Date.parse('2027-01-04T08:00:00Z'), timezone: () => 'Europe/Sofia' };
const WATCH_ONLY_ID = '9d3f4e5a-6b7c-4d8e-9f0a-1b2c3d4e5f6a';

function label(n: ReactTestRenderer.ReactTestInstance): string {
  return [].concat(n.props.children).join('');
}

async function press(root: ReactTestRenderer.ReactTestInstance, match: (text: string) => boolean) {
  const target = root
    .findAll((n) => typeof n.props.onPress === 'function' && n.findAllByType(Text).some((t) => match(label(t))))
    .at(-1);
  if (!target) throw new Error('nothing to press');
  await ReactTestRenderer.act(async () => target.props.onPress());
}

function fakeWear() {
  const plans: WatchPlanMessage[] = [];
  const commands: WatchCommandMessage[] = [];
  const acks: WatchAckMessage[] = [];
  const listeners = new Set<(message: WatchMessage) => void>();
  const wear: WearBridge = {
    isWatchConnected: async () => true,
    sendPlan: async (m) => {
      plans.push(m);
      return true;
    },
    sendCommand: async (m) => {
      commands.push(m);
      return true;
    },
    sendAck: async (m) => {
      acks.push(m);
      return true;
    },
    onMessage: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
  const emit = (...messages: WatchMessage[]) =>
    ReactTestRenderer.act(async () => {
      for (const m of messages) listeners.forEach((l) => l(m));
    });
  return { wear, plans, commands, acks, emit };
}

function finalState(sessionId: string, seq: number): WatchStateMessage {
  return { protocolVersion: 1, type: 'state', sessionId, seq, state: 'completed', stepIndex: 0, elapsedMs: 21 * 60_000, activeMs: 20 * 60_000, pausedMs: 60_000 };
}

async function render(wear: WearBridge, withPlan: boolean) {
  const repository = new Repository(new MemoryStorage());
  const profile = makeProfile();
  await repository.save('profiles', profile);
  if (withPlan) {
    const res = generatePlan({
      profile,
      catalog: CATALOG,
      startDate: '2027-01-04',
      seed: 'jest',
      planId: '6a0c2f3e-1b4d-4e5f-8a9b-0c1d2e3f4a5b',
      createdAtUtc: '2027-01-04T08:00:00.000Z',
    });
    if (res.status !== 'ok') throw new Error(res.status);
    await repository.save('plans', res.plan);
  }
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(<AppRoot appVersion="test" repository={repository} clock={clock} wear={wear} />);
  });
  return { repository, tree };
}

test('a session handed to the watch sends a valid plan and saves the final result once', async () => {
  const fake = fakeWear();
  const { repository, tree } = await render(fake.wear, true);
  await press(tree.root, (s) => s === 'Започни тренировката');
  await press(tree.root, (s) => s === 'Нормално');
  await press(tree.root, (s) => s === 'Започни на часовника');

  expect(fake.plans).toHaveLength(1);
  const plan = fake.plans[0];
  if (!plan) throw new Error('no plan sent');
  expect(WatchPlanMessage.safeParse(plan).success).toBe(true);
  expect((await repository.get('checkpoints', 'active'))?.device).toBe('watch');
  expect(fake.commands.map((c) => c.command)).toEqual(['start']);

  const result = finalState(plan.sessionId, 7);
  await fake.emit(result, result);
  await fake.emit(result);

  const saved = await repository.listAll('sessions');
  expect(saved).toHaveLength(1);
  expect(saved[0]).toMatchObject({ sessionId: plan.sessionId, sourceDevice: 'watch', state: 'completed' });
  expect(saved[0]?.steps).toHaveLength(plan.steps.length);
  expect(await repository.get('checkpoints', 'active')).toBeUndefined();
  expect(fake.acks.length).toBeGreaterThanOrEqual(2);
  expect(fake.acks.every((a) => a.sessionId === plan.sessionId)).toBe(true);
  expect(tree.root.findAllByType(Text).map(label)).toContain('Как мина?');
  await ReactTestRenderer.act(async () => tree.unmount());
});

test('a result from the watch alone is saved once even when it arrives again', async () => {
  const fake = fakeWear();
  const { repository, tree } = await render(fake.wear, false);
  const command: WatchCommandMessage = {
    protocolVersion: 1,
    type: 'command',
    sessionId: WATCH_ONLY_ID,
    seq: 3,
    commandId: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d',
    command: 'end',
  };
  await fake.emit(command, finalState(WATCH_ONLY_ID, 4), finalState(WATCH_ONLY_ID, 4));
  await fake.emit(finalState(WATCH_ONLY_ID, 4));

  const saved = await repository.listAll('sessions');
  expect(saved).toHaveLength(1);
  expect(saved[0]).toMatchObject({ sessionId: WATCH_ONLY_ID, sourceDevice: 'watch', template: 'FREE', steps: [] });
  // The watch takes any ack for a finished session as "stored"; only the first one has a known command.
  expect(fake.acks).toHaveLength(2);
  expect(fake.acks[0]?.ackCommandId).toBe(command.commandId);
  expect(fake.acks.every((a) => a.sessionId === WATCH_ONLY_ID)).toBe(true);
  await ReactTestRenderer.act(async () => tree.unmount());
});
