import type { Translate } from '../../i18n/translator';
import type { AnnotationResult, Annotator, ScreenshotModule } from '../../screenshot/types';
import { h } from '../dom';
import type { View, ViewContext } from '../view';

export interface AnnotateViewOptions {
  module: ScreenshotModule;
  image: HTMLCanvasElement;
  state?: unknown;
  onDone(result: AnnotationResult): void;
}

export class AnnotateView implements View {
  readonly id = 'annotate';
  readonly wide = true;
  private annotator: Annotator | null = null;
  private ctx: ViewContext | null = null;

  constructor(private readonly opts: AnnotateViewOptions) {}

  title(t: Translate): string {
    return t('annotate.title');
  }

  render(ctx: ViewContext): HTMLElement {
    const { t } = ctx;
    this.ctx = ctx;
    this.annotator?.destroy();
    this.annotator = this.opts.module.createAnnotator({
      image: this.opts.image,
      state: this.opts.state,
      strings: {
        title: t('annotate.title'),
        draw: t('annotate.draw'),
        arrow: t('annotate.arrow'),
        text: t('annotate.text'),
        blur: t('annotate.blur'),
        undo: t('annotate.undo'),
        textPlaceholder: t('annotate.textPlaceholder'),
        done: t('annotate.done'),
        cancel: t('action.cancel'),
      },
      onDone: (result) => {
        this.opts.onDone(result);
        ctx.back();
      },
      onCancel: () => ctx.back(),
    });
    const wrap = h('div', { class: 'annot-host' }, this.annotator.element);
    queueMicrotask(() => this.annotator?.focus());
    return wrap;
  }

  onEscape(): boolean {
    this.ctx?.back();
    return true;
  }

  destroy(): void {
    this.annotator?.destroy();
    this.annotator = null;
  }
}
