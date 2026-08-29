import { describe, expect, it } from 'vitest';
import type { RawFileEntry } from '../src/types/network';
import {
  isSafeName,
  isWithinRoot,
  scanSharedEntries,
  SHARED_LIMITS,
} from '../src/storage/sharedFiles';

function entry(relativePath: string, overrides: Partial<RawFileEntry> = {}): RawFileEntry {
  const name = overrides.name ?? relativePath.split('/').pop() ?? relativePath;
  return { relativePath, name, size: 0, isDirectory: false, isSymbolicLink: false, ...overrides };
}

describe('nomes e isolamento de raiz (M3)', () => {
  it('rejeita nomes vazios, ponto, separadores e controles', () => {
    expect(isSafeName('')).toBe(false);
    expect(isSafeName('.')).toBe(false);
    expect(isSafeName('..')).toBe(false);
    expect(isSafeName('a/b')).toBe(false);
    expect(isSafeName('a\\b')).toBe(false);
    expect(isSafeName('ok.txt')).toBe(true);
  });

  it('bloqueia path traversal e caminhos absolutos/fora da raiz', () => {
    expect(isWithinRoot('../etc/passwd')).toBe(false);
    expect(isWithinRoot('/etc/passwd')).toBe(false);
    expect(isWithinRoot('a/../../b')).toBe(false);
    expect(isWithinRoot('a\\b')).toBe(false);
    expect(isWithinRoot('./ok')).toBe(false);
    expect(isWithinRoot('docs/rel.txt')).toBe(true);
    expect(isWithinRoot('raiz')).toBe(true);
  });

  it('rejeita entradas com relativePath fora da raiz na varredura', () => {
    const result = scanSharedEntries([entry('../secret.txt'), entry('planilha.csv')]);
    expect(result.entries.map((e) => e.relativePath)).toEqual(['planilha.csv']);
    expect(result.rejections.some((r) => r.reason === 'traversal')).toBe(true);
  });
});

describe('limites e políticas de arquivos (M3)', () => {
  it('respeta profundidade máxima', () => {
    const result = scanSharedEntries([entry('a/b/c/d/e.txt', { isDirectory: false })]);
    expect(result.entries).toHaveLength(0);
    expect(result.rejections[0].reason).toBe('depth-exceeded');
  });

  it('rejeita arquivos acima do tamanho individual', () => {
    const result = scanSharedEntries([entry('grande.bin', { size: SHARED_LIMITS.maxFileBytes + 1 })]);
    expect(result.entries).toHaveLength(0);
    expect(result.rejections[0].reason).toBe('too-large');
  });

  it('trunca por quantidade e por tamanho total', () => {
    const many = Array.from({ length: SHARED_LIMITS.maxEntries + 5 }, (_, index) => entry(`f${index}.txt`, { size: 1 }));
    const byCount = scanSharedEntries(many);
    expect(byCount.entries.length).toBe(SHARED_LIMITS.maxEntries);
    expect(byCount.truncated).toBe(true);

    const big = Array.from({ length: 6 }, (_, index) => entry(`g${index}.bin`, { size: 9 * 1024 * 1024 }));
    const byTotal = scanSharedEntries(big);
    expect(byTotal.entries.length).toBeLessThan(6);
    expect(byTotal.rejections.some((r) => r.reason === 'total-too-large')).toBe(true);
  });

  it('não segue links simbólicos', () => {
    const result = scanSharedEntries([entry('link', { isSymbolicLink: true, isDirectory: true })]);
    expect(result.entries).toHaveLength(0);
    expect(result.rejections[0].reason).toBe('symlink');
  });

  it('rejeita nomes malformados e preserva entradas válidas', () => {
    const result = scanSharedEntries([entry('ok.txt'), entry('bad/name.txt', { name: 'bad/name.txt' })]);
    expect(result.entries.map((e) => e.relativePath)).toEqual(['ok.txt']);
    expect(result.rejections[0].reason).toBe('malformed-name');
  });
});
