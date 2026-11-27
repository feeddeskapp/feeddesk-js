import type { ChangelogSeen, ContentService } from '../content/content-service';
import type { InboxState } from '../inbox/inbox';
import type { InboxItem } from '../types';
import type { Notice } from '../ui/widget';
import type { ChatBridge } from './chat-bridge';
import type { UnreadCounter } from './unread';

export interface EngagementDeps {
  inbox: InboxState;
  unread: UnreadCounter;
  seen: ChangelogSeen;
  content: ContentService;
  chat: ChatBridge;
  features(): { chat: boolean; changelog: boolean };
  supports(kind: string): boolean;
  showNotice(notice: Notice | null): void;
  open(deepLink: string, item: InboxItem): void;
  refreshTabs(): void;
}

export class Engagement {
  private shownId: string | null = null;

  constructor(private readonly deps: EngagementDeps) {
    deps.inbox.onChange(() => this.sync());
    deps.seen.onChange(() => deps.refreshTabs());
  }

  async start(): Promise<void> {
    const { features } = this.deps;
    const tasks: Array<Promise<unknown>> = [this.refreshInbox()];
    if (features().changelog) tasks.push(this.refreshChangelog());
    await Promise.all(tasks);
  }

  async refreshInbox(): Promise<void> {
    try {
      await this.deps.inbox.refresh();
    } catch {
      return;
    }
    if (this.deps.features().chat && this.deps.inbox.unreadChatConversations().length > 0) {
      void this.deps.chat.session().catch(() => undefined);
    }
  }

  refreshChangelog(): Promise<void> {
    return this.deps.content
      .changelog()
      .then((entries) => this.deps.seen.update(entries))
      .catch(() => undefined);
  }

  chatUnread(total: number): void {
    this.deps.unread.set('chat', total);
    this.deps.refreshTabs();
  }

  private sync(): void {
    const { inbox, unread, chat } = this.deps;
    const accept = (kind: string) => this.deps.supports(kind);
    unread.set('inbox', inbox.unreadOther(accept));
    if (!chat.loaded) unread.set('chat', inbox.unreadChatConversations().length);
    this.deps.refreshTabs();
    this.present(inbox.nextNotice(accept));
  }

  private present(item: InboxItem | null): void {
    if (!item) {
      this.shownId = null;
      this.deps.showNotice(null);
      return;
    }
    if (this.shownId === item.id) return;
    this.shownId = item.id;
    this.deps.showNotice({
      id: item.id,
      title: item.title,
      body: item.body,
      onOpen: () => {
        void this.deps.inbox.markSeen([item.id]);
        this.deps.open(item.deepLink ?? '', item);
      },
      onDismiss: () => void this.deps.inbox.markSeen([item.id]),
    });
  }
}
