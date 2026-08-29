import net from 'node:net';

export interface PingMessage {
  type: 'ping';
  id: string;
  timestamp: number;
}

export interface PongMessage {
  type: 'pong';
  id: string;
  timestamp: number;
}

export type DiagnosticMessage = PingMessage | PongMessage;

export const LAN_SIGNAL_LIMITS = {
  maxDescriptionBytes: 256 * 1024,
  maxCandidateBytes: 8 * 1024,
} as const;

export type LanSignalMessage =
  | {
      type: 'lan-signal';
      version: 1;
      roomId: string;
      sessionId: string;
      fromParticipantId: string;
      toParticipantId: string;
      kind: 'offer' | 'answer';
      sdp: string;
    }
  | {
      type: 'lan-signal';
      version: 1;
      roomId: string;
      sessionId: string;
      fromParticipantId: string;
      toParticipantId: string;
      kind: 'ice';
      candidate: string;
      sdpMid?: string;
      sdpMLineIndex?: number;
    };

export interface PresenceMessage {
  type: 'presence';
  version: 1;
  status: 'online' | 'offline';
  roomId: string;
  participantId: string;
  displayName: string;
  timestamp: number;
  ttlMs: number;
  signalPort?: number;
  fileTransferPort?: number;
}

export function normalizeIpAddress(input: string): string {
  const trimmed = input.trim();
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) return trimmed.slice(1, -1);
  return trimmed;
}

export function addressFamily(address: string): 4 | 6 {
  const normalized = normalizeIpAddress(address);
  const family = net.isIP(normalized);
  if (family === 0) throw new Error('Informe um endereço IPv4 ou IPv6 válido, sem nome de domínio.');
  return family as 4 | 6;
}

export function validatePort(port: number, allowEphemeral = false): void {
  const minimum = allowEphemeral ? 0 : 1;
  if (!Number.isInteger(port) || port < minimum || port > 65_535) {
    throw new Error('A porta deve ser um número inteiro entre 1 e 65535.');
  }
}

export function parseDiagnosticMessage(data: Buffer | string): DiagnosticMessage | null {
  try {
    const value: unknown = JSON.parse(data.toString());
    if (!value || typeof value !== 'object') return null;
    const candidate = value as Partial<DiagnosticMessage>;
    if (
      (candidate.type === 'ping' || candidate.type === 'pong') &&
      typeof candidate.id === 'string' &&
      candidate.id.length > 0 &&
      typeof candidate.timestamp === 'number' &&
      Number.isFinite(candidate.timestamp)
    ) {
      return candidate as DiagnosticMessage;
    }
    return null;
  } catch {
    return null;
  }
}

export function serializeMessage(message: DiagnosticMessage): Buffer {
  return Buffer.from(JSON.stringify(message), 'utf8');
}

export function parseLanSignalMessage(data: Buffer | string): LanSignalMessage | null {
  try {
    const value: unknown = JSON.parse(data.toString());
    if (!value || typeof value !== 'object') return null;
    const candidate = value as Partial<LanSignalMessage>;
    if (
      candidate.type !== 'lan-signal' ||
      candidate.version !== 1 ||
      !isBoundedText(candidate.roomId, 1, 80) ||
      !isBoundedText(candidate.sessionId, 1, 120) ||
      !isBoundedText(candidate.fromParticipantId, 1, 80) ||
      !isBoundedText(candidate.toParticipantId, 1, 80) ||
      candidate.fromParticipantId === candidate.toParticipantId
    ) return null;
    if (candidate.kind === 'offer' || candidate.kind === 'answer') {
      if (!isBoundedText(candidate.sdp, 1, LAN_SIGNAL_LIMITS.maxDescriptionBytes)) return null;
      return candidate as LanSignalMessage;
    }
    if (
      candidate.kind === 'ice' &&
      isBoundedText(candidate.candidate, 1, LAN_SIGNAL_LIMITS.maxCandidateBytes) &&
      (candidate.sdpMid === undefined || isBoundedText(candidate.sdpMid, 1, 80)) &&
      (candidate.sdpMLineIndex === undefined || (Number.isInteger(candidate.sdpMLineIndex) && candidate.sdpMLineIndex >= 0 && candidate.sdpMLineIndex <= 255))
    ) return candidate as LanSignalMessage;
    return null;
  } catch {
    return null;
  }
}

export function serializeLanSignalMessage(message: LanSignalMessage): Buffer {
  return Buffer.from(JSON.stringify(message), 'utf8');
}

export function parsePresenceMessage(data: Buffer | string): PresenceMessage | null {
  try {
    const value: unknown = JSON.parse(data.toString());
    if (!value || typeof value !== 'object') return null;
    const candidate = value as Partial<PresenceMessage>;
    if (
      candidate.type === 'presence' &&
      candidate.version === 1 &&
      (candidate.status === 'online' || candidate.status === 'offline') &&
      isBoundedText(candidate.roomId, 1, 80) &&
      isBoundedText(candidate.participantId, 1, 80) &&
      isBoundedText(candidate.displayName, 1, 64) &&
      typeof candidate.timestamp === 'number' && Number.isFinite(candidate.timestamp) &&
      typeof candidate.ttlMs === 'number' && Number.isInteger(candidate.ttlMs) && candidate.ttlMs >= 3_000 && candidate.ttlMs <= 30_000
      && (candidate.signalPort === undefined || (Number.isInteger(candidate.signalPort) && candidate.signalPort >= 1 && candidate.signalPort <= 65_535))
      && (candidate.fileTransferPort === undefined || (Number.isInteger(candidate.fileTransferPort) && candidate.fileTransferPort >= 1 && candidate.fileTransferPort <= 65_535))
    ) {
      return candidate as PresenceMessage;
    }
    return null;
  } catch {
    return null;
  }
}

export function serializePresenceMessage(message: PresenceMessage): Buffer {
  return Buffer.from(JSON.stringify(message), 'utf8');
}

function isBoundedText(value: unknown, minimum: number, maximum: number): value is string {
  return typeof value === 'string' && value.trim().length >= minimum && value.length <= maximum;
}
