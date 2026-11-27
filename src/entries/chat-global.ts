import { chatModule } from '../chat/module';
import { CHAT_GLOBAL } from '../chat/types';

(window as unknown as Record<string, unknown>)[CHAT_GLOBAL] = chatModule;
