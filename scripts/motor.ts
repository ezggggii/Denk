import './uyari-sustur.ts';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { SqliteDepo } from '../src/depo/sqlite.ts';
import { denemeVerisiKur } from '../src/genel/deneme.ts';
import { motorBaslat } from '../src/arayuz/motor.ts';
import { AnthropicIstemcisi } from '../src/asistan/anthropic.ts';

/**
 * Arayüz motorunu başlatır.
 *   node scripts/motor.ts --veri <dosya.db>      Tauri bunu yan süreç olarak açar; ilk satırda {"port","belirtec"} yazar.
 *   node scripts/motor.ts --deneme --arayuz      Geliştirme: Lezzet Durağı Kafe deneme verisiyle tarayıcıda açılır.
 * Yapay zekâ yalnız ANTHROPIC_API_KEY (ya da `ant auth login`) varsa ve işletme sahibi yurt dışı onayını verdiyse kullanılır.
 */
const arg = process.argv.slice(2);
const deger = (ad: string) => { const i = arg.indexOf(ad); return i >= 0 ? arg[i + 1] : undefined; };
const deneme = arg.includes('--deneme');
const depo = new SqliteDepo(deneme ? ':memory:' : (deger('--veri') ?? 'nizam.db'));
if (deneme) denemeVerisiKur(depo);
const kok = join(dirname(fileURLToPath(import.meta.url)), '..');
const yapayZeka = process.env.ANTHROPIC_API_KEY ? new AnthropicIstemcisi() : undefined;
// Üst düzey await yok: tek dosyalık pakette (CommonJS) de çalışsın.
async function calistir() {
  const m = await motorBaslat(depo, {
    port: Number(deger('--port') ?? 0),
    // Deneme verisinde girişsiz çalışılır; gerçek veride kullanıcı girişi zorunludur (ilk açılışta işletme sahibi hesabı kurulur).
    ...(deneme ? { kullanici: { id: 'sahip', ad: 'İşletme sahibi', rol: 'sahip' as const }, bugun: () => '2026-11-30' } : {}),
    ...(arg.includes('--arayuz') ? { arayuzKlasoru: join(kok, 'masaustu', 'arayuz') } : {}),
    ...(yapayZeka ? { yapayZeka } : {}),
  });
  process.stdout.write(JSON.stringify({ port: m.port, belirtec: m.belirtec }) + '\n');
  if (arg.includes('--arayuz')) console.error(`Nizam arayüzü: http://127.0.0.1:${m.port}/`);
  const kapat = () => { m.sunucu.close(); depo.kapat(); process.exit(0); };
  process.on('SIGINT', kapat); process.on('SIGTERM', kapat);
  // Tauri penceresi kapanınca stdin kapanır; motor da kapanır (yetim süreç kalmaz).
  if (!arg.includes('--arayuz')) { process.stdin.resume(); process.stdin.on('end', kapat); }
}
calistir().catch(e => { console.error(`Motor başlatılamadı: ${(e as Error).message}`); process.exit(1); });
