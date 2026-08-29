import type { KeyValueStore } from './localStore';

export type ChannelEventKind = 'text' | 'photo' | 'file' | 'audio' | 'link';

export interface LocalChannel {
  id: string;
  roomId: string;
  name: string;
  ownerId: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
}

export interface ChannelEvent {
  id: string;
  channelId: string;
  authorId: string;
  kind: ChannelEventKind;
  body: string;
  createdAt: string;
}

export interface ChannelState {
  schemaVersion: number;
  channels: LocalChannel[];
  events: ChannelEvent[];
}

export interface ChannelSyncEnvelope {
  roomId: string;
  schemaVersion: number;
  channels: LocalChannel[];
  events: ChannelEvent[];
}

export const CHANNEL_SCHEMA_VERSION = 1;

export const CHANNEL_LIMITS = {
  maxChannels: 50,
  maxChannelName: 64,
  maxEventsPerChannel: 1000,
  maxEventBodyBytes: 64 * 1024,
} as const;

export type Result<T> = { ok: true; value: T } | { ok: false; reason: string };

export interface ChannelEventInput {
  authorId: string;
  kind: ChannelEventKind;
  body: string;
  createdAt?: string;
  id?: string;
}

export interface ChannelMutation<T> {
  state: ChannelState;
  value: T;
}

function nowIso(): string {
  return new Date().toISOString();
}

function defaultId(): string {
  const cryptoObj = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (cryptoObj && typeof cryptoObj.randomUUID === 'function') return cryptoObj.randomUUID();
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function byteLength(value: string): number {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(value).byteLength;
  return encodeURIComponent(value).replace(/%[\da-f]{2}/gi, 'x').length;
}

export function normalizeChannelName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').slice(0, CHANNEL_LIMITS.maxChannelName);
}

export function emptyChannelState(): ChannelState {
  return { schemaVersion: CHANNEL_SCHEMA_VERSION, channels: [], events: [] };
}

export function listActiveChannels(state: ChannelState, roomId?: string): LocalChannel[] {
  return state.channels.filter((channel) => !channel.deletedAt && (!roomId || channel.roomId === roomId));
}

export function listChannelEvents(state: ChannelState, channelId: string): ChannelEvent[] {
  return state.events
    .filter((event) => event.channelId === channelId)
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id));
}

function isEventKind(value: unknown): value is ChannelEventKind {
  return value === 'text' || value === 'photo' || value === 'file' || value === 'audio' || value === 'link';
}

function isValidEvent(event: ChannelEvent): boolean {
  return Boolean(
    event.id &&
      event.channelId &&
      event.authorId &&
      isEventKind(event.kind) &&
      typeof event.body === 'string' &&
      byteLength(event.body) <= CHANNEL_LIMITS.maxEventBodyBytes &&
      event.createdAt,
  );
}

function trimEvents(state: ChannelState): ChannelState {
  const eventsByChannel = new Map<string, ChannelEvent[]>();
  for (const event of state.events) {
    const events = eventsByChannel.get(event.channelId) ?? [];
    events.push(event);
    eventsByChannel.set(event.channelId, events);
  }

  const events = [...eventsByChannel.values()].flatMap((items) =>
    items
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt) || right.id.localeCompare(left.id))
      .slice(0, CHANNEL_LIMITS.maxEventsPerChannel),
  );
  return { ...state, events };
}

export function createChannel(
  state: ChannelState,
  input: { roomId: string; name: string; ownerId: string },
  generateId: () => string = defaultId,
  createdAt = nowIso(),
): Result<ChannelMutation<LocalChannel>> {
  const name = normalizeChannelName(input.name);
  if (!input.roomId) return { ok: false, reason: 'sala-ausente' };
  if (!input.ownerId) return { ok: false, reason: 'dono-ausente' };
  if (!name) return { ok: false, reason: 'nome-vazio' };
  if (listActiveChannels(state, input.roomId).length >= CHANNEL_LIMITS.maxChannels) {
    return { ok: false, reason: 'limite-canais' };
  }

  const channel: LocalChannel = {
    id: generateId(),
    roomId: input.roomId,
    name,
    ownerId: input.ownerId,
    createdAt,
    updatedAt: createdAt,
  };
  return { ok: true, value: { state: { ...state, channels: [...state.channels, channel] }, value: channel } };
}

