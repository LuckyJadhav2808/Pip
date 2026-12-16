import { Capacitor } from "@capacitor/core";
import { SecureStoragePlugin } from "capacitor-secure-storage-plugin";

const PREFIX = "pip_sec_";

export async function setSecureItem(key: string, value: string): Promise<void> {
  const fullKey = `${PREFIX}${key}`;
  if (Capacitor.isNativePlatform()) {
    try {
      await SecureStoragePlugin.set({ key: fullKey, value });
      return;
    } catch {
      // fall through
    }
  }
  try {
    localStorage.setItem(fullKey, value);
  } catch {
    // ignore
  }
}

export async function getSecureItem(key: string): Promise<string | null> {
  const fullKey = `${PREFIX}${key}`;
  if (Capacitor.isNativePlatform()) {
    try {
      const res = await SecureStoragePlugin.get({ key: fullKey });
      return res.value ?? null;
    } catch {
      return null;
    }
  }
  try {
    return localStorage.getItem(fullKey);
  } catch {
    return null;
  }
}

export async function removeSecureItem(key: string): Promise<void> {
  const fullKey = `${PREFIX}${key}`;
  if (Capacitor.isNativePlatform()) {
    try {
      await SecureStoragePlugin.remove({ key: fullKey });
      return;
    } catch {
      // fall through
    }
  }
  try {
    localStorage.removeItem(fullKey);
  } catch {
    // ignore
  }
}
