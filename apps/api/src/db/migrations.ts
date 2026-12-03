/**
 * Database migrations, in order. Never edit a migration already applied in
 * production: append a new one at the end.
 */
export const migrations: { id: number; name: string; sql: string }[] = [
  {
    id: 1,
    name: 'init',
    sql: `
      CREATE TABLE letters (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        nick        TEXT    NOT NULL,
        song        TEXT    NOT NULL,
        message     TEXT    NOT NULL DEFAULT '',
        status      TEXT    NOT NULL DEFAULT 'new'
                    CHECK (status IN ('new','read','played','rejected')),
        ip_hash     TEXT    NOT NULL,
        created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      );
      CREATE INDEX idx_letters_created ON letters (created_at);
      CREATE INDEX idx_letters_status  ON letters (status, created_at);
      CREATE INDEX idx_letters_nick    ON letters (nick COLLATE NOCASE, created_at);

      CREATE TABLE schedule_slots (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        weekday    INTEGER NOT NULL CHECK (weekday BETWEEN 0 AND 6),
        start_time TEXT    NOT NULL,
        end_time   TEXT    NOT NULL,
        show       TEXT    NOT NULL,
        presenter  TEXT    NOT NULL
      );
      CREATE INDEX idx_schedule_day ON schedule_slots (weekday, start_time);

      CREATE TABLE team_members (
        id       INTEGER PRIMARY KEY AUTOINCREMENT,
        nick     TEXT    NOT NULL,
        role     TEXT    NOT NULL,
        position INTEGER NOT NULL DEFAULT 0
      );
    `,
  },
  {
    id: 2,
    name: 'schedule_from_azuracast',
    // The schedule now comes from AzuraCast; the local table is dropped.
    sql: 'DROP TABLE IF EXISTS schedule_slots;',
  },
  {
    id: 3,
    name: 'letters_ip_cooldown',
    // Cooldown between letters looks up the latest letter per connection (IP HMAC).
    sql: 'CREATE INDEX IF NOT EXISTS idx_letters_ip ON letters (ip_hash, created_at);',
  },
  {
    id: 4,
    name: 'backoffice_staff_sessions',
    // Team accounts (Discord login) and server-side sessions (only a hash of the token is kept).
    sql: `
      CREATE TABLE staff (
        id             INTEGER PRIMARY KEY AUTOINCREMENT,
        discord_id     TEXT    NOT NULL UNIQUE,
        name           TEXT    NOT NULL,
        avatar_hash    TEXT,
        role           TEXT    CHECK (role IN ('admin','locutor')),
        status         TEXT    NOT NULL DEFAULT 'pending'
                       CHECK (status IN ('pending','active','disabled')),
        created_at     TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
        last_login_at  TEXT,
        CHECK (status != 'active' OR role IS NOT NULL)
      );
      CREATE INDEX idx_staff_status ON staff (status, created_at);

      CREATE TABLE sessions (
        token_hash  TEXT    PRIMARY KEY,
        staff_id    INTEGER NOT NULL REFERENCES staff (id) ON DELETE CASCADE,
        created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
        expires_at  TEXT    NOT NULL
      );
      CREATE INDEX idx_sessions_staff   ON sessions (staff_id);
      CREATE INDEX idx_sessions_expires ON sessions (expires_at);
    `,
  },
  {
    id: 5,
    name: 'backoffice_invites',
    // Access is by single-use invite links only; access requests are gone.
    sql: `
      DELETE FROM staff WHERE status = 'pending';
      CREATE TABLE invites (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        token_hash  TEXT    NOT NULL UNIQUE,
        role        TEXT    NOT NULL CHECK (role IN ('admin','locutor')),
        created_by  INTEGER REFERENCES staff (id) ON DELETE SET NULL,
        created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
        expires_at  TEXT    NOT NULL,
        used_at     TEXT,
        used_by     INTEGER REFERENCES staff (id) ON DELETE SET NULL,
        revoked_at  TEXT
      );
      CREATE INDEX idx_invites_open ON invites (used_at, revoked_at, expires_at);
    `,
  },
  {
    id: 6,
    name: 'staff_habbo_nick',
    // Each team member links their Habbo nick; one nick per account (case-insensitive).
    sql: `
      ALTER TABLE staff ADD COLUMN habbo_nick TEXT;
      CREATE UNIQUE INDEX idx_staff_habbo ON staff (habbo_nick COLLATE NOCASE)
        WHERE habbo_nick IS NOT NULL;
    `,
  },
  {
    id: 7,
    name: 'events',
    // Upcoming events move from apps/web/src/content/events.ts to the database (backoffice).
    sql: `
      CREATE TABLE events (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        date        TEXT    NOT NULL,
        time        TEXT,
        title       TEXT    NOT NULL,
        details     TEXT,
        created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
        updated_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      );
      CREATE INDEX idx_events_date ON events (date, time);
      INSERT INTO events (date, time, title, details) VALUES
        ('2026-12-11', '20:00', 'Premiação dos rankings',
         'Entrega dos prêmios dos rankings da Carpintaria.');
    `,
  },
  {
    id: 8,
    name: 'supporters_and_applications',
    // Top supporters (Habbo coins; amounts never public) and "Venha trabalhar conosco".
    sql: `
      CREATE TABLE supporters (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        nick        TEXT    NOT NULL,
        coins       INTEGER NOT NULL CHECK (coins >= 0),
        created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
        updated_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      );
      CREATE UNIQUE INDEX idx_supporters_nick ON supporters (nick COLLATE NOCASE);
      CREATE INDEX idx_supporters_coins ON supporters (coins DESC);

      CREATE TABLE applications (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        nick        TEXT    NOT NULL,
        message     TEXT    NOT NULL,
        status      TEXT    NOT NULL DEFAULT 'new' CHECK (status IN ('new','read','archived')),
        ip_hash     TEXT    NOT NULL,
        created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      );
      CREATE INDEX idx_applications_status ON applications (status, created_at);
      CREATE INDEX idx_applications_nick ON applications (nick COLLATE NOCASE, created_at);
      CREATE INDEX idx_applications_ip ON applications (ip_hash, created_at);
    `,
  },
  {
    id: 9,
    name: 'team_member_show',
    // Program name of each presenter, shown in "no ar agora" while they are live.
    sql: `ALTER TABLE team_members ADD COLUMN show TEXT;`,
  },
];