export function deleteChannel(
  state: ChannelState,
  channelId: string,
  requesterId: string,
  deletedAt = nowIso(),
): Result<ChannelMutation<LocalChannel>> {
  const channel = state.channels.find((item) => item.id === channelId);
  if (!channel) return { ok: false, reason: 'canal-inexistente' };
  if (channel.ownerId !== requesterId) return { ok: false, reason: 'nao-autorizado' };
  if (channel.deletedAt) return { ok: true, value: { state, value: channel } };

  const deleted: LocalChannel = { ...channel, deletedAt, updatedAt: deletedAt };
  return {
    ok: true,
    value: { state: { ...state, channels: state.channels.map((item) => (item.id === channelId ? deleted : item)) }, value: deleted },
  };
}

export function appendChannelEvent(
  state: ChannelState,
  channelId: string,
  input: ChannelEventInput,
  generateId: () => string = defaultId,
): Result<ChannelMutation<ChannelEvent>> {
  const channel = state.channels.find((item) => item.id === channelId && !item.deletedAt);
  if (!channel) return { ok: false, reason: 'canal-inexistente' };
  if (!input.authorId) return { ok: false, reason: 'autor-ausente' };
  if (!isEventKind(input.kind)) return { ok: false, reason: 'tipo-invalido' };
  if (typeof input.body !== 'string' || !input.body.trim()) return { ok: false, reason: 'conteudo-vazio' };
  if (byteLength(input.body) > CHANNEL_LIMITS.maxEventBodyBytes) return { ok: false, reason: 'conteudo-muito-grande' };

  const event: ChannelEvent = {
    id: input.id ?? generateId(),
    channelId,
    authorId: input.authorId,
    kind: input.kind,
    body: input.body,
    createdAt: input.createdAt ?? nowIso(),
  };
  if (state.events.some((item) => item.id === event.id)) {
    return { ok: true, value: { state, value: state.events.find((item) => item.id === event.id)! } };
  }

  const nextChannel = { ...channel, updatedAt: event.createdAt };
  const nextState = trimEvents({
    ...state,
    channels: state.channels.map((item) => (item.id === channelId ? nextChannel : item)),
    events: [...state.events, event],
  });
  return { ok: true, value: { state: nextState, value: event } };
}

export function mergeChannelState(local: ChannelState, incoming: ChannelState): ChannelState {
  const channels = new Map(local.channels.map((channel) => [channel.id, channel]));
  for (const candidate of incoming.channels) {
    if (!candidate.id || !candidate.roomId || !candidate.name || !candidate.ownerId) continue;
    const current = channels.get(candidate.id);
    if (!current) {
      channels.set(candidate.id, candidate);
      continue;
    }
    const deletedAt = current.deletedAt && candidate.deletedAt
      ? (current.deletedAt < candidate.deletedAt ? current.deletedAt : candidate.deletedAt)
      : (current.deletedAt ?? candidate.deletedAt);
    channels.set(candidate.id, {
      ...current,
      updatedAt: current.updatedAt > candidate.updatedAt ? current.updatedAt : candidate.updatedAt,
      deletedAt,
    });
  }

  const events = new Map(local.events.map((event) => [event.id, event]));
  for (const event of incoming.events) {
    if (!isValidEvent(event) || !channels.has(event.channelId)) continue;
    if (!events.has(event.id)) events.set(event.id, event);
  }
  return trimEvents({ schemaVersion: CHANNEL_SCHEMA_VERSION, channels: [...channels.values()], events: [...events.values()] });
}

