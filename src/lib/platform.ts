import type { DevicePlatform } from '@/types/models';

export const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.0.0';
export const GITHUB_REPO = 'rahulhingve/deepJewellers';

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export function getDevicePlatform(): DevicePlatform {
  if (typeof navigator === 'undefined') return 'web';
  const ua = navigator.userAgent.toLowerCase();
  if (ua.includes('android')) return 'android';
  if (isTauriRuntime() || ua.includes('windows')) return 'windows';
  return 'web';
}

export async function openExternalLink(url: string): Promise<void> {
  if (isTauriRuntime()) {
    try {
      const { openUrl } = await import('@tauri-apps/plugin-opener');
      await openUrl(url);
      return;
    } catch {
      // fallback below
    }
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

/**
 * Save a text file (CSV / .djbackup) natively on Tauri or trigger browser download.
 */
export async function saveTextFile(
  defaultFileName: string,
  content: string,
  mimeType = 'text/plain;charset=utf-8'
): Promise<boolean> {
  if (isTauriRuntime() && getDevicePlatform() === 'windows') {
    try {
      const { save } = await import('@tauri-apps/plugin-dialog');
      const { writeTextFile } = await import('@tauri-apps/plugin-fs');
      const ext = defaultFileName.split('.').pop() || 'txt';
      const targetPath = await save({
        defaultPath: defaultFileName,
        filters: [{ name: ext.toUpperCase(), extensions: [ext] }],
      });
      if (!targetPath) return false;
      await writeTextFile(targetPath, content);
      return true;
    } catch {
      // fall through to browser download
    }
  }

  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = defaultFileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

export interface UpdateCheckResult {
  available: boolean;
  currentVersion: string;
  latestVersion: string;
  notes: string;
  downloadUrl: string;
  canAutoInstall: boolean;
}

function compareSemver(a: string, b: string): number {
  const pa = a.replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) > (pb[i] || 0)) return 1;
    if ((pa[i] || 0) < (pb[i] || 0)) return -1;
  }
  return 0;
}

export async function checkForUpdates(): Promise<UpdateCheckResult> {
  const platform = getDevicePlatform();

  // Desktop Windows Tauri native signed updater
  if (isTauriRuntime() && platform === 'windows') {
    try {
      const { check } = await import('@tauri-apps/plugin-updater');
      const update = await check();
      if (update) {
        return {
          available: true,
          currentVersion: APP_VERSION,
          latestVersion: update.version,
          notes: update.body || 'New improvements & bug fixes.',
          downloadUrl: `https://github.com/${GITHUB_REPO}/releases/latest`,
          canAutoInstall: true,
        };
      }
      return {
        available: false,
        currentVersion: APP_VERSION,
        latestVersion: APP_VERSION,
        notes: 'Aap latest version par hain!',
        downloadUrl: '',
        canAutoInstall: false,
      };
    } catch {
      // Fall back to GitHub Releases API check (e.g. before first signed release exists)
    }
  }

  // Android / Web / Fallback: Check GitHub Releases API
  const resp = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/releases/latest`, {
    headers: { Accept: 'application/vnd.github+json' },
  });
  if (!resp.ok) {
    return {
      available: false,
      currentVersion: APP_VERSION,
      latestVersion: APP_VERSION,
      notes: 'Abhi koi naya release publish nahi hua hai.',
      downloadUrl: '',
      canAutoInstall: false,
    };
  }
  const rel = (await resp.json()) as {
    tag_name?: string;
    body?: string;
    html_url?: string;
    assets?: { name: string; browser_download_url: string }[];
  };
  const latest = (rel.tag_name || APP_VERSION).replace(/^v/, '');
  const isNewer = compareSemver(latest, APP_VERSION) > 0;
  const assets = rel.assets || [];
  const apkAsset = assets.find((a) => a.name.toLowerCase().endsWith('.apk'));
  const exeAsset = assets.find((a) => a.name.toLowerCase().endsWith('.exe'));
  const preferredUrl =
    platform === 'android'
      ? apkAsset?.browser_download_url || rel.html_url || ''
      : exeAsset?.browser_download_url || rel.html_url || '';

  return {
    available: isNewer,
    currentVersion: APP_VERSION,
    latestVersion: latest,
    notes: rel.body || 'Latest improvements included.',
    downloadUrl: preferredUrl,
    canAutoInstall: false,
  };
}

export async function installDesktopUpdate(onProgress?: (pct: number) => void): Promise<void> {
  const { check } = await import('@tauri-apps/plugin-updater');
  const { relaunch } = await import('@tauri-apps/plugin-process');
  const update = await check();
  if (!update) return;
  let downloaded = 0;
  let total = 0;
  await update.downloadAndInstall((event) => {
    if (event.event === 'Started') {
      total = event.data.contentLength || 0;
      onProgress?.(5);
    } else if (event.event === 'Progress') {
      downloaded += event.data.chunkLength;
      if (total > 0) onProgress?.(Math.min(95, Math.round((downloaded / total) * 100)));
    } else if (event.event === 'Finished') {
      onProgress?.(100);
    }
  });
  await relaunch();
}
