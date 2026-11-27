import { createScriptChunkLoader } from '../core/chunk-loader';
import { CHAT_GLOBAL, type ChatLoader, type ChatModule } from './types';

export function createScriptChatLoader(baseUrl: string, doc: Document = document): ChatLoader {
  return createScriptChunkLoader<ChatModule>(`${baseUrl}feeddesk-chat.js`, CHAT_GLOBAL, doc);
}
