import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

/**
 * Şifreli SQLite'ın yerel eklentisi (better-sqlite3-multiple-ciphers). Geliştirmede paket kendi eklentisini bulur.
 * Tek dosyalık pakette (Node SEA) gömülü kod yalnız Node'un kendi modüllerini yükleyebildiği için eklenti dosyası programın
 * yanına konur (nizam-sqlite.node) ya da NIZAM_SQLITE_EKLENTI ile yolu verilir ve process.dlopen ile açılır.
 */
let yuklu: object | undefined | null = null;
export function sqliteEklentisi(): object | undefined {
  if (yuklu !== null) return yuklu;
  let sea = false;
  try { sea = (process.getBuiltinModule('node:sea') as { isSea(): boolean }).isSea(); } catch { /* eski Node */ }
  const yol = process.env.NIZAM_SQLITE_EKLENTI ?? (sea ? join(dirname(process.execPath), 'nizam-sqlite.node') : undefined);
  if (!yol) return (yuklu = undefined);
  if (!existsSync(yol)) throw new Error(`Veritabanı eklentisi bulunamadı: ${yol}`);
  const m = { exports: {} as object };
  process.dlopen(m, yol);
  return (yuklu = m.exports);
}
