import { useState } from "react";
import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import { AnimatePresence, motion } from "motion/react";
import { toast } from "sonner";
import { Bell, Camera, Mic, ShieldCheck, Sparkles, Lock } from "lucide-react";
import { useApp, seedWelcome } from "@/lib/store";
import { Button, Chip, Toggle } from "./ui";
import { Pip } from "./Pip";
import { WELCOME_SLIDES, APP_NAME } from "@/copy/pip";
import type { PipAccessory, PipColor, ThemeKey } from "@/lib/types";
import { cn } from "@/lib/utils";

const COLORS: PipColor[] = ["butter", "blush", "mint", "sky", "lilac"];
const ACCS: PipAccessory[] = ["none", "cap", "sunglasses", "headphones", "partyhat"];
const THEMES: { k: ThemeKey; label: string }[] = [
  { k: "sunny", label: "Sunny Day" }, { k: "mint", label: "Mint Notebook" }, { k: "blush", label: "Blush Paper" },
  { k: "sky", label: "Sky Desk" }, { k: "midnight", label: "Midnight Pip" },
];

type Step = "welcome" | "profile" | "perms" | "smart";

export function Onboarding() {
  const { settings, setSetting } = useApp();
  const [step, setStep] = useState<Step>("welcome");
  const [slide, setSlide] = useState(0);
  const [perm, setPerm] = useState(0);

  const finish = () => {
    seedWelcome();
    setSetting("onboarded", true);
  };

  const perms = [
    {
      icon: Bell,
      title: "Gentle reminders",
      body: "Pip can nudge you when a reminder is due. Only the ones you create.",
      ask: async () => {
        try {
          if (Capacitor.isNativePlatform()) {
            const res = await LocalNotifications.requestPermissions();
            if (res.display !== "granted") toast("Notifications not allowed. You can enable them in device settings.");
          } else if (typeof Notification !== "undefined") {
            await Notification.requestPermission();
          }
        } catch {
          toast("Notifications unavailable on this device");
        }
      },
    },
    {
      icon: Camera,
      title: "Photos & camera",
      body: "Needed only when you attach a picture. Pip will ask again at that moment.",
      ask: async () => {
        try {
          if (navigator.mediaDevices?.getUserMedia) {
            const s = await navigator.mediaDevices.getUserMedia({ video: true });
            s.getTracks().forEach((t) => t.stop());
          }
        } catch {
          toast("Camera permission not granted. You can allow it later when attaching photos.");
        }
      },
    },
    {
      icon: Mic,
      title: "Voice notes",
      body: "Hold the mic to dictate. Speech is turned into text on your device when supported.",
      ask: async () => {
        try {
          if (navigator.mediaDevices?.getUserMedia) {
            const s = await navigator.mediaDevices.getUserMedia({ audio: true });
            s.getTracks().forEach((t) => t.stop());
          }
        } catch {
          toast("Microphone permission not granted. You can allow it later in device settings.");
        }
      },
    },
    {
      icon: Lock,
      title: "App lock",
      body: "You can add a local PIN, passphrase, or biometrics anytime in Settings → Profile & Security.",
      ask: async () => {},
    },
  ];

  return (
    <div className="mx-auto flex min-h-dvh max-w-[560px] flex-col px-5 pb-8 pt-[calc(var(--safe-t)+24px)]">
      <AnimatePresence mode="wait">
        {step === "welcome" && (
          <motion.section key="welcome" className="flex flex-1 flex-col" initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -30 }}>
            <div
              className={cn("relative flex flex-1 flex-col items-center justify-center gap-4 overflow-hidden rounded-[36px] p-8 text-center", `c-${WELCOME_SLIDES[slide].color}`)}
              onPointerDown={(e) => ((e.currentTarget as HTMLElement).dataset.x = String(e.clientX))}
              onPointerUp={(e) => {
                const x0 = Number((e.currentTarget as HTMLElement).dataset.x);
                if (e.clientX - x0 < -50 && slide < 3) setSlide(slide + 1);
                if (e.clientX - x0 > 50 && slide > 0) setSlide(slide - 1);
              }}
            >
              <WelcomeArt i={slide} />
              <h1 className="h-display">{WELCOME_SLIDES[slide].title}</h1>
              <p className="max-w-[26ch] text-lg font-semibold opacity-80">{WELCOME_SLIDES[slide].body}</p>
            </div>
            <div className="mt-5 flex items-center justify-between">
              <div className="flex gap-2" aria-label={`Slide ${slide + 1} of 4`}>
                {WELCOME_SLIDES.map((_, i) => <span key={i} className={cn("h-2.5 rounded-full transition-all", i === slide ? "w-7 bg-[var(--ink)]" : "w-2.5 bg-[var(--hair)]")} />)}
              </div>
              <Button onClick={() => (slide < 3 ? setSlide(slide + 1) : setStep("profile"))}>{slide < 3 ? "Next" : "Let's go"}</Button>
            </div>
          </motion.section>
        )}

        {step === "profile" && (
          <motion.section key="profile" className="flex flex-1 flex-col gap-5" initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -30 }}>
            <div className="flex items-center gap-4">
              <Pip color={settings.pipColor} accessory={settings.pipAccessory} mood="wink" size={96} />
              <div>
                <p className="overline">Step 1 of 3</p>
                <h1 className="h1">Meet your Pip</h1>
              </div>
            </div>
            <input className="input" placeholder="What should Pip call you?" value={settings.nickname} onChange={(e) => setSetting("nickname", e.target.value)} aria-label="Nickname" maxLength={24} />
            <div>
              <p className="overline mb-2">Color</p>
              <div className="flex gap-2">{COLORS.map((c) => (
                <button key={c} aria-label={c} aria-pressed={settings.pipColor === c} onClick={() => setSetting("pipColor", c)} className="grid h-12 w-12 place-items-center rounded-full" style={{ boxShadow: settings.pipColor === c ? "0 0 0 3px var(--ink)" : "none" }}>
                  <span className={`dot-${c} block h-9 w-9 rounded-full`} />
                </button>))}</div>
            </div>
            <div>
              <p className="overline mb-2">Accessory</p>
              <div className="flex flex-wrap gap-2">{ACCS.map((a) => <Chip key={a} on={settings.pipAccessory === a} onClick={() => setSetting("pipAccessory", a)}>{a === "none" ? "None" : a === "partyhat" ? "Party hat" : a[0].toUpperCase() + a.slice(1)}</Chip>)}</div>
            </div>
            <div>
              <p className="overline mb-2">Theme (live)</p>
              <div className="flex flex-wrap gap-2">{THEMES.map((t) => <Chip key={t.k} on={settings.theme === t.k} onClick={() => setSetting("theme", t.k)}>{t.label}</Chip>)}</div>
            </div>
            <div>
              <p className="overline mb-2">Pip&apos;s chatter</p>
              <div className="flex gap-2">{(["chatty", "calm", "silent"] as const).map((c) => <Chip key={c} on={settings.chatter === c} onClick={() => setSetting("chatter", c)}>{c[0].toUpperCase() + c.slice(1)}</Chip>)}</div>
              <p className="caption mt-1">{settings.chatter === "chatty" ? "Warm and a little cheeky." : settings.chatter === "calm" ? "Short and quiet." : "No messages at all."}</p>
            </div>
            <div className="mt-auto flex justify-end"><Button onClick={() => setStep("perms")}>Continue</Button></div>
          </motion.section>
        )}

        {step === "perms" && (
          <motion.section key={`perm${perm}`} className="flex flex-1 flex-col" initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -30 }}>
            <p className="overline">Step 2 of 3 · optional</p>
            <div className="my-6 flex flex-1 flex-col items-center justify-center gap-4 rounded-[36px] p-8 text-center s-lilac">
              <Pip mood="shy" size={90} color="lilac" />
              {(() => { const P = perms[perm]; return (<><span className="grid h-14 w-14 place-items-center rounded-2xl c-butter"><P.icon /></span><h1 className="h1">{P.title}</h1><p className="max-w-[28ch] text-ink2">{P.body}</p></>); })()}
            </div>
            <div className="flex items-center justify-between">
              <button className="link-btn" onClick={() => (perm < 3 ? setPerm(perm + 1) : setStep("smart"))}>Skip</button>
              <Button onClick={async () => { await perms[perm].ask(); if (perm < 3) setPerm(perm + 1); else setStep("smart"); }}>{perm === 3 ? "Okay" : "Allow"}</Button>
            </div>
          </motion.section>
        )}

        {step === "smart" && (
          <motion.section key="smart" className="flex flex-1 flex-col gap-5" initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -30 }}>
            <p className="overline">Step 3 of 3</p>
            <div className="flex items-center gap-3"><Pip mood="thinking" color="mint" size={88} /><h1 className="h1">Smart features</h1></div>
            <div className="surface flex flex-col gap-3 p-5">
              <div className="flex items-center gap-3">
                <span className="grid h-11 w-11 place-items-center rounded-2xl c-mint"><Sparkles /></span>
                <div className="flex-1"><p className="font-extrabold">On-device smarts</p><p className="caption">Date chips, related notes, tidy-up, smart search.</p></div>
                <Toggle label="Smart features" checked={settings.smart} onChange={(v) => setSetting("smart", v)} />
              </div>
              <div className="flex items-center gap-3 rounded-2xl p-3 s-sky">
                <ShieldCheck size={20} /><p className="text-sm font-semibold">Everything is computed on this device. Nothing leaves it. Works fine if you skip.</p>
              </div>
              <p className="caption">Smart Pack size: 0 KB. It uses lightweight built-in logic, so there&apos;s nothing to download.</p>
            </div>
            <div className="mt-auto flex justify-end"><Button onClick={finish}>Start chatting</Button></div>
          </motion.section>
        )}
      </AnimatePresence>
      <p className="sr-only">{APP_NAME} onboarding</p>
    </div>
  );
}

