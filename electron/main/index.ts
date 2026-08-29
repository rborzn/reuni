import { app, BrowserWindow, clipboard, dialog, ipcMain } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { HostOptions, NetworkEvent, PresenceOptions, TestOptions, TestReport, WanStartOptions } from '../../src/types/network';
import { WanHostController } from '../connectivity/wan-host';
import { ClientTestManager } from '../network/client';
import { HostManager } from '../network/host';
import { listNetworkAddresses } from '../network/interfaces';
import { LabLogger } from '../network/logger';
import { FileTransferSession } from '../network/fileTransferSession';
import { PresenceManager } from '../network/presence';

let mainWindow: BrowserWindow | null = null;

function emit(event: NetworkEvent): void {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('network:event', event);
}

const logger = new LabLogger((entry) => emit({ type: 'log', payload: entry }));
let wanHost: WanHostController;
const host = new HostManager(
  logger,
  (state) => emit({ type: 'host-state', payload: state }),
  (activity) => wanHost?.observePongSent(activity),
);
wanHost = new WanHostController(host, logger, (state) => emit({ type: 'wan-state', payload: state }));
const tests = new ClientTestManager(
  logger,
  (stats) => emit({ type: 'test-progress', payload: stats }),
  (report) => emit({ type: 'test-complete', payload: report }),
);
const presence = new PresenceManager(logger, (state) => emit({ type: 'presence-state', payload: state }));
let fileTransferSession: FileTransferSession | null = null;
let selectedSharedRoot: string | null = null;
let listedSharedPaths = new Set<string>();

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1240,
    height: 860,
    minWidth: 980,
    minHeight: 680,
    backgroundColor: '#07111f',
    title: 'P2P Connectivity Lab',
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) void mainWindow.loadURL(devUrl);
  else void mainWindow.loadFile(path.join(__dirname, '../../../dist/index.html'));

  mainWindow.on('closed', () => { mainWindow = null; });
}

