import type {
  NetworkProtocol,
  WanExperimentReport,
  WanInterface,
  WanStartOptions,
  WanState,
} from '../../src/types/network';
import type { HostManager } from '../network/host';
import type { LabLogger } from '../network/logger';
import { validatePort } from '../network/protocol';
import { listWanInterfaces as detectWanInterfaces } from './gateway';
import { classifyWanIpv4 } from './port-mapping/ipv4';
import type { ActivePortMapping, PortMapper, PortMapperFactory } from './port-mapping/types';
import { UPnPPortMapper } from './port-mapping/upnp';

const DEFAULT_LEASE_SECONDS = 3_600;

type InterfaceProvider = () => Promise<WanInterface[]>;

export class WanHostController {
  private state: WanState = emptyState();
  private mapper?: PortMapper;
  private activeMapping?: ActivePortMapping;
  private renewalTimer?: ReturnType<typeof setInterval>;

  constructor(
    private readonly host: HostManager,
    private readonly logger: LabLogger,
    private readonly onState: (state: WanState) => void,
    private readonly mapperFactory: PortMapperFactory = () => new UPnPPortMapper(),
    private readonly interfaceProvider: InterfaceProvider = detectWanInterfaces,
  ) {}

  getState(): WanState {
    return { ...this.state };
  }

  listInterfaces(): Promise<WanInterface[]> {
    return this.interfaceProvider();
  }

  async diagnose(localIPv4: string): Promise<WanState> {
    if (this.activeMapping) throw new Error('Pare o Host WAN antes de executar um novo diagnóstico.');
    const selected = await this.requireInterface(localIPv4);
    await this.mapper?.close();
    this.mapper = this.mapperFactory();
    this.update({
      ...emptyState(),
      status: 'diagnosing',
      upnpStatus: 'searching',
      interfaceName: selected.interfaceName,
      localIPv4: selected.localIPv4,
      gateway: selected.gateway,
    });
    this.logger.add({
      level: 'info', interfaceName: selected.interfaceName, localAddress: selected.localIPv4,
      result: `EXP-003: interface selecionada; gateway ${selected.gateway}`,
    });
    this.logger.add({ level: 'info', localAddress: selected.localIPv4, result: 'EXP-003: procurando UPnP IGD (somente descoberta)' });

    try {
      const discovery = await this.mapper.discover({
        localAddress: selected.localIPv4,
        gatewayAddress: selected.gateway,
        timeoutMs: 3_500,
      });
      if (!discovery.selected) {
        this.update({
          status: 'diagnosed', upnpStatus: 'not-found', gatewaysFound: 0,
          error: 'Nenhum UPnP IGD compatível respondeu na interface selecionada.',
        });
        this.logger.add({ level: 'warn', localAddress: selected.localIPv4, result: 'EXP-003: UPnP IGD não encontrado' });
        return this.getState();
      }

      if (discovery.gateways.length > 1) {
        this.logger.add({
          level: 'warn', localAddress: selected.localIPv4,
          result: `EXP-003: ${discovery.gateways.length} IGDs encontrados; selecionado ${discovery.selected.host}`,
        });
      } else {
        this.logger.add({ level: 'success', localAddress: selected.localIPv4, result: `EXP-003: UPnP IGD encontrado em ${discovery.selected.host}` });
      }

      let wanAddress: string | null = null;
      let addressError: string | undefined;
      try {
        this.logger.add({ level: 'info', result: 'EXP-003: solicitando IPv4 WAN reportado pelo roteador' });
        wanAddress = await this.mapper.getExternalAddress();
      } catch (error) {
        addressError = messageOf(error);
      }
      const classification = wanAddress ? classifyWanIpv4(wanAddress) : undefined;
      this.update({
        status: 'diagnosed',
        upnpStatus: 'found',
        gatewaysFound: discovery.gateways.length,
        selectedIgdHost: discovery.selected.host,
        ...(wanAddress ? { routerReportedWanIPv4: wanAddress } : {}),
        ...(classification ? { wanAddressClassification: classification } : {}),
        ...(addressError ? { error: `IGD encontrado, mas o IPv4 WAN não foi obtido: ${addressError}` } : { error: undefined }),
      });
      this.logger.add({
        level: wanAddress ? 'success' : 'warn', remoteAddress: wanAddress ?? undefined,
        result: wanAddress ? `EXP-003: WAN reportada ${wanAddress}; classificação ${classification}` : `EXP-003: ${addressError}`,
      });
      return this.getState();
    } catch (error) {
      const reason = messageOf(error);
      this.update({ status: 'error', upnpStatus: 'error', error: reason });
      this.logger.add({ level: 'error', localAddress: selected.localIPv4, result: `EXP-003: falha no diagnóstico UPnP: ${reason}` });
      return this.getState();
    }
  }

