export type NetworkProtocol = 'udp' | 'tcp';
export type IpFamily = 'IPv4' | 'IPv6';
export type AddressKind =
  | 'ipv4-loopback'
  | 'ipv4-private'
  | 'ipv4-other'
  | 'ipv6-loopback'
  | 'ipv6-link-local'
  | 'ipv6-unique-local'
  | 'ipv6-global'
  | 'ipv6-other';

export interface NetworkAddress {
  interfaceName: string;
  address: string;
  family: IpFamily;
  kind: AddressKind;
  label: string;
  description: string;
  internal: boolean;
  scopeId?: number;
}

export interface HostOptions {
  protocol: NetworkProtocol;
  address: string;
  port: number;
}

export interface HostState {
  active: boolean;
  protocol?: NetworkProtocol;
  family?: IpFamily;
  address?: string;
  port?: number;
  startedAt?: string;
}

export interface PresenceOptions {
  roomId: string;
  displayName: string;
  signalPort?: number;
}

export interface PresenceParticipant {
  participantId: string;
  roomId: string;
  displayName: string;
  address?: string;
  presencePort?: number;
  signalPort?: number;
  fileTransferPort?: number;
  lastSeenAt: string;
  isLocal: boolean;
}

export interface PresenceState {
  active: boolean;
  roomId?: string;
  localParticipantId?: string;
  localDisplayName?: string;
  participants: PresenceParticipant[];
  error?: string;
}

export type TestMode = 'single' | 'ten' | 'continuous';

export interface TestOptions {
  protocol: NetworkProtocol;
  destination: string;
  port: number;
  mode: TestMode;
  timeoutMs?: number;
  intervalMs?: number;
  experiment?: 'EXP-003';
}

export interface TestStats {
  testId: string;
  packetsSent: number;
  packetsReceived: number;
  packetsLost: number;
  packetLossPercent: number;
  lastRttMs?: number;
  averageRttMs?: number;
  running: boolean;
}

export interface TestReport {
  timestamp: string;
  testId: string;
  test: string;
  protocol: NetworkProtocol;
  addressFamily: IpFamily;
  local: { address: string; port: number };
  remote: { address: string; port: number };
  packetsSent: number;
  packetsReceived: number;
  packetsLost: number;
  packetLoss: number;
  averageRttMs: number | null;
  minRttMs: number | null;
  maxRttMs: number | null;
  result: 'success' | 'partial' | 'failure' | 'stopped';
  observedError?: string;
  serverExternal: 'none';
  experiment?: 'EXP-003';
  method?: 'upnp';
  externalNetworkDeclared?: boolean;
  externalConnectivityConfirmed?: boolean;
  rttMs?: number | null;
}

export type WanIpv4Classification = 'public' | 'private' | 'cgnat' | 'non-public' | 'invalid';

export interface WanInterface {
  interfaceName: string;
  localIPv4: string;
  gateway: string;
}

export type WanStatus = 'idle' | 'diagnosing' | 'diagnosed' | 'starting' | 'ready' | 'stopping' | 'error';
export type UpnpStatus = 'not-checked' | 'searching' | 'found' | 'not-found' | 'error';

export interface WanState {
  status: WanStatus;
  interfaceName?: string;
  localIPv4?: string;
  gateway?: string;
  upnpStatus: UpnpStatus;
  gatewaysFound: number;
  selectedIgdHost?: string;
  routerReportedWanIPv4?: string;
  wanAddressClassification?: WanIpv4Classification;
  protocol?: NetworkProtocol;
  internalPort?: number;
  externalPort?: number;
  mappingCreated: boolean;
  hostListening: boolean;
  externalConnectivityConfirmed: boolean;
  lastExternalRemoteAddress?: string;
  lastExternalRemotePort?: number;
  leaseSeconds?: number;
  permanentLease?: boolean;
  mappingRemovalConfirmed?: boolean;
  startedAt?: string;
  error?: string;
}

export interface WanStartOptions {
  localIPv4: string;
  protocol: NetworkProtocol;
  internalPort: number;
  requestedExternalPort?: number;
}

