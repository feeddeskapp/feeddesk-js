export interface AnnotatorStrings {
  title: string;
  draw: string;
  arrow: string;
  text: string;
  blur: string;
  undo: string;
  textPlaceholder: string;
  done: string;
  cancel: string;
}

export interface AnnotationResult {
  canvas: HTMLCanvasElement;
  state: unknown;
}

export interface AnnotatorOptions {
  image: HTMLCanvasElement;
  state?: unknown;
  strings: AnnotatorStrings;
  onDone(result: AnnotationResult): void;
  onCancel(): void;
}

export interface Annotator {
  element: HTMLElement;
  focus(): void;
  destroy(): void;
}

export interface CaptureRequest {
  exclude: (node: Node) => boolean;
  maxSize: number;
}

export interface ScreenshotModule {
  capture(request: CaptureRequest): Promise<HTMLCanvasElement>;
  createAnnotator(options: AnnotatorOptions): Annotator;
}

export type ScreenshotLoader = () => Promise<ScreenshotModule>;

export const SCREENSHOT_GLOBAL = '__feeddeskScreenshot';
