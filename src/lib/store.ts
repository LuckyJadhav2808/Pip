import { create } from "zustand";
import { toast } from "sonner";
import {
  DEFAULT_SETTINGS,
  type Board,
  type Card,
  type ColorKey,
  type Column,
  type EntityMap,
  type EntityName,
  type Message,
  type PlanDay,
  type Settings,
} from "./types";
import { between, extractTags, nowIso, uid } from "./utils";
import { say } from "@/copy/pip";
import { titleOf } from "./smart";
import { autoTagsForText } from "./links";
import {
  createEmptySnapshot,
  getActiveDatabase,
  LocalDatabase,
  openProfileDatabase,
  type DataTables,
  type DatabaseSnapshot,
} from "@/data/database";
import {
  createProfile,
  deleteProfileRecord,
  getActiveProfileId,
  listProfiles,
  renameProfile,
  setActiveProfileId,
  updateProfileLook,
  type LocalProfile,
} from "@/data/profiles";
import {
  DEFAULT_SECURITY_CONFIG,
  getDbEncryptionKey,
  getSecurityConfig,
  wipeProfileSecurity,
  type ProfileSecurityConfig,
} from "@/auth/lockManager";
import { syncWidgetSnapshot } from "./widgets";
import { cancelNativeReminder, reconcileNativeReminders, scheduleNativeReminder } from "./notifications";
import { logInfo } from "./logger";

const EMPTY: DataTables = {
  messages: [],
  boards: [],
  columns: [],
  cards: [],
  spaces: [],
  spaceItems: [],
  reminders: [],
  tags: [],
  focus: [],
};

export const TEMPLATES: Record<string, { label: string; color: ColorKey; columns: [string, ColorKey][] }> = {
  todo: { label: "To-do / Doing / Done", color: "butter", columns: [["To do", "butter"], ["Doing", "sky"], ["Done", "mint"]] },
  weekly: { label: "Weekly", color: "lilac", columns: [["Mon", "butter"], ["Tue", "blush"], ["Wed", "mint"], ["Thu", "sky"], ["Fri", "lilac"], ["Weekend", "peach"]] },
  ideas: { label: "Ideas", color: "blush", columns: [["Sparks", "butter"], ["Exploring", "lilac"], ["Shipped", "mint"]] },
  shopping: { label: "Shopping", color: "mint", columns: [["Need", "peach"], ["In cart", "sky"], ["Got it", "mint"]] },
  study: { label: "Study", color: "sky", columns: [["Topics", "lilac"], ["Practicing", "butter"], ["Mastered", "mint"]] },
  blank: { label: "Blank", color: "peach", columns: [["Column", "sky"]] },
};

type State = {
  ready: boolean;
  loadError: boolean;
  profileId: string;
  profiles: LocalProfile[];
  security: ProfileSecurityConfig;
  locked: boolean;
  data: DataTables;
  plan: Record<string, PlanDay>;
  settings: Settings;
  proUnlocked: boolean;
  // ui
  cardId: string | null;
  selecting: boolean;
  selected: string[];
  hydrate: (profileId?: string) => Promise<void>;
  unlock: () => void;
  lockNow: () => void;
  refreshSecurity: () => Promise<void>;
  switchProfile: (id: string) => Promise<void>;
  addProfile: (name: string) => Promise<LocalProfile>;
  renameCurrentProfile: (id: string, name: string) => void;
  removeProfile: (id: string) => Promise<void>;
  eraseCurrentProfile: () => Promise<void>;
  setProUnlocked: (v: boolean) => void;
  add: <K extends EntityName>(k: K, item: EntityMap[K]) => void;
  update: <K extends EntityName>(k: K, id: string, patch: Partial<EntityMap[K]>) => void;
  remove: <K extends EntityName>(k: K, id: string) => void;
  setSetting: <K extends keyof Settings>(key: K, value: Settings[K]) => void;
  setPlan: (day: string, patch: Partial<PlanDay>) => void;
  openCard: (id: string | null) => void;
  setSelecting: (v: boolean) => void;
  toggleSelected: (id: string) => void;
  clearSelection: () => void;
  replaceAll: (b: DatabaseSnapshot) => void;
};

let widgetTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleWidgetSync(data: DataTables, plan: Record<string, PlanDay>) {
  if (widgetTimer) clearTimeout(widgetTimer);
  widgetTimer = setTimeout(() => {
    void syncWidgetSnapshot(data, plan);
  }, 300);
}

function persist(updater: (prev: DatabaseSnapshot) => DatabaseSnapshot, changedKeys?: (keyof DatabaseSnapshot)[]) {
  const db = getActiveDatabase();
  if (db) db.scheduleWrite(updater, changedKeys);
}

export const useApp = create<State>((set, get) => ({
  ready: false,
  loadError: false,
  profileId: "",
  profiles: [],
  security: { ...DEFAULT_SECURITY_CONFIG },
  locked: false,
  data: EMPTY,
  plan: {},
  settings: DEFAULT_SETTINGS,
  proUnlocked: false,
  cardId: null,
  selecting: false,
  selected: [],

  replaceAll: (b) => {
    const settings = { ...DEFAULT_SETTINGS, ...(b.settings as Partial<Settings>) };
    set({
      ready: true,
      loadError: false,
      data: {
        messages: b.messages,
        boards: b.boards,
        columns: b.columns,
        cards: b.cards,
        spaces: b.spaces,
        spaceItems: b.spaceItems,
        reminders: b.reminders,
        tags: b.tags,
        focus: b.focus,
      },
      plan: b.plan,
      settings,
      proUnlocked: Boolean((b.settings as Record<string, unknown>)?.proUnlocked),
    });
  },

  hydrate: async (requestedProfileId?: string) => {
    try {
      const profileId = requestedProfileId ?? getActiveProfileId();
      setActiveProfileId(profileId);
      const profiles = listProfiles();
      const security = await getSecurityConfig(profileId);
      const encKey = security.encryptDb ? await getDbEncryptionKey(profileId) : undefined;
      const db = await openProfileDatabase(profileId, encKey);
      const snap = db.getSnapshot();
      const settings = { ...DEFAULT_SETTINGS, ...(snap.settings as Partial<Settings>) };

      set({
        ready: true,
        loadError: false,
        profileId,
        profiles,
        security,
        locked: security.enabled,
        data: {
          messages: snap.messages,
          boards: snap.boards,
          columns: snap.columns,
          cards: snap.cards,
          spaces: snap.spaces,
          spaceItems: snap.spaceItems,
          reminders: snap.reminders,
          tags: snap.tags,
          focus: snap.focus,
        },
        plan: snap.plan,
        settings,
        proUnlocked: Boolean((snap.settings as Record<string, unknown>)?.proUnlocked),
        cardId: null,
        selecting: false,
        selected: [],
      });
      logInfo("hydrate", { profileId, locked: security.enabled });
      void syncWidgetSnapshot(get().data, get().plan);
      void reconcileNativeReminders(get().data.reminders);
    } catch {
      set({ loadError: true });
    }
  },

  unlock: () => set({ locked: false }),

  lockNow: () => {
    if (get().security.enabled) {
      set({ locked: true });
    }
  },

  refreshSecurity: async () => {
    const pid = get().profileId || getActiveProfileId();
    const security = await getSecurityConfig(pid);
    set({ security });
  },

  switchProfile: async (id: string) => {
    await getActiveDatabase()?.flush();
    await get().hydrate(id);
  },

  addProfile: async (name: string) => {
    await getActiveDatabase()?.flush();
    const p = createProfile(name);
    await get().hydrate(p.id);
    return p;
  },

  renameCurrentProfile: (id: string, name: string) => {
    renameProfile(id, name);
    set({ profiles: listProfiles() });
    if (id === get().profileId) {
      get().setSetting("nickname", name.trim());
    }
  },

  removeProfile: async (id: string) => {
    const db = new LocalDatabase(id);
    await db.open();
    await db.eraseProfileData();
    await wipeProfileSecurity(id);
    const nextId = deleteProfileRecord(id);
    await get().hydrate(nextId);
  },

  eraseCurrentProfile: async () => {
    const pid = get().profileId || getActiveProfileId();
    const db = getActiveDatabase() ?? new LocalDatabase(pid);
    await db.eraseProfileData();
    await wipeProfileSecurity(pid);
    const fresh = createEmptySnapshot();
    await db.replaceAll(fresh);
    set({
      security: { ...DEFAULT_SECURITY_CONFIG },
      locked: false,
      data: EMPTY,
      plan: {},
      settings: DEFAULT_SETTINGS,
      proUnlocked: false,
      cardId: null,
      selecting: false,
      selected: [],
    });
  },

  setProUnlocked: (v: boolean) => {
    set({ proUnlocked: v });
    persist((prev) => ({
      ...prev,
      settings: { ...prev.settings, proUnlocked: v },
    }));
  },

  add: (k, item) => {
    set((s) => ({ data: { ...s.data, [k]: [...s.data[k], item] } }));
    persist((prev) => ({ ...prev, [k]: [...prev[k], item] }), [k]);
    if (k === "reminders") void scheduleNativeReminder(item as EntityMap["reminders"]);
    if (k === "cards" || k === "focus") scheduleWidgetSync(get().data, get().plan);
  },

  update: (k, id, patch) => {
    const full = { ...patch, updatedAt: nowIso() };
    set((s) => ({
      data: {
        ...s.data,
        [k]: (s.data[k] as { id: string }[]).map((x) => (x.id === id ? { ...x, ...full } : x)),
      },
    }) as Partial<State>);
    persist((prev) => ({
      ...prev,
      [k]: (prev[k] as { id: string }[]).map((x) => (x.id === id ? { ...x, ...full } : x)),
    }), [k]);
    if (k === "reminders") {
      const updated = get().data.reminders.find((r) => r.id === id);
      if (updated) void scheduleNativeReminder(updated);
    }
    if (k === "cards" || k === "focus") scheduleWidgetSync(get().data, get().plan);
  },

  remove: (k, id) => {
    set((s) => ({
      data: { ...s.data, [k]: (s.data[k] as { id: string }[]).filter((x) => x.id !== id) },
    }) as Partial<State>);
    persist((prev) => ({
      ...prev,
      [k]: (prev[k] as { id: string }[]).filter((x) => x.id !== id),
    }), [k]);
    if (k === "reminders") void cancelNativeReminder(id);
    if (k === "cards" || k === "focus") scheduleWidgetSync(get().data, get().plan);
  },

  setSetting: (key, value) => {
    set((s) => ({ settings: { ...s.settings, [key]: value } }));
    if (key === "pipColor" || key === "pipAccessory" || key === "nickname") {
      const pid = get().profileId;
      if (pid) {
        updateProfileLook(pid, {
          ...(key === "pipColor" ? { pipColor: value as Settings["pipColor"] } : {}),
          ...(key === "pipAccessory" ? { pipAccessory: value as Settings["pipAccessory"] } : {}),
          ...(key === "nickname" && String(value).trim() ? { name: String(value).trim() } : {}),
        });
        set({ profiles: listProfiles() });
      }
    }
    persist((prev) => ({
      ...prev,
      settings: { ...prev.settings, [key]: value },
    }));
  },

  setPlan: (day, patch) => {
    const existing = get().plan[day];
    const base: PlanDay = {
      day,
      priorities: [],
      mood: null,
      gratitude: "",
      wrapped: false,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    const next: PlanDay = { ...base, ...existing, ...patch, updatedAt: nowIso() };
    set((s) => ({ plan: { ...s.plan, [day]: next } }));
    persist((prev) => ({
      ...prev,
      plan: { ...prev.plan, [day]: next },
    }), ["plan"]);
    scheduleWidgetSync(get().data, get().plan);
  },

  openCard: (id) => set({ cardId: id }),
  setSelecting: (v) => set({ selecting: v, selected: v ? get().selected : [] }),
  toggleSelected: (id) =>
    set((s) => ({
      selected: s.selected.includes(id) ? s.selected.filter((x) => x !== id) : [...s.selected, id],
    })),
  clearSelection: () => set({ selecting: false, selected: [] }),
}));

/* ------------------------------ domain actions ----------------------------- */

const stamp = () => ({ createdAt: nowIso(), updatedAt: nowIso() });

export function newMessage(p: Partial<Message> & { body: string }): Message {
  const s = useApp.getState().settings;
  const baseTags = extractTags(p.body);
  const linkTags = s.smart && s.smartTags ? autoTagsForText(p.body) : [];
  return {
    id: uid(),
    kind: "text",
    color: s.defaultColor,
    pinned: false,
    tags: [...new Set([...baseTags, ...linkTags])],
    checklist: [],
    images: [],
    cardId: null,
    replyTo: null,
    archived: false,
    deletedAt: null,
    ...stamp(),
    ...p,
  };
}

export function ensureBoardByName(name: string, color: ColorKey = "blush"): { boardId: string; columnId: string } {
  const st = useApp.getState();
  const existing = st.data.boards.find((b) => !b.deletedAt && !b.archived && b.name.toLowerCase() === name.toLowerCase());
  if (existing) {
    const col = boardColumns(existing.id)[0];
    if (col) return { boardId: existing.id, columnId: col.id };
    const newCol: Column = { id: uid(), boardId: existing.id, name: "Saved", color, position: 1000, wipLimit: null, ...stamp() };
    st.add("columns", newCol);
    return { boardId: existing.id, columnId: newCol.id };
  }
  const board = createBoard(name, "todo", color);
  const col = boardColumns(board.id)[0];
  return { boardId: board.id, columnId: col?.id ?? "" };
}

export function newCard(p: Partial<Card>): Card {
  const s = useApp.getState().settings;
  return {
    id: uid(),
    boardId: null,
    columnId: null,
    title: "",
    body: "",
    color: s.defaultColor,
    tags: [],
    checklist: [],
    images: [],
    dueAt: null,
    doneAt: null,
    position: Date.now(),
    messageId: null,
    archived: false,
    deletedAt: null,
    ...stamp(),
    ...p,
  };
}

export function createBoard(name: string, template: string, color?: ColorKey): Board {
  const { add, data } = useApp.getState();
  const t = TEMPLATES[template] ?? TEMPLATES.todo;
  const board: Board = {
    id: uid(),
    name,
    color: color ?? t.color,
    template,
    archived: false,
    deletedAt: null,
    position: Math.max(0, ...data.boards.map((b) => b.position)) + 1,
    ...stamp(),
  };
  add("boards", board);
  t.columns.forEach(([n, c], i) => {
    const col: Column = {
      id: uid(),
      boardId: board.id,
      name: n,
      color: c,
      position: i + 1,
      wipLimit: null,
      ...stamp(),
    };
    add("columns", col);
  });
  return board;
}

export function boardColumns(boardId: string): Column[] {
  return useApp
    .getState()
    .data.columns.filter((c) => c.boardId === boardId)
    .sort((a, b) => a.position - b.position);
}

export function appendPosition(columnId: string | null): number {
  const cards = useApp.getState().data.cards.filter((c) => c.columnId === columnId && !c.deletedAt);
  return Math.max(0, ...cards.map((c) => c.position)) + 1;
}

export function moveCardTo(cardId: string, boardId: string | null, columnId: string | null, position?: number) {
  const { update, data } = useApp.getState();
  const col = data.columns.find((c) => c.id === columnId);
  const siblings = columnId ? boardColumns(col?.boardId ?? "") : [];
  const isDone = !!col && siblings.length > 1 && siblings[siblings.length - 1].id === col.id;
  const card = data.cards.find((c) => c.id === cardId);
  update("cards", cardId, {
    boardId,
    columnId,
    position: position ?? appendPosition(columnId),
    doneAt: isDone ? card?.doneAt ?? nowIso() : card?.doneAt && columnId ? null : card?.doneAt ?? null,
  });
}

export function messageToCard(m: Message, boardId: string | null, columnId: string | null): Card {
  const { add, update, data } = useApp.getState();
  const bodyLines = m.body.split("\n");
  const card = newCard({
    title: titleOf(m.body || m.checklist[0]?.text || "Photo"),
    body: bodyLines.length > 1 ? bodyLines.slice(1).join("\n") : "",
    color: m.color,
    tags: m.tags,
    checklist: m.checklist,
    images: m.images,
    messageId: m.id,
    boardId,
    columnId,
    position: appendPosition(columnId),
  });
  if (bodyLines.length === 1 && m.body.length > 48) card.body = m.body;
  const linked = data.reminders.find((r) => r.refType === "message" && r.refId === m.id && !r.done);
  if (linked) card.dueAt = linked.remindAt;
  add("cards", card);
  update("messages", m.id, { cardId: card.id });
  return card;
}

export function softDelete<K extends "messages" | "cards" | "boards" | "spaces">(k: K, id: string, label = "Deleted") {
  const { update, settings } = useApp.getState();
  update(k, id, { deletedAt: nowIso() } as Partial<EntityMap[K]>);
  const msg = say("deleted", settings.chatter) || label;
  toast(label === "Deleted" ? msg : label, {
    action: { label: "Undo", onClick: () => update(k, id, { deletedAt: null } as Partial<EntityMap[K]>) },
  });
}

export function archiveItem(k: "messages" | "cards", id: string) {
  const { update, settings } = useApp.getState();
  update(k, id, { archived: true } as Partial<EntityMap[typeof k]>);
  toast(say("archived", settings.chatter) || "Archived", {
    action: { label: "Undo", onClick: () => update(k, id, { archived: false } as Partial<EntityMap[typeof k]>) },
  });
}

export function duplicateCard(c: Card): Card {
  const copy = newCard({
    ...c,
    id: uid(),
    title: c.title + " (copy)",
    doneAt: null,
    messageId: null,
    checklist: c.checklist.map((x) => ({ ...x, id: uid() })),
    position: appendPosition(c.columnId),
  });
  useApp.getState().add("cards", copy);
  return copy;
}

export function reorderBetween(list: { id: string; position: number }[], index: number): number {
  return between(list[index - 1]?.position, list[index]?.position);
}

/** Seeds the "Welcome to Pip" board plus a few sample messages. */
export function seedWelcome() {
  const { add, setSetting } = useApp.getState();
  const board = createBoard("Welcome to Pip", "todo", "butter");
  const cols = boardColumns(board.id);
  const samples: [string, string, number][] = [
    ["Say hi to Pip", "Tap the little blob in the header. It follows your finger.", 0],
    ["Long-press a message", "Hold any chat bubble to convert it to a card, pin it, or set a reminder.", 0],
    ["Drag me to Doing", "Hold a card, then drop it in another column. Or use Move to… in the card.", 0],
    ["Delete this board whenever", "Board menu, then Delete. You can undo it for 30 days.", 1],
  ];
  samples.forEach(([title, body, col], i) =>
    add(
      "cards",
      newCard({
        title,
        body,
        boardId: board.id,
        columnId: cols[col].id,
        position: i + 1,
        color: (["butter", "blush", "mint", "sky"] as ColorKey[])[i],
      }),
    ),
  );
  add("messages", newMessage({ body: "Welcome! Everything you type here stays on this device. #pip", color: "butter" }));
  add("messages", newMessage({ body: "Try typing: call mum tomorrow at 5pm", color: "none" }));
  setSetting("defaultBoardId", board.id);
}
