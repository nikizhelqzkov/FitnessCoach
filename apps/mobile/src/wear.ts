import type { WearBridge } from '@fc/app';
import { WatchMessage } from '@fc/contracts';
import type { EventSubscription } from 'react-native';
import NativeWearBridge from '../specs/NativeWearBridge';

const PATH_PREFIX = '/fc/v1/';

type Listener = (message: WatchMessage) => void;

const listeners = new Set<Listener>();
let subscription: EventSubscription | undefined;

function parse(text: string): WatchMessage | undefined {
  try {
    const parsed = WatchMessage.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : undefined;
  } catch {
    // Not JSON: the watch speaks the protocol or nothing.
    return undefined;
  }
}

function deliver(text: string) {
  const message = parse(text);
  if (message) for (const listener of [...listeners]) listener(message);
}

function send(message: WatchMessage): Promise<boolean> {
  return NativeWearBridge.send(PATH_PREFIX + message.type, JSON.stringify(message));
}

function listen() {
  subscription = NativeWearBridge.onMessage(deliver);
  NativeWearBridge.setListening(true);
  void NativeWearBridge.takePending().then(
    (texts) => texts.forEach(deliver),
    // The native store keeps what it could not hand over; the next listen() takes it again.
    () => undefined,
  );
}

export const androidWearBridge: WearBridge = {
  isWatchConnected: () => NativeWearBridge.isWatchConnected(),
  sendPlan: send,
  sendCommand: send,
  sendAck: send,
  onMessage: (listener) => {
    listeners.add(listener);
    if (!subscription) listen();
    return () => {
      listeners.delete(listener);
      if (listeners.size > 0 || !subscription) return;
      subscription.remove();
      subscription = undefined;
      NativeWearBridge.setListening(false);
    };
  },
};
