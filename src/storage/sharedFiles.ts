import type { RawFileEntry } from '../types/network';

export interface SharedEntry {
  relativePath: string;
  name: string;
  size: number;
  isDirectory: boolean;
  depth: number;
}

export type EntryRejectionReason =
  | 'absolute'
  | 'traversal'
  | 'malformed-name'
  | 'symlink'
  | 'depth-exceeded'
  | 'too-many-entries'
  | 'too-large'
  | 'total-too-large';

export interface EntryRejection {
  relativePath: string;
  reason: EntryRejectionReason;
}

export interface ScanOptions {
  maxEntries: number;
  maxTotalBytes: number;
  maxFileBytes: number;
  maxDepth: number;
}

export const SHARED_LIMITS: ScanOptions = {
  maxEntries: 500,
  maxTotalBytes: 50 * 1024 * 1024,
  maxFileBytes: 10 * 1024 * 1024,
  maxDepth: 4,
} as const;

export interface ScanResult {
  entries: SharedEntry[];
  rejections: EntryRejection[];
  truncated: boolean;
}

export function isSafeName(name: string): boolean {
  if (!name) return false;
  if (name === '.' || name === '..') return false;
  if (name.includes('/') || name.includes('\\')) return false;
  for (let index = 0; index < name.length; index += 1) {
    const code = name.charCodeAt(index);
    if (code < 0x20 || code === 0x7f) return false;
  }
  return true;
}

export function isWithinRoot(relativePath: string): boolean {
  if (!relativePath) return false;
  if (relativePath.startsWith('/')) return false;
  if (relativePath.includes('\\')) return false;
  if (relativePath.includes('..')) return false;
  if (relativePath.startsWith('./')) return false;
  return true;
}

export function scanSharedEntries(raw: readonly RawFileEntry[], options: ScanOptions = SHARED_LIMITS): ScanResult {
  const entries: SharedEntry[] = [];
  const rejections: EntryRejection[] = [];
  let total = 0;
  let truncated = false;

  for (const item of raw) {
    if (truncated) break;

    if (!isWithinRoot(item.relativePath)) {
      rejections.push({ relativePath: item.relativePath, reason: item.relativePath.startsWith('/') || item.relativePath.includes('\\') ? 'absolute' : 'traversal' });
      continue;
    }
    if (!isSafeName(item.name)) {
      rejections.push({ relativePath: item.relativePath, reason: 'malformed-name' });
      continue;
    }
    if (item.isSymbolicLink) {
      rejections.push({ relativePath: item.relativePath, reason: 'symlink' });
      continue;
    }
    const depth = item.relativePath.split('/').filter(Boolean).length;
    if (depth > options.maxDepth) {
      rejections.push({ relativePath: item.relativePath, reason: 'depth-exceeded' });
      continue;
    }
    if (!item.isDirectory && item.size > options.maxFileBytes) {
      rejections.push({ relativePath: item.relativePath, reason: 'too-large' });
      continue;
    }
    if (!item.isDirectory) total += item.size;
    if (entries.length >= options.maxEntries || total > options.maxTotalBytes) {
      rejections.push({
        relativePath: item.relativePath,
        reason: total > options.maxTotalBytes ? 'total-too-large' : 'too-many-entries',
      });
      truncated = true;
      continue;
    }
    entries.push({ relativePath: item.relativePath, name: item.name, size: item.size, isDirectory: item.isDirectory, depth });
  }

  return { entries, rejections, truncated };
}
