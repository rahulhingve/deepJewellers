import type { DevicePlatform } from '@/types/models';

export const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.1.0';
export const GITHUB_REPO = 'rahulhingve/deepJewellers';

export interface AndroidNativeBridge {
  printHtml: (html: string, jobName: string) => void;
  sharePdfBase64: (base64Pdf: string, fileName: string, greetingText: string, phone: string) => void;
  saveFileToDownloads: (base64Data: string, fileName: string, mimeType: string) => string;
}

declare global {
  interface Window {
    AndroidBridge?: AndroidNativeBridge;
  }
}

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export function hasAndroidBridge(): boolean {
  return typeof window !== 'undefined' && Boolean(window.AndroidBridge);
}

export function getDevicePlatform(): DevicePlatform {
  if (typeof navigator === 'undefined') return 'web';
  const ua = navigator.userAgent.toLowerCase();
  if (ua.includes('android') || hasAndroidBridge()) return 'android';
  if (isTauriRuntime() || ua.includes('windows')) return 'windows';
  return 'web';
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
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
 * Saves binary bytes (PDF / backup) directly to Downloads/DeepJewellers on Windows & Android,
 * or triggers browser download. Returns saved display path/status.
 */
export async function saveBinaryToDownloads(
  fileName: string,
  bytes: Uint8Array,
  mimeType: string,
  revealOnDesktop = false
): Promise<{ saved: boolean; location: string }> {
  // 1) Android native bridge -> MediaStore Downloads/DeepJewellers/
  if (hasAndroidBridge() && window.AndroidBridge?.saveFileToDownloads) {
    try {
      const b64 = bytesToBase64(bytes);
      const savedPath = window.AndroidBridge.saveFileToDownloads(b64, fileName, mimeType);
      return { saved: true, location: savedPath || `Downloads/DeepJewellers/${fileName}` };
    } catch {
      // fall through
    }
  }

  // 2) Windows Tauri -> C:\Users\<user>\Downloads\DeepJewellers\<fileName>
  if (isTauriRuntime() && getDevicePlatform() === 'windows') {
    try {
      const { downloadDir, join } = await import('@tauri-apps/api/path');
      const { mkdir, writeFile } = await import('@tauri-apps/plugin-fs');
      const dlDir = await downloadDir();
      const folder = await join(dlDir, 'DeepJewellers');
      await mkdir(folder, { recursive: true });
      const fullPath = await join(folder, fileName);
      await writeFile(fullPath, bytes);

      if (revealOnDesktop) {
        try {
          const { revealItemInDir } = await import('@tauri-apps/plugin-opener');
          await revealItemInDir(fullPath);
        } catch {
          // non-fatal if Explorer reveal fails
        }
      }
      return { saved: true, location: fullPath };
    } catch {
      // fall through to save dialog / browser download
    }
  }

  // 3) Browser fallback download
  const blob = new Blob([bytes as BlobPart], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return { saved: true, location: `Downloads/${fileName}` };
}

/**
 * Saves a UTF-8 text file (JSON backup / CSV report) directly to Downloads/DeepJewellers.
 */
export async function saveTextToDownloads(
  fileName: string,
  content: string,
  mimeType = 'application/json;charset=utf-8',
  revealOnDesktop = false
): Promise<{ saved: boolean; location: string }> {
  const bytes = new TextEncoder().encode(content);
  return saveBinaryToDownloads(fileName, bytes, mimeType, revealOnDesktop);
}

/**
 * Shares a real PDF bill via WhatsApp with ONLY a clean short greeting (no ugly amount dump).
 * - Android: Native FileProvider Intent attaches the actual PDF directly to WhatsApp / Share sheet.
 * - Windows: Auto-saves PDF to Downloads/DeepJewellers, highlights file in Explorer, and opens WhatsApp chat.
 */
export async function sharePdfViaWhatsApp(params: {
  pdfBytes: Uint8Array;
  fileName: string;
  phone: string;
  greeting: string;
}): Promise<{ mode: 'android_native' | 'windows_saved' | 'web_share' | 'web_fallback'; location?: string }> {
  const cleanPhone = params.phone.replace(/\D/g, '');
  const waPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;

  // 1) Android native bridge -> Direct PDF share to WhatsApp / Share Sheet
  if (hasAndroidBridge() && window.AndroidBridge?.sharePdfBase64) {
    const b64 = bytesToBase64(params.pdfBytes);
    window.AndroidBridge.sharePdfBase64(b64, params.fileName, params.greeting, waPhone);
    return { mode: 'android_native' };
  }

  // 2) Web Share Level 2 (modern mobile browsers / PWAs)
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function' && !isTauriRuntime()) {
    try {
      const file = new File([params.pdfBytes as BlobPart], params.fileName, { type: 'application/pdf' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], text: params.greeting, title: params.fileName });
        return { mode: 'web_share' };
      }
    } catch {
      // user cancelled or unsupported — fall through cleanly
    }
  }

  // 3) Windows Desktop Tauri & Desktop Browser:
  //    Save real PDF to Downloads/DeepJewellers + highlight in Explorer + open WhatsApp with short greeting
  const res = await saveBinaryToDownloads(params.fileName, params.pdfBytes, 'application/pdf', true);
  const waUrl = waPhone
    ? `https://wa.me/${waPhone}?text=${encodeURIComponent(params.greeting)}`
    : `https://wa.me/?text=${encodeURIComponent(params.greeting)}`;
  await openExternalLink(waUrl);

  return {
    mode: isTauriRuntime() ? 'windows_saved' : 'web_fallback',
    location: res.location,
  };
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
        notes: 'You are on the latest version.',
        downloadUrl: '',
        canAutoInstall: false,
      };
    } catch {
      // fall through to GitHub API
    }
  }

  const resp = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/releases/latest`, {
    headers: { Accept: 'application/vnd.github+json' },
  });
  if (!resp.ok) {
    return {
      available: false,
      currentVersion: APP_VERSION,
      latestVersion: APP_VERSION,
      notes: 'No release found yet.',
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
  const apkAsset = assets.find((a) => a.name.toLowerCase().endsWith('.apk') && !a.name.includes('aligned'));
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
