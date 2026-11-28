import { supportModule } from '../support/module';
import { SUPPORT_GLOBAL } from '../support/types';

(window as unknown as Record<string, unknown>)[SUPPORT_GLOBAL] = supportModule;
