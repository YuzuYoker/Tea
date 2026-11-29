import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { seed } from './seed.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));

export function openDb(dbPath) {
  if (dbPath !== ':memory:') {
    const dir = path.dirname(path.resolve(dbPath));
    fs.mkdirSync(dir, { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA foreign_keys = ON');
  db.exec('PRAGMA busy_timeout = 5000');
  db.exec('PRAGMA synchronous = NORMAL');
  db.exec(fs.readFileSync(path.join(HERE, 'schema.sql'), 'utf8'));
  seed(db);
  return db;
}

export function closeDb(db) {
  try {
    db.close();
  } catch {
    // ignore double-close
  }
}
