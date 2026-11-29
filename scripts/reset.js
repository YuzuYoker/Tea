#!/usr/bin/env node
/**
 * Rebuild the local demo database.
 * Usage: node scripts/reset.js   or   npm run reset
 * Stops must be done first: the server holds the SQLite file open.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb, closeDb } from '../server/db.js';
import {
  SEED_ADMIN_USERNAME,
  SEED_OPS_USERNAME,
  SEED_ADMIN_PASSWORD,
  SEED_OPS_PASSWORD,
} from '../server/seed-credentials.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dbPath = process.env.DB_PATH || path.join(ROOT, 'data', 'tea.db');

if (dbPath === ':memory:') {
  console.error('内存数据库无需重置。');
  process.exit(1);
}

for (const suffix of ['', '-wal', '-shm']) {
  const file = dbPath + suffix;
  if (fs.existsSync(file)) {
    fs.rmSync(file, { force: true });
    console.log(`已删除 ${path.relative(ROOT, file)}`);
  }
}

const db = openDb(dbPath);
closeDb(db);
console.log('');
console.log('演示数据库已重建：');
console.log(`  ${dbPath}`);
console.log(`  超级管理员 ${SEED_ADMIN_USERNAME} / ${SEED_ADMIN_PASSWORD}`);
console.log(`  运营专员   ${SEED_OPS_USERNAME} / ${SEED_OPS_PASSWORD}`);
console.log('  6 个分类、19 个商品、演示订单 / 企业 / 询价 / 售后已写入');