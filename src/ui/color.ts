export function parseHex(color: string): [number, number, number] | null {
  const m = color.trim().match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return null;
  let hex = m[1]!;
  if (hex.length === 3) hex = hex.replace(/./g, (c) => c + c);
  const n = parseInt(hex, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function luminance([r, g, b]: [number, number, number]): number {
  const ch = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
}

export function brandTokens(color: string): { brand: string; onBrand: string; dark: boolean } | null {
  const rgb = parseHex(color);
  if (!rgb) return null;
  const l = luminance(rgb);
  return { brand: `rgb(${rgb.join(',')})`, onBrand: l > 0.45 ? '#14213D' : '#ffffff', dark: l < 0.06 };
}

export function contrastOn(rgb: [number, number, number]): string {
  const l = luminance(rgb);
  return (l + 0.05) / 0.0657 >= 1.05 / (l + 0.05) ? '#14213D' : '#ffffff';
}
