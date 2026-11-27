import { createScriptChunkLoader } from '../core/chunk-loader';
import { SCREENSHOT_GLOBAL, type ScreenshotLoader, type ScreenshotModule } from './types';

export function createScriptScreenshotLoader(baseUrl: string, doc: Document = document): ScreenshotLoader {
  return createScriptChunkLoader<ScreenshotModule>(`${baseUrl}feeddesk-screenshot.js`, SCREENSHOT_GLOBAL, doc);
}
