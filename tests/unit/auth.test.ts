import { describe, it, expect, beforeEach } from "vitest";
import {
  aesGcmDecrypt,
  aesGcmEncrypt,
  constantTimeEqual,
  deriveSlowKeyHex,
  generateSaltHex,
} from "@/auth/crypto";
import {
  authenticateWithBiometrics,
  changePasscode,
  checkBiometricsAvailable,
  computeBackoffMs,
  getSecurityConfig,
  removePasscode,
  resetPasscodeWithRecovery,
  saveSecurityConfig,
  setupPasscode,
  verifyPasscode,
  verifyRecoveryPhrase,
  wipeProfileSecurity,
} from "@/auth/lockManager";

describe("Local auth & cryptography", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("derives slow KDF verifiers with per-user salt and constant-time equality", async () => {
    const s1 = generateSaltHex();
    const s2 = generateSaltHex();
    const h1 = await deriveSlowKeyHex("1234", s1, 1);
    const h2 = await deriveSlowKeyHex("1234", s2, 1);
    expect(h1).not.toBe(h2);
    expect(constantTimeEqual(h1, h1)).toBe(true);
    expect(constantTimeEqual(h1, h2)).toBe(false);
  });

  it("encrypts and decrypts payloads with AES-256-GCM", async () => {
    const plain = new TextEncoder().encode("hello pip");
    const enc = await aesGcmEncrypt(plain, "passphrase123");
    const dec = await aesGcmDecrypt(enc, "passphrase123");
    expect(new TextDecoder().decode(dec)).toBe("hello pip");
    await expect(aesGcmDecrypt(enc, "wrong")).rejects.toThrow();
  });

  it("sets up PIN, throttles failed attempts, and supports recovery phrase & change/remove", async () => {
    const pid = "profile-auth-1";
    const { recoveryPhrase } = await setupPasscode(pid, "2468", "pin", { encryptDb: true });
    expect(recoveryPhrase.split(" ").length).toBe(12);

    const ok = await verifyPasscode(pid, "2468");
    expect(ok.ok).toBe(true);

    // 3 failed attempts trigger exponential backoff
    expect(computeBackoffMs(1)).toBe(0);
    expect(computeBackoffMs(3)).toBe(5000);
    expect(computeBackoffMs(4)).toBe(10000);

    const f1 = await verifyPasscode(pid, "0000", 1000);
    const f2 = await verifyPasscode(pid, "0000", 2000);
    const f3 = await verifyPasscode(pid, "0000", 3000);
    expect(f1.ok).toBe(false);
    expect(f2.ok).toBe(false);
    expect(f3.waitMs).toBeGreaterThanOrEqual(5000);

    // Recovery phrase resets passcode
    expect(await verifyRecoveryPhrase(pid, recoveryPhrase)).toBe(true);
    expect(await verifyRecoveryPhrase(pid, "wrong phrase words")).toBe(false);

    await resetPasscodeWithRecovery(pid, recoveryPhrase, "1357", "pin");
    expect((await verifyPasscode(pid, "1357")).ok).toBe(true);

    await changePasscode(pid, "1357", "my-long-pass", "passphrase");
    expect((await verifyPasscode(pid, "my-long-pass")).ok).toBe(true);

    await removePasscode(pid, "my-long-pass");
    expect((await getSecurityConfig(pid)).enabled).toBe(false);

    const bio = await checkBiometricsAvailable();
    expect(bio.available).toBe(false);
    expect(await authenticateWithBiometrics()).toBe(false);
    const cfg = await getSecurityConfig(pid);
    await saveSecurityConfig(pid, { ...cfg, autoLockMinutes: 10 });
    expect((await getSecurityConfig(pid)).autoLockMinutes).toBe(10);

    await wipeProfileSecurity(pid);
  });
});
