import { neueDb } from '../src/import/importieren.ts';
import { alleEntscheiden } from '../src/dienst.ts';
import { alleAnfragen } from '../src/stand.ts';
import type { Db } from '../src/db/db.ts';

export function frisch(): Db { const db = neueDb(); alleEntscheiden(db); return db; }
export const anfrage = (db: Db, id: string) => alleAnfragen(db).find(a => a.id === id)!;
export const offene = (db: Db, id: string) => anfrage(db, id).aufgaben.filter(x => x.status === 'offen').map(x => x.schluessel);
export const entwurf = (db: Db, id: string, art: string) => anfrage(db, id).nachrichten.find(n => n.art === art);
