import { describe, expect, it } from 'vitest';
import { escapeHtml, renderInline, renderMarkdown, safeUrl } from '../src/markdown/markdown';

const dom = (html: string) => {
  const div = document.createElement('div');
  div.innerHTML = html;
  return div;
};

describe('renderMarkdown', () => {
  it('escapes raw HTML everywhere', () => {
    const html = renderMarkdown('<script>alert(1)</script>\n\n# <img src=x onerror=alert(1)>\n\n- <b>x</b> & "q" \'s\'');
    expect(html).not.toMatch(/<script|<img|<b>/);
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('&amp; &quot;q&quot; &#39;s&#39;');
    const el = dom(html);
    expect(el.querySelector('script,img,b')).toBeNull();
    expect(el.querySelector('h3')!.textContent).toBe('<img src=x onerror=alert(1)>');
  });

  it('renders headings, lists, emphasis, code and paragraphs', () => {
    const el = dom(renderMarkdown('## Yeni\n\nMerhaba **kalın** ve *eğik* ve _alt_ `kod **değil**`\nikinci satır\n\n- bir\n- iki\n\n1. ilk\n2. ikinci\n\n```\n<div>**x**</div>\n```'));
    expect(el.querySelector('h4')!.textContent).toBe('Yeni');
    const p = el.querySelector('p')!;
    expect(p.querySelector('strong')!.textContent).toBe('kalın');
    expect(Array.from(p.querySelectorAll('em')).map((e) => e.textContent)).toEqual(['eğik', 'alt']);
    expect(p.querySelector('code')!.textContent).toBe('kod **değil**');
    expect(p.querySelector('br')).not.toBeNull();
    expect(Array.from(el.querySelectorAll('ul li')).map((li) => li.textContent)).toEqual(['bir', 'iki']);
    expect(Array.from(el.querySelectorAll('ol li')).map((li) => li.textContent)).toEqual(['ilk', 'ikinci']);
    expect(el.querySelector('pre code')!.textContent).toBe('<div>**x**</div>');
    expect(el.querySelector('pre div')).toBeNull();
  });

  it('renders only safe links with target and rel', () => {
    const el = dom(renderMarkdown('[Doc](https://ex.com/a_b_c?x=1&y=2) [bad](javascript:alert(1)) [data](data:text/html,x) [mail](mailto:a@b.co)'));
    const links = Array.from(el.querySelectorAll('a'));
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['https://ex.com/a_b_c?x=1&y=2', 'mailto:a@b.co']);
    for (const a of links) {
      expect(a.getAttribute('target')).toBe('_blank');
      expect(a.getAttribute('rel')).toBe('noopener noreferrer');
    }
    expect(el.querySelector('em')).toBeNull();
    expect(el.textContent).toContain('[bad](javascript:alert(1))');
  });

  it('cannot break out of the href attribute', () => {
    const html = renderInline('[x](https://a.com/"onmouseover="alert(1))');
    expect(dom(html).querySelector('a')).toBeNull();
    expect(safeUrl('https://a.com/" x')).toBeNull();
    expect(escapeHtml('"<>&\'')).toBe('&quot;&lt;&gt;&amp;&#39;');
  });

  it('formats link labels and ignores NUL placeholders in input', () => {
    const el = dom(renderMarkdown('[**bold** link](https://x.io) \u00000\u0000'));
    expect(el.querySelector('a strong')!.textContent).toBe('bold');
    expect(el.textContent).not.toContain('\u0000');
  });
});
