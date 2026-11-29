import type { View } from '../ui/view';
import { ChatController } from './controller';
import type { SocketFactory } from './realtime';
import type { ChatHost, ChatSession } from './types';
import { ChatThreadView } from './views';

export function createChatSession(host: ChatHost, socketFactory: SocketFactory | null): ChatSession & { controller: ChatController } {
  const controller = new ChatController(host, socketFactory);
  return {
    controller,
    start: () => controller.start(),
    view: (): View => new ChatThreadView(controller, host),
    unread: () => controller.unread(),
    destroy: () => controller.destroy(),
  };
}
