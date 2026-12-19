import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Capacitor } from "@capacitor/core";
import { App as CapApp } from "@capacitor/app";
import { LocalNotifications } from "@capacitor/local-notifications";
import { LazyMotion, MotionConfig, domAnimation } from "motion/react";
import { Toaster, toast } from "sonner";
import { addDays, addHours, addMinutes, addMonths, addWeeks, set as setDate } from "date-fns";
import { Bell, Grid2x2, KanbanSquare, MessageCircle, Plus, Timer, User, Sun, Shuffle, StickyNote } from "lucide-react";
import { useApp, newCard, newMessage, createBoard, ensureBoardByName, appendPosition, TEMPLATES } from "@/lib/store";
import { classifyUrl, extractUrls } from "@/lib/links";
import { classifySaveBox } from "@/lib/collections";
import { createThumbnailDataUrl, saveMediaDataUrl } from "@/data/media";
import { Button, Sheet, Skeletons } from "./ui";
import { Pip, MyPip } from "./Pip";
import { CardEditorHost } from "./CardEditor";
import { Onboarding } from "./Onboarding";
import { ReminderSheet } from "./ReminderSheet";
import { LockScreen } from "./LockScreen";
import { StickerSprite } from "./StickerSprite";
import { measureStartupQuality } from "@/lib/quality";
import { getActiveDatabase } from "@/data/database";
import { syncWidgetSnapshot } from "@/lib/widgets";
import { syncQuickCaptureNotification, syncRitualNotifications } from "@/lib/notifications";
import { dayKey } from "@/lib/utils";
import { cn } from "@/lib/utils";
import { say, APP_NAME, TAGLINE } from "@/copy/pip";

