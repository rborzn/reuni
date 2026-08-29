import {
  addRemoteCandidate,
  createAnswer,
  receiveAnswer,
  receiveOffer,
  type IceCandidate,
  type LanSignalSession,
  type SignalDescription,
  type Result,
} from '../../src/media/lanSignaling';
import type { LanSignalMessage } from './protocol';

export function createLocalDescriptionMessage(session: LanSignalSession): Result<LanSignalMessage> {
  const description = session.localDescription;
  if (!description) return { ok: false, reason: 'descricao-local-ausente' };
  return {
    ok: true,
    value: {
      type: 'lan-signal', version: 1, roomId: session.roomId, sessionId: session.id,
      fromParticipantId: session.localParticipantId, toParticipantId: session.remoteParticipantId,
      kind: description.type, sdp: description.sdp,
    },
  };
}

export function createLocalCandidateMessage(session: LanSignalSession, candidate: IceCandidate): Result<LanSignalMessage> {
  if (!session.localCandidates.some((item) => item.candidate === candidate.candidate)) {
    return { ok: false, reason: 'candidato-local-ausente' };
  }
  return {
    ok: true,
    value: {
      type: 'lan-signal', version: 1, roomId: session.roomId, sessionId: session.id,
      fromParticipantId: session.localParticipantId, toParticipantId: session.remoteParticipantId,
      kind: 'ice', candidate: candidate.candidate,
      ...(candidate.sdpMid === undefined ? {} : { sdpMid: candidate.sdpMid }),
      ...(candidate.sdpMLineIndex === undefined ? {} : { sdpMLineIndex: candidate.sdpMLineIndex }),
    },
  };
}

export function applyLanSignalMessage(session: LanSignalSession, message: LanSignalMessage, now: string): Result<LanSignalSession> {
  if (
    message.roomId !== session.roomId ||
    message.sessionId !== session.id ||
    message.toParticipantId !== session.localParticipantId ||
    message.fromParticipantId !== session.remoteParticipantId
  ) return { ok: false, reason: 'mensagem-fora-da-sessao' };

  if (message.kind === 'offer' || message.kind === 'answer') {
    const description: SignalDescription = { type: message.kind, sdp: message.sdp };
    return message.kind === 'offer'
      ? receiveOffer(session, description, now)
      : receiveAnswer(session, description, now);
  }
  if (message.kind !== 'ice') return { ok: false, reason: 'tipo-de-mensagem-invalido' };
  return addRemoteCandidate(session, {
    candidate: message.candidate,
    ...(message.sdpMid === undefined ? {} : { sdpMid: message.sdpMid }),
    ...(message.sdpMLineIndex === undefined ? {} : { sdpMLineIndex: message.sdpMLineIndex }),
  }, now);
}

export function createAnswerMessage(session: LanSignalSession, description: SignalDescription, now: string): Result<{ session: LanSignalSession; message: LanSignalMessage }> {
  const answered = createAnswer(session, description, now);
  if (!answered.ok) return answered;
  const message = createLocalDescriptionMessage(answered.value);
  if (!message.ok) return message;
  return { ok: true, value: { session: answered.value, message: message.value } };
}
