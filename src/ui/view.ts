import type { Translate } from '../i18n/translator';

export interface ViewContext {
  readonly t: Translate;
  readonly root: ShadowRoot;
  readonly body: HTMLElement;
  readonly locale: string;
  navigate(view: View, options?: { replace?: boolean }): void;
  back(): void;
  close(): void;
  announce(message: string): void;
  setWide(wide: boolean): void;
  setHostHidden(hidden: boolean): void;
}

export interface View {
  readonly id: string;
  title(t: Translate): string;
  render(ctx: ViewContext): HTMLElement;
  onEscape?(): boolean;
  destroy?(): void;
  readonly wide?: boolean;
  readonly fill?: boolean;
  readonly terminal?: boolean;
}

export interface HomeEntry {
  readonly id: string;
  readonly icon: string;
  readonly titleKey: string;
  readonly descriptionKey: string;
  createView(): View;
}