const TABS = [
  { href: "/", label: "Chat", icon: MessageCircle },
  { href: "/boards", label: "Boards", icon: KanbanSquare },
  { href: "__fab", label: "Add", icon: Plus },
  { href: "/spaces", label: "Spaces", icon: Grid2x2 },
  { href: "/me", label: "Me", icon: User },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const { ready, loadError, hydrate, settings, data, plan, locked, security, lockNow } = useApp();
  const [quick, setQuick] = useState(false);
  const [splash, setSplash] = useState(true);
  const [privacyCurtain, setPrivacyCurtain] = useState(false);
  const { pathname } = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    const t = setTimeout(() => setSplash(false), 600);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    const el = document.documentElement;
    const apply = () => {
      const sysDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
      const dark = settings.theme === "midnight" || settings.mode === "dark" || (settings.mode === "system" && sysDark);
      el.dataset.theme = settings.theme;
      el.dataset.mode = dark ? "dark" : "light";
      el.dataset.motion = settings.reduceMotion ? "reduced" : "";
      el.dataset.haptics = settings.haptics ? "on" : "off";
      if (settings.visualQuality !== "auto") {
        el.dataset.quality = settings.visualQuality;
      }
    };
    apply();
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [settings.theme, settings.mode, settings.reduceMotion, settings.haptics, settings.visualQuality]);

  useEffect(() => {
    const el = document.documentElement;
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (conn?.saveData && settings.visualQuality === "auto") {
      el.dataset.quality = "lite";
      return;
    }
    if (settings.visualQuality === "auto") {
      return measureStartupQuality((tier) => {
        if (useApp.getState().settings.visualQuality === "auto") {
          el.dataset.quality = tier;
        }
      });
    }
  }, [settings.visualQuality]);

  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === "hidden") {
        document.documentElement.dataset.paused = "1";
        const st = useApp.getState();
        void syncWidgetSnapshot(st.data, st.plan);
        void getActiveDatabase()?.flush();
      } else {
        delete document.documentElement.dataset.paused;
      }
    };
    const onPageHide = () => {
      const st = useApp.getState();
      void syncWidgetSnapshot(st.data, st.plan);
      void getActiveDatabase()?.flush();
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, []);

  // Background lock, privacy curtain & auto-lock inactivity timer
  useEffect(() => {
    if (!security.enabled) return;
    let bgTimer: ReturnType<typeof setTimeout> | null = null;
    let idleTimer: ReturnType<typeof setTimeout> | null = null;

    const resetIdle = () => {
      if (idleTimer) clearTimeout(idleTimer);
      if (security.autoLockMinutes > 0 && !locked) {
        idleTimer = setTimeout(() => lockNow(), security.autoLockMinutes * 60_000);
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        if (security.hideInSwitcher) setPrivacyCurtain(true);
        if (security.backgroundDelaySec === 0) {
          lockNow();
        } else {
          bgTimer = setTimeout(() => lockNow(), security.backgroundDelaySec * 1000);
        }
      } else {
        setPrivacyCurtain(false);
        if (bgTimer) {
          clearTimeout(bgTimer);
          bgTimer = null;
        }
        resetIdle();
      }
    };

    document.addEventListener("visibilitychange", onVisibility);
    const events = ["pointerdown", "keydown", "scroll"];
    events.forEach((ev) => window.addEventListener(ev, resetIdle, { passive: true }));
    resetIdle();

    let capListener: { remove: () => Promise<void> } | null = null;
    if (Capacitor.isNativePlatform()) {
      void CapApp.addListener("appStateChange", ({ isActive }) => {
        if (!isActive) {
          const st = useApp.getState();
          void syncWidgetSnapshot(st.data, st.plan);
          void getActiveDatabase()?.flush();
          if (security.hideInSwitcher) setPrivacyCurtain(true);
          if (security.backgroundDelaySec === 0) lockNow();
        } else {
          setPrivacyCurtain(false);
        }
      }).then((h) => {
        capListener = h;
      });
    }

    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      events.forEach((ev) => window.removeEventListener(ev, resetIdle));
      if (bgTimer) clearTimeout(bgTimer);
      if (idleTimer) clearTimeout(idleTimer);
      void capListener?.remove();
    };
  }, [security.enabled, security.hideInSwitcher, security.backgroundDelaySec, security.autoLockMinutes, locked, lockNow]);

  // Deep links (pip://boards/..., pip://plan, etc.)
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let handle: { remove: () => Promise<void> } | null = null;
    void CapApp.addListener("appUrlOpen", ({ url }) => {
      try {
        const parsed = new URL(url);
        if (parsed.hostname === "quick-capture" || parsed.pathname === "/quick-capture") {
          navigate("/?capture=1");
          return;
        }
        const target = parsed.pathname || "/";
        navigate(target);
      } catch {
        // ignore invalid deep link
      }
    }).then((h) => {
      handle = h;
    });
    return () => {
      void handle?.remove();
    };
  }, [navigate]);

  // Android share-intent receiver (text + single/multiple images)
  useEffect(() => {
    const handlePayload = async (text: string, rawImages: string[]) => {
      const cleanText = text.trim();
      if (!cleanText && rawImages.length === 0) return;
      const st = useApp.getState();
      const storedImgs: string[] = [];
      for (const dataUrl of rawImages) {
        const thumb = await createThumbnailDataUrl(dataUrl, 320);
        storedImgs.push(await saveMediaDataUrl(st.profileId, dataUrl, thumb));
      }
      const msg = newMessage({
        body: cleanText,
        images: storedImgs,
        color: st.settings.defaultColor,
      });
      st.add("messages", msg);
      const box = st.settings.smart && st.settings.autoCollections ? classifySaveBox(cleanText) : null;
      const urls = extractUrls(cleanText);
      const classified = urls[0] ? classifyUrl(urls[0]) : null;
      if (box) {
        const target = ensureBoardByName(box.boardName, box.color);
        const c = newCard({
          title: (classified?.label || cleanText.split("\n")[0] || "Saved note").slice(0, 60),
          body: cleanText,
          images: storedImgs,
          tags: [...new Set([...msg.tags, box.tag])],
          color: box.color,
          boardId: target.boardId,
          columnId: target.columnId,
          position: appendPosition(target.columnId),
          messageId: msg.id,
        });
        st.add("cards", c);
        st.update("messages", msg.id, { cardId: c.id });
        toast(`Saved to ${box.boardName}`);
      } else if (classified && classified.platform !== "web") {
        toast(`Saved ${classified.label}`, {
          action: {
            label: `Add to ${classified.suggestedBoard}`,
            onClick: () => {
              const target = ensureBoardByName(classified.suggestedBoard, classified.badgeColor);
              const c = newCard({
                title: classified.label,
                body: cleanText,
                images: storedImgs,
                tags: msg.tags,
                color: classified.badgeColor,
                boardId: target.boardId,
                columnId: target.columnId,
                position: appendPosition(target.columnId),
                messageId: msg.id,
              });
              useApp.getState().add("cards", c);
              useApp.getState().update("messages", msg.id, { cardId: c.id });
              toast(`Added to ${classified.suggestedBoard}`);
            },
          },
        });
      } else {
        toast("Shared note saved");
      }
      navigate("/");
    };

    const onShareText = (ev: Event) => {
      const text = (ev as CustomEvent<string>).detail ?? "";
      void handlePayload(text, []);
    };
    const onSharePayload = (ev: Event) => {
      const detail = (ev as CustomEvent<{ text?: string; images?: string[] }>).detail;
      if (!detail) return;
      void handlePayload(detail.text ?? "", detail.images ?? []);
    };
    window.addEventListener("pip-share-text", onShareText);
    window.addEventListener("pip-share-payload", onSharePayload);
    return () => {
      window.removeEventListener("pip-share-text", onShareText);
      window.removeEventListener("pip-share-payload", onSharePayload);
    };
  }, [navigate]);

  useReminderWatcher(ready);

  useEffect(() => {
    if (!ready || !settings.onboarded) return;
    void syncQuickCaptureNotification(settings.quickCaptureNotification);
    const today = dayKey();
    const todayNotes = data.messages.filter((m) => !m.deletedAt && dayKey(m.createdAt) === today).length;
    const openPriorities = (plan[today]?.priorities ?? []).filter((p) => !p.done).length;
    void syncRitualNotifications(settings.ritualsEnabled, settings.planNudge, settings.wrapNudge, todayNotes, openPriorities);
  }, [ready, settings.onboarded, settings.quickCaptureNotification, settings.ritualsEnabled, settings.planNudge, settings.wrapNudge, data.messages, plan]);

  const content =
    !ready || splash ? (
      <Splash error={loadError} retry={() => void hydrate()} />
    ) : locked ? (
      <LockScreen />
    ) : !settings.onboarded ? (
      <Onboarding />
    ) : (
      <>
        <div className="mx-auto min-h-dvh w-full max-w-[560px]">{children}</div>
        <nav className="navbar" aria-label="Main">
          {TABS.map((t) =>
            t.href === "__fab" ? (
              <button key="fab" className="fab" aria-label="Quick add" onClick={() => setQuick(true)}>
                <Plus size={30} strokeWidth={2.5} />
              </button>
            ) : (
              <Link
                key={t.href}
                to={t.href}
                className="tab"
                aria-current={(t.href === "/" ? pathname === "/" : pathname.startsWith(t.href)) ? "page" : undefined}
                aria-label={t.label}
              >
                <span className="ico">
                  <t.icon size={22} strokeWidth={2.2} />
                </span>
              </Link>
            ),
          )}
        </nav>
        <FocusBanner />
        <QuickAdd open={quick} onClose={() => setQuick(false)} />
        <CardEditorHost />
        <CoachTour />
      </>
    );

  return (
    <LazyMotion features={domAnimation}>
      <MotionConfig reducedMotion={settings.reduceMotion ? "always" : "user"}>
        <StickerSprite />
        {content}
        {privacyCurtain && security.enabled && (
          <div
            className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-3 bg-[var(--cream)]/95 backdrop-blur-xl"
            aria-hidden
          >
            <Pip mood="shy" size={88} animate={false} />
            <p className="overline">Pip is locked</p>
          </div>
        )}
        <Toaster
          position="top-center"
          offset="calc(var(--safe-t, 0px) + 62px)"
          mobileOffset={{ top: "calc(var(--safe-t, 0px) + 62px)" }}
          closeButton={false}
        />
      </MotionConfig>
    </LazyMotion>
  );
}