function WelcomeArt({ i }: { i: number }) {
  if (i === 0)
    return (
      <div className="flex w-full flex-col items-end gap-2" aria-hidden>
        {["Buy oat milk", "Call mum tomorrow 5pm", "Idea: a tiny garden app"].map((t, k) => (
          <motion.div key={t} initial={{ opacity: 0, y: 12, scale: 0.9 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ delay: 0.2 + k * 0.35, type: "spring", stiffness: 380, damping: 28 }} className="bubble bg-white/80 text-left font-bold">{t}</motion.div>
        ))}
        <Pip mood="happy" size={80} className="self-start" />
      </div>
    );
  if (i === 1)
    return (
      <div className="flex items-center gap-3" aria-hidden>
        <motion.div initial={{ x: -10 }} animate={{ x: 0 }} className="bubble bg-white/80 font-bold">Plan trip</motion.div>
        <motion.div initial={{ rotate: -8, opacity: 0, scale: .8 }} animate={{ rotate: 4, opacity: 1, scale: 1 }} transition={{ delay: .5, type: "spring" }} className="rounded-[22px] bg-white p-4 font-extrabold shadow-lg">Plan trip<span className="mt-1 block h-2 w-14 rounded-full bg-[var(--lime)]" /></motion.div>
        <Pip mood="party" size={70} />
      </div>
    );
  if (i === 2)
    return (
      <div className="flex gap-2" aria-hidden>
        {["butter", "blush", "sky", "lilac"].map((c, k) => <motion.div key={c} initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: k * 0.12 }} className={`c-${c} h-24 w-16 rounded-[20px] shadow-md`} style={{ rotate: `${(k - 1.5) * 6}deg` }} />)}
        <Pip mood="wink" accessory="sunglasses" size={80} />
      </div>
    );
  return <Pip mood="shy" size={130} color="sky" />;
}
