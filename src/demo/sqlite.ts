// Ersatz für node:sqlite im Browser, auf Basis von sql.js. Nur die Teile, die db.ts benutzt.
import initSqlJs from 'sql.js';
import type { BindParams, Database, SqlValue } from 'sql.js';

const SQL = await initSqlJs({ locateFile: datei => new URL(datei, document.baseURI).href });

let inhalt: Uint8Array | undefined;
/** Die nächste geöffnete Datenbank beginnt mit diesem gespeicherten Stand. */
export const naechsteAus = (daten: Uint8Array) => { inhalt = daten; };

export class DatabaseSync {
  readonly db: Database;
  constructor(_pfad: string) { this.db = new SQL.Database(inhalt); inhalt = undefined; }
  exec(sql: string) { this.db.exec(sql); }
  close() { this.db.close(); }
  prepare(sql: string) {
    const zeilen = (werte: SqlValue[]) => {
      const a = this.db.prepare(sql, werte as BindParams), aus: Record<string, SqlValue>[] = [];
      try { while (a.step()) aus.push(a.getAsObject()); } finally { a.free(); }
      return aus;
    };
    return {
      all: (...werte: SqlValue[]) => zeilen(werte),
      get: (...werte: SqlValue[]) => zeilen(werte)[0],
      run: (...werte: SqlValue[]) => {
        zeilen(werte);
        return { changes: this.db.getRowsModified(), lastInsertRowid: this.db.exec('SELECT last_insert_rowid()')[0]!.values[0]![0] };
      },
    };
  }
}

/** sql.js schließt die Verbindung beim Export kurz, dabei gehen PRAGMAs verloren. */
export function exportiere(roh: unknown): Uint8Array {
  const { db } = roh as DatabaseSync;
  const daten = db.export();
  db.exec('PRAGMA foreign_keys = ON');
  return daten;
}