function FocusBanner() {
  const { pathname } = useLocation();
  const [leftMs, setLeftMs] = useState<number | null>(null);
  useEffect(() => {
    const sync = () => {
      try {
        const raw = localStorage.getItem("pip-focus-run");
        if (!raw) return setLeftMs(null);
        const r = JSON.parse(raw) as { end: number };
        const diff = r.end - Date.now();
        setLeftMs(diff > 0 ? diff : null);
      } catch {
        setLeftMs(null);
      }
    };
    sync();
    const id = setInterval(sync, 1000);
    return () => clearInterval(id);
  }, [pathname]);

  if (!leftMs || pathname === "/focus") return null;
  const mm = String(Math.floor(leftMs / 60000)).padStart(2, "0");
  const ss = String(Math.floor((leftMs % 60000) / 1000)).padStart(2, "0");
  return (
    <Link
      to="/focus"
      className="fixed left-1/2 z-40 -translate-x-1/2 rounded-full bg-[var(--ink)] px-3.5 py-1.5 text-xs font-extrabold text-[var(--cream)] shadow-lg"
      style={{ top: "calc(var(--safe-t, 0px) + 14px)" }}
    >
      ⏱ {mm}:{ss} · Focus
    </Link>
  );
}

function Splash({ error, retry }: { error: boolean; retry: () => void }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-[560px] flex-col items-center justify-center gap-4 px-8 text-center">
      {error ? (
        <>
          <Pip mood="sad" size={110} animate={false} />
          <h1 className="h1">{say("error")}</h1>
          <p className="text-ink2">I couldn&apos;t open your local database. Your notes are on this device, let&apos;s retry.</p>
          <Button onClick={retry}>Try again</Button>
        </>
      ) : (
        <>
          <div className="animate-[pop_.6s_cubic-bezier(.3,1.6,.5,1)]">
            <Pip mood="happy" size={120} />
          </div>
          <h1 className="h-display">{APP_NAME}</h1>
          <p className="text-ink2">{TAGLINE}</p>
          <div className="w-40">
            <Skeletons n={1} h={8} />
          </div>
        </>
      )}
    </main>
  );
}

