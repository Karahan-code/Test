import { useEffect, useState } from 'react';

export interface ChangelogRelease {
  tag: string;
  name: string;
  publishedAt: string;
  htmlUrl: string;
  bullets: string[];
}

export interface ChangelogState {
  releases: ChangelogRelease[];
  loadedFromApi: boolean;
}

const API_URL = 'https://api.github.com/repos/Karahan-code/Test/releases?per_page=5';
const RELEASES_URL = 'https://github.com/Karahan-code/Test/releases';
const CACHE_KEY = 'test-gh-changelog-v1';
const CACHE_TTL_MS = 10 * 60 * 1000;

interface GhReleaseItem {
  tag_name?: string;
  name?: string;
  published_at?: string;
  html_url?: string;
  body?: string;
  draft?: boolean;
}

/**
 * Safely parses markdown release notes into plain text bullet strings (NO HTML rendering).
 */
export function parseReleaseBullets(body?: string, maxBullets = 7): string[] {
  if (!body) return [];
  const lines = String(body)
    .replace(/\r\n?/g, '\n')
    .split('\n');
  const bullets: string[] = [];

  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    // Skip markdown horizontal rules and pure links/headers
    if (/^[-*_]{3,}$/.test(trimmed)) continue;
    if (/^#{1,6}\s+/.test(trimmed)) continue;

    const bulletMatch = trimmed.match(/^(?:[-*•+]|\d+\.)\s+(.+)$/);
    if (!bulletMatch) continue;

    let clean = bulletMatch[1]
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/\*([^*]+)\*/g, '$1')
      .replace(/__([^_]+)__/g, '$1')
      .replace(/<\/?[^>]+>/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (clean.length >= 4) {
      bullets.push(clean);
      if (bullets.length >= maxBullets) break;
    }
  }

  return bullets;
}

export function useChangelog(): ChangelogState {
  const [state, setState] = useState<ChangelogState>(() => {
    try {
      const raw = sessionStorage.getItem(CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { ts: number; releases: ChangelogRelease[] };
        if (parsed && Date.now() - parsed.ts < CACHE_TTL_MS && Array.isArray(parsed.releases) && parsed.releases.length) {
          return { releases: parsed.releases, loadedFromApi: true };
        }
      }
    } catch {
      /* ignore sessionStorage errors */
    }
    return { releases: [], loadedFromApi: false };
  });

  useEffect(() => {
    if (state.loadedFromApi) return;
    let cancelled = false;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 7000);

    fetch(API_URL, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: controller.signal,
    })
      .then((res) => (res.ok ? (res.json() as Promise<GhReleaseItem[]>) : null))
      .then((items) => {
        if (cancelled || !Array.isArray(items)) return;
        const parsed: ChangelogRelease[] = items
          .filter((it) => !it.draft && it.tag_name)
          .slice(0, 5)
          .map((it) => {
            const tag = String(it.tag_name || '').startsWith('v') ? String(it.tag_name) : `v${it.tag_name}`;
            return {
              tag,
              name: String(it.name || tag).trim(),
              publishedAt: String(it.published_at || ''),
              htmlUrl: String(it.html_url || RELEASES_URL),
              bullets: parseReleaseBullets(it.body, 7),
            };
          });
        if (!parsed.length) return;
        setState({ releases: parsed, loadedFromApi: true });
        try {
          sessionStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), releases: parsed }));
        } catch {
          /* ignore */
        }
      })
      .catch(() => {
        /* Graceful static fallback rendered by ChangelogSection */
      })
      .finally(() => window.clearTimeout(timer));

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [state.loadedFromApi]);

  return state;
}
