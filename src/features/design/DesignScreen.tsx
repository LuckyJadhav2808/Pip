import { useState } from "react";
import { Button, Checkbox, Chip, ColorPicker, IconButton, Page, PageHeader, ProgressRing, ScallopedDivider, Segmented, Slider, Toggle } from "@/components/ui";
import { Pip } from "@/components/Pip";
import { Heart } from "lucide-react";
import type { ColorKey, PipMood } from "@/lib/types";
import { PASTELS } from "@/lib/types";

const MOODS: PipMood[] = ["happy", "sleepy", "thinking", "party", "shy", "focus", "sad", "wink"];

export function DesignScreen() {
  const [seg, setSeg] = useState("a");
  const [on, setOn] = useState(true);
  const [col, setCol] = useState<ColorKey>("butter");
  const [sliderVal, setSliderVal] = useState(60);
  return (
    <Page>
      <PageHeader title="Style guide" back="/settings" overline="Design system" />
      <section className="mb-6"><h2 className="h2 mb-2">Palette</h2><div className="grid grid-cols-4 gap-2">{PASTELS.map((c) => <div key={c} className={`c-${c} grid h-16 place-items-center rounded-2xl text-xs font-extrabold`}>{c}</div>)}</div></section>
      <section className="mb-6"><h2 className="h2 mb-2">Type</h2><p className="h-display">Display 32</p><p className="h1">Heading 26</p><p className="h2">Heading 20</p><p>Body 16 in Nunito</p><p className="caption">Caption 13</p><p className="overline">Overline 11</p><p className="numeral">48</p></section>
      <section className="mb-6 flex flex-wrap items-center gap-3"><h2 className="h2 w-full">Buttons</h2><Button>Primary</Button><Button variant="secondary">Secondary</Button><Button variant="soft" arrow={false}>Soft</Button><Button variant="danger" arrow={false}>Danger</Button><Button loading>Loading</Button><Button disabled>Disabled</Button><IconButton label="Like"><Heart /></IconButton><button className="link-btn">Text link</button></section>
      <section className="mb-6 flex flex-wrap items-center gap-3"><h2 className="h2 w-full">Controls</h2><Chip>Chip</Chip><Chip on onClick={() => {}}>Selected</Chip><Chip color="mint">Mint</Chip><Segmented label="Demo" value={seg} onChange={setSeg} options={[{ value: "a", label: "Weekly" }, { value: "b", label: "Month" }]} /><Toggle label="Demo" checked={on} onChange={setOn} /><Checkbox checked={on} onChange={setOn} label="Demo" /><ProgressRing value={0.66} size={56}>66</ProgressRing><ColorPicker value={col} onChange={setCol} /><div className="w-full"><Slider label="Slider" value={sliderVal} onChange={setSliderVal} /><ScallopedDivider /></div></section>
      <section><h2 className="h2 mb-2">Pip moods</h2><div className="grid grid-cols-4 gap-2">{MOODS.map((m) => <div key={m} className="flex flex-col items-center"><Pip mood={m} size={64} color={PASTELS[MOODS.indexOf(m) % 5] as "butter"} /><span className="caption">{m}</span></div>)}</div>
        <div className="mt-3 flex justify-around"><Pip accessory="cap" size={64} /><Pip accessory="sunglasses" size={64} color="blush" /><Pip accessory="headphones" size={64} color="mint" /><Pip accessory="partyhat" size={64} color="sky" /></div></section>
    </Page>
  );
}
