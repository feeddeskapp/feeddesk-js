import type { Annotator, AnnotatorOptions } from './types';

type Point = [number, number];
type Op =
  | { k: 'draw'; p: Point[] }
  | { k: 'arrow'; a: Point; b: Point }
  | { k: 'text'; at: Point; s: string }
  | { k: 'blur'; a: Point; b: Point };
type Tool = 'draw' | 'arrow' | 'text' | 'blur';

const COLOR = '#FF6B4A';
const ic = (d: string) =>
  `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const TOOL_ICONS: Record<Tool | 'undo', string> = {
  draw: ic('M4 20l4-1L19 8a2.1 2.1 0 0 0-3-3L5 16zM14 7l3 3'),
  arrow: ic('M5 19L19 5M10 5h9v9'),
  text: ic('M5 6V4h14v2M12 4v16M9 20h6'),
  blur: ic('M4 4h4v4H4zM12 4h4v4h-4zM8 8h4v4H8zM16 8h4v4h-4zM4 12h4v4H4zM12 12h4v4h-4zM8 16h4v4H8zM16 16h4v4h-4z'),
  undo: ic('M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3'),
};

const CSS = `
.an{display:flex;flex-direction:column;gap:12px;height:100%;min-height:320px}
.an-bar{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.an-tool{display:inline-flex;align-items:center;gap:6px;height:36px;padding:0 12px;border:1px solid var(--fd-border);border-radius:calc(10px*var(--fd-rs));background:var(--fd-bg);font-size:13px;font-weight:600}
.an-tool[aria-pressed=true]{background:var(--fd-accent);border-color:var(--fd-accent);color:var(--fd-on-accent)}
.an-tool[disabled]{opacity:.45;cursor:default}
.an-sp{flex:1}
.an-stage{position:relative;flex:1;min-height:220px;display:flex;align-items:center;justify-content:center;background:var(--fd-surface);border-radius:calc(12px*var(--fd-rs));overflow:hidden;padding:8px}
.an-stage canvas{display:block;max-width:100%;max-height:100%;touch-action:none;cursor:crosshair;border-radius:calc(6px*var(--fd-rs));box-shadow:0 1px 6px rgba(0,0,0,.15)}
.an-stage input{position:absolute;min-width:140px;padding:6px 8px;border:2px solid ${COLOR};border-radius:calc(8px*var(--fd-rs));background:#fff;color:#14213D;font:600 14px system-ui,sans-serif}
.an-act{display:flex;gap:8px}
.an-act .btn{flex:1}
`;

function clone(state: unknown): Op[] {
  return Array.isArray(state) ? (JSON.parse(JSON.stringify(state)) as Op[]) : [];
}

export function createAnnotator(opts: AnnotatorOptions): Annotator {
  const doc = opts.image.ownerDocument;
  const base = opts.image;
  const W = base.width;
  const H = base.height;
  const longest = Math.max(W, H);
  const lineWidth = Math.max(3, Math.round(longest / 300));
  const fontSize = Math.max(16, Math.round(longest / 40));
  const ops = clone(opts.state);
  let draft: Op | null = null;
  let tool: Tool = 'draw';
  let pending = 0;
  let textInput: HTMLInputElement | null = null;
  const s = opts.strings;

  const canvas = doc.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', s.title);
  const g = canvas.getContext('2d')!;

  const el = (tag: string, cls: string, html?: string) => {
    const e = doc.createElement(tag);
    e.className = cls;
    if (html) e.innerHTML = html;
    return e;
  };

  const root = el('div', 'an');
  const style = doc.createElement('style');
  style.textContent = CSS;
  const bar = el('div', 'an-bar');
  bar.setAttribute('role', 'toolbar');
  bar.setAttribute('aria-label', s.title);
  const stage = el('div', 'an-stage');
  stage.append(canvas);
  const actions = el('div', 'an-act');

  const toolButtons = new Map<Tool, HTMLButtonElement>();
  const button = (cls: string, label: string, icon: string | null, onClick: () => void) => {
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = cls;
    if (icon) b.innerHTML = icon;
    const span = doc.createElement('span');
    span.textContent = label;
    b.append(span);
    b.addEventListener('click', onClick);
    return b;
  };
  (['draw', 'arrow', 'text', 'blur'] as Tool[]).forEach((t) => {
    const b = button('an-tool', s[t], TOOL_ICONS[t], () => setTool(t));
    toolButtons.set(t, b);
    bar.append(b);
  });
  bar.append(el('span', 'an-sp'));
  const undoBtn = button('an-tool', s.undo, TOOL_ICONS.undo, () => undo());
  undoBtn.setAttribute('aria-keyshortcuts', 'Control+Z Meta+Z');
  bar.append(undoBtn);
  actions.append(button('btn sec', s.cancel, null, () => opts.onCancel()), button('btn', s.done, null, () => done()));
  root.append(style, bar, stage, actions);

  function setTool(t: Tool) {
    commitText();
    tool = t;
    toolButtons.forEach((b, key) => b.setAttribute('aria-pressed', key === t ? 'true' : 'false'));
    canvas.style.cursor = t === 'text' ? 'text' : 'crosshair';
  }

  function rect(a: Point, b: Point): [number, number, number, number] {
    const x = Math.max(0, Math.min(a[0], b[0]));
    const y = Math.max(0, Math.min(a[1], b[1]));
    return [x, y, Math.min(W, Math.max(a[0], b[0])) - x, Math.min(H, Math.max(a[1], b[1])) - y];
  }

  function drawOp(op: Op) {
    g.save();
    g.strokeStyle = COLOR;
    g.fillStyle = COLOR;
    g.lineWidth = lineWidth;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    if (op.k === 'draw') {
      g.beginPath();
      op.p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      if (op.p.length === 1) g.lineTo(op.p[0]![0] + 0.1, op.p[0]![1]);
      g.stroke();
    } else if (op.k === 'arrow') {
      const [ax, ay] = op.a;
      const [bx, by] = op.b;
      const angle = Math.atan2(by - ay, bx - ax);
      const head = lineWidth * 5;
      g.beginPath();
      g.moveTo(ax, ay);
      g.lineTo(bx, by);
      g.stroke();
      g.beginPath();
      g.moveTo(bx, by);
      g.lineTo(bx - head * Math.cos(angle - Math.PI / 7), by - head * Math.sin(angle - Math.PI / 7));
      g.lineTo(bx - head * Math.cos(angle + Math.PI / 7), by - head * Math.sin(angle + Math.PI / 7));
      g.closePath();
      g.fill();
    } else if (op.k === 'text') {
      g.font = `700 ${fontSize}px system-ui,-apple-system,"Segoe UI",sans-serif`;
      g.textBaseline = 'top';
      g.lineWidth = Math.max(3, fontSize / 5);
      g.strokeStyle = '#ffffff';
      g.strokeText(op.s, op.at[0], op.at[1]);
      g.fillText(op.s, op.at[0], op.at[1]);
    } else {
      const [x, y, w, h] = rect(op.a, op.b);
      if (w >= 1 && h >= 1) {
        const block = Math.max(8, Math.round(longest / 70));
        const tw = Math.max(1, Math.ceil(w / block));
        const th = Math.max(1, Math.ceil(h / block));
        const tmp = doc.createElement('canvas');
        tmp.width = tw;
        tmp.height = th;
        tmp.getContext('2d')?.drawImage(base, x, y, w, h, 0, 0, tw, th);
        g.imageSmoothingEnabled = false;
        g.drawImage(tmp, 0, 0, tw, th, x, y, w, h);
      }
    }
    g.restore();
  }

  function paint() {
    g.clearRect(0, 0, W, H);
    g.drawImage(base, 0, 0);
    ops.forEach(drawOp);
    if (draft) drawOp(draft);
    undoBtn.disabled = ops.length === 0;
  }

  function schedule() {
    if (pending) return;
    const raf = doc.defaultView?.requestAnimationFrame ?? ((cb: FrameRequestCallback) => setTimeout(() => cb(0), 16));
    pending = raf(() => {
      pending = 0;
      paint();
    }) as number;
  }

  function toImage(e: PointerEvent | MouseEvent): Point {
    const r = canvas.getBoundingClientRect();
    const x = ((e.clientX - r.left) / (r.width || 1)) * W;
    const y = ((e.clientY - r.top) / (r.height || 1)) * H;
    return [Math.max(0, Math.min(W, x)), Math.max(0, Math.min(H, y))];
  }

  function undo() {
    commitText();
    ops.pop();
    paint();
  }

  function commitText() {
    const input = textInput;
    if (!input) return;
    textInput = null;
    const value = input.value.trim();
    const at = input.dataset.at?.split(',').map(Number) as Point | undefined;
    input.remove();
    if (value && at) {
      ops.push({ k: 'text', at, s: value });
      paint();
    }
  }

  function openText(e: PointerEvent) {
    commitText();
    const at = toImage(e);
    const sr = stage.getBoundingClientRect();
    const input = doc.createElement('input');
    input.type = 'text';
    input.placeholder = s.textPlaceholder;
    input.setAttribute('aria-label', s.text);
    input.dataset.at = `${Math.round(at[0])},${Math.round(at[1])}`;
    input.style.left = `${Math.max(0, e.clientX - sr.left)}px`;
    input.style.top = `${Math.max(0, e.clientY - sr.top - 4)}px`;
    input.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        commitText();
        canvas.focus();
      } else if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        textInput = null;
        input.remove();
      }
    });
    input.addEventListener('blur', () => setTimeout(commitText, 0));
    stage.append(input);
    textInput = input;
    setTimeout(() => input.focus(), 0);
  }

  canvas.tabIndex = -1;
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    if (tool === 'text') return openText(e);
    commitText();
    const p = toImage(e);
    draft = tool === 'draw' ? { k: 'draw', p: [p] } : { k: tool, a: p, b: p };
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      return schedule();
    }
    schedule();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!draft) return;
    const p = toImage(e);
    if (draft.k === 'draw') draft.p.push(p);
    else if (draft.k === 'arrow' || draft.k === 'blur') draft.b = p;
    schedule();
  });
  const finish = () => {
    if (!draft) return;
    const d = draft;
    draft = null;
    const min = lineWidth * 2;
    if (d.k === 'draw') ops.push(d);
    else if (d.k === 'arrow' && Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]) > min) ops.push(d);
    else if (d.k === 'blur' && Math.abs(d.b[0] - d.a[0]) > 4 && Math.abs(d.b[1] - d.a[1]) > 4) ops.push(d);
    paint();
  };
  canvas.addEventListener('pointerup', finish);
  canvas.addEventListener('pointercancel', finish);
  root.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && e.target !== textInput) {
      e.preventDefault();
      undo();
    }
  });

  function done() {
    commitText();
    draft = null;
    paint();
    const out = doc.createElement('canvas');
    out.width = W;
    out.height = H;
    out.getContext('2d')?.drawImage(canvas, 0, 0);
    opts.onDone({ canvas: out, state: JSON.parse(JSON.stringify(ops)) as unknown });
  }

  setTool('draw');
  paint();

  return {
    element: root,
    focus: () => toolButtons.get('draw')?.focus(),
    destroy: () => {
      textInput?.remove();
      textInput = null;
      root.remove();
    },
  };
}
