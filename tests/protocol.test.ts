import { describe, expect, it } from 'vitest';
import { addressFamily, normalizeIpAddress, parseDiagnosticMessage, parsePresenceMessage } from '../electron/network/protocol';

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
  });
});
