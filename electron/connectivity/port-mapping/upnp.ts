import dgram from 'node:dgram';
import net from 'node:net';
import { randomInt, randomUUID } from 'node:crypto';
import { XMLParser } from 'fast-xml-parser';
import type {
  ActivePortMapping,
  DiscoveredGateway,
  DiscoveryResult,
  PortMapper,
  PortMapperDiscoveryRequest,
  PortMappingRequest,
} from './types';
import { isSameIpv4Subnet } from './ipv4';
import os from 'node:os';

const SSDP_ADDRESS = '239.255.255.250';
const SSDP_PORT = 1900;
const SEARCH_TARGETS = [
  'urn:schemas-upnp-org:device:InternetGatewayDevice:2',
  'urn:schemas-upnp-org:device:InternetGatewayDevice:1',
  'upnp:rootdevice',
];
const CONNECTION_SERVICES = [
  'urn:schemas-upnp-org:service:WANIPConnection:2',
  'urn:schemas-upnp-org:service:WANIPConnection:1',
  'urn:schemas-upnp-org:service:WANPPPConnection:1',
];
const MAX_XML_LENGTH = 1_000_000;

interface InternalGateway extends DiscoveredGateway {
  controlUrl: string;
}

interface SsdpResponse {
  location: string;
  usn?: string;
}

export class UPnPPortMapper implements PortMapper {
  private selected?: InternalGateway;
  private discoveryRequest?: PortMapperDiscoveryRequest;
  private readonly ownedMappings = new Map<string, ActivePortMapping>();

  async discover(request: PortMapperDiscoveryRequest): Promise<DiscoveryResult> {
    this.discoveryRequest = request;
    const responses = await discoverSsdp(request.localAddress, request.timeoutMs ?? 3_500);
    const gateways: InternalGateway[] = [];

    for (const response of responses) {
      try {
        const descriptorUrl = validateLocalUrl(response.location, request);
        const descriptor = await fetchText(descriptorUrl, 3_000);
        const service = findConnectionService(descriptor);
        if (!service) continue;
        const controlUrl = validateLocalUrl(new URL(service.controlUrl, descriptorUrl).toString(), request).toString();
        gateways.push({
          id: response.usn ?? response.location,
          host: descriptorUrl.hostname,
          location: descriptorUrl.toString(),
          serviceType: service.serviceType,
          controlUrl,
        });
      } catch {
        // Respostas SSDP incompletas ou fora da interface selecionada são ignoradas.
      }
    }

    const unique = deduplicateGateways(gateways);
    this.selected = unique.find((gateway) => gateway.host === request.gatewayAddress) ?? unique[0];
    return {
      gateways: unique.map(toPublicGateway),
      selected: this.selected ? toPublicGateway(this.selected) : null,
    };
  }

  async getExternalAddress(): Promise<string | null> {
    const gateway = this.requireGateway();
    const response = await soapRequest(gateway, 'GetExternalIPAddress', []);
    const address = parseExternalAddress(response);
    return address && net.isIPv4(address) ? address : null;
  }

  async map(request: PortMappingRequest): Promise<ActivePortMapping> {
    const gateway = this.requireGateway();
    const externalAddress = await this.getExternalAddress();
    if (!externalAddress) throw new Error('O roteador não informou um IPv4 WAN válido.');
    let externalPort = request.requestedExternalPort;
    let leaseSeconds = request.leaseSeconds;
    let lastError: unknown;

    for (let attempt = 0; attempt < 6; attempt += 1) {
      try {
        await addMapping(gateway, request, externalPort, leaseSeconds);
        const mapping: ActivePortMapping = {
          id: randomUUID(),
          internalAddress: request.internalAddress,
          internalPort: request.internalPort,
          externalAddress,
          externalPort,
          protocol: request.protocol,
          leaseSeconds,
          permanentLease: leaseSeconds === 0,
          createdAt: new Date().toISOString(),
        };
        this.ownedMappings.set(mapping.id, mapping);
        return mapping;
      } catch (error) {
        lastError = error;
        if (error instanceof UpnpSoapError && error.code === 725 && leaseSeconds !== 0) {
          leaseSeconds = 0;
          attempt -= 1;
          continue;
        }
        if (error instanceof UpnpSoapError && error.code === 718 && attempt < 5) {
          externalPort = randomInt(49_152, 65_536);
          continue;
        }
        throw error;
      }
    }
    throw lastError instanceof Error ? lastError : new Error('Não foi possível escolher uma porta externa disponível.');
  }

