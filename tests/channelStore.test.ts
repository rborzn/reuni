import { describe, expect, it } from 'vitest';
import { LocalConfigStore, type KeyValueStore } from '../src/storage/localStore';
import {
  applyChannelSyncEnvelope,
  appendChannelEvent,
  CHANNEL_LIMITS,
  ChannelStore,
  createChannel,
  createChannelSyncEnvelope,
  deleteChannel,
  emptyChannelState,
  listActiveChannels,
  listChannelEvents,
  mergeChannelState,
  type ChannelState,
} from '../src/storage/channelStore';

function memoryStore(): KeyValueStore {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
}

function idGen(): () => string {
  let next = 0;
  return () => `id-${++next}`;
}

function channelState(): ChannelState {
  const created = createChannel(emptyChannelState(), { roomId: 'room-a', name: 'Canal A', ownerId: 'owner-a' }, idGen(), '2026-08-29T00:00:00.000Z');
  if (!created.ok) throw new Error(created.reason);
  return created.value.state;
}

describe('canais locais (M4)', () => {
  it('cria canal normalizado e lista somente canais ativos da sala', () => {
    const result = createChannel(emptyChannelState(), { roomId: 'room-a', name: '  Canal   Geral  ', ownerId: 'owner-a' }, idGen(), '2026-08-29T00:00:00.000Z');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.value.name).toBe('Canal Geral');
    expect(listActiveChannels(result.value.state, 'room-a')).toHaveLength(1);
    expect(listActiveChannels(result.value.state, 'room-b')).toHaveLength(0);
  });

  it('rejeita sala, dono ou nome ausentes', () => {
    expect(createChannel(emptyChannelState(), { roomId: '', name: 'A', ownerId: 'x' }).ok).toBe(false);
    expect(createChannel(emptyChannelState(), { roomId: 'a', name: 'A', ownerId: '' }).ok).toBe(false);
    expect(createChannel(emptyChannelState(), { roomId: 'a', name: '   ', ownerId: 'x' }).ok).toBe(false);
  });

  it('limita a quantidade de canais ativos por sala', () => {
    let state = emptyChannelState();
    for (let index = 0; index < CHANNEL_LIMITS.maxChannels; index += 1) {
      const result = createChannel(state, { roomId: 'room-a', name: `Canal ${index}`, ownerId: 'owner-a' }, idGen());
      expect(result.ok).toBe(true);
      if (result.ok) state = result.value.state;
    }
    expect(createChannel(state, { roomId: 'room-a', name: 'Excedente', ownerId: 'owner-a' }).ok).toBe(false);
  });

  it('somente o criador exclui e a exclusão vira tombstone local', () => {
    const state = channelState();
    const channelId = state.channels[0].id;
    expect(deleteChannel(state, channelId, 'other').ok).toBe(false);
    const deleted = deleteChannel(state, channelId, 'owner-a', '2026-08-29T00:01:00.000Z');
    expect(deleted.ok).toBe(true);
    if (!deleted.ok) return;
    expect(listActiveChannels(deleted.value.state)).toHaveLength(0);
    expect(deleted.value.state.channels[0].deletedAt).toBe('2026-08-29T00:01:00.000Z');
  });
});

