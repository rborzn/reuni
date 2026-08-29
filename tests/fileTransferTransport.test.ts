import net from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { LanFileTransferTransport, parseFileTransferFrame, type FileTransferFrame } from '../electron/network/fileTransferTransport';
import type { TransferChunk, TransferManifest } from '../src/storage/sharedTransfer';

const transports: LanFileTransferTransport[] = [];

afterEach(async () => {
  await Promise.all(transports.splice(0).map((transport) => transport.stop()));
});

describe('transporte TCP de arquivos (M3)', () => {
  it('serializa e rejeita frames fora dos limites', () => {
    const frame: FileTransferFrame = {
      type: 'transfer-cancel', version: 1, roomId: 'sala-local', fromParticipantId: 'A',
      toParticipantId: 'B', jobId: 'job-1', reason: 'cancelado pelo usuário',
    };
    const encoded = JSON.stringify(frame);
    expect(parseFileTransferFrame(encoded)).toEqual(frame);
    expect(parseFileTransferFrame(JSON.stringify({ ...frame, fromParticipantId: 'A', toParticipantId: 'A' }))).toBeNull();
    expect(parseFileTransferFrame('x'.repeat(128 * 1024 + 1))).toBeNull();
  });

  it('envia manifesto e blocos em uma conexão e preserva progresso', async () => {
    const received: FileTransferFrame[] = [];
    const receiver = new LanFileTransferTransport('receiver', 'sala-local', {
      bindAddress: '127.0.0.1', port: await freeTcpPort(), onFrame: (frame) => received.push(frame),
    });
    const sender = new LanFileTransferTransport('sender', 'sala-local', {
      bindAddress: '127.0.0.1', port: 0, onFrame: () => undefined,
    });
    transports.push(receiver, sender);
    await receiver.start();
    await sender.start();

    const manifest: TransferManifest = {
      jobId: 'job-1', relativePath: 'docs/a.txt', name: 'a.txt', size: 3, chunkSize: 3, totalChunks: 1,
    };
    const chunk: TransferChunk = {
      jobId: 'job-1', index: 0, totalChunks: 1, byteOffset: 0, byteLength: 3, payload: new Uint8Array([1, 2, 3]),
    };
    const progress: number[] = [];
    await sender.sendTransfer('receiver', manifest, [chunk], '127.0.0.1', receiver.listeningPort!, {
      onProgress: (fraction) => progress.push(fraction),
    });
    await waitFor(() => received.length === 2);
    expect(received[0]).toMatchObject({ type: 'transfer-manifest', toParticipantId: 'receiver', manifest });
    expect(received[1]).toMatchObject({ type: 'transfer-chunk', jobId: 'job-1', byteLength: 3, payload: 'AQID' });
    expect(progress).toEqual([0.5, 1]);
  });

  it('filtra sala e destinatário incompatíveis sem entregar o frame à aplicação', async () => {
    const received: FileTransferFrame[] = [];
    const errors: Error[] = [];
    const receiver = new LanFileTransferTransport('receiver', 'sala-local', {
      bindAddress: '127.0.0.1', port: await freeTcpPort(), onFrame: (frame) => received.push(frame),
      onError: (error) => errors.push(error),
    });
    const sender = new LanFileTransferTransport('sender', 'outra-sala', { port: 0, onFrame: () => undefined });
    transports.push(receiver, sender);
    await receiver.start();
    await sender.start();
    await expect(sender.send({
      type: 'transfer-cancel', version: 1, roomId: 'outra-sala', fromParticipantId: 'sender',
      toParticipantId: 'receiver', jobId: 'job-1',
    }, '127.0.0.1', receiver.listeningPort!)).resolves.toBeUndefined();
    await waitFor(() => errors.length > 0);
    expect(received).toEqual([]);
  });
});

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
