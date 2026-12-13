// Paketlenmiş motoru Node'suz ortamda dener:  node scripts/paket-dene.ts <motor dosyası>
//  1. İlk açılış: anahtar yok → motor yeni anahtar üretip kasaya yazdırır, şifreli veritabanı oluşturur, cevap verir.
//  2. Kasadaki anahtarla yeniden açılır.  3. Anahtarsız açılınca kilitli gelir (veri okunmaz).
// İkinci açılışta ayrıca sahip hesabı kurulur ve bir fiş fotoğrafı yüklenir: OCR modülleri (denk-okuyucu) Node'suz çalışmalı.
// Her açılışta girdi kapanınca motor 0 koduyla çıkmalı.
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const dosya = process.argv[2];
if (!dosya) throw new Error('Motor dosyası verilmedi');
const veri = join(mkdtempSync(join(tmpdir(), 'denk-')), 'deneme.db');

async function ac(anahtar: string | null, is?: (api: (yol: string, govde: unknown, oturum?: string) => Promise<Record<string, any>>) => Promise<void>): Promise<{ kasaya?: string; oturum: Record<string, unknown> }> {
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
  const r = await fetch(`http://127.0.0.1:${hazir.port}/api/oturum`, { headers: { 'x-denk-belirtec': hazir.belirtec } });
  const oturum = await r.json() as Record<string, unknown>;
  if (!r.ok) throw new Error(`Beklenmeyen cevap: ${r.status} ${JSON.stringify(oturum)}`);
  if (is) await is(async (yol, govde, oturumNo) => {
    const c = await fetch(`http://127.0.0.1:${hazir.port}/api${yol}`, { method: 'POST', body: JSON.stringify(govde), headers: {
      'x-denk-belirtec': hazir.belirtec, 'content-type': 'application/json', 'x-denk-istek': `paket${Date.now()}${Math.random().toString(36).slice(2)}`, ...(oturumNo ? { 'x-denk-oturum': oturumNo } : {}) } });
    const v = await c.json() as Record<string, any>;
    if (!c.ok) throw new Error(`${yol}: ${c.status} ${JSON.stringify(v)}`);
    return v;
  });
  p.stdin!.end();
  const kod = await new Promise<number | null>(ok => p.once('exit', ok));
  if (kod !== 0) throw new Error(`Motor ${kod} koduyla çıktı`);
  return { ...(kasaya ? { kasaya } : {}), oturum };
}

const bir = await ac(null);
if (!bir.kasaya || bir.oturum.kurulumGerekli !== true) throw new Error(`İlk açılış beklenmedik: ${JSON.stringify(bir)}`);
if (readFileSync(veri).subarray(0, 15).toString() === 'SQLite format 3') throw new Error('Veritabanı şifresiz oluşmuş');
let okuma = '';
const iki = await ac(bir.kasaya, async api => {
  const k = await api('/kurulum', { ad: 'Sahip', parola: 'Kurulum-sinamasi-42!' });
  const fis = readFileSync(join(import.meta.dirname, '..', 'test', 'veri', 'okuyucu', 'fis.jpg')).toString('base64');
  const v = await api('/belge/yukle', { dosyaAdi: 'fis.jpg', veri: fis }, k.oturum as string);
  if (v.kaynak !== 'ocr' || v.belge?.okunan?.toplam !== '16990') throw new Error(`Paketteki OCR beklenmedik okudu: ${JSON.stringify(v)}`);
  const p = await api('/belge/yukle', { dosyaAdi: 'fatura.pdf', veri: readFileSync(join(import.meta.dirname, '..', 'test', 'veri', 'okuyucu', 'fatura-metin.pdf')).toString('base64') }, k.oturum as string);
  if (p.kaynak !== 'pdf-metin' || p.belge?.okunan?.toplam !== '235000') throw new Error(`Paketteki PDF okuma beklenmedik: ${JSON.stringify(p)}`);
  okuma = ', fiş fotoğrafını ve PDF faturayı yerelde okudu';
});
if (iki.kasaya || iki.oturum.kilitli) throw new Error(`Kasa anahtarıyla açılış beklenmedik: ${JSON.stringify(iki)}`);
const uc = await ac(null);
if (uc.oturum.kilitli !== true) throw new Error(`Anahtarsız açılış kilitli değil: ${JSON.stringify(uc)}`);
console.log(`Paket denemesi geçti: Node kurulu olmadan açıldı, şifreli veritabanı oluşturdu, kasa anahtarıyla yeniden açtı${okuma}, anahtarsız kilitli kaldı.`);