  async start(options: WanStartOptions): Promise<WanState> {
    if (this.activeMapping || this.state.status === 'starting') throw new Error('O Host WAN já está ativo ou iniciando.');
    validatePort(options.internalPort);
    validatePort(options.requestedExternalPort ?? options.internalPort);
    if (this.host.getState().active) throw new Error('Já existe um Host LAN ativo. Pare-o antes de criar o Host WAN.');

    const diagnosed = await this.diagnose(options.localIPv4);
    if (diagnosed.upnpStatus !== 'found' || !this.mapper) {
      throw new Error(diagnosed.error ?? 'UPnP IGD não está disponível.');
    }
    if (!diagnosed.routerReportedWanIPv4) throw new Error(diagnosed.error ?? 'O roteador não informou um IPv4 WAN.');

    this.update({
      status: 'starting', protocol: options.protocol, internalPort: options.internalPort,
      externalPort: options.requestedExternalPort ?? options.internalPort, error: undefined,
    });

    try {
      await this.host.start({ protocol: options.protocol, address: options.localIPv4, port: options.internalPort });
      this.update({ hostListening: true });
      this.logger.add({
        level: 'info', protocol: options.protocol, localAddress: options.localIPv4, port: options.internalPort,
        result: 'EXP-003: listener local iniciado; solicitando mapping UPnP',
      });
      const mapping = await this.mapper.map({
        internalAddress: options.localIPv4,
        internalPort: options.internalPort,
        requestedExternalPort: options.requestedExternalPort ?? options.internalPort,
        protocol: options.protocol,
        description: 'P2P Connectivity Lab EXP-003',
        leaseSeconds: DEFAULT_LEASE_SECONDS,
      });
      this.activeMapping = mapping;
      this.update({
        status: 'ready', mappingCreated: true, hostListening: true,
        routerReportedWanIPv4: mapping.externalAddress,
        wanAddressClassification: classifyWanIpv4(mapping.externalAddress),
        externalPort: mapping.externalPort,
        leaseSeconds: mapping.leaseSeconds,
        permanentLease: mapping.permanentLease,
        mappingRemovalConfirmed: undefined,
        startedAt: new Date().toISOString(),
      });
      this.logger.add({
        level: 'success', protocol: mapping.protocol, localAddress: mapping.internalAddress,
        remoteAddress: mapping.externalAddress, port: mapping.externalPort,
        result: `EXP-003: mapping criado WAN ${mapping.protocol.toUpperCase()} ${mapping.externalPort} → ${mapping.internalAddress}:${mapping.internalPort}; conectividade externa ainda não testada`,
      });
      this.scheduleRenewal(mapping);
      return this.getState();
    } catch (error) {
      const reason = messageOf(error);
      if (this.host.getState().active) await this.host.stop();
      this.update({ status: 'error', hostListening: false, mappingCreated: false, error: reason });
      this.logger.add({ level: 'error', protocol: options.protocol, result: `EXP-003: mapping falhou: ${reason}` });
      throw error;
    }
  }

  async stop(): Promise<WanState> {
    this.clearRenewal();
    const mapping = this.activeMapping;
    if (!mapping && !this.state.hostListening) return this.getState();
    this.update({ status: 'stopping', error: undefined });

    if (this.host.getState().active) await this.host.stop();
    this.update({ hostListening: false });
    if (!mapping || !this.mapper) {
      await this.mapper?.close();
      this.mapper = undefined;
      this.update({ status: 'idle', mappingCreated: false, mappingRemovalConfirmed: undefined });
      return this.getState();
    }

    try {
      await this.mapper.unmap(mapping);
      this.activeMapping = undefined;
      await this.mapper.close();
      this.mapper = undefined;
      this.update({ status: 'idle', mappingCreated: false, mappingRemovalConfirmed: true, error: undefined });
      this.logger.add({
        level: 'success', protocol: mapping.protocol, remoteAddress: mapping.externalAddress,
        port: mapping.externalPort, result: 'EXP-003: remoção do mapping confirmada pelo roteador',
      });
    } catch (error) {
      const reason = messageOf(error);
      this.update({ status: 'error', mappingCreated: true, mappingRemovalConfirmed: false, error: `Listener parado, mas a remoção do mapping falhou: ${reason}` });
      this.logger.add({ level: 'error', protocol: mapping.protocol, port: mapping.externalPort, result: `EXP-003: remoção do mapping não confirmada: ${reason}` });
    }
    return this.getState();
  }

