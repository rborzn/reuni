import { describe, expect, it } from 'vitest';
import {
  LIMITS,
  LocalConfigStore,
  SCHEMA_VERSION,
  type KeyValueStore,
} from '../src/storage/localStore';

function memoryStore(): KeyValueStore {
  const map = new Map<string, string>();
  return {
    getItem: (key) => (map.has(key) ? (map.get(key) as string) : null),
    setItem: (key, value) => { map.set(key, value); },
    removeItem: (key) => { map.delete(key); },
  };
}

function counterId(): () => string {
  let n = 0;
  return () => `gen-${++n}`;
}

describe('perfil local (M2)', () => {
  it('cria perfil estável no primeiro uso e preserva o id', () => {
    const store = new LocalConfigStore(memoryStore(), counterId());
    const first = store.ensureProfile('Notebook A');
    const second = store.ensureProfile('Outro nome');
    expect(first.id).toBe(second.id);
    expect(second.displayName).toBe('Notebook A');
    expect(store.load().profile?.id).toBe(first.id);
  });

  it('atualiza o nome com limite e rejeita nome vazio', () => {
    const store = new LocalConfigStore(memoryStore(), counterId());
    store.ensureProfile('Notebook A');
    expect(store.updateProfileName('  ').ok).toBe(false);
    const result = store.updateProfileName('Notebook Renomeado');
    expect(result.ok).toBe(true);
    expect(store.load().profile?.displayName).toBe('Notebook Renomeado');
    const longName = 'x'.repeat(LIMITS.maxProfileName + 10);
    expect(store.updateProfileName(longName).ok).toBe(true);
    expect(store.load().profile?.displayName).toHaveLength(LIMITS.maxProfileName);
  });
});

describe('migração e fallback (M2)', () => {
  it('JSON inválido ou ausente retorna configuração segura', () => {
    const backing = memoryStore();
    backing.setItem('comunicator-local-config', '{isso: não é json');
    const store = new LocalConfigStore(backing, counterId());
    const config = store.load();
    expect(config.schemaVersion).toBe(SCHEMA_VERSION);
    expect(config.profile).toBeNull();
    expect(config.rooms).toEqual([]);
    expect(config.notes).toEqual([]);
  });

  it('migra schema antigo preservando perfil e salas válidas', () => {
    const backing = memoryStore();
    backing.setItem('comunicator-local-config', JSON.stringify({
      schemaVersion: 0,
      profile: { id: 'p1', displayName: 'Legado', createdAt: '2020', updatedAt: '2020' },
      rooms: [
        { id: 'r1', name: 'Sala Válida', ownerId: 'p1', createdAt: '2020', updatedAt: '2020' },
        { id: 'r2', name: 'Sala sem dono', createdAt: '2020', updatedAt: '2020' },
      ],
      selectedRoomId: 'r1',
      notes: [],
    }));
    const store = new LocalConfigStore(backing, counterId());
    const config = store.load();
    expect(config.schemaVersion).toBe(SCHEMA_VERSION);
    expect(config.profile?.id).toBe('p1');
    expect(config.rooms).toHaveLength(1);
    expect(config.rooms[0].id).toBe('r1');
    expect(config.selectedRoomId).toBe('r1');
  });

  it('descarta selectedRoomId órfão e recua para a primeira sala', () => {
    const backing = memoryStore();
    backing.setItem('comunicator-local-config', JSON.stringify({
      schemaVersion: SCHEMA_VERSION,
      profile: { id: 'p1', displayName: 'P', createdAt: '2020', updatedAt: '2020' },
      rooms: [{ id: 'r1', name: 'A', ownerId: 'p1', createdAt: '2020', updatedAt: '2020' }],
      selectedRoomId: 'nao-existe',
      notes: [],
    }));
    const store = new LocalConfigStore(backing, counterId());
    expect(store.load().selectedRoomId).toBe('r1');
  });
});

describe('salas locais (M2)', () => {
  it('cria sala vinculada ao dono e a seleciona', () => {
    const store = new LocalConfigStore(memoryStore(), counterId());
    const room = store.createRoom('Sala Um', 'p1');
    expect(room.ok).toBe(true);
    expect(store.getSelectedRoomId()).toBe(room.value.id);
    expect(room.value.ownerId).toBe('p1');
  });

  it('rejeita nome vazio e respeita o limite de quantidade', () => {
    const store = new LocalConfigStore(memoryStore(), counterId());
    expect(store.createRoom('   ', 'p1').ok).toBe(false);
    for (let i = 0; i < LIMITS.maxRooms; i += 1) {
      expect(store.createRoom(`Sala ${i}`, 'p1').ok).toBe(true);
    }
    expect(store.createRoom('Sala extra', 'p1').ok).toBe(false);
  });

  it('autoriza exclusão apenas pelo criador local', () => {
    const store = new LocalConfigStore(memoryStore(), counterId());
    const room = store.createRoom('Sala Dono', 'p1');
    expect(room.ok).toBe(true);
    expect(store.deleteRoom(room.value.id, 'p-outro').ok).toBe(false);
    expect(store.deleteRoom(room.value.id, 'p1').ok).toBe(true);
    expect(store.listRooms()).toHaveLength(0);
  });

  it('recua o selectedRoomId ao excluir a sala selecionada', () => {
    const store = new LocalConfigStore(memoryStore(), counterId());
    const a = store.createRoom('A', 'p1').value;
    const b = store.createRoom('B', 'p1').value;
    store.selectRoom(a.id);
    expect(store.deleteRoom(a.id, 'p1').ok).toBe(true);
    expect(store.getSelectedRoomId()).toBe(b.id);
  });
});

describe('notas rápidas privadas e isolamento (M2)', () => {
  it('cria nota vinculada ao perfil e filtra por perfil', () => {
    const store = new LocalConfigStore(memoryStore(), counterId());
    const profile = store.ensureProfile('P');
    const note = store.addNote('lembrete');
    expect(note.ok).toBe(true);
    expect(note.value.profileId).toBe(profile.id);
    expect(store.listNotes()).toHaveLength(1);
  });

  it('isolamento: notas de um perfil não vazam nem são editáveis por outro perfil', () => {
    const backing = memoryStore();
    const store = new LocalConfigStore(backing, counterId());
    const profileA = store.ensureProfile('A');
    const note = store.addNote('secreto').value;
    expect(note.profileId).toBe(profileA.id);
    // troca o perfil local desta máquina para "B" (outro perfil)
    store.save({ ...store.load(), profile: { id: 'B', displayName: 'B', createdAt: '2020', updatedAt: '2020' } });
    expect(store.listNotes()).toHaveLength(0);
    expect(store.updateNote(note.id, 'tentativa').ok).toBe(false);
    expect(store.deleteNote(note.id).ok).toBe(false);
    const raw = JSON.parse(backing.getItem('comunicator-local-config') as string) as { notes: unknown[] };
    expect(raw.notes).toHaveLength(1);
  });

  it('trunca nota muito longa e respeita o limite de quantidade', () => {
    const store = new LocalConfigStore(memoryStore(), counterId());
    store.ensureProfile('P');
    const long = 'x'.repeat(LIMITS.maxNoteLength + 50);
    const note = store.addNote(long);
    expect(note.ok).toBe(true);
    expect(note.value.text).toHaveLength(LIMITS.maxNoteLength);
    for (let i = 0; i < LIMITS.maxNotes; i += 1) store.addNote(`n${i}`);
    expect(store.addNote('estouro').ok).toBe(false);
  });
});
