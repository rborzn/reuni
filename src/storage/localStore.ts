export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface LocalProfile {
  id: string;
  displayName: string;
  createdAt: string;
  updatedAt: string;
}

export interface LocalRoom {
  id: string;
  name: string;
  ownerId: string;
  createdAt: string;
  updatedAt: string;
}

export interface QuickNote {
  id: string;
  profileId: string;
  text: string;
  updatedAt: string;
}

export interface AuthorizedDirectory {
  id: string;
  path: string;
}

export interface LocalConfig {
  schemaVersion: number;
  profile: LocalProfile | null;
  rooms: LocalRoom[];
  selectedRoomId: string | null;
  notes: QuickNote[];
  authorizedDirectory: AuthorizedDirectory | null;
}

export const SCHEMA_VERSION = 1;

export const LIMITS = {
  maxRooms: 20,
  maxRoomName: 64,
  maxProfileName: 64,
  maxNotes: 50,
  maxNoteLength: 5000,
} as const;

const STORAGE_KEY = 'comunicator-local-config';

export type Result<T> = { ok: true; value: T } | { ok: false; reason: string };

function nowIso(): string {
  return new Date().toISOString();
}

function defaultId(): string {
  const cryptoObj = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (cryptoObj && typeof cryptoObj.randomUUID === 'function') return cryptoObj.randomUUID();
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function normalizeProfileName(name: string): string {
  return name.trim().slice(0, LIMITS.maxProfileName);
}

export function normalizeRoomName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').slice(0, LIMITS.maxRoomName);
}

export function normalizeNoteText(text: string): string {
  return text.slice(0, LIMITS.maxNoteLength);
}

export function createLocalStorageBackedStore(): KeyValueStore {
  try {
    if (typeof localStorage !== 'undefined') {
      const probe = '__ls_probe__';
      localStorage.setItem(probe, '1');
      localStorage.removeItem(probe);
      return localStorage;
    }
  } catch {
    // localStorage indisponível ou bloqueado: usar fallback em memória
  }
  const memory = new Map<string, string>();
  return {
    getItem: (key) => (memory.has(key) ? (memory.get(key) as string) : null),
    setItem: (key, value) => { memory.set(key, value); },
    removeItem: (key) => { memory.delete(key); },
  };
}

export class LocalConfigStore {
  constructor(private readonly store: KeyValueStore, private readonly generateId: () => string = defaultId) {}

