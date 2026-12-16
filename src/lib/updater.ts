import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";

export type UpdateCheckResult = {
  supported: boolean;
  updateAvailable: boolean;
  currentVersion: string;
  latestVersion: string;
  releaseNotes: string;
  apkUrl?: string;
  sha256?: string;
};

export type DownloadProgress = {
  progress: number;
  receivedBytes: number;
  totalBytes: number;
};

type NativeAppUpdater = {
  getAppVersion(): Promise<{ versionName: string; versionCode: number }>;
  checkForUpdate(opts?: { manifestUrl?: string }): Promise<Omit<UpdateCheckResult, "supported">>;
  downloadAndInstall(opts: { apkUrl: string; sha256?: string }): Promise<{
    needsInstallPermission?: boolean;
    installedPromptShown?: boolean;
  }>;
  addListener(
    eventName: "downloadProgress",
    listenerFunc: (data: DownloadProgress) => void,
  ): Promise<PluginListenerHandle>;
};

const AppUpdater = registerPlugin<NativeAppUpdater>("AppUpdater");

export const APP_VERSION = "1.0.0";

export function compareVersions(a: string, b: string): number {
  const pa = a.replace(/^v/i, "").split(".").map((x) => parseInt(x.replace(/\D.*$/, ""), 10) || 0);
  const pb = b.replace(/^v/i, "").split(".").map((x) => parseInt(x.replace(/\D.*$/, ""), 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const na = pa[i] ?? 0;
    const nb = pb[i] ?? 0;
    if (na > nb) return 1;
    if (na < nb) return -1;
  }
  return 0;
}

export function isInAppUpdaterSupported(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";
}

export async function getInstalledVersion(): Promise<string> {
  if (!isInAppUpdaterSupported()) return APP_VERSION;
  try {
    const res = await AppUpdater.getAppVersion();
    return res.versionName || APP_VERSION;
  } catch {
    return APP_VERSION;
  }
}

export async function checkForInAppUpdate(): Promise<UpdateCheckResult> {
  if (!isInAppUpdaterSupported()) {
    return {
      supported: false,
      updateAvailable: false,
      currentVersion: APP_VERSION,
      latestVersion: APP_VERSION,
      releaseNotes: "Direct APK updates are available in the Android app.",
    };
  }
  const res = await AppUpdater.checkForUpdate();
  return { ...res, supported: true };
}

export async function startInAppDownloadAndInstall(
  apkUrl: string,
  sha256: string | undefined,
  onProgress: (p: DownloadProgress) => void,
): Promise<{ needsInstallPermission: boolean }> {
  const handle = await AppUpdater.addListener("downloadProgress", onProgress);
  try {
    const res = await AppUpdater.downloadAndInstall({ apkUrl, sha256 });
    return { needsInstallPermission: Boolean(res.needsInstallPermission) };
  } finally {
    await handle.remove();
  }
}
