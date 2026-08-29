import fs from 'node:fs/promises';
import path from 'node:path';
import type { CompletedTransfer } from './fileTransferReceiver';
import { createTransferJob, tempFilePath, validateTransferInput, type TransferJob } from '../../src/storage/sharedTransfer';

export interface PersistedTransfer {
  path: string;
  bytes: number;
}

export async function persistCompletedTransfer(
  transfer: CompletedTransfer,
  tempRoot: string,
): Promise<PersistedTransfer> {
  if (typeof tempRoot !== 'string' || !path.isAbsolute(tempRoot)) throw new Error('A raiz temporária deve ser absoluta.');
  const valid = validateTransferInput({ relativePath: transfer.manifest.relativePath, size: transfer.manifest.size });
  if (!valid.ok || transfer.manifest.name !== transfer.manifest.relativePath.split('/').pop()) {
    throw new Error('Manifesto de transferência inválido.');
  }
  if (transfer.payload.byteLength !== transfer.manifest.size) throw new Error('Payload não corresponde ao manifesto.');

  const jobResult = createTransferJob({ relativePath: transfer.manifest.relativePath, size: transfer.manifest.size }, () => transfer.jobId);
  if (!jobResult.ok) throw new Error('Job de transferência inválido.');
  const destination = path.resolve(tempFilePath(jobResult.value, tempRoot));
  const root = path.resolve(tempRoot);
  if (!isPathWithinRoot(destination, root)) throw new Error('Destino fora da raiz temporária.');
  await fs.mkdir(root, { recursive: true });

  const existing = await statFile(destination);
  if (existing !== null) {
    if (existing === transfer.manifest.size) return { path: destination, bytes: existing };
    throw new Error('Já existe um temporário incompatível.');
  }

  const partial = `${destination}.part`;
  if (!isPathWithinRoot(partial, root)) throw new Error('Temporário parcial fora da raiz.');
  let partialCreated = false;
  try {
    await fs.writeFile(partial, Buffer.from(transfer.payload), { flag: 'wx' });
    partialCreated = true;
    await fs.rename(partial, destination);
    const written = await statFile(destination);
    if (written !== transfer.manifest.size) throw new Error('Tamanho persistido não corresponde ao manifesto.');
    return { path: destination, bytes: written };
  } finally {
    if (partialCreated) await fs.rm(partial, { force: true }).catch(() => undefined);
  }
}

function isPathWithinRoot(candidate: string, root: string): boolean {
  const relative = path.relative(root, candidate);
  return relative === '' || (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
}

async function statFile(filePath: string): Promise<number | null> {
  const stats = await fs.stat(filePath).catch(() => null);
  return stats?.isFile() ? stats.size : stats ? -1 : null;
}
