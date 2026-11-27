const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ESCAPES[c]!);
}

const SAFE_URL = /^(https?:\/\/|mailto:)/i;
const TOKEN = /\u0000(\d+)\u0000/g;

export function safeUrl(url: string): string | null {
  const trimmed = url.trim();
  return SAFE_URL.test(trimmed) && !/[\s<>"'`]/.test(trimmed) ? trimmed : null;
}

export function renderInline(text: string): string {
  const slots: string[] = [];
  const stash = (html: string) => `\u0000${slots.push(html) - 1}\u0000`;
  let out = text.replace(/`([^`\n]+)`/g, (_, code: string) => stash(`<code>${escapeHtml(code)}</code>`));
  out = out.replace(/\[([^\]\n]+)\]\(([^)\s]+)\)/g, (match, label: string, href: string) => {
    const url = safeUrl(href);
    if (!url) return match;
    return stash(`<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${renderInline(label)}</a>`);
  });
  out = escapeHtml(out)
    .replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^\w])__(?=\S)([\s\S]*?\S)__(?!\w)/g, '$1<strong>$2</strong>')
    .replace(/\*(?=\S)([^*]*?\S)\*/g, '<em>$1</em>')
    .replace(/(^|[^\w])_(?=\S)([^_]*?\S)_(?!\w)/g, '$1<em>$2</em>')
    .replace(/~~(?=\S)([\s\S]*?\S)~~/g, '<del>$1</del>');
  return out.replace(TOKEN, (_, i: string) => slots[Number(i)] ?? '');
}

type Block = { type: 'p'; lines: string[] } | { type: 'ul' | 'ol'; items: string[] } | { type: 'quote'; lines: string[] };

export function renderMarkdown(source: string): string {
  const lines = String(source ?? '').replace(/\u0000/g, '').replace(/\r\n?/g, '\n').split('\n');
  const html: string[] = [];
  let block: Block | null = null;
  const flush = () => {
    if (!block) return;
    if (block.type === 'p') html.push(`<p>${block.lines.map(renderInline).join('<br>')}</p>`);
    else if (block.type === 'quote') html.push(`<blockquote>${block.lines.map(renderInline).join('<br>')}</blockquote>`);
    else html.push(`<${block.type}>${block.items.map((i) => `<li>${renderInline(i)}</li>`).join('')}</${block.type}>`);
    block = null;
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const fence = line.match(/^\s*(```|~~~)/);
    if (fence) {
      flush();
      const code: string[] = [];
      while (++i < lines.length && !lines[i]!.trim().startsWith(fence[1]!)) code.push(lines[i]!);
      html.push(`<pre><code>${escapeHtml(code.join('\n'))}</code></pre>`);
      continue;
    }
    if (!line.trim()) {
      flush();
      continue;
    }
    const heading = line.match(/^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/);
    if (heading) {
      flush();
      const level = Math.min(6, heading[1]!.length + 2);
      html.push(`<h${level}>${renderInline(heading[2]!)}</h${level}>`);
      continue;
    }
    if (/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(line)) {
      flush();
      html.push('<hr>');
      continue;
    }
    const bullet = line.match(/^\s*[-*+]\s+(.*)$/);
    const ordered = line.match(/^\s*\d{1,9}[.)]\s+(.*)$/);
    const item = bullet ?? ordered;
    if (item) {
      const type = bullet ? 'ul' : 'ol';
      if (!block || block.type !== type) {
        flush();
        block = { type, items: [] };
      }
      (block as { items: string[] }).items.push(item[1]!);
      continue;
    }
    const quote = line.match(/^\s*>\s?(.*)$/);
    if (quote) {
      if (!block || block.type !== 'quote') {
        flush();
        block = { type: 'quote', lines: [] };
      }
      block.lines.push(quote[1]!);
      continue;
    }
    const current = block as Block | null;
    if (current && (current.type === 'ul' || current.type === 'ol') && /^\s{2,}\S/.test(line)) {
      current.items[current.items.length - 1] += ` ${line.trim()}`;
      continue;
    }
    if (!current || current.type !== 'p') {
      flush();
      block = { type: 'p', lines: [] };
    }
    (block as { lines: string[] }).lines.push(line.trim());
  }
  flush();
  return html.join('');
}
