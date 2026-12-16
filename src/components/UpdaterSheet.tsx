import { useEffect, useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, Download, RefreshCw, ShieldCheck } from "lucide-react";
import {
  APP_VERSION,
  checkForInAppUpdate,
  getInstalledVersion,
  isInAppUpdaterSupported,
  startInAppDownloadAndInstall,
  type DownloadProgress,
  type UpdateCheckResult,
} from "@/lib/updater";
import { Button, ProgressRing, Sheet } from "./ui";
import { Pip } from "./Pip";

type Phase = "idle" | "checking" | "upToDate" | "available" | "downloading" | "needsPermission" | "ready" | "error";

export function UpdaterSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [currentVersion, setCurrentVersion] = useState(APP_VERSION);
  const [info, setInfo] = useState<UpdateCheckResult | null>(null);
  const [progress, setProgress] = useState<DownloadProgress>({ progress: 0, receivedBytes: 0, totalBytes: 0 });
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const supported = isInAppUpdaterSupported();

  useEffect(() => {
    if (!open) return;
    void getInstalledVersion().then(setCurrentVersion);
    setPhase("idle");
    setErrorMsg(null);
  }, [open]);

  const runCheck = async () => {
    setPhase("checking");
    setErrorMsg(null);
    try {
      const res = await checkForInAppUpdate();
      setInfo(res);
      setCurrentVersion(res.currentVersion);
      if (!res.supported) {
        setPhase("upToDate");
      } else if (res.updateAvailable && res.apkUrl) {
        setPhase("available");
      } else {
        setPhase("upToDate");
      }
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Could not check for updates.");
      setPhase("error");
    }
  };

  const runDownload = async () => {
    if (!info?.apkUrl) return;
    setPhase("downloading");
    setProgress({ progress: 0, receivedBytes: 0, totalBytes: 0 });
    setErrorMsg(null);
    try {
      const res = await startInAppDownloadAndInstall(info.apkUrl, info.sha256, setProgress);
      if (res.needsInstallPermission) {
        setPhase("needsPermission");
      } else {
        setPhase("ready");
        toast("Installer opened");
      }
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Download failed.");
      setPhase("error");
    }
  };

  const mb = (bytes: number) => (bytes / (1024 * 1024)).toFixed(1);

  return (
    <Sheet open={open} onClose={onClose} title="App updates">
      <div className="flex flex-col items-center gap-4 text-center">
        <Pip
          mood={
            phase === "available"
              ? "party"
              : phase === "checking" || phase === "downloading"
                ? "thinking"
                : phase === "error"
                  ? "sad"
                  : "happy"
          }
          size={88}
        />

        <div className="w-full rounded-[24px] p-4 c-butter">
          <p className="overline" style={{ color: "inherit", opacity: 0.7 }}>
            Installed version
          </p>
          <p className="h2">Pip v{currentVersion}</p>
        </div>

        {phase === "idle" && (
          <>
            <p className="text-sm text-ink2">
              {supported
                ? "Check for a newer release and install it directly inside Pip. Your notes stay untouched."
                : "In-app APK updates run on Android builds. Your web build is already up to date."}
            </p>
            <Button className="w-full" onClick={() => void runCheck()}>
              <RefreshCw size={16} /> Check for updates
            </Button>
          </>
        )}

        {phase === "checking" && <p className="text-sm font-bold text-ink2">Checking for updates…</p>}

        {phase === "upToDate" && (
          <div className="flex w-full flex-col items-center gap-3 rounded-[24px] p-4 s-mint">
            <CheckCircle2 size={28} />
            <p className="font-extrabold">You&apos;re up to date</p>
            <p className="text-sm text-ink2">{info?.releaseNotes || "No newer version found."}</p>
            <Button small variant="soft" arrow={false} onClick={() => void runCheck()}>
              Check again
            </Button>
          </div>
        )}

        {phase === "available" && info && (
          <div className="flex w-full flex-col gap-3 rounded-[24px] p-4 text-left s-sky">
            <div>
              <p className="overline">Update ready</p>
              <h3 className="h2">Pip v{info.latestVersion}</h3>
            </div>
            <p className="text-sm text-ink2 whitespace-pre-wrap">{info.releaseNotes}</p>
            <div className="flex items-center gap-2 rounded-2xl bg-[var(--paper)]/70 p-2.5 text-xs font-bold">
              <ShieldCheck size={16} />
              <span>Your local notes, profiles, and backups are preserved.</span>
            </div>
            <Button className="w-full" onClick={() => void runDownload()}>
              <Download size={16} /> Download &amp; install
            </Button>
          </div>
        )}

        {phase === "downloading" && (
          <div className="flex w-full flex-col items-center gap-3 rounded-[24px] p-4 surface">
            <ProgressRing value={progress.progress / 100} size={76} stroke={7} color="var(--ink)">
              <span className="text-sm font-extrabold">{progress.progress}%</span>
            </ProgressRing>
            <p className="font-extrabold">Downloading update…</p>
            {progress.totalBytes > 0 && (
              <p className="caption">
                {mb(progress.receivedBytes)} MB / {mb(progress.totalBytes)} MB
              </p>
            )}
          </div>
        )}

        {phase === "needsPermission" && (
          <div className="flex w-full flex-col gap-3 rounded-[24px] p-4 s-peach">
            <p className="font-extrabold">Allow app installs</p>
            <p className="text-sm text-ink2">
              Enable &ldquo;Allow from this source&rdquo; in Android Settings, then tap Retry install.
            </p>
            <Button className="w-full" onClick={() => void runDownload()}>
              Retry install
            </Button>
          </div>
        )}

        {phase === "ready" && (
          <div className="flex w-full flex-col gap-2 rounded-[24px] p-4 s-mint">
            <p className="font-extrabold">Installer launched</p>
            <p className="text-sm text-ink2">Tap Update in the Android prompt to finish.</p>
          </div>
        )}

        {phase === "error" && (
          <div className="flex w-full flex-col gap-3 rounded-[24px] p-4 s-blush">
            <p className="font-extrabold">Update check failed</p>
            <p className="text-sm text-ink2">{errorMsg}</p>
            <Button small variant="soft" arrow={false} onClick={() => void runCheck()}>
              Try again
            </Button>
          </div>
        )}
      </div>
    </Sheet>
  );
}
