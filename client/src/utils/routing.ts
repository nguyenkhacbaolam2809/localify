import type { SmartPlaylistKind } from '@localify/shared';

export type SortBy = 'title' | 'artist' | 'album' | 'plays' | 'recent';

export type ActiveTab =
  | { kind: 'library' }
  | { kind: 'artists' }
  | { kind: 'albums' }
  | { kind: 'recent' }
  | { kind: 'folders' }
  | { kind: 'youtube' }
  | { kind: 'smart'; smartKind: SmartPlaylistKind }
  | { kind: 'playlist'; playlistId: number };

const SORT_OPTIONS = new Set<string>(['title', 'artist', 'album', 'plays', 'recent']);
const SMART_KINDS = new Set<string>(['favorites', 'most-played', 'recently-added']);

export function isSortBy(value: string): value is SortBy {
  return SORT_OPTIONS.has(value);
}

function isSmartKind(value: string): value is SmartPlaylistKind {
  return SMART_KINDS.has(value);
}

export function parseTabFromPathname(pathname: string): ActiveTab {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/' || clean === '/library') return { kind: 'library' };
  if (clean === '/artists') return { kind: 'artists' };
  if (clean === '/albums') return { kind: 'albums' };
  if (clean === '/recent') return { kind: 'recent' };
  if (clean === '/folders') return { kind: 'folders' };
  if (clean === '/youtube') return { kind: 'youtube' };

  if (clean.startsWith('/smart/')) {
    const kind = clean.slice('/smart/'.length);
    if (isSmartKind(kind)) {
      return { kind: 'smart', smartKind: kind };
    }
  }

  if (clean.startsWith('/playlists/')) {
    const rawId = clean.slice('/playlists/'.length);
    const playlistId = Number(rawId);
    if (rawId !== '' && Number.isInteger(playlistId) && playlistId > 0) {
      return { kind: 'playlist', playlistId };
    }
  }

  return { kind: 'library' };
}

export function tabToPathname(tab: ActiveTab): string {
  switch (tab.kind) {
    case 'library':
      return '/';
    case 'artists':
      return '/artists';
    case 'albums':
      return '/albums';
    case 'recent':
      return '/recent';
    case 'folders':
      return '/folders';
    case 'youtube':
      return '/youtube';
    case 'smart':
      return `/smart/${tab.smartKind}`;
    case 'playlist':
      return `/playlists/${tab.playlistId}`;
  }
}
