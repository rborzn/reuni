import { describe, expect, it } from 'vitest';
import { findConnectionService, parseExternalAddress, parseSoapFault, parseSsdpHeaders } from '../electron/connectivity/port-mapping/upnp';

describe('parsing UPnP IGD', () => {
  it('extrai LOCATION e USN de resposta SSDP sem depender de caixa', () => {
    const headers = parseSsdpHeaders('HTTP/1.1 200 OK\r\nLOCATION: http://192.168.2.1:1900/igd.xml\r\nUsN: uuid:router::igd\r\n\r\n');
    expect(headers.location).toBe('http://192.168.2.1:1900/igd.xml');
    expect(headers.usn).toBe('uuid:router::igd');
  });

  it('prefere WANIPConnection:2 e aceita descriptor aninhado', () => {
    const xml = `<?xml version="1.0"?><root><device><deviceList><device><serviceList>
      <service><serviceType>urn:schemas-upnp-org:service:WANIPConnection:1</serviceType><controlURL>/v1</controlURL></service>
      <service><serviceType>urn:schemas-upnp-org:service:WANIPConnection:2</serviceType><controlURL>/v2</controlURL></service>
    </serviceList></device></deviceList></device></root>`;
    expect(findConnectionService(xml)).toEqual({
      serviceType: 'urn:schemas-upnp-org:service:WANIPConnection:2', controlUrl: '/v2',
    });
  });

  it('extrai IPv4 externo e falha SOAP informada pelo roteador', () => {
    expect(parseExternalAddress('<u:GetExternalIPAddressResponse><NewExternalIPAddress>186.1.2.3</NewExternalIPAddress></u:GetExternalIPAddressResponse>')).toBe('186.1.2.3');
    expect(parseSoapFault('<s:Fault><detail><UPnPError><errorCode>718</errorCode><errorDescription>ConflictInMappingEntry</errorDescription></UPnPError></detail></s:Fault>')).toEqual({
      code: 718, description: 'ConflictInMappingEntry',
    });
  });
});
