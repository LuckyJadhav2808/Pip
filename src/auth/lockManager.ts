import { Capacitor } from "@capacitor/core";
import {
  constantTimeEqual,
  deriveSlowKeyHex,
  generateRecoveryPhrase,
  generateSaltHex,
  normalizeRecoveryPhrase,
  randomBytes,
  toHex,
} from "./crypto";
import { getSecureItem, removeSecureItem, setSecureItem } from "./secureStorage";

export type LockKind = "pin" | "passphrase";

export type ProfileSecurityConfig = {
  enabled: boolean;
  kind: LockKind;
  saltHex: string;
  verifierHex: string;
  recoverySaltHex: string;
  recoveryVerifierHex: string;
  biometricsEnabled: boolean;
  encryptDb: boolean;
  backgroundDelaySec: number; // 0 = immediate, 15, 60, 300
  autoLockMinutes: number; // 0 = off, 1, 5, 15, 30
  hideInSwitcher: boolean;
  failedAttempts: number;
  lockedUntilMs: number;
};

export const DEFAULT_SECURITY_CONFIG: ProfileSecurityConfig = {
  enabled: false,
  kind: "pin",
  saltHex: "",
  verifierHex: "",
  recoverySaltHex: "",
  recoveryVerifierHex: "",
  biometricsEnabled: false,
  encryptDb: false,
  backgroundDelaySec: 0,
  autoLockMinutes: 5,
  hideInSwitcher: true,
  failedAttempts: 0,
  lockedUntilMs: 0,
};

function cfgKey(profileId: string): string {
  return `cfg_${profileId}`;
}

function dbSecretKey(profileId: string): string {
  return `dbkey_${profileId}`;
}

export async function getSecurityConfig(profileId: string): Promise<ProfileSecurityConfig> {
  const raw = await getSecureItem(cfgKey(profileId));
  if (!raw) return { ...DEFAULT_SECURITY_CONFIG };
  try {
    return { ...DEFAULT_SECURITY_CONFIG, ...(JSON.parse(raw) as Partial<ProfileSecurityConfig>) };
  } catch {
    return { ...DEFAULT_SECURITY_CONFIG };
  }
}

export async function saveSecurityConfig(profileId: string, cfg: ProfileSecurityConfig): Promise<void> {
  await setSecureItem(cfgKey(profileId), JSON.stringify(cfg));
}

export async function getDbEncryptionKey(profileId: string): Promise<string | undefined> {
  const key = await getSecureItem(dbSecretKey(profileId));
  return key ?? undefined;
}

export function validatePasscodeFormat(passcode: string, kind: LockKind): string | null {
  if (kind === "pin") {
    if (!/^\d{4,6}$/.test(passcode)) return "PIN must be 4 to 6 digits.";
    return null;
  }
  if (passcode.length < 6) return "Passphrase must be at least 6 characters.";
  return null;
}

export function computeBackoffMs(failedAttempts: number): number {
  if (failedAttempts < 3) return 0;
  const exp = Math.min(failedAttempts - 3, 6);
  return Math.min(300_000, 5_000 * Math.pow(2, exp));
}

export async function setupPasscode(
  profileId: string,
  passcode: string,
  kind: LockKind,
  options?: { encryptDb?: boolean; biometricsEnabled?: boolean },
): Promise<{ recoveryPhrase: string; config: ProfileSecurityConfig }> {
  const err = validatePasscodeFormat(passcode, kind);
  if (err) throw new Error(err);

  const existing = await getSecurityConfig(profileId);
  const saltHex = generateSaltHex();
  const verifierHex = await deriveSlowKeyHex(passcode, saltHex);

  const recoveryPhrase = generateRecoveryPhrase(12);
  const recoverySaltHex = generateSaltHex();
  const recoveryVerifierHex = await deriveSlowKeyHex(normalizeRecoveryPhrase(recoveryPhrase), recoverySaltHex);

  const encryptDb = options?.encryptDb ?? existing.encryptDb;
  if (encryptDb) {
    const existingKey = await getSecureItem(dbSecretKey(profileId));
    if (!existingKey) {
      await setSecureItem(dbSecretKey(profileId), toHex(randomBytes(32)));
    }
  }

  const next: ProfileSecurityConfig = {
    ...existing,
    enabled: true,
    kind,
    saltHex,
    verifierHex,
    recoverySaltHex,
    recoveryVerifierHex,
    biometricsEnabled: options?.biometricsEnabled ?? existing.biometricsEnabled,
    encryptDb,
    failedAttempts: 0,
    lockedUntilMs: 0,
  };
  await saveSecurityConfig(profileId, next);
  return { recoveryPhrase, config: next };
}