export function createChannelSyncEnvelope(
  state: ChannelState,
  roomId: string,
  knownEventIds: ReadonlySet<string> = new Set<string>(),
): Result<ChannelSyncEnvelope> {
  if (!roomId) return { ok: false, reason: 'sala-ausente' };
  const channels = state.channels.filter((channel) => channel.roomId === roomId);
  const channelIds = new Set(channels.map((channel) => channel.id));
  const events = state.events.filter((event) => channelIds.has(event.channelId) && !knownEventIds.has(event.id));
  return { ok: true, value: { roomId, schemaVersion: CHANNEL_SCHEMA_VERSION, channels, events } };
}

export function applyChannelSyncEnvelope(
  local: ChannelState,
  envelope: ChannelSyncEnvelope,
  roomId: string,
): Result<ChannelState> {
  if (!roomId || envelope.roomId !== roomId) return { ok: false, reason: 'sala-incompativel' };
  if (envelope.schemaVersion !== CHANNEL_SCHEMA_VERSION) return { ok: false, reason: 'versao-incompativel' };
  if (envelope.channels.some((channel) => channel.roomId !== roomId)) return { ok: false, reason: 'canal-fora-da-sala' };
  const channelIds = new Set(envelope.channels.map((channel) => channel.id));
  if (envelope.events.some((event) => !channelIds.has(event.channelId))) return { ok: false, reason: 'evento-fora-do-envelope' };
  return {
    ok: true,
    value: mergeChannelState(local, {
      schemaVersion: envelope.schemaVersion,
      channels: envelope.channels,
      events: envelope.events,
    }),
  };
}

function storageKey(profileId: string, roomId: string): string {
  return `comunicator-channel-state:${profileId}:${roomId}`;
}

export class ChannelStore {
  constructor(
    private readonly store: KeyValueStore,
    private readonly profileId: string,
    private readonly generateId: () => string = defaultId,
  ) {}

  load(roomId: string): ChannelState {
    const raw = this.store.getItem(storageKey(this.profileId, roomId));
    if (!raw) return emptyChannelState();
    try {
      const parsed = JSON.parse(raw) as ChannelState;
      if (!parsed || !Array.isArray(parsed.channels) || !Array.isArray(parsed.events)) return emptyChannelState();
      return mergeChannelState(emptyChannelState(), parsed);
    } catch {
      return emptyChannelState();
    }
  }

  private save(roomId: string, state: ChannelState): void {
    this.store.setItem(storageKey(this.profileId, roomId), JSON.stringify(state));
  }

  create(roomId: string, name: string, ownerId: string): Result<LocalChannel> {
    const result = createChannel(this.load(roomId), { roomId, name, ownerId }, this.generateId);
    if (!result.ok) return result;
    this.save(roomId, result.value.state);
    return { ok: true, value: result.value.value };
  }

  delete(roomId: string, channelId: string, requesterId: string): Result<LocalChannel> {
    const result = deleteChannel(this.load(roomId), channelId, requesterId);
    if (!result.ok) return result;
    this.save(roomId, result.value.state);
    return { ok: true, value: result.value.value };
  }

  append(roomId: string, channelId: string, input: ChannelEventInput): Result<ChannelEvent> {
    const result = appendChannelEvent(this.load(roomId), channelId, input, this.generateId);
    if (!result.ok) return result;
    this.save(roomId, result.value.state);
    return { ok: true, value: result.value.value };
  }

  merge(roomId: string, incoming: ChannelState): ChannelState {
    const merged = mergeChannelState(this.load(roomId), incoming);
    this.save(roomId, merged);
    return merged;
  }

  sync(roomId: string, envelope: ChannelSyncEnvelope): Result<ChannelState> {
    const result = applyChannelSyncEnvelope(this.load(roomId), envelope, roomId);
    if (!result.ok) return result;
    this.save(roomId, result.value);
    return result;
  }
}
