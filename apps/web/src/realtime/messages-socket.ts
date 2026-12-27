import { io, type Socket } from 'socket.io-client';

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

export type SubscribeAck = { ok: true } | { ok: false; message: string };

let socket: Socket | null = null;
let subscribers = 0;

export function getMessagesSocket(): Socket {
  if (!socket) {
    socket = io(API_URL, {
      withCredentials: true,
      autoConnect: false,
    });
  }
  return socket;
}

export function retainMessagesSocket(): Socket {
  const current = getMessagesSocket();
  subscribers += 1;
  // Connecting again before the server answers makes it drop the connection.
  if (!current.active) {
    current.connect();
  }
  return current;
}

export function releaseMessagesSocket(): void {
  subscribers = Math.max(0, subscribers - 1);
  if (subscribers === 0) {
    socket?.disconnect();
  }
}