  private readRaw(): unknown {
    const raw = this.store.getItem(STORAGE_KEY);
    if (raw == null) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  load(): LocalConfig {
    return migrate(this.readRaw());
  }

  save(config: LocalConfig): void {
    this.store.setItem(STORAGE_KEY, JSON.stringify(config));
  }

  ensureProfile(displayName = 'Este computador'): LocalProfile {
    const config = this.load();
    if (config.profile) return config.profile;
    const timestamp = nowIso();
    const profile: LocalProfile = {
      id: this.generateId(),
      displayName: normalizeProfileName(displayName),
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    this.save({ ...config, profile });
    return profile;
  }

  updateProfileName(name: string): Result<LocalProfile> {
    const config = this.load();
    if (!config.profile) return { ok: false, reason: 'perfil-ausente' };
    const trimmed = normalizeProfileName(name);
    if (!trimmed) return { ok: false, reason: 'nome-vazio' };
    const profile: LocalProfile = { ...config.profile, displayName: trimmed, updatedAt: nowIso() };
    this.save({ ...config, profile });
    return { ok: true, value: profile };
  }

  listRooms(): LocalRoom[] {
    return this.load().rooms;
  }

  createRoom(name: string, ownerId: string): Result<LocalRoom> {
    const config = this.load();
    if (!ownerId) return { ok: false, reason: 'dono-ausente' };
    const roomName = normalizeRoomName(name);
    if (!roomName) return { ok: false, reason: 'nome-vazio' };
    if (config.rooms.length >= LIMITS.maxRooms) return { ok: false, reason: 'limite-salas' };
    const timestamp = nowIso();
    const room: LocalRoom = { id: this.generateId(), name: roomName, ownerId, createdAt: timestamp, updatedAt: timestamp };
    const rooms = [...config.rooms, room];
    const selectedRoomId = config.selectedRoomId ?? room.id;
    this.save({ ...config, rooms, selectedRoomId });
    return { ok: true, value: room };
  }

  selectRoom(id: string): Result<LocalRoom> {
    const config = this.load();
    const room = config.rooms.find((item) => item.id === id);
    if (!room) return { ok: false, reason: 'sala-inexistente' };
    this.save({ ...config, selectedRoomId: id });
    return { ok: true, value: room };
  }

  deleteRoom(id: string, requesterId: string): Result<void> {
    const config = this.load();
    const room = config.rooms.find((item) => item.id === id);
    if (!room) return { ok: false, reason: 'sala-inexistente' };
    if (room.ownerId !== requesterId) return { ok: false, reason: 'nao-autorizado' };
    const rooms = config.rooms.filter((item) => item.id !== id);
    const selectedRoomId = config.selectedRoomId === id ? (rooms[0]?.id ?? null) : config.selectedRoomId;
    this.save({ ...config, rooms, selectedRoomId });
    return { ok: true, value: undefined };
  }

  getSelectedRoomId(): string | null {
    return this.load().selectedRoomId;
  }

  listNotes(): QuickNote[] {
    const config = this.load();
    if (!config.profile) return [];
    return config.notes.filter((note) => note.profileId === config.profile!.id);
  }

  addNote(text: string): Result<QuickNote> {
    const config = this.load();
    if (!config.profile) return { ok: false, reason: 'perfil-ausente' };
    const own = config.notes.filter((note) => note.profileId === config.profile!.id).length;
    if (own >= LIMITS.maxNotes) return { ok: false, reason: 'limite-notas' };
    const timestamp = nowIso();
    const note: QuickNote = { id: this.generateId(), profileId: config.profile.id, text: normalizeNoteText(text), updatedAt: timestamp };
    this.save({ ...config, notes: [...config.notes, note] });
    return { ok: true, value: note };
  }

  updateNote(id: string, text: string): Result<QuickNote> {
    const config = this.load();
    if (!config.profile) return { ok: false, reason: 'perfil-ausente' };
    const note = config.notes.find((item) => item.id === id && item.profileId === config.profile!.id);
    if (!note) return { ok: false, reason: 'nota-inexistente' };
    const updated: QuickNote = { ...note, text: normalizeNoteText(text), updatedAt: nowIso() };
    this.save({ ...config, notes: config.notes.map((item) => (item.id === id ? updated : item)) });
    return { ok: true, value: updated };
  }

  deleteNote(id: string): Result<void> {
    const config = this.load();
    if (!config.profile) return { ok: false, reason: 'perfil-ausente' };
    const exists = config.notes.some((item) => item.id === id && item.profileId === config.profile!.id);
    if (!exists) return { ok: false, reason: 'nota-inexistente' };
    this.save({
      ...config,
      notes: config.notes.filter((item) => !(item.id === id && item.profileId === config.profile!.id)),
    });
    return { ok: true, value: undefined };
  }

  getAuthorizedDirectory(): AuthorizedDirectory | null {
    return this.load().authorizedDirectory;
  }

  authorizeDirectory(directoryPath: string): Result<AuthorizedDirectory> {
    const config = this.load();
    const trimmed = directoryPath.trim();
    if (!trimmed) return { ok: false, reason: 'caminho-vazio' };
    const authorized: AuthorizedDirectory = { id: this.generateId(), path: trimmed };
    this.save({ ...config, authorizedDirectory: authorized });
    return { ok: true, value: authorized };
  }

  revokeDirectory(): void {
    const config = this.load();
    this.save({ ...config, authorizedDirectory: null });
  }
}

function migrate(raw: unknown): LocalConfig {
  const fallback: LocalConfig = { schemaVersion: SCHEMA_VERSION, profile: null, rooms: [], selectedRoomId: null, notes: [], authorizedDirectory: null };
  if (typeof raw !== 'object' || raw === null) return fallback;
  const data = raw as Record<string, unknown>;
  const profile = normalizeProfile(data.profile);
  const rooms = Array.isArray(data.rooms)
    ? data.rooms.map(normalizeRoom).filter((room): room is LocalRoom => room !== null)
    : [];
  const notes = Array.isArray(data.notes)
    ? data.notes.map(normalizeNote).filter((note): note is QuickNote => note !== null)
    : [];
  const selectedRoomId =
    typeof data.selectedRoomId === 'string' && rooms.some((room) => room.id === data.selectedRoomId)
      ? (data.selectedRoomId as string)
      : (rooms[0]?.id ?? null);
  const authorizedDirectory = normalizeAuthorizedDirectory(data.authorizedDirectory);
  return { schemaVersion: SCHEMA_VERSION, profile, rooms, selectedRoomId, notes, authorizedDirectory };
}

function normalizeProfile(value: unknown): LocalProfile | null {
  if (typeof value !== 'object' || value === null) return null;
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.id !== 'string' || !candidate.id) return null;
  if (typeof candidate.displayName !== 'string') return null;
  return {
    id: candidate.id,
    displayName: normalizeProfileName(candidate.displayName),
    createdAt: typeof candidate.createdAt === 'string' ? candidate.createdAt : nowIso(),
    updatedAt: typeof candidate.updatedAt === 'string' ? candidate.updatedAt : nowIso(),
  };
}

function normalizeRoom(value: unknown): LocalRoom | null {
  if (typeof value !== 'object' || value === null) return null;
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.id !== 'string' || !candidate.id) return null;
  if (typeof candidate.name !== 'string' || !candidate.name.trim()) return null;
  if (typeof candidate.ownerId !== 'string' || !candidate.ownerId) return null;
  return {
    id: candidate.id,
    name: normalizeRoomName(candidate.name),
    ownerId: candidate.ownerId,
    createdAt: typeof candidate.createdAt === 'string' ? candidate.createdAt : nowIso(),
    updatedAt: typeof candidate.updatedAt === 'string' ? candidate.updatedAt : nowIso(),
  };
}

function normalizeNote(value: unknown): QuickNote | null {
  if (typeof value !== 'object' || value === null) return null;
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.id !== 'string' || !candidate.id) return null;
  if (typeof candidate.profileId !== 'string' || !candidate.profileId) return null;
  if (typeof candidate.text !== 'string') return null;
  return {
    id: candidate.id,
    profileId: candidate.profileId,
    text: normalizeNoteText(candidate.text),
    updatedAt: typeof candidate.updatedAt === 'string' ? candidate.updatedAt : nowIso(),
  };
}

function normalizeAuthorizedDirectory(value: unknown): AuthorizedDirectory | null {
  if (typeof value !== 'object' || value === null) return null;
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.id !== 'string' || !candidate.id) return null;
  if (typeof candidate.path !== 'string' || !candidate.path.trim()) return null;
  return { id: candidate.id, path: candidate.path.trim() };
}
