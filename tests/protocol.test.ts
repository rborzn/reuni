import { describe, expect, it } from 'vitest';
import {
  addressFamily,
  LAN_SIGNAL_LIMITS,
  normalizeIpAddress,
  parseDiagnosticMessage,
  parseLanSignalMessage,
  parsePresenceMessage,
  serializeLanSignalMessage,
  type LanSignalMessage,
} from '../electron/network/protocol';

describe('protocolo de diagnóstico', () => {
  it('aceita PING válido', () => {
    expect(parseDiagnosticMessage('{"type":"ping","id":"abc","timestamp":123}')).toEqual({
      type: 'ping', id: 'abc', timestamp: 123,
    });
  });

  it('rejeita conteúdo arbitrário', () => {
    expect(parseDiagnosticMessage('{"type":"execute","id":"abc","timestamp":123}')).toBeNull();
    expect(parseDiagnosticMessage('não é JSON')).toBeNull();
  });

  it('normaliza IPv6 entre colchetes', () => {
    expect(normalizeIpAddress('[::1]')).toBe('::1');
    expect(addressFamily('[::1]')).toBe(6);
  });

  it('aceita presença versionada e rejeita TTL fora do contrato', () => {
    const message = JSON.stringify({
      type: 'presence', version: 1, status: 'online', roomId: 'sala-local', participantId: 'p-1',
      displayName: 'Notebook', timestamp: 123, ttlMs: 9_000,
    });
    expect(parsePresenceMessage(message)?.displayName).toBe('Notebook');
    expect(parsePresenceMessage(message.replace('9000', '100'))).toBeNull();
    expect(parsePresenceMessage(message.replace('"ttlMs":9000', '"ttlMs":9000,"signalPort":0'))).toBeNull();
    expect(parsePresenceMessage(message.replace('"ttlMs":9000', '"ttlMs":9000,"fileTransferPort":45824'))?.fileTransferPort).toBe(45824);
    expect(parsePresenceMessage(message.replace('"ttlMs":9000', '"ttlMs":9000,"fileTransferPort":0'))).toBeNull();
  });

  it('aceita oferta e ICE de sinalização LAN com destinatário explícito', () => {
    const offer: LanSignalMessage = {
      type: 'lan-signal', version: 1, roomId: 'sala-a', sessionId: 'sessao-1',
      fromParticipantId: 'local', toParticipantId: 'remoto', kind: 'offer', sdp: 'v=0\no=local',
    };
    expect(parseLanSignalMessage(serializeLanSignalMessage(offer))).toEqual(offer);
    expect(parseLanSignalMessage(JSON.stringify({
      ...offer, kind: 'ice', sdp: undefined, candidate: 'candidate:1 1 UDP 1 192.168.1.2 5000 typ host', sdpMLineIndex: 0,
    }))?.kind).toBe('ice');
  });

  it('rejeita sinalização LAN fora da sala/identidade ou acima dos limites', () => {
    const base = {
      type: 'lan-signal', version: 1, roomId: 'sala-a', sessionId: 'sessao-1',
      fromParticipantId: 'local', toParticipantId: 'remoto', kind: 'answer', sdp: 'v=0',
    } as const;
    expect(parseLanSignalMessage(JSON.stringify({ ...base, fromParticipantId: 'local', toParticipantId: 'local' }))).toBeNull();
    expect(parseLanSignalMessage(JSON.stringify({ ...base, sdp: 'x'.repeat(LAN_SIGNAL_LIMITS.maxDescriptionBytes + 1) }))).toBeNull();
    expect(parseLanSignalMessage(JSON.stringify({ ...base, kind: 'ice', sdp: undefined, candidate: '' }))).toBeNull();
  });
});
