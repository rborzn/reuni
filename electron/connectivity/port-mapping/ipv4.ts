import net from 'node:net';
import type { WanIpv4Classification } from '../../../src/types/network';

export function classifyWanIpv4(address: string): WanIpv4Classification {
  if (net.isIPv4(address) === false) return 'invalid';
  const value = ipv4ToNumber(address);
  if (inCidr(value, '100.64.0.0', 10)) return 'cgnat';
  if (
    inCidr(value, '10.0.0.0', 8) ||
    inCidr(value, '172.16.0.0', 12) ||
    inCidr(value, '192.168.0.0', 16)
  ) return 'private';
  if (
    inCidr(value, '0.0.0.0', 8) ||
    inCidr(value, '127.0.0.0', 8) ||
    inCidr(value, '169.254.0.0', 16) ||
    inCidr(value, '192.0.0.0', 24) ||
    inCidr(value, '192.0.2.0', 24) ||
    inCidr(value, '198.18.0.0', 15) ||
    inCidr(value, '198.51.100.0', 24) ||
    inCidr(value, '203.0.113.0', 24) ||
    inCidr(value, '224.0.0.0', 4) ||
    inCidr(value, '240.0.0.0', 4)
  ) return 'non-public';
  return 'public';
}

export function isSameIpv4Subnet(address: string, other: string, netmask: string): boolean {
  if (![address, other, netmask].every((value) => net.isIPv4(value))) return false;
  const mask = ipv4ToNumber(netmask);
  return (ipv4ToNumber(address) & mask) === (ipv4ToNumber(other) & mask);
}

function inCidr(value: number, network: string, prefix: number): boolean {
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  return (value & mask) === (ipv4ToNumber(network) & mask);
}

function ipv4ToNumber(address: string): number {
  return address.split('.').reduce((value, octet) => ((value << 8) | Number(octet)) >>> 0, 0);
}
