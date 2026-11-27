import type { TabId } from '../types';

export type DeepLinkType = 'chat' | 'roadmap' | 'feedback' | 'changelog' | 'board' | 'survey' | 'offer';

export interface DeepLink {
  type: DeepLinkType;
  id: string | null;
}

const TYPES: readonly DeepLinkType[] = ['chat', 'roadmap', 'feedback', 'changelog', 'board', 'survey', 'offer'];

export function parseDeepLink(input: unknown): DeepLink | null {
  if (typeof input !== 'string') return null;
  const m = input.trim().match(/^feeddesk:\/\/([a-z_]+)(?:\/([^/?#]+))?\/?(?:[?#].*)?$/i);
  if (!m) return null;
  const type = m[1]!.toLowerCase() as DeepLinkType;
  if (!TYPES.includes(type)) return null;
  let id: string | null = null;
  if (m[2]) {
    try {
      id = decodeURIComponent(m[2]);
    } catch {
      return null;
    }
  }
  return { type, id };
}

export function tabForLink(link: DeepLink): TabId | null {
  switch (link.type) {
    case 'chat':
      return 'chat';
    case 'roadmap':
      return 'roadmap';
    case 'changelog':
      return 'changelog';
    case 'feedback':
      return 'feedback';
    case 'board':
      return 'board';
    default:
      return null;
  }
}