export async function verifyPasscode(
  profileId: string,
  passcode: string,
  nowMs: number = Date.now(),
): Promise<{ ok: boolean; waitMs: number; failedAttempts: number }> {
  const cfg = await getSecurityConfig(profileId);
  if (!cfg.enabled) return { ok: true, waitMs: 0, failedAttempts: 0 };

  if (cfg.lockedUntilMs > nowMs) {
    return { ok: false, waitMs: cfg.lockedUntilMs - nowMs, failedAttempts: cfg.failedAttempts };
  }

  const derived = await deriveSlowKeyHex(passcode, cfg.saltHex);
  const match = constantTimeEqual(derived, cfg.verifierHex);

  if (match) {
    if (cfg.failedAttempts !== 0 || cfg.lockedUntilMs !== 0) {
      await saveSecurityConfig(profileId, { ...cfg, failedAttempts: 0, lockedUntilMs: 0 });
    }
    return { ok: true, waitMs: 0, failedAttempts: 0 };
  }

  const nextFailed = cfg.failedAttempts + 1;
  const backoff = computeBackoffMs(nextFailed);
  const lockedUntilMs = backoff > 0 ? nowMs + backoff : 0;
  await saveSecurityConfig(profileId, { ...cfg, failedAttempts: nextFailed, lockedUntilMs });
  return { ok: false, waitMs: backoff, failedAttempts: nextFailed };
}

export async function verifyRecoveryPhrase(profileId: string, phrase: string): Promise<boolean> {
  const cfg = await getSecurityConfig(profileId);
  if (!cfg.enabled || !cfg.recoveryVerifierHex) return false;
  const derived = await deriveSlowKeyHex(normalizeRecoveryPhrase(phrase), cfg.recoverySaltHex);
  return constantTimeEqual(derived, cfg.recoveryVerifierHex);
}

export async function resetPasscodeWithRecovery(
  profileId: string,
  phrase: string,
  newPasscode: string,
  newKind: LockKind,
): Promise<{ recoveryPhrase: string; config: ProfileSecurityConfig }> {
  const valid = await verifyRecoveryPhrase(profileId, phrase);
  if (!valid) throw new Error("Recovery phrase does not match.");
  return setupPasscode(profileId, newPasscode, newKind);
}

export async function changePasscode(
  profileId: string,
  oldPasscode: string,
  newPasscode: string,
  newKind: LockKind,
  onRekey?: (newKeyHex: string) => Promise<void>,
): Promise<{ recoveryPhrase: string; config: ProfileSecurityConfig }> {
  const res = await verifyPasscode(profileId, oldPasscode);
  if (!res.ok) {
    throw new Error(res.waitMs > 0 ? `Too many attempts. Wait ${Math.ceil(res.waitMs / 1000)}s.` : "Current passcode is incorrect.");
  }
  const existing = await getSecurityConfig(profileId);
  if (existing.encryptDb) {
    const freshKey = toHex(randomBytes(32));
    if (onRekey) await onRekey(freshKey);
    await setSecureItem(dbSecretKey(profileId), freshKey);
  }
  return setupPasscode(profileId, newPasscode, newKind);
}

export async function removePasscode(profileId: string, currentPasscode: string): Promise<void> {
  const res = await verifyPasscode(profileId, currentPasscode);
  if (!res.ok) {
    throw new Error(res.waitMs > 0 ? `Too many attempts. Wait ${Math.ceil(res.waitMs / 1000)}s.` : "Current passcode is incorrect.");
  }
  await saveSecurityConfig(profileId, { ...DEFAULT_SECURITY_CONFIG });
  await removeSecureItem(dbSecretKey(profileId));
}

export async function wipeProfileSecurity(profileId: string): Promise<void> {
  await removeSecureItem(cfgKey(profileId));
  await removeSecureItem(dbSecretKey(profileId));
}

export async function checkBiometricsAvailable(): Promise<{ available: boolean; reason?: string }> {
  if (!Capacitor.isNativePlatform()) {
    return { available: false, reason: "Biometrics require the native iOS or Android app." };
  }
  try {
    const { BiometricAuth } = await import("@aparajita/capacitor-biometric-auth");
    const info = await BiometricAuth.checkBiometry();
    return { available: info.isAvailable, reason: info.reason };
  } catch {
    return { available: false, reason: "Biometric hardware unavailable." };
  }
}

export async function authenticateWithBiometrics(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  try {
    const { BiometricAuth } = await import("@aparajita/capacitor-biometric-auth");
    await BiometricAuth.authenticate({
      reason: "Unlock Pip",
      cancelTitle: "Use passcode",
      allowDeviceCredential: false,
    });
    return true;
  } catch {
    return false;
  }
}
