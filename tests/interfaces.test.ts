import { describe, expect, it } from 'vitest';
import { classifyAddress, ipv4Broadcast } from '../electron/network/interfaces';

describe('classificação de interfaces', () => {
  it.each([
    ['127.0.0.1', 'IPv4', 'ipv4-loopback'],
    ['10.1.2.3', 'IPv4', 'ipv4-private'],
    ['172.31.2.3', 'IPv4', 'ipv4-private'],
    ['192.168.0.10', 'IPv4', 'ipv4-private'],
    ['8.8.8.8', 'IPv4', 'ipv4-other'],
    ['::1', 'IPv6', 'ipv6-loopback'],
    ['fe80::1234', 'IPv6', 'ipv6-link-local'],
    ['fd12:3456::1', 'IPv6', 'ipv6-unique-local'],
    ['2804:abcd::1', 'IPv6', 'ipv6-global'],
    ['2001:db8::1', 'IPv6', 'ipv6-other'],
    ['fec0::1', 'IPv6', 'ipv6-other'],
    ['ff02::1', 'IPv6', 'ipv6-other'],
  ] as const)('classifica %s como %s', (address, family, expected) => {
    expect(classifyAddress(address, family)).toBe(expected);
  });

  it('calcula o broadcast da sub-rede LAN', () => {
    expect(ipv4Broadcast('192.168.1.20', '255.255.255.0')).toBe('192.168.1.255');
    expect(ipv4Broadcast('10.0.2.4', '255.255.0.0')).toBe('10.0.255.255');
    expect(ipv4Broadcast('invalido', '255.255.255.0')).toBeNull();
  });
});
