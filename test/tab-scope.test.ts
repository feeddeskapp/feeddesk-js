import { describe, expect, it } from 'vitest';
import { normalizeTabs, resolveTabScope, showRequest, supportTabs, visibleTabs } from '../src/core/tab-scope';

describe('resolveTabScope', () => {
  it('intersects requested tabs with visible tabs in the requested order without duplicates', () => {
    expect(resolveTabScope(['feedback', 'board', 'roadmap', 'chat'], ['chat', 'feedback', 'chat', 'changelog'])).toEqual({ tabs: ['chat', 'feedback'], restricted: true, fellBack: false });
  });

  it('falls back to all visible tabs when the intersection is empty', () => {
    expect(resolveTabScope(['feedback', 'board'], ['chat'])).toEqual({ tabs: ['feedback', 'board'], restricted: false, fellBack: true });
    expect(resolveTabScope(['feedback', 'board'], [])).toEqual({ tabs: ['feedback', 'board'], restricted: false, fellBack: true });
  });

  it('is unrestricted without a request and treats no visible tabs as feedback', () => {
    expect(resolveTabScope(['feedback', 'chat'], null)).toEqual({ tabs: ['feedback', 'chat'], restricted: false, fellBack: false });
    expect(resolveTabScope([], ['feedback'])).toEqual({ tabs: ['feedback'], restricted: true, fellBack: false });
  });

  it('keeps a single restricted tab so the tab bar hides', () => {
    const r = resolveTabScope(['feedback', 'board', 'roadmap'], ['roadmap']);
    expect(r.tabs).toEqual(['roadmap']);
    expect(r.restricted).toBe(true);
  });
});

describe('showRequest', () => {
  it('keeps plain calls unrestricted', () => {
    expect(showRequest()).toEqual({ scope: null });
    expect(showRequest('board')).toEqual({ target: 'board', scope: null });
    expect(showRequest('bug', { exclusive: false })).toEqual({ target: 'bug', scope: null });
  });

  it('restricts exclusive calls to the tab, mapping feedback types to the feedback tab', () => {
    expect(showRequest('roadmap', { exclusive: true })).toEqual({ target: 'roadmap', scope: ['roadmap'] });
    expect(showRequest('bug', { exclusive: true })).toEqual({ target: 'bug', scope: ['feedback'] });
    expect(showRequest({ tab: 'feedback', type: 'feature', exclusive: true })).toEqual({ target: 'feature', scope: ['feedback'] });
  });

  it('selects the first requested tab for a tabs list', () => {
    expect(showRequest({ tabs: ['chat', 'feedback', 'chat'] })).toEqual({ target: 'chat', scope: ['chat', 'feedback'] });
    expect(showRequest({ tabs: ['nope' as never] })).toEqual({ scope: [] });
  });
});

describe('supportTabs', () => {
  it('shows only feedback while the config is unknown', () => {
    expect(supportTabs(undefined, null)).toEqual(['feedback']);
    expect(supportTabs(['chat'], null)).toEqual(['feedback']);
  });

  it('shows feedback when the config has no visible tabs', () => {
    expect(supportTabs(undefined, [])).toEqual(['feedback']);
  });

  it('filters requested tabs by visibility in the requested order', () => {
    expect(supportTabs(undefined, ['feedback', 'board', 'chat'])).toEqual(['feedback', 'board', 'chat']);
    expect(supportTabs(['chat', 'roadmap', 'feedback', 'chat'], ['feedback', 'board', 'chat'])).toEqual(['chat', 'feedback']);
  });

  it('returns nothing when no requested tab is visible', () => {
    expect(supportTabs(['chat'], ['feedback'])).toEqual([]);
  });
});

describe('helpers', () => {
  it('lists visible tabs in widget order and drops unknown ids', () => {
    expect(visibleTabs({ feedback: true, board: false, roadmap: true, changelog: false, chat: true })).toEqual(['feedback', 'roadmap', 'chat']);
    expect(normalizeTabs(['chat', 'x', 'chat', 'board'])).toEqual(['chat', 'board']);
  });
});