function registerIpc(): void {
  ipcMain.handle('network:list-interfaces', () => listNetworkAddresses());
  ipcMain.handle('presence:start', async (_event, options: PresenceOptions) => {
    const state = await presence.start(options.roomId, options.displayName, options.signalPort);
    if (state.localParticipantId && state.roomId) {
      const session = new FileTransferSession(
        state.localParticipantId,
        state.roomId,
        path.join(app.getPath('temp'), 'reuni-file-transfers'),
        { onProgress: (snapshot) => emit({ type: 'file-transfer', payload: snapshot }) },
      );
      fileTransferSession = session;
      try {
        const fileTransferPort = await session.startTransport({
          onError: (error) => logger.add({ level: 'error', result: `Transferência de arquivos: ${error.message}` }),
        });
        presence.setFileTransferPort(fileTransferPort);
      } catch (reason) {
        await session.stopTransport();
        fileTransferSession = null;
        await presence.stop();
        throw reason;
      }
    }
    return state;
  });
  ipcMain.handle('presence:stop', async () => {
    const session = fileTransferSession;
    fileTransferSession = null;
    await session?.stopTransport();
    const state = await presence.stop();
    return state;
  });
  ipcMain.handle('presence:get-state', () => presence.getState());
  ipcMain.handle('host:start', (_event, options: HostOptions) => host.start(options));
  ipcMain.handle('host:stop', async () => {
    if (wanHost.getState().mappingCreated || wanHost.getState().hostListening) await wanHost.stop();
    else await host.stop();
    return host.getState();
  });
  ipcMain.handle('host:get-state', () => host.getState());
  ipcMain.handle('test:start', (_event, options: TestOptions) => tests.start(options));
  ipcMain.handle('test:stop', (_event, testId: string) => tests.stop(testId));
  ipcMain.handle('wan:list-interfaces', () => wanHost.listInterfaces());
  ipcMain.handle('wan:diagnose', (_event, localIPv4: string) => wanHost.diagnose(localIPv4));
  ipcMain.handle('wan:start', (_event, options: WanStartOptions) => wanHost.start(options));
  ipcMain.handle('wan:stop', () => wanHost.stop());
  ipcMain.handle('wan:get-state', () => wanHost.getState());
  ipcMain.handle('logs:list', () => logger.list());
  ipcMain.handle('logs:clear', () => logger.clear());
  ipcMain.handle('logs:copy', () => clipboard.writeText(logger.toText()));
  ipcMain.handle('clipboard:copy', (_event, text: string) => {
    if (typeof text !== 'string' || text.length > 8_192) throw new Error('Texto inválido para cópia.');
    clipboard.writeText(text);
  });
  ipcMain.handle('logs:save', async () => {
    const result = await dialog.showSaveDialog(mainWindow!, {
      title: 'Salvar log do experimento',
      defaultPath: `p2p-lab-log-${fileTimestamp()}.txt`,
      filters: [{ name: 'Texto', extensions: ['txt'] }],
    });
    if (result.canceled || !result.filePath) return { canceled: true };
    await fs.writeFile(result.filePath, logger.toText(), 'utf8');
    return { canceled: false, paths: [result.filePath] };
  });
  ipcMain.handle('report:export', async (_event, report: TestReport) => {
    const result = await dialog.showSaveDialog(mainWindow!, {
      title: 'Exportar resultado local',
      defaultPath: `p2p-lab-result-${fileTimestamp()}.json`,
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (result.canceled || !result.filePath) return { canceled: true };
    const jsonPath = result.filePath.endsWith('.json') ? result.filePath : `${result.filePath}.json`;
    const txtPath = jsonPath.replace(/\.json$/i, '.txt');
    await fs.writeFile(jsonPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
    await fs.writeFile(txtPath, formatReport(report), 'utf8');
    return { canceled: false, paths: [jsonPath, txtPath] };
  });
  ipcMain.handle('wan:export', async () => {
    const report = wanHost.createReport();
    const result = await dialog.showSaveDialog(mainWindow!, {
      title: 'Exportar EXP-003 localmente',
      defaultPath: `p2p-lab-exp-003-${fileTimestamp()}.json`,
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (result.canceled || !result.filePath) return { canceled: true };
    const jsonPath = result.filePath.endsWith('.json') ? result.filePath : `${result.filePath}.json`;
    const txtPath = jsonPath.replace(/\.json$/i, '.txt');
    await fs.writeFile(jsonPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
    await fs.writeFile(txtPath, formatWanReport(report), 'utf8');
    return { canceled: false, paths: [jsonPath, txtPath] };
  });
  ipcMain.handle('shared:select-directory', async () => {
    const result = await dialog.showOpenDialog(mainWindow!, {
      title: 'Selecionar diretório compartilhado',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    const selected = result.filePaths[0];
    if (typeof selected !== 'string' || !selected) return null;
    const stats = await fs.stat(selected).catch(() => null);
    if (!stats || !stats.isDirectory()) throw new Error('O caminho selecionado não é um diretório válido.');
    selectedSharedRoot = selected;
    listedSharedPaths = new Set<string>();
    return selected;
  });
  ipcMain.handle('shared:list-directory', (_event, rootPath: string) => {
    if (!selectedSharedRoot || rootPath !== selectedSharedRoot) throw new Error('Selecione novamente o diretório compartilhado nesta sessão.');
    return listSharedDirectory(rootPath);
  });
  ipcMain.handle('shared:list-transfers', () => fileTransferSession?.list() ?? []);
  ipcMain.handle('shared:forget-transfer', (_event, jobId: string) => {
    if (typeof jobId !== 'string' || !/^[A-Za-z0-9._-]{1,120}$/.test(jobId)) throw new Error('Job de transferência inválido.');
    return fileTransferSession?.forget(jobId) ?? false;
  });
  ipcMain.handle('shared:consume-transfer', (_event, jobId: string) => {
    if (typeof jobId !== 'string' || !/^[A-Za-z0-9._-]{1,120}$/.test(jobId)) throw new Error('Job de transferência inválido.');
    return fileTransferSession?.consume(jobId) ?? false;
  });
  ipcMain.handle('shared:revoke-directory', () => {
    selectedSharedRoot = null;
    listedSharedPaths = new Set<string>();
  });
  ipcMain.handle('shared:send-file', async (_event, request: { relativePath: string; toParticipantId: string }) => {
    if (!fileTransferSession || !selectedSharedRoot) throw new Error('Nenhum diretório compartilhado foi autorizado nesta sessão.');
    if (!request || typeof request.relativePath !== 'string' || typeof request.toParticipantId !== 'string') throw new Error('Solicitação de transferência inválida.');
    if (!listedSharedPaths.has(request.relativePath)) throw new Error('Liste o arquivo autorizado antes de enviá-lo.');
    const participant = presence.getState().participants.find((item) => item.participantId === request.toParticipantId);
    if (!participant || participant.isLocal || participant.roomId !== presence.getState().roomId || !participant.address || !participant.fileTransferPort) {
      throw new Error('Participante sem endpoint de arquivos anunciado ou fora da sala.');
    }
    return fileTransferSession.startSendFile(selectedSharedRoot, request.relativePath, {
      participantId: participant.participantId,
      address: participant.address,
      port: participant.fileTransferPort,
    });
  });
  ipcMain.handle('shared:cancel-transfer', (_event, jobId: string) => {
    if (typeof jobId !== 'string' || !/^[A-Za-z0-9._-]{1,120}$/.test(jobId)) throw new Error('Job de transferência inválido.');
    return fileTransferSession?.cancelSend(jobId) ?? false;
  });
}

app.whenReady().then(() => {
  registerIpc();
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

let shutdownStarted = false;
let shutdownComplete = false;
app.on('before-quit', (event) => {
  if (shutdownComplete) return;
  event.preventDefault();
  if (shutdownStarted) return;
  shutdownStarted = true;
  tests.stopAll();
  const cleanup = async (): Promise<void> => {
    const session = fileTransferSession;
    fileTransferSession = null;
    await session?.stopTransport();
    await presence.stop();
    await wanHost.stop();
    if (host.getState().active) await host.stop();
  };
  void Promise.race([
    cleanup(),
    new Promise<void>((resolve) => setTimeout(resolve, 7_000)),
  ]).finally(() => {
    shutdownComplete = true;
    app.quit();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

function fileTimestamp(): string {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

const SHARED_WALK = { maxEntries: 500, maxDepth: 4 } as const;

async function listSharedDirectory(root: string): Promise<import('../../src/types/network').RawFileEntry[]> {
  if (typeof root !== 'string' || !root) throw new Error('Diretório inválido.');
  const stats = await fs.stat(root).catch(() => null);
  if (!stats || !stats.isDirectory()) throw new Error('Diretório não encontrado.');
  const out: import('../../src/types/network').RawFileEntry[] = [];
  async function walk(dir: string, depth: number): Promise<void> {
    if (depth > SHARED_WALK.maxDepth || out.length >= SHARED_WALK.maxEntries) return;
    let items;
    try {
      items = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const item of items) {
      if (out.length >= SHARED_WALK.maxEntries) return;
      const abs = path.join(dir, item.name);
      const relativePath = path.relative(root, abs).split(path.sep).join('/');
      const isSymbolicLink = item.isSymbolicLink();
      let size = 0;
      let isDirectory = item.isDirectory();
      if (!isSymbolicLink) {
        try {
          const entryStat = await fs.stat(abs);
          size = entryStat.size;
          isDirectory = entryStat.isDirectory();
        } catch {
          continue;
        }
      }
      out.push({ relativePath, name: item.name, size, isDirectory, isSymbolicLink });
      if (isDirectory && !isSymbolicLink && depth + 1 <= SHARED_WALK.maxDepth) await walk(abs, depth + 1);
    }
  }
  await walk(root, 0);
  listedSharedPaths = new Set(out.filter((entry) => !entry.isDirectory && !entry.isSymbolicLink).map((entry) => entry.relativePath));
  return out;
}

function formatReport(report: TestReport): string {
  return [
    'P2P CONNECTIVITY LAB — RESULTADO',
    `Data: ${report.timestamp}`,
    `Teste: ${report.test}`,
    `Protocolo: ${report.protocol.toUpperCase()}`,
    `Família: ${report.addressFamily}`,
    `Local: ${report.local.address}:${report.local.port}`,
    `Remoto: ${report.remote.address}:${report.remote.port}`,
    `Enviados: ${report.packetsSent}`,
    `Recebidos: ${report.packetsReceived}`,
    `Perdidos: ${report.packetsLost}`,
    `Perda: ${report.packetLoss.toFixed(1)}%`,
    `RTT médio: ${report.averageRttMs === null ? 'não medido' : `${report.averageRttMs.toFixed(1)} ms`}`,
    `Resultado: ${report.result}`,
    `Erro observado: ${report.observedError ?? 'nenhum'}`,
    'Servidor externo: nenhum',
    '',
  ].join('\n');
}

function formatWanReport(report: ReturnType<WanHostController['createReport']>): string {
  return [
    'P2P CONNECTIVITY LAB — EXP-003',
    `Data: ${report.timestamp}`,
    `Interface: ${report.interfaceName ?? 'não determinada'}`,
    `IPv4 LAN: ${report.localIPv4 ?? 'não determinado'}`,
    `Gateway: ${report.gateway ?? 'não determinado'}`,
    `UPnP disponível: ${report.upnpAvailable ? 'sim' : 'não'}`,
    `IGDs encontrados: ${report.gatewaysFound}`,
    `IPv4 WAN reportado: ${report.routerReportedWanIPv4 ?? 'não informado'}`,
    `Classificação WAN: ${report.wanAddressClassification ?? 'não classificado'}`,
    `Protocolo: ${report.protocol?.toUpperCase() ?? 'não selecionado'}`,
    `Porta interna: ${report.internalPort ?? 'não definida'}`,
    `Porta externa: ${report.externalPort ?? 'não definida'}`,
    `Mapping criado: ${report.mappingCreated ? 'sim' : 'não'}`,
    `Remoção confirmada: ${report.mappingRemovalConfirmed === null ? 'não aplicável/não observada' : report.mappingRemovalConfirmed ? 'sim' : 'não'}`,
    `Host escutando: ${report.hostListening ? 'sim' : 'não'}`,
    `Conectividade externa confirmada: ${report.externalConnectivityConfirmed ? 'sim' : 'não'}`,
    `Origem externa observada: ${report.externalRemoteAddress ?? 'nenhuma'}`,
    `RTT: ${report.rttMs === null ? 'medido somente no relatório do cliente' : `${report.rttMs} ms`}`,
    `Resultado: ${report.result}`,
    `Erro observado: ${report.observedError ?? 'nenhum'}`,
    'Servidor externo: nenhum',
    '',
  ].join('\n');
}