  observePongSent(activity: { protocol: NetworkProtocol; remoteAddress?: string; remotePort?: number }): void {
    if (!this.activeMapping || this.state.status !== 'ready' || activity.protocol !== this.activeMapping.protocol || !activity.remoteAddress) return;
    if (classifyWanIpv4(activity.remoteAddress) !== 'public') return;
    this.update({
      externalConnectivityConfirmed: true,
      lastExternalRemoteAddress: activity.remoteAddress,
      lastExternalRemotePort: activity.remotePort,
    });
    this.logger.add({
      level: 'success', protocol: activity.protocol, remoteAddress: activity.remoteAddress,
      port: activity.remotePort, result: 'EXP-003: PING de origem IPv4 pública recebido e PONG enviado; conectividade WAN de entrada confirmada',
    });
  }

  createReport(): WanExperimentReport {
    const result: WanExperimentReport['result'] = this.state.externalConnectivityConfirmed
      ? 'connectivity-confirmed'
      : this.state.status === 'ready'
        ? 'ready-for-external-test'
        : this.state.status === 'error'
          ? 'failed'
          : 'stopped';
    return {
      timestamp: new Date().toISOString(),
      experiment: 'EXP-003',
      name: 'IPv4 WAN Direct via UPnP',
      interfaceName: this.state.interfaceName ?? null,
      localIPv4: this.state.localIPv4 ?? null,
      gateway: this.state.gateway ?? null,
      upnpAvailable: this.state.upnpStatus === 'found',
      gatewaysFound: this.state.gatewaysFound,
      routerReportedWanIPv4: this.state.routerReportedWanIPv4 ?? null,
      wanAddressClassification: this.state.wanAddressClassification ?? null,
      protocol: this.state.protocol ?? null,
      internalPort: this.state.internalPort ?? null,
      externalPort: this.state.externalPort ?? null,
      mappingCreated: this.state.mappingCreated,
      mappingRemovalConfirmed: this.state.mappingRemovalConfirmed ?? null,
      hostListening: this.state.hostListening,
      externalConnectivityConfirmed: this.state.externalConnectivityConfirmed,
      externalRemoteAddress: this.state.lastExternalRemoteAddress ?? null,
      rttMs: null,
      result,
      serverExternal: 'none',
      observedError: this.state.error ?? null,
    };
  }

  private async requireInterface(localIPv4: string): Promise<WanInterface> {
    const interfaces = await this.interfaceProvider();
    const selected = interfaces.find((item) => item.localIPv4 === localIPv4);
    if (!selected) throw new Error('O IPv4 selecionado não pertence à interface da rota padrão atual.');
    return selected;
  }

  private scheduleRenewal(mapping: ActivePortMapping): void {
    this.clearRenewal();
    if (mapping.permanentLease || mapping.leaseSeconds <= 0 || !this.mapper) return;
    const intervalMs = Math.max(60_000, Math.floor(mapping.leaseSeconds * 1_000 * 0.66));
    this.renewalTimer = setInterval(() => {
      void this.mapper?.renew(mapping).then(() => {
        this.logger.add({ level: 'info', protocol: mapping.protocol, port: mapping.externalPort, result: 'EXP-003: lease UPnP renovado' });
      }).catch((error: unknown) => {
        this.logger.add({ level: 'warn', protocol: mapping.protocol, port: mapping.externalPort, result: `EXP-003: falha ao renovar lease: ${messageOf(error)}` });
      });
    }, intervalMs);
  }

  private clearRenewal(): void {
    if (this.renewalTimer) clearInterval(this.renewalTimer);
    this.renewalTimer = undefined;
  }

  private update(patch: Partial<WanState>): void {
    this.state = { ...this.state, ...patch };
    this.onState(this.getState());
  }
}

function emptyState(): WanState {
  return {
    status: 'idle',
    upnpStatus: 'not-checked',
    gatewaysFound: 0,
    mappingCreated: false,
    hostListening: false,
    externalConnectivityConfirmed: false,
  };
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
