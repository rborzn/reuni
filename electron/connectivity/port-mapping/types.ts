import type { NetworkProtocol } from '../../../src/types/network';

export interface PortMapperDiscoveryRequest {
  localAddress: string;
  gatewayAddress: string;
  timeoutMs?: number;
}

export interface DiscoveredGateway {
  id: string;
  host: string;
  location: string;
  serviceType: string;
}

export interface DiscoveryResult {
  gateways: DiscoveredGateway[];
  selected: DiscoveredGateway | null;
}

export interface PortMappingRequest {
  internalAddress: string;
  internalPort: number;
  requestedExternalPort: number;
  protocol: NetworkProtocol;
  description: string;
  leaseSeconds: number;
}

export interface ActivePortMapping {
  id: string;
  internalAddress: string;
  internalPort: number;
  externalAddress: string;
  externalPort: number;
  protocol: NetworkProtocol;
  leaseSeconds: number;
  permanentLease: boolean;
  createdAt: string;
}

export interface PortMapper {
  discover(request: PortMapperDiscoveryRequest): Promise<DiscoveryResult>;
  getExternalAddress(): Promise<string | null>;
  map(request: PortMappingRequest): Promise<ActivePortMapping>;
  renew(mapping: ActivePortMapping): Promise<ActivePortMapping>;
  unmap(mapping: ActivePortMapping): Promise<void>;
  close(): Promise<void>;
}

export type PortMapperFactory = () => PortMapper;
