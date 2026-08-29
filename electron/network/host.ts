import dgram from 'node:dgram';
import net from 'node:net';
import type { AddressInfo } from 'node:net';
import type { HostOptions, HostState } from '../../src/types/network';
import { findInterfaceName } from './interfaces';
import { addressFamily, normalizeIpAddress, parseDiagnosticMessage, serializeMessage, validatePort } from './protocol';
import type { LabLogger } from './logger';

export class HostManager {
  private udpSocket?: dgram.Socket;
  private tcpServer?: net.Server;
  private readonly tcpConnections = new Set<net.Socket>();
  private state: HostState = { active: false };

  constructor(
    private readonly logger: LabLogger,
    private readonly onState: (state: HostState) => void,
    private readonly onPongSent?: (activity: { protocol: 'udp' | 'tcp'; localAddress?: string; remoteAddress?: string; remotePort?: number }) => void,
  ) {}

  getState(): HostState {
    return { ...this.state };
  }

  async start(options: HostOptions): Promise<HostState> {
    if (this.state.active) throw new Error('Já existe um host ativo. Pare-o antes de iniciar outro.');
    const address = normalizeIpAddress(options.address);
    const family = addressFamily(address);
    validatePort(options.port, true);

    try {
      const bound = options.protocol === 'udp'
        ? await this.startUdp(address, options.port, family)
        : await this.startTcp(address, options.port);
      this.state = {
        active: true,
        protocol: options.protocol,
        family: family === 4 ? 'IPv4' : 'IPv6',
        address: bound.address,
        port: bound.port,
        startedAt: new Date().toISOString(),
      };
      this.logger.add({
        level: 'success',
        protocol: options.protocol,
        interfaceName: findInterfaceName(address),
        localAddress: bound.address,
        port: bound.port,
        result: 'Host iniciado; aguardando pacotes',
      });
      this.onState(this.getState());
      return this.getState();
    } catch (error) {
      this.logger.add({
        level: 'error',
        protocol: options.protocol,
        localAddress: address,
        port: options.port,
        result: `Falha ao iniciar host: ${messageOf(error)}`,
      });
      throw error;
    }
  }

  async stop(): Promise<HostState> {
    const previous = this.state;
    if (this.udpSocket) {
      const socket = this.udpSocket;
      this.udpSocket = undefined;
      await new Promise<void>((resolve) => socket.close(() => resolve()));
    }
    if (this.tcpServer) {
      const server = this.tcpServer;
      this.tcpServer = undefined;
      for (const connection of this.tcpConnections) connection.destroy();
      this.tcpConnections.clear();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    this.state = { active: false };
    if (previous.active) {
      this.logger.add({
        level: 'info',
        protocol: previous.protocol,
        localAddress: previous.address,
        port: previous.port,
        result: 'Host parado',
      });
    }
    this.onState(this.getState());
    return this.getState();
  }

  private startUdp(address: string, port: number, family: 4 | 6): Promise<AddressInfo> {
    return new Promise((resolve, reject) => {
      const socket = dgram.createSocket(family === 4 ? 'udp4' : 'udp6');
      this.udpSocket = socket;
      socket.once('error', reject);
      socket.on('message', (data, remote) => {
        const local = socket.address();
        const message = parseDiagnosticMessage(data);
        this.logger.add({
          level: message?.type === 'ping' ? 'info' : 'warn',
          protocol: 'udp',
          interfaceName: findInterfaceName(local.address),
          localAddress: local.address,
          remoteAddress: remote.address,
          port: remote.port,
          sizeBytes: data.byteLength,
          result: message?.type === 'ping' ? `PING recebido (${message.id})` : 'Pacote inválido ignorado',
        });
        if (message?.type !== 'ping') return;
        const response = serializeMessage({ type: 'pong', id: message.id, timestamp: message.timestamp });
        socket.send(response, remote.port, remote.address, (error) => {
          this.logger.add({
            level: error ? 'error' : 'success',
            protocol: 'udp',
            localAddress: local.address,
            remoteAddress: remote.address,
            port: remote.port,
            sizeBytes: response.byteLength,
            result: error ? `Falha ao enviar PONG: ${error.message}` : `PONG enviado (${message.id})`,
          });
          if (!error) this.onPongSent?.({ protocol: 'udp', localAddress: local.address, remoteAddress: remote.address, remotePort: remote.port });
        });
      });
      socket.bind({ address, port, exclusive: true }, () => {
        socket.off('error', reject);
        socket.on('error', (error) => this.handleRuntimeError('udp', error));
        resolve(socket.address());
      });
    });
  }

  private startTcp(address: string, port: number): Promise<AddressInfo> {
    return new Promise((resolve, reject) => {
      const server = net.createServer((socket) => {
        this.tcpConnections.add(socket);
        socket.on('close', () => this.tcpConnections.delete(socket));
        const remoteAddress = socket.remoteAddress;
        const remotePort = socket.remotePort;
        this.logger.add({
          level: 'info', protocol: 'tcp', localAddress: socket.localAddress,
          interfaceName: findInterfaceName(socket.localAddress),
          remoteAddress, port: remotePort, result: 'Conexão TCP aceita',
        });
        let pending = '';
        socket.setEncoding('utf8');
        socket.on('data', (chunk) => {
          pending += chunk;
          const lines = pending.split('\n');
          pending = lines.pop() ?? '';
          for (const line of lines) {
            if (!line.trim()) continue;
            const message = parseDiagnosticMessage(line);
            this.logger.add({
              level: message?.type === 'ping' ? 'info' : 'warn', protocol: 'tcp',
              interfaceName: findInterfaceName(socket.localAddress),
              localAddress: socket.localAddress, remoteAddress, port: remotePort,
              sizeBytes: Buffer.byteLength(line),
              result: message?.type === 'ping' ? `PING recebido (${message.id})` : 'Mensagem TCP inválida ignorada',
            });
            if (message?.type === 'ping') {
              const response = `${JSON.stringify({ type: 'pong', id: message.id, timestamp: message.timestamp })}\n`;
              socket.write(response, (error) => {
                this.logger.add({
                  level: error ? 'error' : 'success', protocol: 'tcp',
                  localAddress: socket.localAddress, remoteAddress, port: remotePort,
                  sizeBytes: Buffer.byteLength(response),
                  result: error ? `Falha ao enviar PONG: ${error.message}` : `PONG enviado (${message.id})`,
                });
                if (!error) this.onPongSent?.({ protocol: 'tcp', localAddress: socket.localAddress, remoteAddress, remotePort });
              });
            }
          }
        });
        socket.on('error', (error) => this.handleRuntimeError('tcp', error));
      });
      this.tcpServer = server;
      server.once('error', reject);
      server.listen({ host: address, port, exclusive: true }, () => {
        server.off('error', reject);
        server.on('error', (error) => this.handleRuntimeError('tcp', error));
        resolve(server.address() as AddressInfo);
      });
    });
  }

  private handleRuntimeError(protocol: 'udp' | 'tcp', error: Error): void {
    this.logger.add({ level: 'error', protocol, result: `Erro de rede: ${error.message}` });
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
