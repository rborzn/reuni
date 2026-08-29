import dgram from 'node:dgram';
import { parseLanSignalMessage, serializeLanSignalMessage, validatePort, type LanSignalMessage } from './protocol';

export interface SignalTransportOptions {
  bindAddress?: string;
  port?: number;
  onMessage: (message: LanSignalMessage, address: string) => void;
  onError?: (error: Error) => void;
}

export class LanSignalTransport {
  private socket?: dgram.Socket;
  private active = false;
  private readonly localParticipantId: string;
  private readonly roomId: string;
  private readonly options: SignalTransportOptions;

  constructor(localParticipantId: string, roomId: string, options: SignalTransportOptions) {
    if (!localParticipantId.trim() || !roomId.trim()) throw new Error('Participante e sala são obrigatórios.');
    this.localParticipantId = localParticipantId;
    this.roomId = roomId;
    this.options = options;
  }

  get listeningPort(): number | undefined {
    if (!this.socket) return undefined;
    const address = this.socket.address();
    return typeof address === 'string' ? undefined : address.port;
  }

  async start(): Promise<void> {
    if (this.active) throw new Error('O transporte de sinalização já está ativo.');
    const port = this.options.port ?? 0;
    validatePort(port, true);
    const socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    this.socket = socket;
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const fail = (error: Error): void => {
        if (settled) return;
        settled = true;
        this.socket = undefined;
        reject(error);
      };
      socket.once('error', fail);
      socket.bind({ address: this.options.bindAddress ?? '127.0.0.1', port }, () => {
        settled = true;
        socket.off('error', fail);
        socket.on('message', (data, remote) => this.handleMessage(data, remote.address));
        socket.on('error', (error) => this.options.onError?.(error));
        this.active = true;
        resolve();
      });
    }).catch(async (error: unknown) => {
      await closeSocket(socket);
      throw error;
    });
  }

  async send(message: LanSignalMessage, address: string, port: number): Promise<void> {
    if (!this.socket || !this.active) throw new Error('O transporte de sinalização não está ativo.');
    if (message.roomId !== this.roomId || message.fromParticipantId !== this.localParticipantId) {
      throw new Error('Mensagem incompatível com a identidade local.');
    }
    validatePort(port);
    const payload = serializeLanSignalMessage(message);
    await new Promise<void>((resolve, reject) => {
      this.socket!.send(payload, port, address, (error) => error ? reject(error) : resolve());
    });
  }

  async stop(): Promise<void> {
    if (!this.socket) return;
    const socket = this.socket;
    this.socket = undefined;
    this.active = false;
    await closeSocket(socket);
  }

  private handleMessage(data: Buffer, address: string): void {
    const message = parseLanSignalMessage(data);
    if (!message || message.roomId !== this.roomId || message.toParticipantId !== this.localParticipantId) return;
    this.options.onMessage(message, address);
  }
}

function closeSocket(socket: dgram.Socket): Promise<void> {
  return new Promise((resolve) => {
    try { socket.close(() => resolve()); } catch { resolve(); }
  });
}
