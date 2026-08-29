import { describe, expect, it } from 'vitest';
import type { HostState, NetworkProtocol, WanInterface } from '../src/types/network';
import type { HostManager } from '../electron/network/host';
import { LabLogger } from '../electron/network/logger';
import { WanHostController } from '../electron/connectivity/wan-host';
import type {
  ActivePortMapping,
  DiscoveryResult,
  PortMapper,
  PortMapperDiscoveryRequest,
  PortMappingRequest,
} from '../electron/connectivity/port-mapping/types';

const wanInterface: WanInterface = { interfaceName: 'Ethernet', localIPv4: '192.168.2.124', gateway: '192.168.2.1' };

class FakeHost {
  state: HostState = { active: false };
  constructor(private readonly order: string[]) {}
  getState(): HostState { return { ...this.state }; }
  async start(options: { protocol: NetworkProtocol; address: string; port: number }): Promise<HostState> {
    this.order.push('host:start');
    this.state = { active: true, protocol: options.protocol, family: 'IPv4', address: options.address, port: options.port };
    return this.getState();
  }
  async stop(): Promise<HostState> {
    this.order.push('host:stop');
    this.state = { active: false };
    return this.getState();
  }
}

class FakeMapper implements PortMapper {
  discoverCalls = 0;
  mapCalls = 0;
  unmapCalls = 0;
  failMap = false;
  failUnmap = false;
  constructor(private readonly order: string[]) {}
  async discover(_request: PortMapperDiscoveryRequest): Promise<DiscoveryResult> {
    this.discoverCalls += 1;
    return {
      gateways: [{ id: 'igd-1', host: '192.168.2.1', location: 'http://192.168.2.1/igd.xml', serviceType: 'WANIPConnection:1' }],
      selected: { id: 'igd-1', host: '192.168.2.1', location: 'http://192.168.2.1/igd.xml', serviceType: 'WANIPConnection:1' },
    };
  }
  async getExternalAddress(): Promise<string> { return '186.1.2.3'; }
  async map(request: PortMappingRequest): Promise<ActivePortMapping> {
    this.order.push('mapper:map');
    this.mapCalls += 1;
    if (this.failMap) throw new Error('ConflictInMappingEntry');
    return {
      id: 'owned-by-this-run', internalAddress: request.internalAddress, internalPort: request.internalPort,
      externalAddress: '186.1.2.3', externalPort: request.requestedExternalPort,
      protocol: request.protocol, leaseSeconds: 0, permanentLease: true, createdAt: new Date().toISOString(),
    };
  }
  async renew(mapping: ActivePortMapping): Promise<ActivePortMapping> { return mapping; }
  async unmap(_mapping: ActivePortMapping): Promise<void> {
    this.order.push('mapper:unmap');
    this.unmapCalls += 1;
    if (this.failUnmap) throw new Error('DeletePortMapping recusado');
  }
  async close(): Promise<void> { this.order.push('mapper:close'); }
}

function setup() {
  const order: string[] = [];
  const host = new FakeHost(order);
  const mapper = new FakeMapper(order);
  const controller = new WanHostController(
    host as unknown as HostManager,
    new LabLogger(),
    () => undefined,
    () => mapper,
    async () => [wanInterface],
  );
  return { order, host, mapper, controller };
}

describe('ciclo de vida do Host WAN', () => {
  it('diagnóstico não cria mapping', async () => {
    const { controller, mapper } = setup();
    const state = await controller.diagnose(wanInterface.localIPv4);
    expect(state.upnpStatus).toBe('found');
    expect(state.routerReportedWanIPv4).toBe('186.1.2.3');
    expect(state.wanAddressClassification).toBe('public');
    expect(mapper.mapCalls).toBe(0);
  });

  it.each(['udp', 'tcp'] as const)('cria e remove mapping %s na ordem segura', async (protocol) => {
    const { controller, mapper, order } = setup();
    const ready = await controller.start({ localIPv4: wanInterface.localIPv4, protocol, internalPort: 45821 });
    expect(ready.mappingCreated).toBe(true);
    expect(ready.externalConnectivityConfirmed).toBe(false);
    expect(ready.externalPort).toBe(45821);
    expect(order).toContain('host:start');
    expect(order).toContain('mapper:map');

    controller.observePongSent({ protocol, remoteAddress: '192.168.2.44', remotePort: 50000 });
    expect(controller.getState().externalConnectivityConfirmed).toBe(false);
    controller.observePongSent({ protocol, remoteAddress: '177.10.20.30', remotePort: 50000 });
    expect(controller.getState().externalConnectivityConfirmed).toBe(true);

    const stopped = await controller.stop();
    expect(stopped.mappingCreated).toBe(false);
    expect(stopped.mappingRemovalConfirmed).toBe(true);
    expect(mapper.unmapCalls).toBe(1);
    expect(order.indexOf('host:stop')).toBeLessThan(order.indexOf('mapper:unmap'));
  });

  it('para o listener se o roteador recusar o mapping', async () => {
    const { controller, mapper, host } = setup();
    mapper.failMap = true;
    await expect(controller.start({ localIPv4: wanInterface.localIPv4, protocol: 'udp', internalPort: 45821 })).rejects.toThrow('ConflictInMappingEntry');
    expect(host.getState().active).toBe(false);
    expect(controller.getState().mappingCreated).toBe(false);
    expect(controller.createReport().result).toBe('failed');
  });

  it('não afirma remoção quando DeletePortMapping falha', async () => {
    const { controller, mapper, host } = setup();
    await controller.start({ localIPv4: wanInterface.localIPv4, protocol: 'udp', internalPort: 45821 });
    mapper.failUnmap = true;
    const stopped = await controller.stop();
    expect(host.getState().active).toBe(false);
    expect(stopped.mappingRemovalConfirmed).toBe(false);
    expect(stopped.mappingCreated).toBe(true);
    expect(stopped.error).toContain('remoção do mapping falhou');
  });
});
