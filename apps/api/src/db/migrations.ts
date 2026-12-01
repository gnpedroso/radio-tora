/**
 * Migrações do banco, em ordem. Nunca edite uma migração já aplicada em produção:
 * crie uma nova no fim da lista.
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
    // A programação agora vem do AzuraCast; a tabela local deixa de existir.
    sql: 'DROP TABLE IF EXISTS schedule_slots;',
  },
];