/* ------------------------------ quick add -------------------------------- */
function QuickAdd({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const { settings, data, add } = useApp();
  const [text, setText] = useState("");
  const [rem, setRem] = useState(false);
  const [newBoard, setNewBoard] = useState(false);
  const go = (href: string) => {
    onClose();
    navigate(href);
  };
  const toChat = () => {
    if (!text.trim()) return;
    add("messages", newMessage({ body: text.trim() }));
    setText("");
    onClose();
    toast(say("saved", settings.chatter) || "Saved");
    navigate("/");
  };
  const toCard = () => {
    if (!text.trim()) return;
    const b = data.boards.find((x) => x.id === settings.defaultBoardId && !x.deletedAt);
    const col = b ? data.columns.filter((c) => c.boardId === b.id).sort((x, y) => x.position - y.position)[0] : null;
    add(
      "cards",
      newCard({
        title: text.trim().split("\n")[0].slice(0, 60),
        body: text.includes("\n") ? text : "",
        boardId: b?.id ?? null,
        columnId: col?.id ?? null,
        position: Date.now(),
      }),
    );
    setText("");
    onClose();
    toast(say("card", settings.chatter) || "Card created");
  };
  const tiles = [
    { label: "Reminder", icon: Bell, color: "blush", act: () => setRem(true) },
    { label: "New board", icon: KanbanSquare, color: "butter", act: () => setNewBoard(true) },
    { label: "New space", icon: StickyNote, color: "mint", act: () => go("/spaces?new=1") },
    { label: "Plan my day", icon: Sun, color: "peach", act: () => go("/plan") },
    { label: "Focus", icon: Timer, color: "sky", act: () => go("/focus") },
    { label: "Spin", icon: Shuffle, color: "lilac", act: () => go("/spin") },
  ] as const;
  return (
    <>
      <Sheet open={open} onClose={onClose} title="Quick add">
        <textarea
          className="input mb-3 min-h-24"
          placeholder="What's on your mind?"
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-label="Quick note"
        />
        <div className="mb-5 flex gap-2">
          <Button small className="flex-1" disabled={!text.trim()} onClick={toChat}>
            To chat
          </Button>
          <Button small variant="secondary" className="flex-1" disabled={!text.trim()} onClick={toCard}>
            As card
          </Button>
        </div>
        <p className="overline mb-2">Or jump to</p>
        <div className="grid grid-cols-3 gap-3">
          {tiles.map((t) => (
            <button
              key={t.label}
              onClick={t.act}
              className={cn("flex min-h-24 flex-col items-start justify-between rounded-[24px] p-3 text-left font-extrabold", `c-${t.color}`)}
            >
              <t.icon size={24} /> {t.label}
            </button>
          ))}
        </div>
      </Sheet>
      <ReminderSheet
        open={rem}
        onClose={() => {
          setRem(false);
          onClose();
        }}
      />
      <NewBoardSheet
        open={newBoard}
        onClose={() => {
          setNewBoard(false);
          onClose();
        }}
      />
    </>
  );
}

export function NewBoardSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [tpl, setTpl] = useState("todo");
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="New board"
      footer={
        <Button
          className="w-full"
          disabled={!name.trim()}
          onClick={() => {
            const b = createBoard(name.trim(), tpl);
            setName("");
            onClose();
            navigate(`/boards/${b.id}`);
          }}
        >
          Create board
        </Button>
      }
    >
      <input
        className="input mb-4"
        placeholder="Board name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        aria-label="Board name"
      />
      <p className="overline mb-2">Template</p>
      <div className="grid grid-cols-2 gap-2">
        {Object.entries(TEMPLATES).map(([k, t]) => (
          <button
            key={k}
            aria-pressed={tpl === k}
            onClick={() => setTpl(k)}
            className={cn("min-h-16 rounded-[20px] p-3 text-left text-sm font-extrabold", `c-${t.color}`)}
            style={{ boxShadow: tpl === k ? "0 0 0 3px var(--ink)" : "none" }}
          >
            {t.label}
            <span className="block text-xs font-semibold opacity-70">{t.columns.length} columns</span>
          </button>
        ))}
      </div>
    </Sheet>
  );
}

