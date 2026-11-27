import { domToCanvas } from 'modern-screenshot';
import type { CaptureRequest } from './types';

function background(doc: Document): string {
  const win = doc.defaultView!;
  for (const el of [doc.body, doc.documentElement]) {
    if (!el) continue;
    const c = win.getComputedStyle(el).backgroundColor;
    if (c && c !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(c)) return c;
  }
  return '#ffffff';
}

export async function captureViewport(req: CaptureRequest, doc: Document = document): Promise<HTMLCanvasElement> {
  const win = doc.defaultView!;
  const root = doc.documentElement;
  const vw = win.innerWidth;
  const vh = win.innerHeight;
  const fullW = Math.max(root.scrollWidth, vw);
  const fullH = Math.max(root.scrollHeight, vh);
  const scale = Math.min(win.devicePixelRatio || 1, req.maxSize / Math.max(vw, vh));
  const full = await domToCanvas(root, {
    width: fullW,
    height: fullH,
    scale,
    backgroundColor: background(doc),
    filter: (node) => !req.exclude(node),
    timeout: 15000,
    maximumCanvasSize: 16384,
  });
  const ratio = full.width / fullW;
  const out = doc.createElement('canvas');
  out.width = Math.max(1, Math.round(vw * ratio));
  out.height = Math.max(1, Math.round(vh * ratio));
  out.getContext('2d')?.drawImage(full, Math.round(win.scrollX * ratio), Math.round(win.scrollY * ratio), out.width, out.height, 0, 0, out.width, out.height);
  full.width = 0;
  full.height = 0;
  return out;
}
