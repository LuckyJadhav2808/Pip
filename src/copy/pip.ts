import type { Settings } from "@/lib/types";

export const APP_NAME = "Pip";
export const TAGLINE = "Chat first. Sort it later.";

type Line = { chatty: string; calm: string };
const LINES = {
  saved: { chatty: "Got it! Tucked away safely.", calm: "Saved." },
  card: { chatty: "Ta-da! That's a card now.", calm: "Card created." },
  deleted: { chatty: "Poof. Gone. (Undo if you blink too late!)", calm: "Deleted." },
  archived: { chatty: "Archived. Snug as a bug.", calm: "Archived." },
  done: { chatty: "Nice one! Another thing ticked off.", calm: "Done." },
  reminder: { chatty: "I'll nudge you. Promise.", calm: "Reminder set." },
  emptyChat: { chatty: "It's quiet in here. Type anything, sort it later!", calm: "Nothing here yet." },
  emptyBoards: { chatty: "No boards yet. Let's build a cozy one!", calm: "No boards yet." },
  emptySpaces: { chatty: "A blank desk! Pin something fun.", calm: "No spaces yet." },
  emptySearch: { chatty: "Hmm, I looked everywhere. Try Smart mode?", calm: "No results." },
  emptyArchive: { chatty: "Nothing archived. Tidy mind!", calm: "Archive is empty." },
  emptyTrash: { chatty: "Trash is squeaky clean.", calm: "Trash is empty." },
  focusDone: { chatty: "Focus session complete! You're on fire.", calm: "Session complete." },
  planDone: { chatty: "Day wrapped! Pip is proud of you.", calm: "Day wrapped." },
  error: { chatty: "Oops, I tripped. Let's try that again.", calm: "Something went wrong." },
} satisfies Record<string, Line>;

export type PipLine = keyof typeof LINES;

export function say(key: PipLine, chatter: Settings["chatter"] = "chatty"): string {
  if (chatter === "silent") return key.startsWith("empty") ? LINES[key].calm : "";
  return LINES[key][chatter];
}

export const WELCOME_SLIDES = [
  { title: "Just type.", body: "Open Pip and write. No folders, no forms, no fuss.", color: "butter" },
  { title: "Sort later.", body: "Turn any message into a card and drop it on a board when you're ready.", color: "blush" },
  { title: "Make it yours.", body: "Pastel themes, sticky spaces and a mascot with excellent taste.", color: "mint" },
  { title: "Private by default.", body: "No account. Smart features run on your device. Your notes stay yours.", color: "sky" },
] as const;
