export function createScriptChunkLoader<T>(url: string, globalName: string, doc: Document = document): () => Promise<T> {
  let pending: Promise<T> | null = null;
  const read = () => (window as unknown as Record<string, T | undefined>)[globalName];
  return () => {
    const existing = read();
    if (existing) return Promise.resolve(existing);
    pending ??= new Promise<T>((resolve, reject) => {
      const script = doc.createElement('script');
      script.src = url;
      script.async = true;
      script.onload = () => {
        const mod = read();
        if (mod) resolve(mod);
        else reject(new Error(`${globalName} missing`));
      };
      script.onerror = () => reject(new Error(`${url} failed to load`));
      doc.head.appendChild(script);
    }).catch((e: unknown) => {
      pending = null;
      throw e;
    });
    return pending;
  };
}
