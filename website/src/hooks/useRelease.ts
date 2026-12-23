import { useEffect, useState } from 'react';

export interface ReleaseInfo {
  version: string;
  setupUrl: string;
  setupSizeMB: string | null;
  portableUrl: string;
  portableSizeMB: string | null;
  totalDownloads: number;
  releasePageUrl: string;
  loadedFromApi: boolean;
}

const FALLBACK_URL = 'https://github.com/Karahan-code/Test/releases/latest';
const API_URL = 'https://api.github.com/repos/Karahan-code/Test/releases/latest';
const CACHE_KEY = 'test-gh-release-v1';
const CACHE_TTL_MS = 10 * 60 * 1000;

const FALLBACK_RELEASE: ReleaseInfo = {
  version: 'v1.7.0',
  setupUrl: FALLBACK_URL,
  setupSizeMB: null,
  portableUrl: FALLBACK_URL,
  portableSizeMB: null,
  totalDownloads: 0,
  releasePageUrl: FALLBACK_URL,
  loadedFromApi: false,
};

interface GhAsset {
  name?: string;
  browser_download_url?: string;
  size?: number;
  download_count?: number;
}

interface GhReleasePayload {
  tag_name?: string;
  html_url?: string;
  assets?: GhAsset[];
}

function fmtSizeMB(bytes?: number): string | null {
  if (!bytes || bytes <= 0) return null;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function useRelease(): ReleaseInfo {
  const [info, setInfo] = useState<ReleaseInfo>(() => {
    try {
      const raw = sessionStorage.getItem(CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { ts: number; data: ReleaseInfo };
        if (parsed && Date.now() - parsed.ts < CACHE_TTL_MS && parsed.data?.version) {
          return parsed.data;
        }
      }
    } catch {
      /* ignore sessionStorage errors */
    }
    return FALLBACK_RELEASE;
  });

  useEffect(() => {
    if (info.loadedFromApi) return;
    let cancelled = false;

    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 7000);

    fetch(API_URL, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: controller.signal,
    })
      .then((res) => (res.ok ? (res.json() as Promise<GhReleasePayload>) : null))
      .then((payload) => {
        if (cancelled || !payload || !payload.tag_name) return;
        const assets = Array.isArray(payload.assets) ? payload.assets : [];
        const releasePageUrl = payload.html_url || FALLBACK_URL;

        const setupAsset = assets.find(
          (a) =>
            typeof a.name === 'string' &&
            /\.exe$/i.test(a.name) &&
            /(setup|nsis)/i.test(a.name) &&
            !/portable/i.test(a.name)
        );
        const portableAsset = assets.find(
          (a) => typeof a.name === 'string' && /\.exe$/i.test(a.name) && /portable/i.test(a.name)
        );
        const totalDownloads = assets.reduce(
          (sum, a) => sum + (typeof a.download_count === 'number' ? a.download_count : 0),
          0
        );

        const next: ReleaseInfo = {
          version: payload.tag_name.startsWith('v') ? payload.tag_name : `v${payload.tag_name}`,
          setupUrl: setupAsset?.browser_download_url || releasePageUrl,
          setupSizeMB: fmtSizeMB(setupAsset?.size),
          portableUrl: portableAsset?.browser_download_url || releasePageUrl,
          portableSizeMB: fmtSizeMB(portableAsset?.size),
          totalDownloads,
          releasePageUrl,
          loadedFromApi: true,
        };

        setInfo(next);
        try {
          sessionStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), data: next }));
        } catch {
          /* ignore */
        }
      })
      .catch(() => {
        /* Graceful fallback to GitHub releases page without error UI */
      })
      .finally(() => window.clearTimeout(timer));

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [info.loadedFromApi]);

  return info;
}
