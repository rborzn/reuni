import { describe, expect, it } from 'vitest';
import { addLocalCandidate, createLanSignalSession, startOffer, type LanSignalSession } from '../src/media/lanSignaling';
import {
  applyLanSignalMessage,
  createAnswerMessage,
  createLocalCandidateMessage,
  createLocalDescriptionMessage,
} from '../electron/network/signalSessionBridge';

function session(local: string, remote: string): LanSignalSession {
  const result = createLanSignalSession({ id: 'session-1', roomId: 'room-a', localParticipantId: local, remoteParticipantId: remote }, '2026-08-29T00:00:00.000Z');
  if (!result.ok) throw new Error(result.reason);
  return result.value;
}

describe('ponte entre sessão e mensagens de sinalização', () => {
  it('gera mensagem de oferta e aplica somente na sessão destinatária', () => {
    const local = startOffer(session('local', 'remote'), { type: 'offer', sdp: 'v=0 offer' }, '2026-08-29T00:00:01.000Z');
    expect(local.ok).toBe(true);
    if (!local.ok) return;
    const message = createLocalDescriptionMessage(local.value);
    expect(message.ok).toBe(true);
    if (!message.ok) return;
    const remote = applyLanSignalMessage(session('remote', 'local'), message.value, '2026-08-29T00:00:02.000Z');
    expect(remote.ok && remote.value.state).toBe('answering');
  });

  it('gera resposta e a aplica para conectar o ofertante', () => {
    const local = startOffer(session('local', 'remote'), { type: 'offer', sdp: 'v=0 offer' }, '2026-08-29T00:00:01.000Z');
    expect(local.ok).toBe(true);
    if (!local.ok) return;
    const offer = createLocalDescriptionMessage(local.value);
    expect(offer.ok).toBe(true);
    if (!offer.ok) return;
    const remote = applyLanSignalMessage(session('remote', 'local'), offer.value, '2026-08-29T00:00:02.000Z');
    expect(remote.ok).toBe(true);
    if (!remote.ok) return;
    const answer = createAnswerMessage(remote.value, { type: 'answer', sdp: 'v=0 answer' }, '2026-08-29T00:00:03.000Z');
    expect(answer.ok).toBe(true);
    if (!answer.ok) return;
    const connected = applyLanSignalMessage(local.value, answer.value.message, '2026-08-29T00:00:04.000Z');
    expect(connected.ok && connected.value.state).toBe('connected');
  });

  it('mapeia candidato local para remoto e rejeita sessão fora do destino', () => {
    const local = startOffer(session('local', 'remote'), { type: 'offer', sdp: 'v=0 offer' }, '2026-08-29T00:00:01.000Z');
    expect(local.ok).toBe(true);
    if (!local.ok) return;
    const withCandidate = addLocalCandidate(local.value, { candidate: 'candidate:1', sdpMid: '0', sdpMLineIndex: 0 }, '2026-08-29T00:00:02.000Z');
    expect(withCandidate.ok).toBe(true);
    if (!withCandidate.ok) return;
    const message = createLocalCandidateMessage(withCandidate.value, withCandidate.value.localCandidates[0]);
    expect(message.ok).toBe(true);
    if (!message.ok) return;
    const wrong = applyLanSignalMessage(session('remote', 'local'), { ...message.value, sessionId: 'other' }, '2026-08-29T00:00:03.000Z');
    expect(wrong.ok).toBe(false);
    const offer = createLocalDescriptionMessage(withCandidate.value);
    expect(offer.ok).toBe(true);
    if (!offer.ok) return;
    const answering = applyLanSignalMessage(session('remote', 'local'), offer.value, '2026-08-29T00:00:03.000Z');
    expect(answering.ok).toBe(true);
    if (!answering.ok) return;
    const remote = applyLanSignalMessage(answering.value, message.value, '2026-08-29T00:00:04.000Z');
    expect(remote.ok && remote.value.remoteCandidates[0].candidate).toBe('candidate:1');
  });

  it('não gera descrição sem oferta/resposta local', () => {
    expect(createLocalDescriptionMessage(session('local', 'remote')).ok).toBe(false);
  });
});
