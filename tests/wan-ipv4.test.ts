import { describe, expect, it } from 'vitest';
import { classifyWanIpv4, isSameIpv4Subnet } from '../electron/connectivity/port-mapping/ipv4';

describe('classificação do IPv4 WAN', () => {
  it.each([
    ['8.8.8.8', 'public'],
    ['186.210.10.20', 'public'],
    ['10.0.0.1', 'private'],
    ['172.31.255.1', 'private'],
    ['192.168.2.1', 'private'],
    ['100.64.0.1', 'cgnat'],
    ['100.127.255.254', 'cgnat'],
    ['100.128.0.1', 'public'],
    ['127.0.0.1', 'non-public'],
    ['169.254.1.1', 'non-public'],
    ['192.0.2.1', 'non-public'],
    ['não-é-ip', 'invalid'],
  ] as const)('classifica %s como %s', (address, expected) => {
    expect(classifyWanIpv4(address)).toBe(expected);
  });

  it('associa gateway somente à sub-rede correta', () => {
    expect(isSameIpv4Subnet('192.168.2.124', '192.168.2.1', '255.255.255.0')).toBe(true);
    expect(isSameIpv4Subnet('192.168.3.124', '192.168.2.1', '255.255.255.0')).toBe(false);
  });
});
