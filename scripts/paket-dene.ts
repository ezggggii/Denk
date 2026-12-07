// Paketlenmiş motoru Node'suz ortamda dener:  node scripts/paket-dene.ts <motor dosyası>
//  1. İlk açılış: anahtar yok → motor yeni anahtar üretip kasaya yazdırır, şifreli veritabanı oluşturur, cevap verir.
//  2. Kasadaki anahtarla yeniden açılır.  3. Anahtarsız açılınca kilitli gelir (veri okunmaz).
// Her açılışta girdi kapanınca motor 0 koduyla çıkmalı.
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const dosya = process.argv[2];
if (!dosya) throw new Error('Motor dosyası verilmedi');
const veri = join(mkdtempSync(join(tmpdir(), 'nizam-')), 'deneme.db');

async function ac(anahtar: string | null): Promise<{ kasaya?: string; oturum: Record<string, unknown> }> {
  const p = spawn(dosya!, ['--veri', veri], { env: { PATH: '', ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}) }, stdio: ['pipe', 'pipe', 'inherit'] });
  p.stdin!.write(JSON.stringify({ anahtar }) + '\n');
  let kasaya: string | undefined;
  const hazir = await new Promise<{ port: number; belirtec: string }>((ok, red) => {
    createInterface({ input: p.stdout! }).on('line', s => {
      const v = JSON.parse(s) as { anahtarKaydet?: string; port?: number; belirtec?: string };
      if (v.anahtarKaydet) { kasaya = v.anahtarKaydet; p.stdin!.write(JSON.stringify({ anahtarKaydedildi: true }) + '\n'); }
      if (v.port) ok(v as { port: number; belirtec: string });
    });
    p.once('exit', k => red(new Error(`Motor açılmadan çıktı (${k})`)));
    setTimeout(() => red(new Error('Motor 30 saniyede açılmadı')), 30_000);
  });
  const r = await fetch(`http://127.0.0.1:${hazir.port}/api/oturum`, { headers: { 'x-nizam-belirtec': hazir.belirtec } });
  const oturum = await r.json() as Record<string, unknown>;
  if (!r.ok) throw new Error(`Beklenmeyen cevap: ${r.status} ${JSON.stringify(oturum)}`);
  p.stdin!.end();
  const kod = await new Promise<number | null>(ok => p.once('exit', ok));
  if (kod !== 0) throw new Error(`Motor ${kod} koduyla çıktı`);
  return { ...(kasaya ? { kasaya } : {}), oturum };
}

const bir = await ac(null);
if (!bir.kasaya || bir.oturum.kurulumGerekli !== true) throw new Error(`İlk açılış beklenmedik: ${JSON.stringify(bir)}`);
if (readFileSync(veri).subarray(0, 15).toString() === 'SQLite format 3') throw new Error('Veritabanı şifresiz oluşmuş');
const iki = await ac(bir.kasaya);
if (iki.kasaya || iki.oturum.kurulumGerekli !== true || iki.oturum.kilitli) throw new Error(`Kasa anahtarıyla açılış beklenmedik: ${JSON.stringify(iki)}`);
const uc = await ac(null);
if (uc.oturum.kilitli !== true) throw new Error(`Anahtarsız açılış kilitli değil: ${JSON.stringify(uc)}`);
console.log('Paket denemesi geçti: Node kurulu olmadan açıldı, şifreli veritabanı oluşturdu, kasa anahtarıyla yeniden açtı, anahtarsız kilitli kaldı.');
