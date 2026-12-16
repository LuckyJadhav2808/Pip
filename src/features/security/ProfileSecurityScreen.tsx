import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Check, Copy, Fingerprint, KeyRound, Lock, Plus, Shield, Trash2, User } from "lucide-react";
import {
  changePasscode,
  checkBiometricsAvailable,
  removePasscode,
  saveSecurityConfig,
  setupPasscode,
  type LockKind,
} from "@/auth/lockManager";
import { useApp } from "@/lib/store";
import { getActiveDatabase } from "@/data/database";
import { Button, Page, PageHeader, Segmented, SettingRow, Sheet, Tile, Toggle } from "@/components/ui";
import { Pip } from "@/components/Pip";

export function ProfileSecurityScreen() {
  const {
    profileId,
    profiles,
    security,
    settings,
    switchProfile,
    addProfile,
    renameCurrentProfile,
    removeProfile,
    refreshSecurity,
    lockNow,
  } = useApp();

  const [newProfileName, setNewProfileName] = useState("");
  const [renameId, setRenameId] = useState<string | null>(null);
  const [renameVal, setRenameVal] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  const [setupOpen, setSetupOpen] = useState(false);
  const [lockKind, setLockKind] = useState<LockKind>("pin");
  const [passcode, setPasscode] = useState("");
  const [confirmPasscode, setConfirmPasscode] = useState("");
  const [encryptDb, setEncryptDb] = useState(true);
  const [recoveryPhrase, setRecoveryPhrase] = useState<string | null>(null);
  const [phraseConfirmed, setPhraseConfirmed] = useState(false);

  const [changeOpen, setChangeOpen] = useState(false);
  const [oldPasscode, setOldPasscode] = useState("");
  const [removeOpen, setRemoveOpen] = useState(false);
  const [bioAvail, setBioAvail] = useState<{ available: boolean; reason?: string }>({ available: false });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void checkBiometricsAvailable().then(setBioAvail);
  }, []);

  const handleCreateProfile = async () => {
    if (!newProfileName.trim()) return;
    await addProfile(newProfileName.trim());
    setNewProfileName("");
    toast("Profile created");
  };

  const handleSetupPasscode = async () => {
    if (passcode !== confirmPasscode) {
      toast.error("Passcodes do not match");
      return;
    }
    setBusy(true);
    try {
      const res = await setupPasscode(profileId, passcode, lockKind, { encryptDb });
      await refreshSecurity();
      setRecoveryPhrase(res.recoveryPhrase);
      setPhraseConfirmed(false);
      setPasscode("");
      setConfirmPasscode("");
      toast("App lock enabled");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not set passcode");
    } finally {
      setBusy(false);
    }
  };

  const handleChangePasscode = async () => {
    if (passcode !== confirmPasscode) {
      toast.error("New passcodes do not match");
      return;
    }
    setBusy(true);
    try {
      const res = await changePasscode(profileId, oldPasscode, passcode, lockKind, async (newKeyHex) => {
        await getActiveDatabase()?.rekeyNativeDb(newKeyHex);
      });
      await refreshSecurity();
      setChangeOpen(false);
      setOldPasscode("");
      setPasscode("");
      setConfirmPasscode("");
      setRecoveryPhrase(res.recoveryPhrase);
      setPhraseConfirmed(false);
      setSetupOpen(true);
      toast("Passcode updated");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to change passcode");
    } finally {
      setBusy(false);
    }
  };

  const handleRemovePasscode = async () => {
    setBusy(true);
    try {
      await removePasscode(profileId, oldPasscode);
      await refreshSecurity();
      setRemoveOpen(false);
      setOldPasscode("");
      toast("App lock removed");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Incorrect passcode");
    } finally {
      setBusy(false);
    }
  };

  const updateSecField = async <K extends keyof typeof security>(k: K, val: (typeof security)[K]) => {
    const next = { ...security, [k]: val };
    await saveSecurityConfig(profileId, next);
    await refreshSecurity();
  };

  return (
    <Page>
      <PageHeader title="Profile & Security" back="/settings" />

      <section className="surface mb-4 px-4 py-3">
        <h2 className="h2 mb-2 flex items-center gap-3">
          <Tile color="butter" size={36}><User size={20} /></Tile>
          Local profiles
        </h2>
        <p className="caption mb-3">Each profile keeps its own isolated notes, boards, spaces, and lock settings on this device.</p>

        <div className="flex flex-col gap-2">
          {profiles.map((p) => {
            const active = p.id === profileId;
            return (
              <div key={p.id} className={`flex items-center gap-3 rounded-[20px] p-3 ${active ? "c-butter" : "bg-[var(--cream)] text-[var(--ink)]"}`}>
                <Pip color={active ? settings.pipColor : p.pipColor} accessory={active ? settings.pipAccessory : p.pipAccessory} mood="happy" size={44} animate={false} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-extrabold">{p.name}</p>
                  <p className={active ? "text-xs font-bold opacity-85" : "caption"}>{active ? "Active profile" : "Tap to switch"}</p>
                </div>
                {!active && (
                  <Button small variant="soft" arrow={false} onClick={() => void switchProfile(p.id)}>
                    Switch
                  </Button>
                )}
                <button
                  className="chip !bg-[var(--paper)] !text-[var(--ink)]"
                  aria-label={`Rename ${p.name}`}
                  onClick={() => {
                    setRenameId(p.id);
                    setRenameVal(p.name);
                  }}
                >
                  Rename
                </button>
                {profiles.length > 1 && (
                  <button
                    className="chip"
                    aria-label={`Delete ${p.name}`}
                    onClick={() => setDeleteTarget(p.id)}
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <div className="mt-3 flex gap-2">
          <input
            className="input flex-1"
            placeholder="New profile name"
            value={newProfileName}
            onChange={(e) => setNewProfileName(e.target.value)}
            aria-label="New profile name"
            maxLength={24}
          />
          <Button small disabled={!newProfileName.trim()} onClick={() => void handleCreateProfile()}>
            <Plus size={16} /> Add
          </Button>
        </div>
      </section>

      <section className="surface mb-4 px-4 py-3">
        <h2 className="h2 mb-1 flex items-center gap-3">
          <Tile color="peach" size={36}><Shield size={20} /></Tile>
          App lock &amp; encryption
        </h2>

        <div className="divide-y divide-[var(--hair)]">
          <SettingRow
            title="Passcode lock"
            hint={security.enabled ? `Protected by ${security.kind === "pin" ? "PIN" : "passphrase"}` : "Off. Add a PIN or passphrase."}
          >
            {security.enabled ? (
              <div className="flex gap-2">
                <Button small variant="soft" arrow={false} onClick={() => setChangeOpen(true)}>Change</Button>
                <Button small variant="danger" arrow={false} onClick={() => setRemoveOpen(true)}>Remove</Button>
              </div>
            ) : (
              <Button small onClick={() => { setRecoveryPhrase(null); setSetupOpen(true); }}>
                <Lock size={14} /> Set up
              </Button>
            )}
          </SettingRow>

          {security.enabled && (
            <>
              <SettingRow
                title="Biometric unlock"
                hint={bioAvail.available ? "Use Face ID, Touch ID, or device biometrics" : bioAvail.reason || "Available on native iOS/Android"}
              >
                <Toggle
                  label="Biometric unlock"
                  checked={security.biometricsEnabled}
                  onChange={(v) => {
                    if (v && !bioAvail.available) {
                      toast(bioAvail.reason || "Biometrics require native iOS/Android");
                      return;
                    }
                    void updateSecField("biometricsEnabled", v);
                  }}
                />
              </SettingRow>

              <SettingRow title="SQLite at-rest encryption" hint="Encrypts the native SQLite database with SQLCipher">
                <Toggle
                  label="At-rest encryption"
                  checked={security.encryptDb}
                  onChange={(v) => void updateSecField("encryptDb", v)}
                />
              </SettingRow>

              <SettingRow title="Hide content in app switcher" hint="Blurs notes when Pip moves to the background">
                <Toggle
                  label="Hide content in app switcher"
                  checked={security.hideInSwitcher}
                  onChange={(v) => void updateSecField("hideInSwitcher", v)}
                />
              </SettingRow>

              <label className="flex min-h-14 items-center justify-between gap-3 py-2">
                <span className="font-bold">Lock on background</span>
                <select
                  className="input !w-36"
                  value={security.backgroundDelaySec}
                  onChange={(e) => void updateSecField("backgroundDelaySec", Number(e.target.value))}
                >
                  <option value={0}>Immediately</option>
                  <option value={15}>After 15s</option>
                  <option value={60}>After 1m</option>
                  <option value={300}>After 5m</option>
                </select>
              </label>

              <label className="flex min-h-14 items-center justify-between gap-3 py-2">
                <span className="font-bold">Auto-lock timer</span>
                <select
                  className="input !w-36"
                  value={security.autoLockMinutes}
                  onChange={(e) => void updateSecField("autoLockMinutes", Number(e.target.value))}
                >
                  <option value={0}>Never</option>
                  <option value={1}>1 minute</option>
                  <option value={5}>5 minutes</option>
                  <option value={15}>15 minutes</option>
                  <option value={30}>30 minutes</option>
                </select>
              </label>

              <SettingRow title="Test lock screen" hint="Locks Pip immediately">
                <Button small variant="soft" arrow={false} onClick={lockNow}>
                  <Fingerprint size={14} /> Lock now
                </Button>
              </SettingRow>
            </>
          )}
        </div>
      </section>

      <Sheet
        open={setupOpen}
        onClose={() => {
          if (!recoveryPhrase || phraseConfirmed) setSetupOpen(false);
        }}
        title={recoveryPhrase ? "Save your recovery phrase" : "Set up App Lock"}
      >
        {recoveryPhrase ? (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-ink2">
              Write down these 12 words in order. Because Pip has no server, this is the only way to recover your notes if you forget your passcode.
            </p>
            <div className="rounded-[20px] p-4 c-butter font-mono text-sm font-bold leading-relaxed" data-testid="recovery-phrase">
              {recoveryPhrase}
            </div>
            <Button
              variant="soft"
              arrow={false}
              onClick={async () => {
                await navigator.clipboard?.writeText(recoveryPhrase);
                toast("Recovery phrase copied");
              }}
            >
              <Copy size={16} /> Copy phrase
            </Button>
            <label className="flex items-center gap-2 text-sm font-bold">
              <input
                type="checkbox"
                checked={phraseConfirmed}
                onChange={(e) => setPhraseConfirmed(e.target.checked)}
              />
              I have saved my recovery phrase safely.
            </label>
            <Button disabled={!phraseConfirmed} onClick={() => setSetupOpen(false)}>
              <Check size={16} /> Done
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <Segmented
              label="Lock type"
              value={lockKind}
              onChange={(v) => {
                setLockKind(v);
                setPasscode("");
                setConfirmPasscode("");
              }}
              options={[
                { value: "pin", label: "PIN (4-6 digits)" },
                { value: "passphrase", label: "Passphrase" },
              ]}
            />
            <input
              type="password"
              inputMode={lockKind === "pin" ? "numeric" : "text"}
              className="input"
              placeholder={lockKind === "pin" ? "Enter 4-6 digit PIN" : "Enter passphrase (6+ chars)"}
              value={passcode}
              onChange={(e) => setPasscode(lockKind === "pin" ? e.target.value.replace(/\D/g, "").slice(0, 6) : e.target.value)}
              aria-label="Passcode"
            />
            <input
              type="password"
              inputMode={lockKind === "pin" ? "numeric" : "text"}
              className="input"
              placeholder="Confirm passcode"
              value={confirmPasscode}
              onChange={(e) => setConfirmPasscode(lockKind === "pin" ? e.target.value.replace(/\D/g, "").slice(0, 6) : e.target.value)}
              aria-label="Confirm passcode"
            />
            <div className="flex items-center justify-between py-1">
              <span className="text-sm font-bold">Encrypt SQLite database (SQLCipher)</span>
              <Toggle label="Encrypt database" checked={encryptDb} onChange={setEncryptDb} />
            </div>
            <Button loading={busy} disabled={!passcode || !confirmPasscode} onClick={() => void handleSetupPasscode()}>
              <KeyRound size={16} /> Enable lock
            </Button>
          </div>
        )}
      </Sheet>

      <Sheet open={changeOpen} onClose={() => setChangeOpen(false)} title="Change passcode">
        <div className="flex flex-col gap-3">
          <input
            type="password"
            className="input"
            placeholder="Current passcode"
            value={oldPasscode}
            onChange={(e) => setOldPasscode(e.target.value)}
            aria-label="Current passcode"
          />
          <Segmented
            label="New lock type"
            value={lockKind}
            onChange={(v) => {
              setLockKind(v);
              setPasscode("");
              setConfirmPasscode("");
            }}
            options={[
              { value: "pin", label: "PIN (4-6 digits)" },
              { value: "passphrase", label: "Passphrase" },
            ]}
          />
          <input
            type="password"
            className="input"
            placeholder={lockKind === "pin" ? "New 4-6 digit PIN" : "New passphrase (6+ chars)"}
            value={passcode}
            onChange={(e) => setPasscode(lockKind === "pin" ? e.target.value.replace(/\D/g, "").slice(0, 6) : e.target.value)}
            aria-label="New passcode"
          />
          <input
            type="password"
            className="input"
            placeholder="Confirm new passcode"
            value={confirmPasscode}
            onChange={(e) => setConfirmPasscode(lockKind === "pin" ? e.target.value.replace(/\D/g, "").slice(0, 6) : e.target.value)}
            aria-label="Confirm new passcode"
          />
          <Button loading={busy} disabled={!oldPasscode || !passcode || !confirmPasscode} onClick={() => void handleChangePasscode()}>
            Update passcode
          </Button>
        </div>
      </Sheet>

      <Sheet open={removeOpen} onClose={() => setRemoveOpen(false)} title="Remove passcode">
        <div className="flex flex-col gap-3">
          <p className="text-sm text-ink2">Enter your current passcode to turn off App Lock.</p>
          <input
            type="password"
            className="input"
            placeholder="Current passcode"
            value={oldPasscode}
            onChange={(e) => setOldPasscode(e.target.value)}
            aria-label="Current passcode"
          />
          <Button variant="danger" arrow={false} loading={busy} disabled={!oldPasscode} onClick={() => void handleRemovePasscode()}>
            Remove lock
          </Button>
        </div>
      </Sheet>

      <Sheet open={!!renameId} onClose={() => setRenameId(null)} title="Rename profile">
        <div className="flex flex-col gap-3">
          <input className="input" value={renameVal} onChange={(e) => setRenameVal(e.target.value)} aria-label="Profile name" maxLength={24} />
          <Button
            disabled={!renameVal.trim()}
            onClick={() => {
              if (renameId) renameCurrentProfile(renameId, renameVal);
              setRenameId(null);
              toast("Profile renamed");
            }}
          >
            Save
          </Button>
        </div>
      </Sheet>

      <Sheet open={!!deleteTarget} onClose={() => setDeleteTarget(null)} title="Delete profile?">
        <div className="flex flex-col gap-3">
          <p className="text-sm text-ink2">This permanently deletes all notes, boards, and spaces in this profile.</p>
          <Button
            variant="danger"
            arrow={false}
            onClick={async () => {
              if (deleteTarget) await removeProfile(deleteTarget);
              setDeleteTarget(null);
              toast("Profile deleted");
            }}
          >
            Delete profile
          </Button>
        </div>
      </Sheet>
    </Page>
  );
}
