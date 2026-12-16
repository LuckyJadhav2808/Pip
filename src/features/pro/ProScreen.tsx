import { toast } from "sonner";
import { Check } from "lucide-react";
import { Button, Page, PageHeader } from "@/components/ui";
import { Pip } from "@/components/Pip";
import { useApp } from "@/lib/store";

const PRO_ENABLED = import.meta.env.VITE_ENABLE_PAYWALL === "true";
const ROWS: [string, boolean, boolean][] = [
  ["Chat, cards and Smart basics", true, true],
  ["Boards", true, true],
  ["Spaces", true, true],
  ["Canvas & Plan my day", false, true],
  ["All themes", false, true],
  ["Widgets", false, true],
];

export function ProScreen() {
  const { proUnlocked, setProUnlocked } = useApp();

  return (
    <Page>
      <PageHeader title="Pip Pro" back="/me" />
      <div className="flex flex-col items-center gap-3 rounded-[36px] p-6 text-center c-butter">
        <Pip mood="party" accessory="partyhat" size={110} />
        <h2 className="h-display">One-time unlock</h2>
        <p className="font-semibold opacity-80">Support Pip and unlock the extras. No subscription. No account.</p>
      </div>
      <div className="surface mt-4 p-4">
        <div className="grid grid-cols-[1fr_52px_52px] items-center gap-y-1 text-center">
          <span />
          <span className="overline">Free</span>
          <span className="overline">Pro</span>
          {ROWS.map(([l, f, p]) => (
            <div key={l} className="contents">
              <span className="py-2 text-left font-bold">{l}</span>
              <span className="grid place-items-center">{f ? <Check size={18} /> : "–"}</span>
              <span className="grid place-items-center">{p ? <Check size={18} /> : "–"}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="mt-4 rounded-[24px] p-4 s-mint">
        <p className="font-extrabold">
          {proUnlocked ? "Pro is unlocked on this device." : PRO_ENABLED ? "Local entitlement active." : "Everything is unlocked in this build."}
        </p>
        <p className="text-sm text-ink2">
          No account required. Entitlements are stored locally on this device (flag: VITE_ENABLE_PAYWALL).
        </p>
      </div>
      <div className="mt-4 flex flex-col gap-2">
        <Button
          disabled={!PRO_ENABLED || proUnlocked}
          onClick={() => {
            setProUnlocked(true);
            toast("Pip Pro unlocked locally");
          }}
        >
          {proUnlocked ? "Pro Unlocked" : "Unlock Pro"}
        </Button>
        <Button
          variant="soft"
          arrow={false}
          onClick={() => toast(proUnlocked ? "Local Pro entitlement verified" : "Nothing to restore on this device.")}
        >
          Restore purchases
        </Button>
      </div>
    </Page>
  );
}