export interface WanExperimentReport {
  timestamp: string;
  experiment: 'EXP-003';
  name: 'IPv4 WAN Direct via UPnP';
  interfaceName: string | null;
  localIPv4: string | null;
  gateway: string | null;
  upnpAvailable: boolean;
  gatewaysFound: number;
  routerReportedWanIPv4: string | null;
  wanAddressClassification: WanIpv4Classification | null;
  protocol: NetworkProtocol | null;
  internalPort: number | null;
  externalPort: number | null;
  mappingCreated: boolean;
  mappingRemovalConfirmed: boolean | null;
  hostListening: boolean;
  externalConnectivityConfirmed: boolean;
  externalRemoteAddress: string | null;
  rttMs: number | null;
  result: 'ready-for-external-test' | 'connectivity-confirmed' | 'failed' | 'stopped';
  serverExternal: 'none';
  observedError: string | null;
}

export type LogLevel = 'info' | 'success' | 'warn' | 'error';

export interface LogEntry {
  id: string;
  timestamp: string;
  level: LogLevel;
  protocol?: NetworkProtocol;
  interfaceName?: string;
  localAddress?: string;
  remoteAddress?: string;
  port?: number;
  sizeBytes?: number;
  result: string;
}

export type NetworkEvent =
  | { type: 'host-state'; payload: HostState }
  | { type: 'presence-state'; payload: PresenceState }
  | { type: 'file-transfer'; payload: FileTransferSnapshot }
  | { type: 'log'; payload: LogEntry }
  | { type: 'test-progress'; payload: TestStats }
  | { type: 'test-complete'; payload: TestReport }
  | { type: 'wan-state'; payload: WanState };

export interface ExportResult {
  canceled: boolean;
  paths?: string[];
}

export interface RawFileEntry {
  relativePath: string;
  name: string;
  size: number;
  isDirectory: boolean;
  isSymbolicLink: boolean;
}

export type FileTransferStatus = 'sending' | 'receiving' | 'persisting' | 'completed' | 'cancelled' | 'failed';

export interface FileTransferSnapshot {
  jobId: string;
  status: FileTransferStatus;
  progress: number;
  path?: string;
  bytes?: number;
  error?: string;
}

export interface P2PApi {
  listInterfaces(): Promise<NetworkAddress[]>;
  startPresence(options: PresenceOptions): Promise<PresenceState>;
  stopPresence(): Promise<PresenceState>;
  getPresenceState(): Promise<PresenceState>;
  startHost(options: HostOptions): Promise<HostState>;
  stopHost(): Promise<HostState>;
  getHostState(): Promise<HostState>;
  startTest(options: TestOptions): Promise<string>;
  stopTest(testId: string): Promise<boolean>;
  getLogs(): Promise<LogEntry[]>;
  clearLogs(): Promise<void>;
  copyLogs(): Promise<void>;
  copyText(text: string): Promise<void>;
  saveLogs(): Promise<ExportResult>;
  exportReport(report: TestReport): Promise<ExportResult>;
  listWanInterfaces(): Promise<WanInterface[]>;
  diagnoseWan(localIPv4: string): Promise<WanState>;
  startWanHost(options: WanStartOptions): Promise<WanState>;
  stopWanHost(): Promise<WanState>;
  getWanState(): Promise<WanState>;
  exportWanReport(): Promise<ExportResult>;
  selectSharedDirectory(): Promise<string | null>;
  listSharedDirectory(rootPath: string): Promise<RawFileEntry[]>;
  getFileTransferSnapshots(): Promise<FileTransferSnapshot[]>;
  forgetFileTransfer(jobId: string): Promise<boolean>;
  consumeFileTransfer(jobId: string): Promise<boolean>;
  sendSharedFile(relativePath: string, toParticipantId: string): Promise<FileTransferSnapshot>;
  cancelFileTransfer(jobId: string): Promise<boolean>;
  revokeSharedDirectory(): Promise<void>;
  onNetworkEvent(listener: (event: NetworkEvent) => void): () => void;
}
