import { retentionModule } from '../retention/module';
import { RETENTION_GLOBAL } from '../retention/types';

(window as unknown as Record<string, unknown>)[RETENTION_GLOBAL] = retentionModule;
