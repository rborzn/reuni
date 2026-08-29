import net from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { FileTransferReceiver } from '../electron/network/fileTransferReceiver';
import { LanFileTransferTransport } from '../electron/network/fileTransferTransport';
import type { TransferChunk, TransferManifest } from '../src/storage/sharedTransfer';

const transports: LanFileTransferTransport[] = [];

afterEach(async () => {
  await Promise.all(transports.splice(0).map((transport) => transport.stop()));
});

describe('receptor de transferência (M3)', () => {
  it('liga manifesto ao assembler, mantém idempotência e conclui com payload', () => {
    const progress: number[] = [];
    const completed: Uint8Array[] = [];
    const receiver = new FileTransferReceiver('receiver', 'sala-local', {
      onProgress: (_jobId, fraction) => progress.push(fraction),
      onCompleted: (transfer) => completed.push(transfer.payload),
    });
    const manifest = createManifest();
    expect(receiver.accept(manifestFrame(manifest))).toMatchObject({ status: 'receiving', progress: 0 });
    expect(receiver.accept(chunkFrame(manifest, 1, [3, 4]))).toMatchObject({ status: 'receiving', progress: 1 / 3 });
    expect(receiver.accept(chunkFrame(manifest, 0, [1, 2]))).toMatchObject({ status: 'receiving', progress: 2 / 3 });
    expect(receiver.accept(chunkFrame(manifest, 0, [1, 2]))).toMatchObject({ status: 'receiving', progress: 2 / 3 });
    expect(receiver.accept(chunkFrame(manifest, 2, [5, 6]))).toMatchObject({ status: 'completed', progress: 1 });
    expect(receiver.accept(chunkFrame(manifest, 2, [5, 6]))).toMatchObject({ status: 'completed', progress: 1 });
    expect([...completed[0]!]).toEqual([1, 2, 3, 4, 5, 6]);
    expect(completed).toHaveLength(1);
    expect(progress).toEqual([0, 1 / 3, 2 / 3, 1]);
  });

  it('recebe frames pelo transporte TCP e trata cancelamento sem aceitar conflitos', async () => {
    const completed: Uint8Array[] = [];
    const cancelled: string[] = [];
    const receiver = new FileTransferReceiver('receiver', 'sala-local', {
      onCompleted: (transfer) => completed.push(transfer.payload),
      onCancelled: (jobId) => cancelled.push(jobId),
    });
    const receiverTransport = new LanFileTransferTransport('receiver', 'sala-local', {
      bindAddress: '127.0.0.1', port: await freeTcpPort(), onFrame: (frame) => { receiver.accept(frame); },
    });
    const sender = new LanFileTransferTransport('sender', 'sala-local', {
      bindAddress: '127.0.0.1', port: 0, onFrame: () => undefined,
    });
    transports.push(receiverTransport, sender);
    await receiverTransport.start();
    await sender.start();
    const manifest = createManifest();
    const chunks = [chunk(manifest, 0, [1, 2]), chunk(manifest, 1, [3, 4]), chunk(manifest, 2, [5, 6])];
    await sender.sendTransfer('receiver', manifest, chunks, '127.0.0.1', receiverTransport.listeningPort!);
    await waitFor(() => completed.length === 1);
    expect([...completed[0]!]).toEqual([1, 2, 3, 4, 5, 6]);

    const conflicting = { ...manifest, size: 4, totalChunks: 2 };
    const conflictResult = receiver.accept(manifestFrame(conflicting));
    expect(conflictResult).toEqual({ ok: false, reason: 'manifesto-conflitante' });
    expect(receiver.accept({
      type: 'transfer-cancel', version: 1, roomId: 'sala-local', fromParticipantId: 'sender',
      toParticipantId: 'receiver', jobId: manifest.jobId,
    })).toEqual({ ok: true, jobId: manifest.jobId, status: 'cancelled', progress: 0 });
    expect(cancelled).toEqual([manifest.jobId]);
  });

  it('exige manifesto antes de aceitar bloco', () => {
    const manifest = createManifest();
    expect(new FileTransferReceiver('receiver', 'sala-local').accept(chunkFrame(manifest, 0, [1, 2]))).toEqual({
      ok: false, reason: 'manifesto-ausente',
    });
  });
});

function createManifest(): TransferManifest {
  return { jobId: 'job-1', relativePath: 'docs/a.txt', name: 'a.txt', size: 6, chunkSize: 2, totalChunks: 3 };
}

function manifestFrame(manifest: TransferManifest) {
  return {
    type: 'transfer-manifest' as const, version: 1 as const, roomId: 'sala-local',
    fromParticipantId: 'sender', toParticipantId: 'receiver', manifest,
  };
}

function chunk(manifest: TransferManifest, index: number, values: number[]): TransferChunk {
  return { jobId: manifest.jobId, index, totalChunks: manifest.totalChunks, byteOffset: index * manifest.chunkSize, byteLength: values.length, payload: new Uint8Array(values) };
}

function chunkFrame(manifest: TransferManifest, index: number, values: number[]) {
  return {
    type: 'transfer-chunk' as const, version: 1 as const, roomId: 'sala-local',
    fromParticipantId: 'sender', toParticipantId: 'receiver', jobId: manifest.jobId,
    index, totalChunks: manifest.totalChunks, byteOffset: index * manifest.chunkSize,
    byteLength: values.length, payload: Buffer.from(values).toString('base64'),
  };
}

async function freeTcpPort(): Promise<number> {
  const server = net.createServer();
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const port = (server.address() as net.AddressInfo).port;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}

async function waitFor(predicate: () => boolean): Promise<void> {
  const deadline = Date.now() + 1_000;
  while (!predicate() && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 10));
  expect(predicate()).toBe(true);
}
