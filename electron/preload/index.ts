import { contextBridge, ipcRenderer } from 'electron';
import type {
  ExportResult,
  FileTransferSnapshot,
  HostOptions,
  HostState,
  LogEntry,
  NetworkAddress,
  NetworkEvent,
  P2PApi,
  PresenceOptions,
  PresenceState,
  RawFileEntry,
  TestOptions,
  TestReport,
  WanInterface,
  WanStartOptions,
  WanState,
} from '../../src/types/network';

const api: P2PApi = {
  listInterfaces: () => ipcRenderer.invoke('network:list-interfaces') as Promise<NetworkAddress[]>,
  startPresence: (options: PresenceOptions) => ipcRenderer.invoke('presence:start', options) as Promise<PresenceState>,
  stopPresence: () => ipcRenderer.invoke('presence:stop') as Promise<PresenceState>,
  getPresenceState: () => ipcRenderer.invoke('presence:get-state') as Promise<PresenceState>,
  startHost: (options: HostOptions) => ipcRenderer.invoke('host:start', options) as Promise<HostState>,
  stopHost: () => ipcRenderer.invoke('host:stop') as Promise<HostState>,
  getHostState: () => ipcRenderer.invoke('host:get-state') as Promise<HostState>,
  startTest: (options: TestOptions) => ipcRenderer.invoke('test:start', options) as Promise<string>,
  stopTest: (testId: string) => ipcRenderer.invoke('test:stop', testId) as Promise<boolean>,
  getLogs: () => ipcRenderer.invoke('logs:list') as Promise<LogEntry[]>,
  clearLogs: () => ipcRenderer.invoke('logs:clear') as Promise<void>,
  copyLogs: () => ipcRenderer.invoke('logs:copy') as Promise<void>,
  copyText: (text: string) => ipcRenderer.invoke('clipboard:copy', text) as Promise<void>,
  saveLogs: () => ipcRenderer.invoke('logs:save') as Promise<ExportResult>,
  exportReport: (report: TestReport) => ipcRenderer.invoke('report:export', report) as Promise<ExportResult>,
  listWanInterfaces: () => ipcRenderer.invoke('wan:list-interfaces') as Promise<WanInterface[]>,
  diagnoseWan: (localIPv4: string) => ipcRenderer.invoke('wan:diagnose', localIPv4) as Promise<WanState>,
  startWanHost: (options: WanStartOptions) => ipcRenderer.invoke('wan:start', options) as Promise<WanState>,
  stopWanHost: () => ipcRenderer.invoke('wan:stop') as Promise<WanState>,
  getWanState: () => ipcRenderer.invoke('wan:get-state') as Promise<WanState>,
  exportWanReport: () => ipcRenderer.invoke('wan:export') as Promise<ExportResult>,
  selectSharedDirectory: () => ipcRenderer.invoke('shared:select-directory') as Promise<string | null>,
  listSharedDirectory: (rootPath: string) => ipcRenderer.invoke('shared:list-directory', rootPath) as Promise<RawFileEntry[]>,
  getFileTransferSnapshots: () => ipcRenderer.invoke('shared:list-transfers') as Promise<FileTransferSnapshot[]>,
  forgetFileTransfer: (jobId: string) => ipcRenderer.invoke('shared:forget-transfer', jobId) as Promise<boolean>,
  consumeFileTransfer: (jobId: string) => ipcRenderer.invoke('shared:consume-transfer', jobId) as Promise<boolean>,
  sendSharedFile: (relativePath: string, toParticipantId: string) => ipcRenderer.invoke('shared:send-file', { relativePath, toParticipantId }) as Promise<FileTransferSnapshot>,
  cancelFileTransfer: (jobId: string) => ipcRenderer.invoke('shared:cancel-transfer', jobId) as Promise<boolean>,
  revokeSharedDirectory: () => ipcRenderer.invoke('shared:revoke-directory') as Promise<void>,
  onNetworkEvent: (listener: (event: NetworkEvent) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, data: NetworkEvent): void => listener(data);
    ipcRenderer.on('network:event', handler);
    return () => ipcRenderer.removeListener('network:event', handler);
  },
};

contextBridge.exposeInMainWorld('p2p', api);
