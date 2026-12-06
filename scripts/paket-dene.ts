// Paketlenmiş motoru Node'suz ortamda dener: açılır, ilk satırda port ve belirteç yazar, /api/oturum cevap verir,
// girdisi kapanınca veritabanını kapatıp 0 koduyla çıkar.  node scripts/paket-dene.ts <motor dosyası>
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const dosya = process.argv[2];
if (!dosya) throw new Error('Motor dosyası verilmedi');
const veri = join(mkdtempSync(join(tmpdir(), 'nizam-')), 'deneme.db');
const p = spawn(dosya, ['--veri', veri], { env: { PATH: '', ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}) }, stdio: ['pipe', 'pipe', 'inherit'] });
const satir = await new Promise<string>((ok, red) => { createInterface({ input: p.stdout! }).once('line', ok); p.once('exit', k => red(new Error(`Motor açılmadan çıktı (${k})`))); setTimeout(() => red(new Error('Motor 20 saniyede açılmadı')), 20_000); });
const { port, belirtec } = JSON.parse(satir) as { port: number; belirtec: string };
const r = await fetch(`http://127.0.0.1:${port}/api/oturum`, { headers: { 'x-nizam-belirtec': belirtec } });
const v = await r.json() as { kurulumGerekli?: boolean };
if (!r.ok || v.kurulumGerekli !== true) throw new Error(`Beklenmeyen cevap: ${r.status} ${JSON.stringify(v)}`);
p.stdin!.end();
const kod = await new Promise<number | null>(ok => p.once('exit', ok));
if (kod !== 0) throw new Error(`Motor ${kod} koduyla çıktı`);
console.log('Paket denemesi geçti: Node kurulu olmadan açıldı, cevap verdi, düzgün kapandı.');
