import type { ReactNode } from "react";

function inline(text: string, keyBase: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|\[[^\]]+\]\(https?:\/\/[^)\s]+\)|https?:\/\/[^\s)]+)/g;
  let last = 0;
  let i = 0;
  for (const m of text.matchAll(re)) {
    const idx = m.index ?? 0;
    if (idx > last) out.push(text.slice(last, idx));
    const t = m[0];
    const key = `${keyBase}-${i++}`;
    if (t.startsWith("**")) out.push(<strong key={key}>{t.slice(2, -2)}</strong>);
    else if (t.startsWith("*")) out.push(<em key={key}>{t.slice(1, -1)}</em>);
    else if (t.startsWith("[")) {
      const [, label, url] = /\[([^\]]+)\]\(([^)]+)\)/.exec(t) ?? [];
      out.push(<a key={key} href={url} target="_blank" rel="noopener noreferrer">{label}</a>);
    } else out.push(<a key={key} href={t} target="_blank" rel="noopener noreferrer">{t.replace(/^https?:\/\//, "").slice(0, 40)}</a>);
    last = idx + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function Linkify({ text }: { text: string }) {
  return <>{inline(text, "l")}</>;
}

export function Markdown({ text }: { text: string }) {
  const lines = text.split("\n");
  const blocks: ReactNode[] = [];
  let list: string[] = [];
  const flush = (k: number) => {
    if (list.length) {
      blocks.push(<ul key={`u${k}`}>{list.map((l, i) => <li key={i}>{inline(l, `u${k}-${i}`)}</li>)}</ul>);
      list = [];
    }
  };
  lines.forEach((l, k) => {
    const m = /^\s*[-*]\s+(.*)$/.exec(l);
    if (m) list.push(m[1]);
    else {
      flush(k);
      if (l.trim()) blocks.push(<p key={k}>{inline(l, `p${k}`)}</p>);
    }
  });
  flush(lines.length);
  return <div className="markdown">{blocks}</div>;
}
