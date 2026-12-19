import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import { toast } from "sonner";
import { format } from "date-fns";
import {
  Bell,
  Download,
  FileText,
  HelpCircle,
  Lock,
  Palette,
  Shield,
  Sparkles,
  StickyNote,
  Upload,
  User,
  Smartphone,
  Database,
  Trash2,
  Search,
} from "lucide-react";
import { useApp } from "@/lib/store";
import { Button, Chip, ColorPicker, Page, PageHeader, Segmented, SettingRow, Sheet, Tile, Toggle } from "@/components/ui";
import { MyPip } from "@/components/Pip";
import { UpdaterSheet } from "@/components/UpdaterSheet";
import { clearVectorCache, messageText } from "@/lib/smart";
import { download } from "@/lib/utils";
import { getActiveDatabase, type AutoSnapshot } from "@/data/database";
import {
  createBackupZip,
  exportZipFile,
  inspectBackupZip,
  restoreBackupWithRollback,
  type BackupInspection,
} from "@/data/backup";
import { checkAiCapabilities, reindexVectors, BUILTIN_MODEL_VERSION } from "@/ai/smartPack";
import { embed } from "@/lib/smart";
import type { PipAccessory, PipColor, Settings, ThemeKey } from "@/lib/types";

type Group = { id: string; title: string; icon: ReactNode; color: "butter" | "blush" | "mint" | "sky" | "lilac" | "peach"; keywords: string };

const GROUPS: Group[] = [
  { id: "profile", title: "Profile", icon: <User size={20} />, color: "butter", keywords: "nickname pip look color accessory chatter profile switch" },
  { id: "appearance", title: "Appearance", icon: <Palette size={20} />, color: "blush", keywords: "theme dark light mode note style sticky classic font reduce motion sky haptics" },
  { id: "notes", title: "Notes", icon: <StickyNote size={20} />, color: "mint", keywords: "default color board enter send links markdown archive" },
  { id: "reminders", title: "Reminders & notifications", icon: <Bell size={20} />, color: "sky", keywords: "notification permission quiet hours nudge wrap-up reminder time" },
  { id: "smart", title: "Smart (on-device AI)", icon: <Sparkles size={20} />, color: "lilac", keywords: "ai smart tags search related tidy checklist duplicate embeddings pack" },
  { id: "privacy", title: "Privacy & security", icon: <Shield size={20} />, color: "peach", keywords: "lock face id passcode biometrics encryption recovery phrase data collected" },
  { id: "backup", title: "Backup & data", icon: <Database size={20} />, color: "butter", keywords: "export restore zip encrypted markdown storage erase delete cache" },
  { id: "widgets", title: "Widgets", icon: <Smartphone size={20} />, color: "mint", keywords: "widget home screen shortcuts" },
  { id: "help", title: "Help & about", icon: <HelpCircle size={20} />, color: "sky", keywords: "tour faq shortcuts contact version licenses privacy terms rate" },
];

const THEMES: { k: ThemeKey; l: string }[] = [
  { k: "sunny", l: "Sunny Day" },
  { k: "mint", l: "Mint Notebook" },
  { k: "blush", l: "Blush Paper" },
  { k: "sky", l: "Sky Desk" },
  { k: "midnight", l: "Midnight Pip" },
];

const DOC = {
  privacy:
    "Data Not Collected. Pip stores 100% of your notes, boards, spaces, photos, and settings locally on your device. There are no cloud servers, no accounts, no analytics, no ads, and zero runtime network requests. Smart features run entirely on-device. You can export an encrypted zip backup or erase everything at any time.",
  terms: "Pip is provided as is. Keep local backups of anything important. You own 100% of your notes.",
};

const LICENSES = [
  "react",
  "react-router-dom",
  "vite",
  "@capacitor/core",
  "@capacitor-community/sqlite",
  "hash-wasm",
  "fflate",
  "zod",
  "motion",
  "zustand",
  "sonner",
  "lucide-react",
  "date-fns",
  "chrono-node",
  "@dnd-kit/core",
  "@tanstack/react-virtual",
  "html-to-image",
  "canvas-confetti",
  "@fontsource-variable/fredoka",
  "@fontsource-variable/nunito",
];

