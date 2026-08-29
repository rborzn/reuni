import { describe, expect, it } from 'vitest';
import {
  addLocalCandidate,
  addRemoteCandidate,
  closeSession,
  createAnswer,
  createLanSignalSession,
  failSession,
  receiveAnswer,
  receiveOffer,
  reconnectSession,
  startOffer,
  timeoutSession,
  type LanSignalSession,
} from '../src/media/lanSignaling';

const at = '2026-08-29T00:00:00.000Z';
const later = '2026-08-29T00:00:01.000Z';

function session(): LanSignalSession {
  const result = createLanSignalSession({ id: 'sig-1', roomId: 'room-a', localParticipantId: 'local', remoteParticipantId: 'remote' }, at);
  if (!result.ok) throw new Error(result.reason);
  return result.value;
}

describe('contrato de sinalização LAN (M5)', () => {
  it('cria sessão com estado idle e rejeita identidade inválida', () => {
    expect(session().state).toBe('idle');
    expect(createLanSignalSession({ id: '', roomId: 'room', localParticipantId: 'a', remoteParticipantId: 'b' }).ok).toBe(false);
    expect(createLanSignalSession({ id: 'x', roomId: 'room', localParticipantId: 'a', remoteParticipantId: 'a' }).ok).toBe(false);
  });

  it('faz offer -> answer -> connected', () => {
    const offered = startOffer(session(), { type: 'offer', sdp: 'v=0 offer' }, later);
    expect(offered.ok).toBe(true);
    if (!offered.ok) return;
    const connected = receiveAnswer(offered.value, { type: 'answer', sdp: 'v=0 answer' }, later);
    expect(connected.ok).toBe(true);
    if (connected.ok) expect(connected.value.state).toBe('connected');
  });

  it('faz receive offer -> create answer sem declarar connected cedo demais', () => {
    const received = receiveOffer(session(), { type: 'offer', sdp: 'v=0 remote-offer' }, later);
    expect(received.ok).toBe(true);
    if (!received.ok) return;
    const answered = createAnswer(received.value, { type: 'answer', sdp: 'v=0 local-answer' }, later);
    expect(answered.ok).toBe(true);
    if (answered.ok) expect(answered.value.state).toBe('answering');
  });

  it('rejeita SDP vazio ou acima do limite', () => {
    expect(startOffer(session(), { type: 'offer', sdp: ' ' }, later).ok).toBe(false);
    expect(startOffer(session(), { type: 'offer', sdp: 'x'.repeat(256 * 1024 + 1) }, later).ok).toBe(false);
  });

  it('registra ICE local/remoto sem duplicar candidatos', () => {
    const offered = startOffer(session(), { type: 'offer', sdp: 'v=0' }, later);
    if (!offered.ok) throw new Error(offered.reason);
    const local = addLocalCandidate(offered.value, { candidate: 'candidate:1' }, later);
    if (!local.ok) throw new Error(local.reason);
    const duplicate = addLocalCandidate(local.value, { candidate: 'candidate:1' }, later);
    if (!duplicate.ok) throw new Error(duplicate.reason);
    const remote = addRemoteCandidate(duplicate.value, { candidate: 'candidate:2' }, later);
    expect(remote.ok).toBe(true);
    if (remote.ok) expect(remote.value.localCandidates).toHaveLength(1);
    if (remote.ok) expect(remote.value.remoteCandidates).toHaveLength(1);
  });

  it('rejeita candidato vazio e candidato fora de estado', () => {
    expect(addLocalCandidate(session(), { candidate: '' }, later).ok).toBe(false);
    expect(addRemoteCandidate(session(), { candidate: 'candidate:1' }, later).ok).toBe(false);
  });

  it('marca timeout somente em sessão não conectada', () => {
    const offered = startOffer(session(), { type: 'offer', sdp: 'v=0' }, at);
    if (!offered.ok) throw new Error(offered.reason);
    const timedOut = timeoutSession(offered.value, Date.parse(at) + 10_001, new Date(Date.parse(at) + 10_001).toISOString());
    expect(timedOut.state).toBe('timed-out');
    const connected = receiveAnswer(offered.value, { type: 'answer', sdp: 'v=0' }, later);
    if (!connected.ok) throw new Error(connected.reason);
    expect(timeoutSession(connected.value, Date.parse(at) + 99_999, new Date(Date.parse(at) + 99_999).toISOString()).state).toBe('connected');
  });

  it('permite reconexão explícita após timeout e limpa candidatos/SDP', () => {
    const offered = startOffer(session(), { type: 'offer', sdp: 'v=0' }, at);
    if (!offered.ok) throw new Error(offered.reason);
    const timedOut = timeoutSession(offered.value, Date.parse(at) + 10_001, new Date(Date.parse(at) + 10_001).toISOString());
    const reconnected = reconnectSession(timedOut, later);
    expect(reconnected.ok).toBe(true);
    if (reconnected.ok) {
      expect(reconnected.value.state).toBe('reconnecting');
      expect(reconnected.value.localDescription).toBeUndefined();
      expect(reconnected.value.localCandidates).toHaveLength(0);
    }
  });

  it('encerra e falha com estados explícitos e operações idempotentes', () => {
    const closed = closeSession(session(), later);
    expect(closeSession(closed, at).state).toBe('closed');
    const failed = failSession(session(), 'ICE indisponível', later);
    expect(failed.state).toBe('error');
    expect(failed.error).toBe('ICE indisponível');
    expect(reconnectSession(failed, later).ok).toBe(true);
  });
});
