import { createAnnotator } from './annotator';
import { captureViewport } from './capture';
import type { ScreenshotModule } from './types';

export const screenshotModule: ScreenshotModule = {
  capture: (req) => captureViewport(req),
  createAnnotator,
};