const FAQ: [string, string][] = [
  ["Where are my notes?", "100% on this device, in local storage (SQLite on iOS/Android, IndexedDB in the browser). Nothing is ever sent to a server."],
  ["What if I forget my passcode?", "Because Pip has no server, there is no email reset. Use your 12-word recovery phrase, or restore from a backup file after resetting."],
  ["Does Smart need internet?", "No. All Smart features run on-device and work completely offline."],
  ["Can I move cards without dragging?", "Yes. Every card has a Move to… button."],
];

function Section({ g, shown, children }: { g: Group; shown: Group[]; children: ReactNode }) {
  if (!shown.some((x) => x.id === g.id)) return null;
  return (
    <section id={g.id} className="surface mb-4 scroll-mt-24 px-4 py-3">
      <h2 className="h2 mb-1 flex items-center gap-3">
        <Tile color={g.color} size={36}>
          {g.icon}
        </Tile>
        {g.title}
      </h2>
      <div className="divide-y divide-[var(--hair)]">{children}</div>
    </section>
  );
}

function T(props: { title: string; hint?: string; k: keyof Settings; disabled?: boolean }) {
  const value = useApp((st) => st.settings[props.k]);
  const setSetting = useApp((st) => st.setSetting);
  return (
    <SettingRow title={props.title} hint={props.hint}>
      <Toggle label={props.title} checked={!!value && !props.disabled} onChange={(v) => setSetting(props.k, v as never)} />
    </SettingRow>
  );
}

