import type { ChatHost, ChatLoader, ChatSession } from '../chat/types';
import type { View } from '../ui/view';
import { LazyView } from '../ui/views/lazy';

export class ChatBridge {
  private task: Promise<ChatSession> | null = null;
  private ready: ChatSession | null = null;

  constructor(
    private readonly load: ChatLoader,
    private readonly host: () => ChatHost,
  ) {}

  get loaded(): boolean {
    return this.ready !== null;
  }

  get started(): boolean {
    return this.task !== null;
  }

  session(): Promise<ChatSession> {
    if (!this.task) {
      const task = this.load().then((module) => {
        if (this.task !== task) throw new Error('chat reset');
        const session = module.createSession(this.host());
        this.ready = session;
        session.start();
        return session;
      });
      task.catch(() => {
        if (this.task === task) this.task = null;
      });
      this.task = task;
    }
    return this.task;
  }

  homeView(): View {
    if (this.ready) return this.ready.homeView();
    return new LazyView('chat', 'chat.title', () => this.session().then((s) => s.homeView()));
  }

  threadView(conversationId: string): View {
    if (this.ready) return this.ready.threadView(conversationId);
    return new LazyView(`chat:${conversationId}`, 'chat.title', () => this.session().then((s) => s.threadView(conversationId)));
  }

  unread(): number | null {
    return this.ready ? this.ready.unread() : null;
  }

  destroy(): void {
    this.ready?.destroy();
    this.ready = null;
    this.task = null;
  }
}
