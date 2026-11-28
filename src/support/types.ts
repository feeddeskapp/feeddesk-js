import type { SupportSectionDeps, SupportSectionOptions } from '../ui/support';

export interface SupportHandle {
  render(): void;
  destroy(): void;
}

export interface SupportModule {
  mount(target: HTMLElement, options: SupportSectionOptions, deps: SupportSectionDeps): SupportHandle;
}

export type SupportLoader = () => Promise<SupportModule>;

export const SUPPORT_GLOBAL = '__feeddeskSupport';
