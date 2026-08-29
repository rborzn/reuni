import type { P2PApi } from './network';

declare global {
  interface Window {
    p2p: P2PApi;
  }
}

export {};
