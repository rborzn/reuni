import { randomUUID } from 'node:crypto';
import type { LogEntry } from '../../src/types/network';

type NewLogEntry = Omit<LogEntry, 'id' | 'timestamp'>;

export class LabLogger {
  private readonly entries: LogEntry[] = [];

  constructor(private readonly onEntry?: (entry: LogEntry) => void) {}

  add(entry: NewLogEntry): LogEntry {
    const complete: LogEntry = {
      id: randomUUID(),
      timestamp: new Date().toISOString(),
      ...entry,
    };
    this.entries.push(complete);
    this.onEntry?.(complete);
    return complete;
  }

  list(): LogEntry[] {
    return [...this.entries];
  }

  clear(): void {
    this.entries.length = 0;
  }

  toText(): string {
    return this.entries.map(formatLogEntry).join('\n');
  }
}

export function formatLogEntry(entry: LogEntry): string {
  const details = [
    entry.protocol?.toUpperCase(),
    entry.interfaceName ? `interface=${entry.interfaceName}` : undefined,
    entry.localAddress ? `local=${entry.localAddress}` : undefined,
    entry.remoteAddress ? `remoto=${entry.remoteAddress}` : undefined,
    entry.port !== undefined ? `porta=${entry.port}` : undefined,
    entry.sizeBytes !== undefined ? `bytes=${entry.sizeBytes}` : undefined,
  ].filter(Boolean);
  return `${entry.timestamp} [${entry.level.toUpperCase()}] ${entry.result}${details.length ? ` | ${details.join(' | ')}` : ''}`;
}
