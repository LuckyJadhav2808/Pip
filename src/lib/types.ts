export type ColorKey = "none" | "butter" | "blush" | "mint" | "sky" | "lilac" | "peach" | "lime";
export const COLORS: ColorKey[] = ["none", "butter", "blush", "mint", "sky", "lilac", "peach", "lime"];
export const PASTELS: Exclude<ColorKey, "none">[] = ["butter", "blush", "mint", "sky", "lilac", "peach", "lime"];

export type ChecklistItem = { id: string; text: string; done: boolean };
export type FileAttachment = { id: string; name: string; mime: string; size: number; ref: string };

type Stamps = { createdAt: string; updatedAt: string };

export type Message = Stamps & {
  id: string;
  kind: "text" | "checklist";
  body: string;
  color: ColorKey;
  pinned: boolean;
  tags: string[];
  checklist: ChecklistItem[];
  images: string[];
  files?: FileAttachment[];
  cardId: string | null;
  replyTo: string | null;
  archived: boolean;
  deletedAt: string | null;
};

export type Board = Stamps & {
  id: string;
  name: string;
  color: ColorKey;
  template: string;
  position: number;
  archived: boolean;
  deletedAt: string | null;
};

export type Column = Stamps & {
  id: string;
  boardId: string;
  name: string;
  color: ColorKey;
  position: number;
  wipLimit: number | null;
};

export type Card = Stamps & {
  id: string;
  boardId: string | null;
  columnId: string | null;
  title: string;
  body: string;
  color: ColorKey;
  tags: string[];
  checklist: ChecklistItem[];
  images: string[];
  files?: FileAttachment[];
  dueAt: string | null;
  doneAt: string | null;
  position: number;
  messageId: string | null;
  archived: boolean;
  deletedAt: string | null;
};

export type Space = Stamps & {
  id: string;
  name: string;
  template: "desk" | "cork" | "fridge" | "wall" | "canvas";
  position: number;
  locked?: boolean;
  deletedAt: string | null;
};

export type SpaceItem = Stamps & {
  id: string;
  spaceId: string;
  kind: "note" | "sticker" | "tape" | "group";
  text: string;
  color: ColorKey;
  x: number;
  y: number;
  rot: number;
  scale: number;
  z: number;
  cardId: string | null;
  linksTo: string[];
};

export type Reminder = Stamps & {
  id: string;
  title: string;
  remindAt: string;
  repeat: "none" | "daily" | "weekly" | "monthly";
  done: boolean;
  refType: "message" | "card" | null;
  refId: string | null;
};

export type Tag = Stamps & { id: string; name: string; color: ColorKey };

export type PlanItem = { id: string; title: string; cardId?: string; time?: string; done?: boolean };
export type PlanDay = Stamps & {
  day: string;
  priorities: PlanItem[];
  mood: string | null;
  gratitude: string;
  wrapped: boolean;
};

export type FocusSession = Stamps & {
  id: string;
  minutes: number;
  taskTitle: string;
  completed: boolean;
  startedAt: string;
};

export type EntityMap = {
  messages: Message;
  boards: Board;
  columns: Column;
  cards: Card;
  spaces: Space;
  spaceItems: SpaceItem;
  reminders: Reminder;
  tags: Tag;
  focus: FocusSession;
};
export type EntityName = keyof EntityMap;

export type PipColor = "butter" | "blush" | "mint" | "sky" | "lilac";
export type PipAccessory = "none" | "cap" | "sunglasses" | "headphones" | "partyhat";
export type PipMood = "happy" | "sleepy" | "thinking" | "party" | "shy" | "focus" | "sad" | "wink";
export type ThemeKey = "sunny" | "mint" | "blush" | "sky" | "midnight";

export type Settings = {
  onboarded: boolean;
  tourDone: boolean;
  nickname: string;
  pipColor: PipColor;
  pipAccessory: PipAccessory;
  chatter: "chatty" | "calm" | "silent";
  theme: ThemeKey;
  mode: "system" | "light" | "dark";
  noteStyle: "classic" | "sticky";
  reduceMotion: boolean;
  livingSky: boolean;
  haptics: boolean;
  enterToSend: boolean;
  autoLinks: boolean;
  linkPreviews: boolean;
  markdown: boolean;
  defaultColor: ColorKey;
  defaultBoardId: string | null;
  autoArchiveDays: number;
  autoCollections: boolean;
  smart: boolean;
  smartReminders: boolean;
  smartSearch: boolean;
  smartTags: boolean;
  smartChecklist: boolean;
  smartDuplicates: boolean;
  smartRelated: boolean;
  smartTidy: boolean;
  quietStart: string;
  quietEnd: string;
  defaultReminderTime: string;
  planNudge: string;
  wrapNudge: string;
  ritualsEnabled: boolean;
  quickCaptureNotification: boolean;
  equippedSticker: string;
  imageMax: number;
  sounds: boolean;
  visualQuality: "auto" | "high" | "balanced" | "lite";
};

export const DEFAULT_SETTINGS: Settings = {
  onboarded: false,
  tourDone: false,
  nickname: "",
  pipColor: "butter",
  pipAccessory: "none",
  chatter: "chatty",
  theme: "sunny",
  mode: "system",
  noteStyle: "classic",
  reduceMotion: false,
  livingSky: true,
  haptics: true,
  enterToSend: false,
  autoLinks: true,
  linkPreviews: false,
  markdown: true,
  defaultColor: "none",
  defaultBoardId: null,
  autoArchiveDays: 0,
  autoCollections: true,
  smart: true,
  smartReminders: true,
  smartSearch: true,
  smartTags: true,
  smartChecklist: true,
  smartDuplicates: true,
  smartRelated: true,
  smartTidy: true,
  quietStart: "22:00",
  quietEnd: "07:00",
  defaultReminderTime: "09:00",
  planNudge: "08:30",
  wrapNudge: "20:30",
  ritualsEnabled: false,
  quickCaptureNotification: false,
  equippedSticker: "base",
  imageMax: 1024,
  sounds: false,
  visualQuality: "auto",
};
