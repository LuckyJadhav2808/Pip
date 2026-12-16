import { useState } from "react";
import { format } from "date-fns";
import { ArrowUp, MessageCircle, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { newMessage, softDelete, useApp } from "@/lib/store";
import { IconButton, Sheet } from "./ui";
import type { Message } from "@/lib/types";
import { haptic } from "@/lib/utils";

type Props = {
  parent: Message | null;
  onClose: () => void;
};

export function ThreadSheet({ parent, onClose }: Props) {
  const { data, add, settings } = useApp();
  const [text, setText] = useState("");

  if (!parent) {
    return (
      <Sheet open={false} onClose={onClose}>
        {null}
      </Sheet>
    );
  }

  const replies = data.messages
    .filter((m) => !m.deletedAt && m.replyTo === parent.id)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  const submit = () => {
    const clean = text.trim();
    if (!clean) return;
    add(
      "messages",
      newMessage({
        body: clean,
        color: parent.color === "none" ? settings.defaultColor : parent.color,
        replyTo: parent.id,
      }),
    );
    setText("");
    void haptic("light");
  };

  return (
    <Sheet open={!!parent} onClose={onClose} title="Thread" tall>
      <div className="flex flex-col gap-3 pb-4">
        <div className={`rounded-[20px] p-3 c-${parent.color}`}>
          <p className="overline mb-1 opacity-75">Original note</p>
          <p className="whitespace-pre-wrap text-sm font-bold">{parent.body || "Checklist / media note"}</p>
        </div>

        {replies.length === 0 ? (
          <div className="py-6 text-center text-sm text-ink2">
            <MessageCircle size={24} className="mx-auto mb-1 opacity-50" />
            No follow-ups yet. Add a progress update below.
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {replies.map((r) => (
              <div key={r.id} className="surface flex items-start justify-between gap-2 p-3">
                <div className="min-w-0 flex-1">
                  <p className="whitespace-pre-wrap text-sm font-semibold">{r.body}</p>
                  <p className="mt-1 text-[11px] font-bold text-ink3">{format(new Date(r.createdAt), "MMM d, h:mm a")}</p>
                </div>
                <IconButton
                  label="Delete sub-note"
                  onClick={() => {
                    softDelete("messages", r.id);
                    toast("Sub-note deleted");
                  }}
                >
                  <Trash2 size={15} />
                </IconButton>
              </div>
            ))}
          </div>
        )}

        <form
          className="mt-2 flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <input
            className="input flex-1"
            placeholder="Add follow-up or update…"
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-label="Follow-up note"
            autoFocus
          />
          <IconButton label="Send follow-up" solid type="submit" disabled={!text.trim()}>
            <ArrowUp size={18} />
          </IconButton>
        </form>
      </div>
    </Sheet>
  );
}
