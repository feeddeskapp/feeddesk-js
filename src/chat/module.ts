import { io } from 'socket.io-client';
import type { SocketFactory, SocketLike } from './realtime';
import { createChatSession } from './session';
import type { ChatModule } from './types';

const socketFactory: SocketFactory = (url, options) => io(url, options) as unknown as SocketLike;

export const chatModule: ChatModule = {
  createSession: (host) => createChatSession(host, socketFactory),
};