export function SettingsScreen() {
  const { settings: s, setSetting, data, plan, security, profiles, profileId, eraseCurrentProfile, hydrate } = useApp();
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [doc, setDoc] = useState<null | "privacy" | "terms" | "faq" | "licenses" | "widgets">(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [snapshotsOpen, setSnapshotsOpen] = useState(false);
  const [snapshots, setSnapshots] = useState<AutoSnapshot[]>([]);
  const [exportPass, setExportPass] = useState("");
  const [restoreBytes, setRestoreBytes] = useState<Uint8Array | null>(null);
  const [restoreInfo, setRestoreInfo] = useState<BackupInspection | null>(null);
  const [restorePass, setRestorePass] = useState("");
  const [erase, setErase] = useState(false);
  const [updaterOpen, setUpdaterOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [aiProgress, setAiProgress] = useState<number | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const set = <K extends keyof Settings>(k: K) => (v: Settings[K]) => setSetting(k, v);
  const [notif, setNotif] = useState<string>(() => (typeof Notification === "undefined" ? "unsupported" : Notification.permission));
  useEffect(() => {
    if (Capacitor.isNativePlatform()) {
      void LocalNotifications.checkPermissions()
        .then((res) => setNotif(res.display === "granted" ? "granted" : res.display === "denied" ? "denied" : "default"))
        .catch(() => {});
    }
  }, []);
  const aiCaps = useMemo(() => checkAiCapabilities(), []);
  const activeProfile = profiles.find((p) => p.id === profileId);

  const shown = useMemo(
    () => GROUPS.filter((g) => !q.trim() || (g.title + " " + g.keywords).toLowerCase().includes(q.trim().toLowerCase())),
    [q],
  );

  const doExportZip = async () => {
    const db = getActiveDatabase();
    if (!db) return;
    setBusy(true);
    try {
      const zip = await createBackupZip(db.getSnapshot(), {
        passphrase: exportPass.trim() || undefined,
        profileName: activeProfile?.name,
        profileId,
      });
      await exportZipFile(`pip-backup-${format(new Date(), "yyyy-MM-dd")}.zip`, zip);
      toast(exportPass.trim() ? "Encrypted zip backup exported" : "Zip backup exported");
      setExportOpen(false);
      setExportPass("");
    } catch {
      toast.error("Could not create backup zip");
    } finally {
      setBusy(false);
    }
  };

  const exportCsv = () => {
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const rows = [
      ["type", "id", "title_or_body", "tags", "createdAt", "doneAt"].join(","),
      ...data.messages.filter((m) => !m.deletedAt).map((m) => ["message", m.id, esc(messageText(m)), esc(m.tags.join(" ")), m.createdAt, ""].join(",")),
      ...data.cards.filter((c) => !c.deletedAt).map((c) => ["card", c.id, esc(`${c.title} ${c.body}`.trim()), esc(c.tags.join(" ")), c.createdAt, c.doneAt ?? ""].join(",")),
    ];
    download(`data:text/csv;charset=utf-8,${encodeURIComponent(rows.join("\n"))}`, `pip-notes-${format(new Date(), "yyyy-MM-dd")}.csv`);
    toast("CSV exported");
  };

  const exportPdf = () => {
    window.print();
  };

  const exportMd = () => {
    const md = [
      `# Pip export · ${format(new Date(), "PPP")}`,
      "",
      "## Cards",
      ...data.cards
        .filter((c) => !c.deletedAt)
        .map((c) => `### ${c.title}\n${c.body}\n${c.checklist.map((x) => `- [${x.done ? "x" : " "}] ${x.text}`).join("\n")}\n`),
      "## Messages",
      ...data.messages
        .filter((m) => !m.deletedAt)
        .map((m) => `- ${format(new Date(m.createdAt), "yyyy-MM-dd HH:mm")} ${messageText(m).replace(/\n/g, " ")}`),
    ].join("\n");
    download("pip-export.md", md, "text/markdown");
  };

  const pickRestore = async (f: File) => {
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      const info = await inspectBackupZip(bytes);
      setRestoreBytes(bytes);
      setRestoreInfo(info);
      setRestorePass("");
    } catch {
      toast.error("That doesn't look like a valid Pip zip backup");
    }
  };

  const doRestore = async () => {
    const db = getActiveDatabase();
    if (!db || !restoreBytes) return;
    setBusy(true);
    try {
      await restoreBackupWithRollback(db, restoreBytes, restorePass.trim() || undefined);
      await hydrate(profileId);
      toast("Backup restored");
      setRestoreBytes(null);
      setRestoreInfo(null);
      setRestorePass("");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Restore failed. Nothing was changed.");
    } finally {
      setBusy(false);
    }
  };

  const doErase = async () => {
    setBusy(true);
    try {
      await eraseCurrentProfile();
      setErase(false);
      setTyped("");
      toast("All local data erased");
    } finally {
      setBusy(false);
    }
  };

  const runReindex = async () => {
    const db = getActiveDatabase();
    if (!db) return;
    setAiProgress(0);
    try {
      const items = [
        ...data.messages.filter((m) => !m.deletedAt).map((m) => ({ id: m.id, text: messageText(m) })),
        ...data.cards.filter((c) => !c.deletedAt).map((c) => ({ id: c.id, text: `${c.title} ${c.body}` })),
      ];
      const nextVecs = await reindexVectors(
        items,
        db.getSnapshot().aiVectors ?? {},
        BUILTIN_MODEL_VERSION,
        embed,
        (pct) => setAiProgress(pct),
      );
      db.scheduleWrite((prev) => ({ ...prev, aiVectors: nextVecs }));
      toast("Smart index updated offline");
    } finally {
      setTimeout(() => setAiProgress(null), 400);
    }
  };

  const size = useMemo(() => Math.round(new Blob([JSON.stringify({ data, plan })]).size / 1024), [data, plan]);
  const images = data.messages.reduce((a, m) => a + m.images.length, 0) + data.cards.reduce((a, c) => a + c.images.length, 0);

  return (
    <Page>
      <PageHeader title="Settings" back="/me" />
      <div className="relative mb-4">
        <Search className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink3" size={18} />
        <input className="input !pl-11" placeholder="Search settings" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search settings" />
      </div>

      <Section shown={shown} g={GROUPS[0]}>
        <div className="flex items-center gap-3 py-3">
          <MyPip size={64} mood="wink" />
          <input className="input" value={s.nickname} onChange={(e) => set("nickname")(e.target.value)} placeholder="Nickname" aria-label="Nickname" maxLength={24} />
        </div>
        <div className="py-3">
          <p className="overline mb-2">Pip color</p>
          <div className="flex gap-2">
            {(["butter", "blush", "mint", "sky", "lilac"] as PipColor[]).map((c) => (
              <button
                key={c}
                aria-label={c}
                aria-pressed={s.pipColor === c}
                onClick={() => set("pipColor")(c)}
                className="grid h-11 w-11 place-items-center rounded-full"
                style={{ boxShadow: s.pipColor === c ? "0 0 0 3px var(--ink)" : "none" }}
              >
                <span className={`dot-${c} h-8 w-8 rounded-full`} />
              </button>
            ))}
          </div>
        </div>
        <div className="py-3">
          <p className="overline mb-2">Accessory</p>
          <div className="flex flex-wrap gap-2">
            {(["none", "cap", "sunglasses", "headphones", "partyhat"] as PipAccessory[]).map((a) => (
              <Chip key={a} on={s.pipAccessory === a} onClick={() => set("pipAccessory")(a)}>
                {a}
              </Chip>
            ))}
          </div>
        </div>
        <div className="py-3">
          <p className="overline mb-2">Pip&apos;s chatter</p>
          <Segmented
            label="Chatter"
            value={s.chatter}
            onChange={set("chatter")}
            options={[
              { value: "chatty", label: "Chatty" },
              { value: "calm", label: "Calm" },
              { value: "silent", label: "Silent" },
            ]}
          />
        </div>
        <SettingRow
          title="Profile & Security"
          hint={`${profiles.length} local profile${profiles.length === 1 ? "" : "s"} · ${security.enabled ? "Locked" : "No passcode"}`}
          onClick={() => navigate("/security")}
        >
          <span className="chip">Manage</span>
        </SettingRow>
      </Section>

      <Section shown={shown} g={GROUPS[1]}>
        <div className="py-3">
          <p className="overline mb-2">Theme</p>
          <div className="flex flex-wrap gap-2">
            {THEMES.map((t) => (
              <Chip key={t.k} on={s.theme === t.k} onClick={() => set("theme")(t.k)}>
                {t.l}
              </Chip>
            ))}
          </div>
        </div>
        <div className="py-3">
          <p className="overline mb-2">Light / dark</p>
          <Segmented
            label="Mode"
            value={s.mode}
            onChange={set("mode")}
            options={[
              { value: "system", label: "System" },
              { value: "light", label: "Light" },
              { value: "dark", label: "Dark" },
            ]}
          />
        </div>
        <div className="py-3">
          <p className="overline mb-2">Note style</p>
          <Segmented
            label="Note style"
            value={s.noteStyle}
            onChange={set("noteStyle")}
            options={[
              { value: "classic", label: "Classic" },
              { value: "sticky", label: "Sticky" },
            ]}
          />
        </div>
        <T title="Reduce motion" hint="Calms animations, mascot and sky" k="reduceMotion" />
        <T title="Living sky" hint="Sun, moon and clouds behind the chat header" k="livingSky" />
        <T title="Haptics" k="haptics" />
        <T title="Sounds" hint="Soft synthesized UI chimes (off by default)" k="sounds" />
        <div className="py-3">
          <p className="overline mb-2">Visual quality</p>
          <Segmented
            label="Visual quality"
            value={s.visualQuality}
            onChange={set("visualQuality")}
            options={[
              { value: "auto", label: "Auto" },
              { value: "high", label: "High" },
              { value: "balanced", label: "Balanced" },
              { value: "lite", label: "Lite" },
            ]}
          />
        </div>
        <SettingRow title="Text size" hint="Pip follows your device text size and browser zoom." />
      </Section>

      <Section shown={shown} g={GROUPS[2]}>
        <div className="py-3">
          <p className="overline mb-2">Default card color</p>
          <ColorPicker value={s.defaultColor} onChange={set("defaultColor")} />
        </div>
        <label className="flex min-h-14 items-center justify-between gap-3 py-2">
          <span className="font-bold">Default board</span>
          <select className="input !w-44" value={s.defaultBoardId ?? ""} onChange={(e) => set("defaultBoardId")(e.target.value || null)}>
            <option value="">Inbox</option>
            {data.boards
              .filter((b) => !b.deletedAt)
              .map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
          </select>
        </label>
        <T title="Enter to send" hint="Off: Enter adds a new line" k="enterToSend" />
        <T title="Auto-detect links" k="autoLinks" />
        <T title="Markdown in cards" k="markdown" />
        <T title="Link previews (opt-in)" hint="Fetch public title & thumbnail for YouTube/web links when online" k="linkPreviews" />
        <label className="flex min-h-14 items-center justify-between gap-3 py-2">
          <span className="font-bold">Auto-archive done cards</span>
          <select className="input !w-36" value={s.autoArchiveDays} onChange={(e) => set("autoArchiveDays")(Number(e.target.value))}>
            <option value={0}>Never</option>
            <option value={1}>After 1 day</option>
            <option value={7}>After 7 days</option>
            <option value={30}>After 30 days</option>
          </select>
        </label>
      </Section>

      <Section shown={shown} g={GROUPS[3]}>
        <T title="Morning &amp; evening rituals" hint="Opt-in daily reminders at your Morning plan &amp; Evening wrap-up times" k="ritualsEnabled" />
        <T title="Quick capture notification" hint="Pinned notification shade shortcut to jot a thought anytime (Android)" k="quickCaptureNotification" />
        <SettingRow
          title="Notification permission"
          hint={
            notif === "unsupported"
              ? "Not supported in this browser"
              : notif === "granted"
                ? "Allowed"
                : notif === "denied"
                  ? "Blocked. Change it in your browser or device settings"
                  : "Not asked yet"
          }
        >
          {notif !== "granted" && notif !== "unsupported" && (
            <Button
              small
              variant="soft"
              arrow={false}
              onClick={async () => {
                if (Capacitor.isNativePlatform()) {
                  const res = await LocalNotifications.requestPermissions();
                  setNotif(res.display === "granted" ? "granted" : "denied");
                } else if (typeof Notification !== "undefined") {
                  const res = await Notification.requestPermission();
                  setNotif(res);
                }
                toast("Updated");
              }}
            >
              Allow
            </Button>
          )}
        </SettingRow>
        {(
          [
            ["Default reminder time", "defaultReminderTime"],
            ["Daily plan nudge", "planNudge"],
            ["Evening wrap-up", "wrapNudge"],
            ["Quiet hours start", "quietStart"],
            ["Quiet hours end", "quietEnd"],
          ] as const
        ).map(([l, k]) => (
          <label key={k} className="flex min-h-14 items-center justify-between gap-3 py-2">
            <span className="font-bold">{l}</span>
            <input type="time" className="input !w-32" value={s[k]} onChange={(e) => set(k)(e.target.value)} />
          </label>
        ))}
      </Section>

      <Section shown={shown} g={GROUPS[4]}>
        <T title="Smart features" hint="Master switch. Everything runs on this device." k="smart" />
        <T title="Date chips (smart reminders)" k="smartReminders" disabled={!s.smart} />
        <T title="Smart search" k="smartSearch" disabled={!s.smart} />
        <T title="Tag suggestions" k="smartTags" disabled={!s.smart} />
        <T title="Checklist detection" k="smartChecklist" disabled={!s.smart} />
        <T title="Duplicate warnings" k="smartDuplicates" disabled={!s.smart} />
        <T title="Related notes" k="smartRelated" disabled={!s.smart} />
        <T title="Tidy up" k="smartTidy" disabled={!s.smart} />
        <T title="Auto-Collections (Save Boxes)" hint="Auto-sort shared links & notes into Watch Later, To Buy, Ideas, Health" k="autoCollections" disabled={!s.smart} />
        <SettingRow
          title="Smart Pack"
          hint={`Built-in offline engine (${aiCaps.supported ? "WASM + IDB ready" : "JS mode"}). 0 network calls.`}
        >
          <Button small variant="soft" arrow={false} onClick={() => void runReindex()}>
            {aiProgress !== null ? `${aiProgress}%` : "Re-index"}
          </Button>
        </SettingRow>
        <SettingRow title="Clear AI data" hint="Removes cached similarity vectors. They rebuild offline on demand.">
          <Button
            small
            variant="soft"
            arrow={false}
            onClick={() => {
              clearVectorCache();
              getActiveDatabase()?.scheduleWrite((prev) => ({ ...prev, aiVectors: {} }));
              toast("AI data cleared");
            }}
          >
            Clear
          </Button>
        </SettingRow>
      </Section>

      <Section shown={shown} g={GROUPS[5]}>
        <SettingRow
          title="App lock & biometrics"
          hint={security.enabled ? `Enabled (${security.kind}) · ${security.encryptDb ? "Encrypted DB" : "Standard DB"}` : "Off. Set up PIN, passphrase, or biometrics."}
          onClick={() => navigate("/security")}
        >
          <span className="chip flex items-center gap-1">
            <Lock size={12} /> {security.enabled ? "Configured" : "Set up"}
          </span>
        </SettingRow>
        <SettingRow title="Data collected" hint="Data Not Collected. 100% on-device. Zero network calls, zero analytics." />
        <SettingRow title="Privacy policy" onClick={() => setDoc("privacy")}>
          <span className="chip">Read</span>
        </SettingRow>
      </Section>

      <Section shown={shown} g={GROUPS[6]}>
        <SettingRow title="Export backup (.zip)" hint="Includes manifest, notes, boards, spaces & optional encryption" onClick={() => setExportOpen(true)}>
          <Download size={18} />
        </SettingRow>
        <SettingRow title="Export as Markdown" onClick={exportMd}>
          <FileText size={18} />
        </SettingRow>
        <SettingRow title="Export as CSV" onClick={exportCsv}>
          <FileText size={18} />
        </SettingRow>
        <SettingRow title="Print / Save as PDF" onClick={exportPdf}>
          <FileText size={18} />
        </SettingRow>
        <SettingRow title="Restore from .zip backup" hint="Dry-run preview + automatic rollback snapshot" onClick={() => fileRef.current?.click()}>
          <Upload size={18} />
        </SettingRow>
        <SettingRow
          title="Auto-snapshots"
          hint="Local rollback points created before restores & migrations"
          onClick={async () => {
            const db = getActiveDatabase();
            if (db) setSnapshots(await db.listAutoSnapshots());
            setSnapshotsOpen(true);
          }}
        >
          <span className="chip">Manage</span>
        </SettingRow>
        <input
          ref={fileRef}
          type="file"
          accept=".zip,application/zip"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void pickRestore(f);
            e.target.value = "";
          }}
        />
        <SettingRow title="Storage" hint={`${data.messages.length} messages · ${data.cards.length} cards · ${images} photos · about ${size} KB`} />
        <SettingRow title="Erase everything" hint="Can't be undone" onClick={() => setErase(true)}>
          <Trash2 size={18} className="text-[var(--danger-text)]" />
        </SettingRow>
      </Section>

      <Section shown={shown} g={GROUPS[7]}>
        <SettingRow title="Home screen widgets" hint="Today's tasks, quick add and streak (iOS WidgetKit & Android)" onClick={() => setDoc("widgets")}>
          <span className="chip">Preview</span>
        </SettingRow>
      </Section>

      <Section shown={shown} g={GROUPS[8]}>
        <SettingRow
          title="Replay the tour"
          onClick={() => {
            setSetting("tourDone", false);
            navigate("/");
          }}
        >
          <span className="chip">Replay</span>
        </SettingRow>
        <SettingRow title="FAQ" onClick={() => setDoc("faq")}>
          <span className="chip">Open</span>
        </SettingRow>
        <SettingRow title="Keyboard shortcuts" hint="Enter sends if enabled · Shift+Enter new line · Esc closes sheets" />
        <SettingRow title="Licenses" onClick={() => setDoc("licenses")}>
          <span className="chip">View</span>
        </SettingRow>
        <SettingRow title="Terms" onClick={() => setDoc("terms")}>
          <span className="chip">Read</span>
        </SettingRow>
        <SettingRow title="Version" hint="Pip 2.1.3 (100% local)" />
        <SettingRow title="Check for updates" hint="Download & install updates inside Pip" onClick={() => setUpdaterOpen(true)}>
          <span className="chip">Check</span>
        </SettingRow>
      </Section>
      {shown.length === 0 && <p className="py-10 text-center text-ink2">No settings match “{q}”.</p>}

      <Sheet open={doc === "privacy" || doc === "terms"} onClose={() => setDoc(null)} title={doc === "terms" ? "Terms" : "Privacy policy"}>
        <p className="text-ink2">{doc === "terms" ? DOC.terms : DOC.privacy}</p>
      </Sheet>
      <Sheet open={snapshotsOpen} onClose={() => setSnapshotsOpen(false)} title="Auto-snapshots">
        <div className="flex flex-col gap-3">
          {snapshots.length === 0 ? (
            <p className="text-sm text-ink2">No auto-snapshots saved yet. Pip creates one automatically before restores and schema migrations.</p>
          ) : (
            snapshots.map((snap) => (
              <div key={snap.id} className="surface flex items-center justify-between gap-2 p-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-bold">{snap.reason}</p>
                  <p className="text-xs text-ink2">{format(new Date(snap.createdAt), "MMM d, h:mm a")}</p>
                </div>
                <div className="flex gap-1.5">
                  <Button
                    small
                    variant="soft"
                    arrow={false}
                    onClick={async () => {
                      const db = getActiveDatabase();
                      if (!db) return;
                      await db.replaceAll(snap.payload);
                      await hydrate();
                      setSnapshotsOpen(false);
                      toast("Snapshot restored");
                    }}
                  >
                    Restore
                  </Button>
                  <Button
                    small
                    variant="danger"
                    arrow={false}
                    onClick={async () => {
                      const db = getActiveDatabase();
                      if (!db) return;
                      await db.deleteAutoSnapshot(snap.id);
                      setSnapshots(await db.listAutoSnapshots());
                      toast("Snapshot deleted");
                    }}
                  >
                    Delete
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>
      </Sheet>
      <Sheet open={doc === "faq"} onClose={() => setDoc(null)} title="FAQ">
        <div className="flex flex-col gap-3">
          {FAQ.map(([a, b]) => (
            <details key={a} className="surface p-4">
              <summary className="min-h-11 cursor-pointer font-extrabold">{a}</summary>
              <p className="mt-1 text-ink2">{b}</p>
            </details>
          ))}
        </div>
      </Sheet>
      <Sheet open={doc === "licenses"} onClose={() => setDoc(null)} title="Open-source licenses">
        <p className="mb-3 text-ink2">Pip is built with these open-source packages (MIT, Apache-2.0, ISC, or OFL):</p>
        <ul className="flex flex-wrap gap-2">
          {LICENSES.map((l) => (
            <li key={l} className="chip">
              {l}
            </li>
          ))}
        </ul>
      </Sheet>
      <Sheet open={doc === "widgets"} onClose={() => setDoc(null)} title="Widgets">
        <div className="flex flex-col gap-3">
          <div className="rounded-[28px] p-4 c-butter">
            <div className="flex items-center gap-3">
              <MyPip size={56} mood="happy" />
              <div>
                <p className="overline" style={{ color: "inherit" }}>
                  Today
                </p>
                <p className="h2">3 tasks · 5-day streak</p>
              </div>
            </div>
          </div>
          <p className="text-ink2">
            Native iOS WidgetKit and Android AppWidget extensions read a local App Group / SharedPreferences JSON snapshot of today&apos;s plan.
          </p>
        </div>
      </Sheet>

      <Sheet
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        title="Export zip backup"
        footer={
          <Button className="w-full" loading={busy} onClick={() => void doExportZip()}>
            Export .zip
          </Button>
        }
      >
        <p className="mb-3 text-ink2">Optionally protect your backup zip with a passphrase (AES-256-GCM).</p>
        <input
          type="password"
          className="input"
          placeholder="Passphrase (optional)"
          value={exportPass}
          onChange={(e) => setExportPass(e.target.value)}
          aria-label="Backup passphrase"
        />
      </Sheet>

      <Sheet
        open={!!restoreInfo}
        onClose={() => {
          setRestoreInfo(null);
          setRestoreBytes(null);
        }}
        title="Restore backup?"
        footer={
          <Button className="w-full" loading={busy} onClick={() => void doRestore()}>
            Replace my data
          </Button>
        }
      >
        {restoreInfo && (
          <>
            <p className="mb-3 text-ink2">
              Dry-run preview (exported {format(new Date(restoreInfo.manifest.exportedAt), "PPP")}). An automatic rollback snapshot is saved first.
            </p>
            <div className="mb-3 flex flex-wrap gap-2">
              {Object.entries(restoreInfo.manifest.counts).map(([k, v]) => (
                <span key={k} className="chip">
                  {k}: {v}
                </span>
              ))}
            </div>
            {restoreInfo.encrypted && (
              <input
                type="password"
                className="input"
                placeholder="Enter backup passphrase"
                value={restorePass}
                onChange={(e) => setRestorePass(e.target.value)}
                aria-label="Restore passphrase"
              />
            )}
          </>
        )}
      </Sheet>

      <Sheet
        open={erase}
        onClose={() => setErase(false)}
        title="Erase everything"
        footer={
          <Button variant="danger" arrow={false} className="w-full" disabled={typed !== "ERASE"} loading={busy} onClick={() => void doErase()}>
            Erase all data
          </Button>
        }
      >
        <p className="mb-3 text-ink2">
          This deletes all notes, boards, spaces and settings for this profile. Type <b>ERASE</b> to confirm.
        </p>
        <input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Type ERASE" />
      </Sheet>
      <UpdaterSheet open={updaterOpen} onClose={() => setUpdaterOpen(false)} />
    </Page>
  );
}
