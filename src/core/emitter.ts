export class Emitter<M> {
  private handlers: { [K in keyof M]?: Array<(payload: M[K]) => void> } = {};

  on<K extends keyof M>(event: K, handler: (payload: M[K]) => void): () => void {
    const list = (this.handlers[event] ??= []);
    list.push(handler);
    return () => {
      const i = list.indexOf(handler);
      if (i >= 0) list.splice(i, 1);
    };
  }

  emit<K extends keyof M>(event: K, payload: M[K]): void {
    for (const handler of this.handlers[event]?.slice() ?? []) {
      try {
        handler(payload);
      } catch {
        continue;
      }
    }
  }
}
