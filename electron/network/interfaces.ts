import os from 'node:os';
import type { NetworkAddress, AddressKind } from '../../src/types/network';

export interface PresenceTarget {
  interfaceName: string;
  address: string;
}

const LABELS: Record<AddressKind, [string, string]> = {
  'ipv4-loopback': ['IPv4 loopback', 'Somente esta máquina'],
  'ipv4-private': ['IPv4 LAN', 'Endereço privado da rede local'],
  'ipv4-other': ['IPv4 outro', 'Endereço IPv4 não privado'],
  'ipv6-loopback': ['IPv6 loopback', 'Somente esta máquina'],
  'ipv6-link-local': ['IPv6 link-local', 'Válido apenas no enlace; pode exigir zona %interface'],
  'ipv6-unique-local': ['IPv6 Unique Local', 'Endereço local IPv6 (fc00::/7)'],
  'ipv6-global': ['IPv6 global', 'Candidato a comunicação direta pela Internet'],
  'ipv6-other': ['IPv6 outro', 'Endereço especial; não classificado como global'],
};

export function classifyAddress(address: string, family: 'IPv4' | 'IPv6'): AddressKind {
  const normalized = address.toLowerCase().split('%')[0] ?? address.toLowerCase();

  if (family === 'IPv4') {
    const octets = normalized.split('.').map(Number);
    const first = octets[0];
    const second = octets[1];
    if (first === 127) return 'ipv4-loopback';
    if (
      first === 10 ||
      (first === 172 && second !== undefined && second >= 16 && second <= 31) ||
      (first === 192 && second === 168)
    ) {
      return 'ipv4-private';
    }
    return 'ipv4-other';
  }

  if (normalized === '::1') return 'ipv6-loopback';
  const firstGroup = Number.parseInt(normalized.split(':')[0] || '0', 16);
  if ((firstGroup & 0xffc0) === 0xfe80) return 'ipv6-link-local';
  if ((firstGroup & 0xfe00) === 0xfc00) return 'ipv6-unique-local';
  if (normalized.startsWith('2001:db8:') || normalized === '2001:db8::') return 'ipv6-other';
  if ((firstGroup & 0xe000) === 0x2000) return 'ipv6-global';
  return 'ipv6-other';
}

export function listNetworkAddresses(): NetworkAddress[] {
  const results: NetworkAddress[] = [];
  const interfaces = os.networkInterfaces();

  for (const [interfaceName, entries] of Object.entries(interfaces)) {
    for (const entry of entries ?? []) {
      const family = String(entry.family) === '4' || entry.family === 'IPv4' ? 'IPv4' : 'IPv6';
      const kind = classifyAddress(entry.address, family);
      const [label, description] = LABELS[kind];
      const scopeId = 'scopeid' in entry && typeof entry.scopeid === 'number' ? entry.scopeid : undefined;
      let address = entry.address;

      if (kind === 'ipv6-link-local' && scopeId && !address.includes('%')) {
        address = `${address}%${scopeId}`;
      }

      results.push({
        interfaceName,
        address,
        family,
        kind,
        label,
        description,
        internal: entry.internal,
        ...(scopeId ? { scopeId } : {}),
      });
    }
  }

  return results.sort((a, b) => {
    const priorities: Record<AddressKind, number> = {
      'ipv4-private': 0,
      'ipv6-global': 1,
      'ipv6-link-local': 2,
      'ipv6-unique-local': 3,
      'ipv4-loopback': 4,
      'ipv6-loopback': 5,
      'ipv4-other': 6,
      'ipv6-other': 7,
    };
    return priorities[a.kind] - priorities[b.kind] || a.interfaceName.localeCompare(b.interfaceName);
  });
}

export function findInterfaceName(address?: string): string | undefined {
  if (!address) return undefined;
  const withoutZone = address.split('%')[0];
  return listNetworkAddresses().find((item) => item.address.split('%')[0] === withoutZone)?.interfaceName;
}

export function listLanBroadcastTargets(): PresenceTarget[] {
  const targets: PresenceTarget[] = [];
  for (const [interfaceName, entries] of Object.entries(os.networkInterfaces())) {
    for (const entry of entries ?? []) {
      const family = String(entry.family) === '4' || entry.family === 'IPv4' ? 'IPv4' : 'IPv6';
      if (family !== 'IPv4' || entry.internal || classifyAddress(entry.address, family) !== 'ipv4-private') continue;
      const broadcast = ipv4Broadcast(entry.address, entry.netmask);
      if (broadcast) targets.push({ interfaceName, address: broadcast });
    }
  }
  return targets.filter((target, index) => targets.findIndex((item) => item.address === target.address) === index);
}

export function ipv4Broadcast(address: string, netmask: string): string | null {
  const ip = ipv4ToNumber(address);
  const mask = ipv4ToNumber(netmask);
  if (ip === null || mask === null) return null;
  return numberToIpv4((ip | (~mask >>> 0)) >>> 0);
}

function ipv4ToNumber(value: string): number | null {
  const octets = value.split('.').map(Number);
  if (octets.length !== 4 || octets.some((octet) => !Number.isInteger(octet) || octet < 0 || octet > 255)) return null;
  return (((octets[0]! * 256 + octets[1]!) * 256 + octets[2]!) * 256 + octets[3]!) >>> 0;
}

function numberToIpv4(value: number): string {
  return [24, 16, 8, 0].map((shift) => (value >>> shift) & 255).join('.');
}
