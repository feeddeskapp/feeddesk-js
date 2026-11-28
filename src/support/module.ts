import { SupportSection } from '../ui/support';
import type { SupportModule } from './types';

export const supportModule: SupportModule = {
  mount: (target, options, deps) => new SupportSection(target, options, deps),
};
