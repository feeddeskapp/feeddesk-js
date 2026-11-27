export const MAX_IMAGE_SIDE = 1600;

export function fitSize(width: number, height: number, max = MAX_IMAGE_SIDE): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((b) => resolve(b), type, quality);
    } catch {
      resolve(null);
    }
  });
}

export async function encodeImage(source: HTMLCanvasElement, max = MAX_IMAGE_SIDE): Promise<Blob> {
  let canvas = source;
  const size = fitSize(source.width, source.height, max);
  if (size.width !== source.width || size.height !== source.height) {
    canvas = source.ownerDocument.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    canvas.getContext('2d')?.drawImage(source, 0, 0, size.width, size.height);
  }
  const webp = await toBlob(canvas, 'image/webp', 0.82);
  if (webp && webp.type === 'image/webp') return webp;
  const jpeg = await toBlob(canvas, 'image/jpeg', 0.82);
  if (jpeg) return jpeg;
  throw new Error('Image encoding failed');
}
