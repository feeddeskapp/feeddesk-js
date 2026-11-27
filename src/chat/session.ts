import type { View } from '../ui/view';
import { ChatController } from './controller';
import type { SocketFactory } from './realtime';
import type { ChatHost, ChatSession } from './types';
import { ChatHomeView, ChatThreadView, type ChatViewFactory } from './views';

export function createChatSession(host: ChatHost, socketFactory: SocketFactory | null): ChatSession & { controller: ChatController } {
  const controller = new ChatController(host, socketFactory);
  const views: ChatViewFactory = {
    thread: (conversationId) => new ChatThreadView(conversationId, controller, host),
  };
  return {
    controller,
    start: () => controller.start(),
    homeView: (): View => new ChatHomeView(controller, host, views),
    threadView: (conversationId: string): View => views.thread(conversationId),
    unread: () => controller.unread(),
    destroy: () => controller.destroy(),
  };
}
