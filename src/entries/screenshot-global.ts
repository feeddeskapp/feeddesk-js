import { screenshotModule } from '../screenshot/module';
import { SCREENSHOT_GLOBAL } from '../screenshot/types';

(window as unknown as Record<string, unknown>)[SCREENSHOT_GLOBAL] = screenshotModule;