/* ------------------------------- reminders ------------------------------- */
function nextOccurrence(iso: string, repeat: string): string {
  const d = new Date(iso);
  const n = repeat === "daily" ? addDays(d, 1) : repeat === "weekly" ? addWeeks(d, 1) : addMonths(d, 1);
  return n.toISOString();
}

export function snoozeReminder(id: string, kind: "10m" | "1h" | "tonight" | "tomorrow") {
  const { update, settings } = useApp.getState();
  const now = new Date();
  const [h, m] = settings.defaultReminderTime.split(":").map(Number);
  let when: Date;
  if (kind === "10m") {
    when = addMinutes(now, 10);
  } else if (kind === "1h") {
    when = addHours(now, 1);
  } else if (kind === "tonight") {
    when = setDate(now, { hours: 19, minutes: 0, seconds: 0, milliseconds: 0 });
    if (when.getTime() <= now.getTime()) when = addDays(when, 1);
  } else {
    when = setDate(addDays(now, 1), { hours: h || 9, minutes: m || 0, seconds: 0, milliseconds: 0 });
  }
  update("reminders", id, { remindAt: when.toISOString(), done: false });
}

export function completeReminder(id: string) {
  const { data, update } = useApp.getState();
  const r = data.reminders.find((x) => x.id === id);
  if (!r) return;
  if (r.repeat !== "none") update("reminders", id, { remindAt: nextOccurrence(r.remindAt, r.repeat) });
  else update("reminders", id, { done: true });
}

