import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { SqliteDepo } from '../src/depo/sqlite.ts';
import { denemeVerisiKur } from '../src/genel/deneme.ts';
import { motorBaslat } from '../src/arayuz/motor.ts';
import { AnthropicIstemcisi } from '../src/asistan/anthropic.ts';
import { GuvenliVeritabani, type AnahtarKasasi } from '../src/guvenlik/veritabani.ts';

/**
 * Arayüz motorunu başlatır.
 *   node scripts/motor.ts --veri <dosya.db>      Tauri bunu yan süreç olarak açar.
 *   node scripts/motor.ts --deneme --arayuz      Geliştirme: Lezzet Durağı Kafe deneme verisiyle (bellekte) tarayıcıda açılır.
 *
 * Kabukla konuşma (her satır bir JSON; girdi ve çıktı akışı yalnız bu iki süreç arasında, başkası göremez):
 *   kabuk → motor  ilk satır: {"anahtar": "<hex>" | null}   bilgisayarın kasasındaki veritabanı anahtarı
 *   motor → kabuk  {"anahtarKaydet": "<hex>"}                 yeni anahtar: kasaya yaz
 *   kabuk → motor  {"anahtarKaydedildi": true | false}        kasaya yazılabildi mi
 *   motor → kabuk  {"port": n, "belirtec": "..."}             motor hazır
 *   Girdi akışı kapanınca motor veritabanını kapatıp çıkar.
 * --gelistirme-kasasi: kabuk olmadan denemek için anahtarı <veri>.gelistirme-anahtari dosyasında tutar. GÜVENSİZ; yalnız geliştirme.
 *
 * Yapay zekâ yalnız ANTHROPIC_API_KEY (ya da `ant auth login`) varsa ve işletme sahibi yurt dışı onayını verdiyse kullanılır.
 */
const arg = process.argv.slice(2);
const deger = (ad: string) => { const i = arg.indexOf(ad); return i >= 0 ? arg[i + 1] : undefined; };
const deneme = arg.includes('--deneme');
const kok = join(dirname(fileURLToPath(import.meta.url)), '..');
const yapayZeka = process.env.ANTHROPIC_API_KEY ? new AnthropicIstemcisi() : undefined;
const yaz = (v: object) => process.stdout.write(JSON.stringify(v) + '\n');

// Girdi satırlarını sırayla bekleyen basit kuyruk
const satirlar: string[] = [], bekleyenler: ((s: string | undefined) => void)[] = [];
let girdiBitti = false;
const girdi = createInterface({ input: process.stdin });
girdi.on('line', s => { const b = bekleyenler.shift(); if (b) b(s); else satirlar.push(s); });
girdi.on('close', () => { girdiBitti = true; for (const b of bekleyenler.splice(0)) b(undefined); });
const satirBekle = (ms: number) => new Promise<string | undefined>(ok => {
  if (satirlar.length) return ok(satirlar.shift());
  if (girdiBitti) return ok(undefined);
  const t = setTimeout(() => { bekleyenler.splice(bekleyenler.indexOf(f), 1); ok(undefined); }, ms);
  const f = (s: string | undefined) => { clearTimeout(t); ok(s); };
  bekleyenler.push(f);
});

async function veritabani(yol: string): Promise<GuvenliVeritabani> {
  if (arg.includes('--gelistirme-kasasi')) {
    const dosya = `${yol}.gelistirme-anahtari`;
    console.error('UYARI: geliştirme kasası; anahtar düz dosyada. Gerçek veride kullanmayın.');
    const kasa: AnahtarKasasi = { async kaydet(a) { writeFileSync(dosya, a.toString('hex'), { mode: 0o600 }); return true; } };
    return GuvenliVeritabani.ac(yol, existsSync(dosya) ? Buffer.from(readFileSync(dosya, 'utf8').trim(), 'hex') : undefined, kasa);
  }
  const ilk = await satirBekle(30_000);
  if (ilk === undefined) throw new Error('Kabuktan anahtar bilgisi gelmedi');
  const { anahtar } = JSON.parse(ilk) as { anahtar?: string | null };
  const kasa: AnahtarKasasi = {
    async kaydet(a) {
      yaz({ anahtarKaydet: a.toString('hex') });
      const c = await satirBekle(15_000);
      try { return c !== undefined && (JSON.parse(c) as { anahtarKaydedildi?: boolean }).anahtarKaydedildi === true; } catch { return false; }
    },
  };
  return GuvenliVeritabani.ac(yol, anahtar && /^[0-9a-f]{64}$/.test(anahtar) ? Buffer.from(anahtar, 'hex') : undefined, kasa);
}

// Üst düzey await yok: tek dosyalık pakette (CommonJS) de çalışsın.
async function calistir() {
  let kaynak: SqliteDepo | GuvenliVeritabani;
  if (deneme) { const d = new SqliteDepo(':memory:'); denemeVerisiKur(d); kaynak = d; }
  else kaynak = await veritabani(deger('--veri') ?? 'nizam.db');
  const m = await motorBaslat(kaynak, {
    port: Number(deger('--port') ?? 0),
    // Deneme verisinde girişsiz çalışılır; gerçek veride kullanıcı girişi zorunludur (ilk açılışta işletme sahibi hesabı kurulur).
    ...(deneme ? { kullanici: { id: 'sahip', ad: 'İşletme sahibi', rol: 'sahip' as const }, bugun: () => '2026-11-30' } : {}),
    ...(arg.includes('--arayuz') ? { arayuzKlasoru: join(kok, 'masaustu', 'arayuz') } : {}),
    ...(yapayZeka ? { yapayZeka } : {}),
  });
  yaz({ port: m.port, belirtec: m.belirtec });
  if (arg.includes('--arayuz')) console.error(`Nizam arayüzü: http://127.0.0.1:${m.port}/`);
  const kapat = () => { m.sunucu.close(); kaynak.kapat(); process.exit(0); };
  process.on('SIGINT', kapat); process.on('SIGTERM', kapat);
  // Tauri penceresi kapanınca girdi akışı kapanır; motor da kapanır (yetim süreç kalmaz).
  if (!arg.includes('--arayuz')) { if (girdiBitti) kapat(); else girdi.on('close', kapat); }
  else girdi.close();
}
calistir().catch(e => { console.error(`Motor başlatılamadı: ${(e as Error).message}`); process.exit(1); });
