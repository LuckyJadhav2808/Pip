import { z } from "zod";

export const ColorKeySchema = z.enum(["none", "butter", "blush", "mint", "sky", "lilac", "peach", "lime"]);
export const ChecklistItemSchema = z.object({
  id: z.string().min(1),
  text: z.string(),
  done: z.boolean(),
});

export const FileAttachmentSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  mime: z.string(),
  size: z.number(),
  ref: z.string(),
});

export const MessageSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(["text", "checklist"]).default("text"),
  body: z.string(),
  color: ColorKeySchema.default("none"),
  pinned: z.boolean().default(false),
  tags: z.array(z.string()).default([]),
  checklist: z.array(ChecklistItemSchema).default([]),
  images: z.array(z.string()).default([]),
  files: z.array(FileAttachmentSchema).default([]),
  cardId: z.string().nullable().default(null),
  replyTo: z.string().nullable().default(null),
  archived: z.boolean().default(false),
  deletedAt: z.string().nullable().default(null),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const BoardSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  color: ColorKeySchema.default("butter"),
  template: z.string().default("todo"),
  position: z.number(),
  archived: z.boolean().default(false),
  deletedAt: z.string().nullable().default(null),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const ColumnSchema = z.object({
  id: z.string().min(1),
  boardId: z.string().min(1),
  name: z.string(),
  color: ColorKeySchema.default("sky"),
  position: z.number(),
  wipLimit: z.number().nullable().default(null),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const CardSchema = z.object({
  id: z.string().min(1),
  boardId: z.string().nullable().default(null),
  columnId: z.string().nullable().default(null),
  title: z.string(),
  body: z.string().default(""),
  color: ColorKeySchema.default("none"),
  tags: z.array(z.string()).default([]),
  checklist: z.array(ChecklistItemSchema).default([]),
  images: z.array(z.string()).default([]),
  files: z.array(FileAttachmentSchema).default([]),
  dueAt: z.string().nullable().default(null),
  doneAt: z.string().nullable().default(null),
  position: z.number(),
  messageId: z.string().nullable().default(null),
  archived: z.boolean().default(false),
  deletedAt: z.string().nullable().default(null),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const SpaceSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  template: z.enum(["desk", "cork", "fridge", "wall", "canvas"]).default("desk"),
  position: z.number(),
  locked: z.boolean().optional(),
  deletedAt: z.string().nullable().default(null),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const SpaceItemSchema = z.object({
  id: z.string().min(1),
  spaceId: z.string().min(1),
  kind: z.enum(["note", "sticker", "tape", "group"]).default("note"),
  text: z.string().default(""),
  color: ColorKeySchema.default("butter"),
  x: z.number(),
  y: z.number(),
  rot: z.number().default(0),
  scale: z.number().default(1),
  z: z.number().default(1),
  cardId: z.string().nullable().default(null),
  linksTo: z.array(z.string()).default([]),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const ReminderSchema = z.object({
  id: z.string().min(1),
  title: z.string(),
  remindAt: z.string(),
  repeat: z.enum(["none", "daily", "weekly", "monthly"]).default("none"),
  done: z.boolean().default(false),
  refType: z.enum(["message", "card"]).nullable().default(null),
  refId: z.string().nullable().default(null),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const TagSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  color: ColorKeySchema.default("butter"),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const PlanItemSchema = z.object({
  id: z.string().min(1),
  title: z.string(),
  cardId: z.string().optional(),
  time: z.string().optional(),
  done: z.boolean().optional(),
});

export const PlanDaySchema = z.object({
  day: z.string(),
  priorities: z.array(PlanItemSchema).default([]),
  mood: z.string().nullable().default(null),
  gratitude: z.string().default(""),
  wrapped: z.boolean().default(false),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const FocusSessionSchema = z.object({
  id: z.string().min(1),
  minutes: z.number(),
  taskTitle: z.string().default(""),
  completed: z.boolean().default(true),
  startedAt: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const BackupDataSchema = z.object({
  messages: z.array(MessageSchema).default([]),
  boards: z.array(BoardSchema).default([]),
  columns: z.array(ColumnSchema).default([]),
  cards: z.array(CardSchema).default([]),
  spaces: z.array(SpaceSchema).default([]),
  spaceItems: z.array(SpaceItemSchema).default([]),
  reminders: z.array(ReminderSchema).default([]),
  tags: z.array(TagSchema).default([]),
  focus: z.array(FocusSessionSchema).default([]),
  plan: z.record(z.string(), PlanDaySchema).default({}),
  settings: z.record(z.string(), z.unknown()).default({}),
});

export const BackupManifestSchema = z.object({
  app: z.literal("pip"),
  formatVersion: z.number().int().min(1),
  schemaVersion: z.number().int().min(1),
  exportedAt: z.string(),
  encrypted: z.boolean().default(false),
  profileName: z.string().optional(),
  counts: z.record(z.string(), z.number()),
  checksumSha256: z.string().optional(),
});

export type BackupManifest = z.infer<typeof BackupManifestSchema>;
export type ValidatedBackupData = z.infer<typeof BackupDataSchema>;
