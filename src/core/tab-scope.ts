import type { FeedbackType, TabId } from '../types';

export const TAB_IDS: TabId[] = ['feedback', 'board', 'roadmap', 'changelog', 'chat'];
export const FEEDBACK_TYPES: FeedbackType[] = ['bug', 'feature', 'general'];

export interface ShowOptions {
  tab?: TabId | FeedbackType;
  type?: FeedbackType;
  tabs?: TabId[];
  exclusive?: boolean;
}

export type ShowScopeOptions = Pick<ShowOptions, 'exclusive' | 'tabs'>;

export interface ShowRequest {
  target?: string;
  scope: TabId[] | null;
}

export interface TabScopeResolution {
  tabs: TabId[];
  restricted: boolean;
  fellBack: boolean;
}

export function normalizeTabs(tabs: readonly unknown[]): TabId[] {
  return tabs.filter((x, i): x is TabId => (TAB_IDS as unknown[]).includes(x) && tabs.indexOf(x) === i);
}

export function visibleTabs(features: Record<TabId, boolean>): TabId[] {
  return TAB_IDS.filter((id) => features[id]);
}

export function tabOf(target: string): string {
  return (FEEDBACK_TYPES as string[]).includes(target) ? 'feedback' : target;
}

export function showRequest(target?: string | ShowOptions | null, options?: ShowScopeOptions | null): ShowRequest {
  const o: ShowOptions = target && typeof target === 'object' ? { ...target, ...options } : { ...options, tab: (target ?? undefined) as TabId | undefined };
  const tab = o.type && (!o.tab || o.tab === 'feedback') ? o.type : o.tab;
  const scope = Array.isArray(o.tabs) ? normalizeTabs(o.tabs) : o.exclusive && tab ? normalizeTabs([tabOf(tab)]) : null;
  const first = tab ?? scope?.[0];
  return first ? { target: first, scope } : { scope };
}

export function resolveTabScope(visible: readonly TabId[], requested: readonly TabId[] | null): TabScopeResolution {
  const available = visible.length ? visible.slice() : (['feedback'] as TabId[]);
  if (!requested) return { tabs: available, restricted: false, fellBack: false };
  const tabs = normalizeTabs(requested).filter((id) => available.includes(id));
  if (!tabs.length) return { tabs: available, restricted: false, fellBack: true };
  return { tabs, restricted: true, fellBack: false };
}

export function supportTabs(requested: readonly TabId[] | null | undefined, visible: readonly TabId[] | null): TabId[] {
  if (!visible) return ['feedback'];
  const available = visible.length ? visible.slice() : (['feedback'] as TabId[]);
  return requested ? normalizeTabs(requested).filter((id) => available.includes(id)) : available;
}
