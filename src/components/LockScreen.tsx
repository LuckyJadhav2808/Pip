import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Fingerprint, KeyRound, Lock, ShieldAlert, Trash2 } from "lucide-react";
import {
  authenticateWithBiometrics,
  resetPasscodeWithRecovery,
  verifyPasscode,
  type LockKind,
} from "@/auth/lockManager";
import { useApp } from "@/lib/store";
import { Pip } from "./Pip";
import { Button, Chip, Sheet } from "./ui";

export function LockScreen() {
  const {
    profileId,
    profiles,
    security,
    settings,
    unlock,
    switchProfile,
    eraseCurrentProfile,
    refreshSecurity,
  } = useApp();

  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [waitSec, setWaitSec] = useState(0);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotMode, setForgotMode] = useState<"phrase" | "erase">("phrase");
  const [phrase, setPhrase] = useState("");
  const [newCode, setNewCode] = useState("");
  const [newKind, setNewKind] = useState<LockKind>("pin");
  const [typedErase, setTypedErase] = useState("");

  useEffect(() => {
    const updateWait = () => {
      const rem = Math.max(0, Math.ceil((security.lockedUntilMs - Date.now()) / 1000));
      setWaitSec(rem);
    };
    updateWait();
    const id = setInterval(updateWait, 500);
    return () => clearInterval(id);
  }, [security.lockedUntilMs]);

  useEffect(() => {
    if (security.biometricsEnabled) {
      void authenticateWithBiometrics().then((ok) => {
        if (ok) unlock();
      });
    }
  }, [security.biometricsEnabled, unlock]);

  const submit = async (val = code) => {
    if (!val || busy || waitSec > 0) return;
    setBusy(true);
    setError(null);
    try {
      const res = await verifyPasscode(profileId, val);
      await refreshSecurity();
      if (res.ok) {
        setCode("");
        unlock();
      } else {
        setCode("");
        if (res.waitMs > 0) {
          setWaitSec(Math.ceil(res.waitMs / 1000));
          setError(`Too many attempts. Try again in ${Math.ceil(res.waitMs / 1000)}s.`);
        } else {
          setError(`Incorrect ${security.kind === "pin" ? "PIN" : "passphrase"} (${res.failedAttempts} failed).`);
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRecovery = async () => {
    setBusy(true);
    try {
      await resetPasscodeWithRecovery(profileId, phrase, newCode, newKind);
      await refreshSecurity();
      setForgotOpen(false);
      setPhrase("");
      setNewCode("");
      toast("Passcode reset");
      unlock();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not reset passcode");
    } finally {
      setBusy(false);
    }
  };

  const handleErase = async () => {
    if (typedErase !== "ERASE") return;
    setBusy(true);
    try {
      await eraseCurrentProfile();
      setForgotOpen(false);
      setTypedErase("");
      toast("Profile data erased");
    } finally {
      setBusy(false);
    }
  };

  const activeProfile = profiles.find((p) => p.id === profileId);

  return (
    <div
      className="mx-auto flex min-h-dvh max-w-[560px] flex-col items-center justify-center gap-5 px-6 py-8 text-center"
      role="main"
      aria-label="App lock"
    >
      <Pip mood="shy" color={settings.pipColor} accessory={settings.pipAccessory} size={104} />
      <div>
        <p className="overline">Locked · {activeProfile?.name || settings.nickname || "Personal"}</p>
        <h1 className="h1 mt-1">Unlock Pip</h1>
        <p className="caption mt-1">Your notes stay encrypted on this device.</p>
      </div>

      {security.kind === "pin" ? (
        <div className="w-full max-w-[300px]">
          <div className="mb-4 flex justify-center gap-3" aria-label="PIN progress">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <span
                key={i}
                className="h-3.5 w-3.5 rounded-full border-2 border-[var(--ink)] transition-colors"
                style={{ background: i < code.length ? "var(--ink)" : "transparent", opacity: i < 4 || code.length > i ? 1 : 0.35 }}
              />
            ))}
          </div>
          <input
            type="password"
            inputMode="numeric"
            aria-label="Enter PIN"
            className="input mb-3 text-center text-xl tracking-[0.4em]"
            placeholder="4-6 digit PIN"
            maxLength={6}
            value={code}
            disabled={waitSec > 0 || busy}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            onKeyDown={(e) => {
              if (e.key === "Enter" && code.length >= 4) void submit();
            }}
          />
          <Button className="w-full" disabled={code.length < 4 || waitSec > 0} loading={busy} onClick={() => void submit()}>
            <Lock size={16} /> Unlock
          </Button>
        </div>
      ) : (
        <div className="w-full max-w-[320px]">
          <input
            type="password"
            aria-label="Enter passphrase"
            className="input mb-3"
            placeholder="Enter passphrase"
            value={code}
            disabled={waitSec > 0 || busy}
            onChange={(e) => setCode(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void submit();
            }}
          />
          <Button className="w-full" disabled={!code || waitSec > 0} loading={busy} onClick={() => void submit()}>
            <Lock size={16} /> Unlock
          </Button>
        </div>
      )}

      {error && (
        <p className="text-sm font-bold text-[var(--danger-text)]" role="alert">
          {error}
        </p>
      )}
      {waitSec > 0 && (
        <p className="caption" role="status">
          Locked for {waitSec}s due to failed attempts.
        </p>
      )}

      <div className="flex flex-wrap items-center justify-center gap-3">
        {security.biometricsEnabled && (
          <Button
            variant="soft"
            arrow={false}
            onClick={async () => {
              const ok = await authenticateWithBiometrics();
              if (ok) unlock();
              else toast.error("Biometric unlock failed");
            }}
          >
            <Fingerprint size={18} /> Biometrics
          </Button>
        )}
        <button className="link-btn" onClick={() => setForgotOpen(true)}>
          Forgot passcode?
        </button>
      </div>

      {profiles.length > 1 && (
        <div className="mt-2 flex flex-wrap justify-center gap-2">
          {profiles
            .filter((p) => p.id !== profileId)
            .map((p) => (
              <Chip key={p.id} onClick={() => void switchProfile(p.id)}>
                Switch to {p.name}
              </Chip>
            ))}
        </div>
      )}

      <Sheet open={forgotOpen} onClose={() => setForgotOpen(false)} title="Forgot passcode">
        <div className="mb-4 rounded-[20px] p-3 s-peach text-left text-sm">
          <p className="flex items-center gap-2 font-extrabold">
            <ShieldAlert size={16} /> No server recovery
          </p>
          <p className="mt-1 text-ink2">
            Pip stores everything locally on this device. A forgotten passcode means data is erased unless you have your 12-word recovery phrase or a backup file.
          </p>
        </div>

        <div className="mb-4 flex gap-2">
          <Chip on={forgotMode === "phrase"} onClick={() => setForgotMode("phrase")}>
            <KeyRound size={14} /> Recovery phrase
          </Chip>
          <Chip on={forgotMode === "erase"} onClick={() => setForgotMode("erase")}>
            <Trash2 size={14} /> Erase &amp; reset
          </Chip>
        </div>

        {forgotMode === "phrase" ? (
          <div className="flex flex-col gap-3 text-left">
            <textarea
              className="input min-h-24"
              placeholder="Enter your 12-word recovery phrase"
              value={phrase}
              onChange={(e) => setPhrase(e.target.value)}
              aria-label="Recovery phrase"
            />
            <div className="flex gap-2">
              <Chip on={newKind === "pin"} onClick={() => setNewKind("pin")}>New PIN</Chip>
              <Chip on={newKind === "passphrase"} onClick={() => setNewKind("passphrase")}>New passphrase</Chip>
            </div>
            <input
              type="password"
              className="input"
              placeholder={newKind === "pin" ? "New 4-6 digit PIN" : "New passphrase (6+ chars)"}
              value={newCode}
              onChange={(e) => setNewCode(newKind === "pin" ? e.target.value.replace(/\D/g, "").slice(0, 6) : e.target.value)}
              aria-label="New passcode"
            />
            <Button disabled={!phrase.trim() || !newCode} loading={busy} onClick={() => void handleRecovery()}>
              Reset passcode
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-3 text-left">
            <p className="text-sm text-ink2">
              This permanently erases all notes, boards, spaces, and settings for this profile. Type <b>ERASE</b> to confirm.
            </p>
            <input
              className="input"
              placeholder="Type ERASE"
              value={typedErase}
              onChange={(e) => setTypedErase(e.target.value)}
              aria-label="Type ERASE"
            />
            <Button variant="danger" arrow={false} disabled={typedErase !== "ERASE"} loading={busy} onClick={() => void handleErase()}>
              Erase locked profile
            </Button>
          </div>
        )}
      </Sheet>
    </div>
  );
}
