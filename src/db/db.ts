import { DatabaseSync } from 'node:sqlite';
import type { SQLInputValue } from 'node:sqlite';
import { readFileSync } from 'node:fs';

/** Dünne Hülle um node:sqlite: typisierte Abfragen, Einfügen per Objekt, Transaktionen. */
export class Db {
  readonly roh: DatabaseSync;

  constructor(pfad = ':memory:') {
    this.roh = new DatabaseSync(pfad);
    this.roh.exec('PRAGMA foreign_keys = ON');
  }

  schemaAnlegen() {
    this.roh.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
  }

  alle<T>(sql: string, ...werte: SQLInputValue[]): T[] {
    return this.roh.prepare(sql).all(...werte) as T[];
  }

  eine<T>(sql: string, ...werte: SQLInputValue[]): T | undefined {
    return this.roh.prepare(sql).get(...werte) as T | undefined;
  }

  los(sql: string, ...werte: SQLInputValue[]) {
    return this.roh.prepare(sql).run(...werte);
  }

  /** Tabellen- und Spaltennamen kommen nur aus dem Code, nie aus Eingaben. */
  neu(tabelle: string, zeile: Record<string, SQLInputValue>): number {
    const spalten = Object.keys(zeile);
    const r = this.los(
      `INSERT INTO ${tabelle} (${spalten.join(', ')}) VALUES (${spalten.map(() => '?').join(', ')})`,
      ...Object.values(zeile),
    );
    return Number(r.lastInsertRowid);
  }

  transaktion<T>(arbeit: () => T): T {
    this.roh.exec('BEGIN');
    try {
      const ergebnis = arbeit();
      this.roh.exec('COMMIT');
      return ergebnis;
    } catch (fehler) {
      this.roh.exec('ROLLBACK');
      throw fehler;
    }
  }
}