describe('eventos append-only e limites (M4)', () => {
  it('aceita texto, foto, arquivo, áudio e link', () => {
    let state = channelState();
    const channelId = state.channels[0].id;
    for (const kind of ['text', 'photo', 'file', 'audio', 'link'] as const) {
      const result = appendChannelEvent(state, channelId, {
        authorId: 'author-a',
        kind,
        body: `${kind}-ref`,
        id: `event-${kind}`,
        createdAt: '2026-08-29T00:00:00.000Z',
      });
      expect(result.ok).toBe(true);
      if (result.ok) state = result.value.state;
    }
    expect(listChannelEvents(state, channelId).map((event) => event.kind)).toEqual(['audio', 'file', 'link', 'photo', 'text']);
  });

  it('rejeita evento sem canal, autor, conteúdo ou acima do limite', () => {
    const state = channelState();
    expect(appendChannelEvent(state, 'missing', { authorId: 'a', kind: 'text', body: 'x' }).ok).toBe(false);
    expect(appendChannelEvent(state, state.channels[0].id, { authorId: '', kind: 'text', body: 'x' }).ok).toBe(false);
    expect(appendChannelEvent(state, state.channels[0].id, { authorId: 'a', kind: 'text', body: ' ' }).ok).toBe(false);
    expect(appendChannelEvent(state, state.channels[0].id, { authorId: 'a', kind: 'text', body: 'x'.repeat(CHANNEL_LIMITS.maxEventBodyBytes + 1) }).ok).toBe(false);
  });

  it('é idempotente por id de evento', () => {
    const state = channelState();
    const input = { authorId: 'author-a', kind: 'text' as const, body: 'mesma mensagem', id: 'event-1' };
    const first = appendChannelEvent(state, state.channels[0].id, input);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const second = appendChannelEvent(first.value.state, state.channels[0].id, { ...input, body: 'não duplicar' });
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.value.state.events).toHaveLength(1);
    expect(second.value.value.body).toBe('mesma mensagem');
  });

  it('não permite novos eventos após exclusão do canal', () => {
    const state = channelState();
    const deleted = deleteChannel(state, state.channels[0].id, 'owner-a');
    expect(deleted.ok).toBe(true);
    if (!deleted.ok) return;
    expect(appendChannelEvent(deleted.value.state, state.channels[0].id, { authorId: 'a', kind: 'text', body: 'x' }).ok).toBe(false);
  });
});

