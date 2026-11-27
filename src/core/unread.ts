export type UnreadSource = 'inbox' | 'chat';

export class UnreadCounter {
  private readonly counts: Record<UnreadSource, number> = { inbox: 0, chat: 0 };
  private last = 0;
  private listeners: Array<(n: number) => void> = [];

  onChange(listener: (n: number) => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  get total(): number {
    return this.counts.inbox + this.counts.chat;
  }

  set(source: UnreadSource, n: number): void {
    this.counts[source] = Math.max(0, Math.floor(Number(n) || 0));
    const total = this.total;
    if (total === this.last) return;
    this.last = total;
    this.listeners.slice().forEach((l) => l(total));
  }

  reset(): void {
    this.set('inbox', 0);
    this.set('chat', 0);
  }
}