function useReminderWatcher(ready: boolean) {
  const fired = useRef(new Set<string>());
  useEffect(() => {
    if (!ready) return;

    if (Capacitor.isNativePlatform()) {
      void LocalNotifications.addListener("localNotificationActionPerformed", (ev) => {
        const extra = ev.notification.extra as { reminderId?: string; quickCapture?: boolean; route?: string } | undefined;
        if (extra?.quickCapture) {
          window.location.hash = "";
          window.history.pushState({}, "", "/?capture=1");
          window.dispatchEvent(new PopStateEvent("popstate"));
          return;
        }
        const remId = extra?.reminderId;
        if (remId) {
          if (ev.actionId === "done") { completeReminder(remId); return; }
          if (ev.actionId === "snooze_tonight") { snoozeReminder(remId, "tonight"); return; }
          if (ev.actionId === "snooze_tomorrow") { snoozeReminder(remId, "tomorrow"); return; }
          if (ev.actionId === "snooze_10m" || ev.actionId === "snooze") { snoozeReminder(remId, "10m"); return; }
        }
        if (extra?.route) {
          window.history.pushState({}, "", extra.route);
          window.dispatchEvent(new PopStateEvent("popstate"));
        }
      }).catch(() => {});
    }

    const openedAt = Date.now();
    const check = () => {
      const { data, settings } = useApp.getState();
      if (!settings.onboarded) return;
      const now = Date.now();
      for (const r of data.reminders) {
        const at = new Date(r.remindAt).getTime();
        const key = r.id + r.remindAt;
        // Never spam past-due reminders when opening the app; only fire live reminders due while open.
        if (r.done || fired.current.has(key) || isNaN(at) || at > now || at < openedAt - 60_000) continue;
        fired.current.add(key);
        toast(r.title, {
          icon: "🔔",
          duration: 30000,
          description: "Reminder",
          action: { label: "Done", onClick: () => completeReminder(r.id) },
          cancel: { label: "Snooze 10m", onClick: () => snoozeReminder(r.id, "10m") },
        });
        // On native platforms, LocalNotifications handles OS alerts directly.
        if (!Capacitor.isNativePlatform() && typeof Notification !== "undefined" && Notification.permission === "granted") {
          const hh = new Date().getHours() + new Date().getMinutes() / 60;
          const [qs] = settings.quietStart.split(":").map(Number);
          const [qe] = settings.quietEnd.split(":").map(Number);
          const quiet = qs > qe ? hh >= qs || hh < qe : hh >= qs && hh < qe;
          if (!quiet) new Notification("Pip reminder", { body: r.title });
        }
      }
    };
    check();
    const t = setInterval(check, 15000);
    return () => clearInterval(t);
  }, [ready]);
}

/* ------------------------------- coach tour ------------------------------ */
const STEPS = [
  { title: "This is your composer", body: "Type anything and hit send. Dates become reminder chips automatically.", pos: "bottom-44", mood: "happy" },
  { title: "Long-press a message", body: "Hold a bubble to convert it to a card, pin it or set a reminder.", pos: "top-1/3", mood: "wink" },
  { title: "Boards live here", body: "When you're ready to sort, your cards wait on the Boards tab.", pos: "bottom-44", mood: "party" },
] as const;

function CoachTour() {
  const { settings, setSetting } = useApp();
  const { pathname } = useLocation();
  const [i, setI] = useState(0);
  if (settings.tourDone || pathname !== "/") return null;
  const s = STEPS[i];
  const finish = () => setSetting("tourDone", true);
  return (
    <div className="fixed inset-0 z-[60] bg-black/45" role="dialog" aria-label="Quick tour">
      <div className={cn("absolute left-1/2 w-[min(92%,420px)] -translate-x-1/2 rounded-[28px] bg-[var(--paper)] p-4 shadow-xl", s.pos)}>
        <div className="flex items-start gap-3">
          <MyPip mood={s.mood} size={56} />
          <div className="flex-1">
            <p className="overline">Tip {i + 1} of 3</p>
            <h2 className="h2">{s.title}</h2>
            <p className="text-ink2">{s.body}</p>
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between">
          <button className="link-btn" onClick={finish}>
            Skip
          </button>
          <Button small onClick={() => (i === 2 ? finish() : setI(i + 1))}>
            {i === 2 ? "Got it" : "Next"}
          </Button>
        </div>
      </div>
    </div>
  );
}