describe('merge incremental e isolamento', () => {
  it('mescla canais/eventos sem duplicar e mantém tombstone de exclusão', () => {
    const base = channelState();
    const channelId = base.channels[0].id;
    const localEvent = appendChannelEvent(base, channelId, { authorId: 'a', kind: 'text', body: 'local', id: 'event-local' });
    if (!localEvent.ok) throw new Error(localEvent.reason);
    const remoteDeleted = deleteChannel(base, channelId, 'owner-a', '2026-08-29T00:05:00.000Z');
    if (!remoteDeleted.ok) throw new Error(remoteDeleted.reason);
    const remoteEvent = { ...localEvent.value.value, id: 'event-remote', body: 'remoto' };
    const merged = mergeChannelState(localEvent.value.state, { ...remoteDeleted.value.state, events: [remoteEvent] });
    expect(merged.channels[0].deletedAt).toBe('2026-08-29T00:05:00.000Z');
    expect(merged.events.map((event) => event.id).sort()).toEqual(['event-local', 'event-remote']);
    expect(mergeChannelState(merged, merged).events).toHaveLength(2);
  });

  it('descarta eventos inválidos ou ligados a canal inexistente no merge', () => {
    const state = channelState();
    const incoming: ChannelState = {
      schemaVersion: 99,
      channels: [],
      events: [
        { id: 'bad', channelId: 'missing', authorId: 'a', kind: 'text', body: 'x', createdAt: '2026-08-29T00:00:00.000Z' },
        { id: 'bad-2', channelId: state.channels[0].id, authorId: 'a', kind: 'text', body: 'x'.repeat(CHANNEL_LIMITS.maxEventBodyBytes + 1), createdAt: '2026-08-29T00:00:00.000Z' },
      ],
    };
    expect(mergeChannelState(state, incoming).events).toHaveLength(0);
  });

  it('persiste por perfil e sala sem misturar cópias locais', () => {
    const store = memoryStore();
    const first = new ChannelStore(store, 'profile-a', idGen());
    const second = new ChannelStore(store, 'profile-b', idGen());
    const firstChannel = first.create('room-a', 'Canal A', 'profile-a');
    expect(firstChannel.ok).toBe(true);
    expect(second.load('room-a').channels).toHaveLength(0);
    expect(first.load('room-b').channels).toHaveLength(0);
  });

  it('persiste somente envelope validado na cópia local destinatária', () => {
    const store = memoryStore();
    const source = new ChannelStore(store, 'profile-source', idGen());
    const target = new ChannelStore(store, 'profile-target', idGen());
    const created = source.create('room-a', 'Canal A', 'profile-source');
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const event = source.append('room-a', created.value.id, { authorId: 'profile-source', kind: 'text', body: 'evento' });
    expect(event.ok).toBe(true);
    const envelope = createChannelSyncEnvelope(source.load('room-a'), 'room-a');
    expect(envelope.ok).toBe(true);
    if (!envelope.ok) return;
    const synced = target.sync('room-a', envelope.value);
    expect(synced.ok).toBe(true);
    expect(target.load('room-a').events).toHaveLength(1);
    expect(target.load('room-b').channels).toHaveLength(0);
  });

  it('limita retenção por canal para evitar crescimento ilimitado', () => {
    let state = channelState();
    const channelId = state.channels[0].id;
    for (let index = 0; index < CHANNEL_LIMITS.maxEventsPerChannel + 3; index += 1) {
      const result = appendChannelEvent(state, channelId, {
        authorId: 'a',
        kind: 'text',
        body: String(index),
        id: `event-${index}`,
        createdAt: new Date(index).toISOString(),
      });
      if (!result.ok) throw new Error(result.reason);
      state = result.value.state;
    }
    expect(listChannelEvents(state, channelId)).toHaveLength(CHANNEL_LIMITS.maxEventsPerChannel);
    expect(listChannelEvents(state, channelId)[0].body).toBe('3');
  });

  it('cria envelope incremental por sala, excluindo eventos já conhecidos', () => {
    let state = channelState();
    const channel = state.channels[0];
    const event = appendChannelEvent(state, channel.id, { authorId: 'a', kind: 'text', body: 'novo', id: 'event-new' });
    expect(event.ok).toBe(true);
    if (!event.ok) return;
    state = event.value.state;
    const envelope = createChannelSyncEnvelope(state, 'room-a', new Set(['event-new']));
    expect(envelope.ok).toBe(true);
    if (!envelope.ok) return;
    expect(envelope.value.channels).toHaveLength(1);
    expect(envelope.value.events).toHaveLength(0);
    const full = createChannelSyncEnvelope(state, 'room-a');
    expect(full.ok && full.value.events.map((item) => item.id)).toEqual(['event-new']);
  });

  it('aplica envelope de forma idempotente e sincroniza tombstone', () => {
    const state = channelState();
    const deleted = deleteChannel(state, state.channels[0].id, 'owner-a', '2026-08-29T00:10:00.000Z');
    expect(deleted.ok).toBe(true);
    if (!deleted.ok) return;
    const envelope = createChannelSyncEnvelope(deleted.value.state, 'room-a');
    expect(envelope.ok).toBe(true);
    if (!envelope.ok) return;
    const first = applyChannelSyncEnvelope(state, envelope.value, 'room-a');
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const second = applyChannelSyncEnvelope(first.value, envelope.value, 'room-a');
    expect(second.ok && second.value.channels[0].deletedAt).toBe('2026-08-29T00:10:00.000Z');
  });

  it('rejeita envelope de outra sala ou com evento fora dos canais anunciados', () => {
    const state = channelState();
    const envelope = createChannelSyncEnvelope(state, 'room-a');
    expect(envelope.ok).toBe(true);
    if (!envelope.ok) return;
    expect(applyChannelSyncEnvelope(state, envelope.value, 'room-b').ok).toBe(false);
    expect(applyChannelSyncEnvelope(state, {
      ...envelope.value,
      events: [{ id: 'bad', channelId: 'missing', authorId: 'a', kind: 'text', body: 'x', createdAt: '2026-08-29T00:00:00.000Z' }],
    }, 'room-a').ok).toBe(false);
  });
});

describe('integração do armazenamento local existente', () => {
  it('permite reutilizar o mesmo KeyValueStore sem alterar o isolamento do perfil', () => {
    const store = memoryStore();
    const config = new LocalConfigStore(store, idGen());
    const profile = config.ensureProfile('Pessoa A');
    const channels = new ChannelStore(store, profile.id, idGen());
    expect(channels.create('room-a', 'Canal A', profile.id).ok).toBe(true);
    expect(config.listNotes()).toEqual([]);
  });
});