  async unmap(mapping: ActivePortMapping): Promise<void> {
    if (!this.ownedMappings.has(mapping.id)) {
      throw new Error('O mapping não pertence a esta execução e não será removido.');
    }
    const gateway = this.requireGateway();
    await soapRequest(gateway, 'DeletePortMapping', [
      ['NewRemoteHost', ''],
      ['NewExternalPort', mapping.externalPort],
      ['NewProtocol', mapping.protocol.toUpperCase()],
    ]);
    this.ownedMappings.delete(mapping.id);
  }

  async renew(mapping: ActivePortMapping): Promise<ActivePortMapping> {
    if (!this.ownedMappings.has(mapping.id)) throw new Error('O mapping não pertence a esta execução.');
    const gateway = this.requireGateway();
    await addMapping(gateway, {
      internalAddress: mapping.internalAddress,
      internalPort: mapping.internalPort,
      requestedExternalPort: mapping.externalPort,
      protocol: mapping.protocol,
      description: 'P2P Connectivity Lab EXP-003',
      leaseSeconds: mapping.leaseSeconds,
    }, mapping.externalPort, mapping.leaseSeconds);
    return mapping;
  }

  async close(): Promise<void> {
    this.selected = undefined;
    this.discoveryRequest = undefined;
  }

  private requireGateway(): InternalGateway {
    if (!this.selected || !this.discoveryRequest) throw new Error('Execute o diagnóstico UPnP antes de criar o mapping.');
    return this.selected;
  }
}

export class UpnpSoapError extends Error {
  constructor(message: string, readonly code?: number) {
    super(message);
    this.name = 'UpnpSoapError';
  }
}

async function discoverSsdp(localAddress: string, timeoutMs: number): Promise<SsdpResponse[]> {
  return new Promise((resolve, reject) => {
    const socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    const responses = new Map<string, SsdpResponse>();
    let settled = false;
    const finish = (error?: Error): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { socket.close(); } catch { /* socket ainda não aberto */ }
      if (error) reject(error);
      else resolve([...responses.values()]);
    };
    const timer = setTimeout(() => finish(), timeoutMs);

    socket.on('error', (error) => finish(error));
    socket.on('message', (message) => {
      const headers = parseSsdpHeaders(message.toString('utf8'));
      if (!headers.location) return;
      responses.set(headers.location, { location: headers.location, ...(headers.usn ? { usn: headers.usn } : {}) });
    });
    socket.bind(0, localAddress, () => {
      for (const target of SEARCH_TARGETS) {
        const query = Buffer.from([
          'M-SEARCH * HTTP/1.1',
          `HOST: ${SSDP_ADDRESS}:${SSDP_PORT}`,
          'MAN: "ssdp:discover"',
          'MX: 2',
          `ST: ${target}`,
          '',
          '',
        ].join('\r\n'));
        socket.send(query, SSDP_PORT, SSDP_ADDRESS);
      }
    });
  });
}

export function parseSsdpHeaders(response: string): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const line of response.split(/\r?\n/).slice(1)) {
    const separator = line.indexOf(':');
    if (separator <= 0) continue;
    headers[line.slice(0, separator).trim().toLowerCase()] = line.slice(separator + 1).trim();
  }
  return headers;
}

function validateLocalUrl(value: string, request: PortMapperDiscoveryRequest): URL {
  const url = new URL(value);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('Descrição UPnP usa protocolo não permitido.');
  if (!net.isIPv4(url.hostname)) throw new Error('Descrição UPnP não usa um IPv4 literal da rede local.');
  const netmask = findNetmask(request.localAddress);
  if (url.hostname !== request.gatewayAddress && (!netmask || !isSameIpv4Subnet(request.localAddress, url.hostname, netmask))) {
    throw new Error('Descrição UPnP não pertence à interface selecionada.');
  }
  return url;
}

function findNetmask(localAddress: string): string | undefined {
  for (const entries of Object.values(os.networkInterfaces())) {
    const match = entries?.find((entry) => entry.family === 'IPv4' && entry.address === localAddress);
    if (match) return match.netmask;
  }
  return undefined;
}

