export const CURRENT_SCHEMA_VERSION = 4;

export type Migration = {
  version: number;
  name: string;
  sql: string[];
};

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: "initial_schema",
    sql: [
      `CREATE TABLE IF NOT EXISTS schema_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );`,
      `CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL DEFAULT 'text',
        body TEXT NOT NULL DEFAULT '',
        color TEXT NOT NULL DEFAULT 'none',
        pinned INTEGER NOT NULL DEFAULT 0,
        tags TEXT NOT NULL DEFAULT '[]',
        checklist TEXT NOT NULL DEFAULT '[]',
        images TEXT NOT NULL DEFAULT '[]',
        voice_duration_sec REAL,
        card_id TEXT,
        reply_to TEXT,
        archived INTEGER NOT NULL DEFAULT 0,
        deleted_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );`,
      `CREATE TABLE IF NOT EXISTS boards (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        color TEXT NOT NULL DEFAULT 'butter',
        template TEXT NOT NULL DEFAULT 'todo',
        position REAL NOT NULL DEFAULT 0,
        archived INTEGER NOT NULL DEFAULT 0,
        deleted_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );`,
      `CREATE TABLE IF NOT EXISTS columns (
        id TEXT PRIMARY KEY,
        board_id TEXT NOT NULL,
        name TEXT NOT NULL,
        color TEXT NOT NULL DEFAULT 'sky',
        position REAL NOT NULL DEFAULT 0,
        wip_limit INTEGER,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );`,
      `CREATE TABLE IF NOT EXISTS cards (
        id TEXT PRIMARY KEY,
        board_id TEXT,
        column_id TEXT,
        title TEXT NOT NULL DEFAULT '',
        body TEXT NOT NULL DEFAULT '',
        color TEXT NOT NULL DEFAULT 'none',
        tags TEXT NOT NULL DEFAULT '[]',
        checklist TEXT NOT NULL DEFAULT '[]',
        images TEXT NOT NULL DEFAULT '[]',
        due_at TEXT,
        done_at TEXT,
        position REAL NOT NULL DEFAULT 0,
        message_id TEXT,
        archived INTEGER NOT NULL DEFAULT 0,
        deleted_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );`,
      `CREATE TABLE IF NOT EXISTS spaces (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        template TEXT NOT NULL DEFAULT 'desk',
        position REAL NOT NULL DEFAULT 0,
        locked INTEGER NOT NULL DEFAULT 0,
        deleted_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );`,
      `CREATE TABLE IF NOT EXISTS space_items (
        id TEXT PRIMARY KEY,
        space_id TEXT NOT NULL,
        kind TEXT NOT NULL DEFAULT 'note',
        text TEXT NOT NULL DEFAULT '',
        color TEXT NOT NULL DEFAULT 'butter',
        x REAL NOT NULL DEFAULT 20,
        y REAL NOT NULL DEFAULT 20,
        rot REAL NOT NULL DEFAULT 0,
        scale REAL NOT NULL DEFAULT 1,
        z INTEGER NOT NULL DEFAULT 1,
        card_id TEXT,
        links_to TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );`,
      `CREATE TABLE IF NOT EXISTS reminders (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        remind_at TEXT NOT NULL,
        repeat TEXT NOT NULL DEFAULT 'none',
        done INTEGER NOT NULL DEFAULT 0,
        ref_type TEXT,
        ref_id TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );`,
      `CREATE TABLE IF NOT EXISTS tags (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        color TEXT NOT NULL DEFAULT 'butter',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );`,
      `CREATE TABLE IF NOT EXISTS plan_days (
        day TEXT PRIMARY KEY,
        priorities TEXT NOT NULL DEFAULT '[]',
        mood TEXT,
        gratitude TEXT NOT NULL DEFAULT '',
        wrapped INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );`,
      `CREATE TABLE IF NOT EXISTS focus_sessions (
        id TEXT PRIMARY KEY,
        minutes INTEGER NOT NULL,
        task_title TEXT NOT NULL DEFAULT '',
        completed INTEGER NOT NULL DEFAULT 1,
        started_at TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );`,
      `CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );`,
    ],
  },
  {
    version: 2,
    name: "indexes_and_ai_vectors",
    sql: [
      `CREATE TABLE IF NOT EXISTS ai_vectors (
        id TEXT PRIMARY KEY,
        model_version TEXT NOT NULL,
        text_hash TEXT NOT NULL,
        vector TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );`,
      `CREATE INDEX IF NOT EXISTS idx_messages_deleted ON messages(deleted_at);`,
      `CREATE INDEX IF NOT EXISTS idx_messages_updated ON messages(updated_at);`,
      `CREATE INDEX IF NOT EXISTS idx_cards_board_col ON cards(board_id, column_id);`,
      `CREATE INDEX IF NOT EXISTS idx_cards_deleted ON cards(deleted_at);`,
      `CREATE INDEX IF NOT EXISTS idx_columns_board ON columns(board_id);`,
      `CREATE INDEX IF NOT EXISTS idx_space_items_space ON space_items(space_id);`,
    ],
  },
  {
    version: 3,
    name: "fts5_search_tables",
    sql: [
      `CREATE VIRTUAL TABLE IF NOT EXISTS messages_fts USING fts5(id UNINDEXED, body, tags);`,
      `CREATE VIRTUAL TABLE IF NOT EXISTS cards_fts USING fts5(id UNINDEXED, title, body, tags);`,
      `CREATE TRIGGER IF NOT EXISTS messages_ai AFTER INSERT ON messages BEGIN
        INSERT INTO messages_fts(id, body, tags) VALUES (new.id, new.body, new.tags);
      END;`,
      `CREATE TRIGGER IF NOT EXISTS messages_ad AFTER DELETE ON messages BEGIN
        DELETE FROM messages_fts WHERE id = old.id;
      END;`,
      `CREATE TRIGGER IF NOT EXISTS messages_au AFTER UPDATE ON messages BEGIN
        DELETE FROM messages_fts WHERE id = old.id;
        INSERT INTO messages_fts(id, body, tags) VALUES (new.id, new.body, new.tags);
      END;`,
      `CREATE TRIGGER IF NOT EXISTS cards_ai AFTER INSERT ON cards BEGIN
        INSERT INTO cards_fts(id, title, body, tags) VALUES (new.id, new.title, new.body, new.tags);
      END;`,
      `CREATE TRIGGER IF NOT EXISTS cards_ad AFTER DELETE ON cards BEGIN
        DELETE FROM cards_fts WHERE id = old.id;
      END;`,
      `CREATE TRIGGER IF NOT EXISTS cards_au AFTER UPDATE ON cards BEGIN
        DELETE FROM cards_fts WHERE id = old.id;
        INSERT INTO cards_fts(id, title, body, tags) VALUES (new.id, new.title, new.body, new.tags);
      END;`,
    ],
  },
  {
    version: 4,
    name: "file_attachments",
    sql: [
      `ALTER TABLE messages ADD COLUMN files TEXT NOT NULL DEFAULT '[]';`,
      `ALTER TABLE cards ADD COLUMN files TEXT NOT NULL DEFAULT '[]';`,
    ],
  },
];
