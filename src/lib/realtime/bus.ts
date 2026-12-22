import { EventEmitter } from 'events';

export interface RealtimePayload {
  type: string;
  groupId?: string;
  entityId?: string;
  timestamp: number;
}

declare global {
  // eslint-disable-next-line no-var
  var _splitproRealtimeBus: EventEmitter | undefined;
}

const bus: EventEmitter =
  global._splitproRealtimeBus ?? new EventEmitter();
bus.setMaxListeners(200);
global._splitproRealtimeBus = bus;

export function emitRealtimeEvent(
  userIds: string[],
  payload: Omit<RealtimePayload, 'timestamp'>
): void {
  const full: RealtimePayload = { ...payload, timestamp: Date.now() };
  for (const uid of userIds) {
    bus.emit(`user:${uid}`, full);
  }
}

export function subscribeUserEvents(
  userId: string,
  listener: (payload: RealtimePayload) => void
): () => void {
  const channel = `user:${userId}`;
  bus.on(channel, listener);
  return () => {
    bus.off(channel, listener);
  };
}