export function findConnectionService(xml: string): { serviceType: string; controlUrl: string } | null {
  const parsed = new XMLParser({ ignoreAttributes: false, removeNSPrefix: true }).parse(xml) as unknown;
  const services: Array<{ serviceType?: unknown; controlURL?: unknown }> = [];
  walkForServices(parsed, services);
  for (const expected of CONNECTION_SERVICES) {
    const match = services.find((service) => service.serviceType === expected && typeof service.controlURL === 'string');
    if (match && typeof match.controlURL === 'string') return { serviceType: expected, controlUrl: match.controlURL };
  }
  return null;
}

export function parseExternalAddress(xml: string): string | undefined {
  return xml.match(/<(?:\w+:)?NewExternalIPAddress>([^<]+)<\/(?:\w+:)?NewExternalIPAddress>/i)?.[1]?.trim();
}

export function parseSoapFault(xml: string): { code?: number; description?: string } | null {
  if (!/<(?:\w+:)?Fault[\s>]/i.test(xml)) return null;
  const codeValue = Number(xml.match(/<(?:\w+:)?errorCode>(\d+)<\/(?:\w+:)?errorCode>/i)?.[1]);
  const description = xml.match(/<(?:\w+:)?errorDescription>([^<]+)<\/(?:\w+:)?errorDescription>/i)?.[1];
  return { ...(Number.isFinite(codeValue) ? { code: codeValue } : {}), ...(description ? { description } : {}) };
}

function walkForServices(value: unknown, results: Array<{ serviceType?: unknown; controlURL?: unknown }>): void {
  if (!value || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    for (const item of value) walkForServices(item, results);
    return;
  }
  const record = value as Record<string, unknown>;
  if ('serviceType' in record && 'controlURL' in record) results.push(record);
  for (const child of Object.values(record)) walkForServices(child, results);
}

async function addMapping(gateway: InternalGateway, request: PortMappingRequest, externalPort: number, leaseSeconds: number): Promise<void> {
  await soapRequest(gateway, 'AddPortMapping', [
    ['NewRemoteHost', ''],
    ['NewExternalPort', externalPort],
    ['NewProtocol', request.protocol.toUpperCase()],
    ['NewInternalPort', request.internalPort],
    ['NewInternalClient', request.internalAddress],
    ['NewEnabled', 1],
    ['NewPortMappingDescription', request.description],
    ['NewLeaseDuration', leaseSeconds],
  ]);
}

async function soapRequest(gateway: InternalGateway, action: string, args: Array<[string, string | number]>): Promise<string> {
  const body = `<?xml version="1.0"?>\n` +
    `<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/">` +
    `<s:Body><u:${action} xmlns:u="${gateway.serviceType}">` +
    args.map(([name, value]) => `<${name}>${escapeXml(String(value))}</${name}>`).join('') +
    `</u:${action}></s:Body></s:Envelope>`;
  const response = await fetch(gateway.controlUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/xml; charset="utf-8"',
      SOAPAction: `"${gateway.serviceType}#${action}"`,
    },
    body,
    signal: AbortSignal.timeout(5_000),
  });
  const text = await response.text();
  if (text.length > MAX_XML_LENGTH) throw new Error('Resposta UPnP excedeu o limite de tamanho.');
  const fault = parseSoapFault(text);
  if (!response.ok || fault) {
    throw new UpnpSoapError(fault?.description || `O roteador recusou ${action} (HTTP ${response.status}).`, fault?.code);
  }
  return text;
}

async function fetchText(url: URL, timeoutMs: number): Promise<string> {
  const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok) throw new Error(`Descrição UPnP retornou HTTP ${response.status}.`);
  const text = await response.text();
  if (text.length > MAX_XML_LENGTH) throw new Error('Descrição UPnP excedeu o limite de tamanho.');
  return text;
}

function deduplicateGateways(gateways: InternalGateway[]): InternalGateway[] {
  return [...new Map(gateways.map((gateway) => [gateway.location, gateway])).values()];
}

function toPublicGateway(gateway: InternalGateway): DiscoveredGateway {
  const { controlUrl: _controlUrl, ...publicGateway } = gateway;
  return publicGateway;
}

function escapeXml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}
