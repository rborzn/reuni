import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { FileTransferSession } from '../electron/network/fileTransferSession';
import { createTransferChunk, createTransferManifest, createTransferJob, type TransferManifest } from '../src/storage/sharedTransfer';
import type { FileTransferFrame } from '../electron/network/fileTransferTransport';

function manifest(): TransferManifest {
  const job = createTransferJob({ relativePath: 'docs/nota.txt', size: 4 }, () => 'job-session');
  if (!job.ok) throw new Error(job.reason);
  const result = createTransferManifest(job.value, 4);
  if (!result.ok) throw new Error(result.reason);
  return result.value;
}

describe('FileTransferSession', () => {
  it('persiste uma transferência concluída sem aceitar caminho da UI', async () => {
    const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'reuni-session-'));
    try {
      const session = new FileTransferSession('receiver', 'sala-local', tempRoot);
      const transferManifest = manifest();
      const chunk = createTransferChunk(transferManifest, 0, new Uint8Array([1, 2, 3, 4]));
      if (!chunk.ok) throw new Error(chunk.reason);
      const base = { version: 1 as const, roomId: 'sala-local', fromParticipantId: 'sender', toParticipantId: 'receiver' };
      expect(session.accept({ ...base, type: 'transfer-manifest', manifest: transferManifest })).toMatchObject({ ok: true, status: 'receiving' });
      const completed = session.accept({
        ...base,
        type: 'transfer-chunk',
        jobId: chunk.value.jobId,
        index: chunk.value.index,
        totalChunks: chunk.value.totalChunks,
        byteOffset: chunk.value.byteOffset,
        byteLength: chunk.value.byteLength,
        payload: Buffer.from(chunk.value.payload).toString('base64'),
      } satisfies FileTransferFrame);
      expect(completed).toMatchObject({ ok: true, status: 'completed', progress: 1 });
      const saved = await session.waitForPersistence('job-session');
      expect(saved?.bytes).toBe(4);
      expect(saved?.path.startsWith(path.resolve(tempRoot))).toBe(true);
      await expect(fs.readFile(saved!.path)).resolves.toEqual(Buffer.from([1, 2, 3, 4]));
      await fs.writeFile(`${saved!.path}.part`, Buffer.from('fragmento'));
      expect(await session.consume('job-session')).toBe(true);
      await expect(fs.stat(saved!.path)).rejects.toMatchObject({ code: 'ENOENT' });
      await expect(fs.stat(`${saved!.path}.part`)).rejects.toMatchObject({ code: 'ENOENT' });
      expect(await session.consume('job-session')).toBe(false);
    } finally {
      await fs.rm(tempRoot, { recursive: true, force: true });
    }
  });

  it('rejeita raiz temporária relativa antes de criar receptor', () => {
    expect(() => new FileTransferSession('receiver', 'sala-local', 'temp')).toThrow('absoluta');
  });

  it('inicia e encerra o listener TCP controlado', async () => {
    const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'reuni-session-'));
    const session = new FileTransferSession('receiver', 'sala-local', tempRoot);
    try {
      const port = await session.startTransport({ bindAddress: '127.0.0.1' });
      expect(port).toBeGreaterThan(0);
      expect(session.listeningPort).toBe(port);
    } finally {
      await session.stopTransport();
      await fs.rm(tempRoot, { recursive: true, force: true });
    }
    expect(session.listeningPort).toBeUndefined();
  });

  it('envia um arquivo listado para o endpoint anunciado pelo destinatário', async () => {
    const sourceRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'reuni-source-'));
    const receiverRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'reuni-receiver-'));
    const sender = new FileTransferSession('sender', 'sala-local', sourceRoot);
    const receiver = new FileTransferSession('receiver', 'sala-local', receiverRoot);
    try {
      await fs.mkdir(path.join(sourceRoot, 'docs'));
      await fs.writeFile(path.join(sourceRoot, 'docs', 'nota.txt'), Buffer.from('olá'));
      const receiverPort = await receiver.startTransport({ bindAddress: '127.0.0.1' });
      await sender.startTransport({ bindAddress: '127.0.0.1' });
      const started = await sender.startSendFile(sourceRoot, 'docs/nota.txt', {
        participantId: 'receiver', address: '127.0.0.1', port: receiverPort,
      });
      expect(started.status).toBe('sending');
      const sent = await sender.waitForSend(started.jobId);
      expect(sent?.status).toBe('completed');
      const saved = await receiver.waitForPersistence(started.jobId);
      expect(saved?.bytes).toBe(4);
      await expect(fs.readFile(saved!.path)).resolves.toEqual(Buffer.from('olá'));
      expect(await sender.consume(started.jobId)).toBe(false);
      await expect(fs.readFile(path.join(sourceRoot, 'docs', 'nota.txt'))).resolves.toEqual(Buffer.from('olá'));
      expect(await receiver.consume(started.jobId)).toBe(true);
      await expect(fs.stat(saved!.path)).rejects.toMatchObject({ code: 'ENOENT' });
    } finally {
      await sender.stopTransport();
      await receiver.stopTransport();
      await fs.rm(sourceRoot, { recursive: true, force: true });
      await fs.rm(receiverRoot, { recursive: true, force: true });
    }
  });
});
