import os from 'node:os';
import type { WanInterface } from '../../src/types/network';
import { isSameIpv4Subnet } from './port-mapping/ipv4';

export async function listWanInterfaces(): Promise<WanInterface[]> {
  const { gateway4async } = await import('default-gateway');
  const route = await gateway4async();
  const interfaces = os.networkInterfaces();
  const candidates: Array<WanInterface & { netmask: string }> = [];

  for (const [interfaceName, entries] of Object.entries(interfaces)) {
    for (const entry of entries ?? []) {
      if (entry.internal || entry.family !== 'IPv4') continue;
      if (route.int && interfaceName !== route.int && !isSameIpv4Subnet(entry.address, route.gateway, entry.netmask)) continue;
      candidates.push({ interfaceName, localIPv4: entry.address, gateway: route.gateway, netmask: entry.netmask });
    }
  }

  const exact = candidates.filter((item) => item.interfaceName === route.int);
  const subnet = candidates.filter((item) => isSameIpv4Subnet(item.localIPv4, route.gateway, item.netmask));
  const selected = exact.length ? exact : subnet;
  return selected.map(({ netmask: _netmask, ...item }) => item);
}
