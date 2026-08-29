export type SignalState = 'idle' | 'offering' | 'answering' | 'connected' | 'reconnecting' | 'timed-out' | 'closed' | 'error';
export type SignalDescriptionType = 'offer' | 'answer';

export interface SignalDescription {
  type: SignalDescriptionType;
  sdp: string;
}

export interface IceCandidate {
  candidate: string;
  sdpMid?: string;
  sdpMLineIndex?: number;
}

export interface LanSignalSession {
  id: string;
  roomId: string;
  localParticipantId: string;
  remoteParticipantId: string;
  state: SignalState;
  createdAt: string;
  updatedAt: string;
  timeoutMs: number;
  localDescription?: SignalDescription;
  remoteDescription?: SignalDescription;
  localCandidates: IceCandidate[];
  remoteCandidates: IceCandidate[];
  error?: string;
}

export const SIGNALING_LIMITS = {
  defaultTimeoutMs: 10_000,
  maxDescriptionBytes: 256 * 1024,
  maxCandidates: 128,
} as const;

export type Result<T> = { ok: true; value: T } | { ok: false; reason: string };

function byteLength(value: string): number {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(value).byteLength;
  return encodeURIComponent(value).replace(/%[\da-f]{2}/gi, 'x').length;
}

function isDescription(value: SignalDescription, expected: SignalDescriptionType): boolean {
  return value.type === expected && Boolean(value.sdp.trim()) && byteLength(value.sdp) <= SIGNALING_LIMITS.maxDescriptionBytes;
}

function update(session: LanSignalSession, patch: Partial<LanSignalSession>, updatedAt: string): LanSignalSession {
  return { ...session, ...patch, updatedAt };
}

export function createLanSignalSession(
  input: { id: string; roomId: string; localParticipantId: string; remoteParticipantId: string; timeoutMs?: number },
  createdAt = new Date().toISOString(),
): Result<LanSignalSession> {
  if (!input.id || !input.roomId || !input.localParticipantId || !input.remoteParticipantId) {
    return { ok: false, reason: 'identidade-incompleta' };
  }
  if (input.localParticipantId === input.remoteParticipantId) return { ok: false, reason: 'participante-igual' };
  const timeoutMs = input.timeoutMs ?? SIGNALING_LIMITS.defaultTimeoutMs;
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) return { ok: false, reason: 'timeout-invalido' };
  return {
    ok: true,
    value: {
      id: input.id,
      roomId: input.roomId,
      localParticipantId: input.localParticipantId,
      remoteParticipantId: input.remoteParticipantId,
      state: 'idle',
      createdAt,
      updatedAt: createdAt,
      timeoutMs,
      localCandidates: [],
      remoteCandidates: [],
    },
  };
}

export function startOffer(session: LanSignalSession, description: SignalDescription, now: string): Result<LanSignalSession> {
  if (!['idle', 'reconnecting'].includes(session.state)) return { ok: false, reason: 'estado-invalido' };
  if (!isDescription(description, 'offer')) return { ok: false, reason: 'oferta-invalida' };
  return { ok: true, value: update(session, { state: 'offering', localDescription: description, error: undefined }, now) };
}

export function receiveOffer(session: LanSignalSession, description: SignalDescription, now: string): Result<LanSignalSession> {
  if (!['idle', 'reconnecting'].includes(session.state)) return { ok: false, reason: 'estado-invalido' };
  if (!isDescription(description, 'offer')) return { ok: false, reason: 'oferta-invalida' };
  return { ok: true, value: update(session, { state: 'answering', remoteDescription: description, error: undefined }, now) };
}

export function createAnswer(session: LanSignalSession, description: SignalDescription, now: string): Result<LanSignalSession> {
  if (session.state !== 'answering') return { ok: false, reason: 'oferta-ausente' };
  if (!isDescription(description, 'answer')) return { ok: false, reason: 'resposta-invalida' };
  return { ok: true, value: update(session, { state: 'answering', localDescription: description, error: undefined }, now) };
}

export function receiveAnswer(session: LanSignalSession, description: SignalDescription, now: string): Result<LanSignalSession> {
  if (session.state !== 'offering') return { ok: false, reason: 'oferta-local-ausente' };
  if (!isDescription(description, 'answer')) return { ok: false, reason: 'resposta-invalida' };
  return { ok: true, value: update(session, { state: 'connected', remoteDescription: description, error: undefined }, now) };
}

export function addLocalCandidate(session: LanSignalSession, candidate: IceCandidate, now: string): Result<LanSignalSession> {
  if (!['offering', 'answering', 'connected'].includes(session.state)) return { ok: false, reason: 'estado-invalido' };
  if (!candidate.candidate.trim()) return { ok: false, reason: 'candidato-invalido' };
  if (session.localCandidates.length >= SIGNALING_LIMITS.maxCandidates) return { ok: false, reason: 'limite-candidatos' };
  if (session.localCandidates.some((item) => item.candidate === candidate.candidate)) return { ok: true, value: session };
  return { ok: true, value: update(session, { localCandidates: [...session.localCandidates, candidate] }, now) };
}

export function addRemoteCandidate(session: LanSignalSession, candidate: IceCandidate, now: string): Result<LanSignalSession> {
  if (!['offering', 'answering', 'connected'].includes(session.state)) return { ok: false, reason: 'estado-invalido' };
  if (!candidate.candidate.trim()) return { ok: false, reason: 'candidato-invalido' };
  if (session.remoteCandidates.length >= SIGNALING_LIMITS.maxCandidates) return { ok: false, reason: 'limite-candidatos' };
  if (session.remoteCandidates.some((item) => item.candidate === candidate.candidate)) return { ok: true, value: session };
  return { ok: true, value: update(session, { remoteCandidates: [...session.remoteCandidates, candidate] }, now) };
}

export function timeoutSession(session: LanSignalSession, nowMs: number, now: string): LanSignalSession {
  const elapsed = nowMs - Date.parse(session.updatedAt);
  if (!Number.isFinite(elapsed) || elapsed < session.timeoutMs || ['connected', 'closed', 'timed-out'].includes(session.state)) return session;
  return update(session, { state: 'timed-out', error: `sinalização excedeu ${session.timeoutMs} ms` }, now);
}

export function reconnectSession(session: LanSignalSession, now: string): Result<LanSignalSession> {
  if (!['timed-out', 'error', 'closed'].includes(session.state)) return { ok: false, reason: 'reconexao-invalida' };
  return {
    ok: true,
    value: update(session, {
      state: 'reconnecting',
      localDescription: undefined,
      remoteDescription: undefined,
      localCandidates: [],
      remoteCandidates: [],
      error: undefined,
    }, now),
  };
}

export function closeSession(session: LanSignalSession, now: string): LanSignalSession {
  if (session.state === 'closed') return session;
  return update(session, { state: 'closed' }, now);
}

export function failSession(session: LanSignalSession, reason: string, now: string): LanSignalSession {
  return update(session, { state: 'error', error: reason || 'erro de sinalização' }, now);
}
