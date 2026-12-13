/**
 * Sürüm iş akışı (.github/workflows/yayin.yml) için: işletim sistemlerinden gelen kurulum paketlerini tek klasöre
 * çakışmayan adlarla toplar ve programın güncelleme denetiminin okuduğu latest.json'u üretir.
 *
 * Kullanım: node scripts/guncelleme-bildirimi.ts <paketler> <sürüm> <indirme-adresi-kökü> <çıktı-klasörü>
 *   <paketler>/denk-<runner>/... : actions/download-artifact çıktısı (her runner ayrı klasör)
 * latest.json yalnız imzası (.sig) olan paketlerle doldurulur; imza anahtarı yoksa platform listesi boş kalır ve
 * program güncelleme bulamaz (yanlışlıkla imzasız güncelleme dağıtılamaz).
 */
import { readdirSync, readFileSync, statSync, copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export interface Paket { kaynak: string; ad: string; platform?: string; imza?: string }

/** Runner klasör adından Tauri platform kimliğinin işlemci kısmı. */
function islemci(runner: string): { os: 'windows' | 'darwin' | 'linux'; arch: 'x86_64' | 'aarch64' } | undefined {
  if (/windows/.test(runner)) return { os: 'windows', arch: 'x86_64' };
  if (/macos-.*intel|macos-13/.test(runner)) return { os: 'darwin', arch: 'x86_64' };
  if (/macos/.test(runner)) return { os: 'darwin', arch: 'aarch64' };
  if (/ubuntu|linux/.test(runner)) return { os: 'linux', arch: 'x86_64' };
  return undefined;
}

const dosyalar = (k: string): string[] => readdirSync(k).flatMap(a => { const y = join(k, a); return statSync(y).isDirectory() ? dosyalar(y) : [y]; });

/** Paketleri bulur; macOS'ta işlemciye göre ad verir (iki Denk.app.tar.gz çakışmasın). */
export function paketleriTopla(kok: string): Paket[] {
  const out: Paket[] = [];
  for (const runner of readdirSync(kok)) {
    const ic = islemci(runner); if (!ic) continue;
    const hepsi = dosyalar(join(kok, runner));
    for (const f of hepsi) {
      if (f.endsWith('.sig')) continue;
      let ad = basename(f);
      if (ic.os === 'darwin' && ad.endsWith('.app.tar.gz')) ad = ad.replace(/\.app\.tar\.gz$/, `_${ic.arch}.app.tar.gz`);
      const imzaYolu = hepsi.find(x => x === `${f}.sig`);
      // Güncelleme paketi: Windows'ta NSIS kurulum programı, macOS'ta .app.tar.gz, Linux'ta AppImage.
      const guncelleme = (ic.os === 'windows' && /-setup\.exe$/.test(ad)) || (ic.os === 'darwin' && ad.endsWith('.app.tar.gz')) || (ic.os === 'linux' && ad.endsWith('.AppImage'));
      out.push({ kaynak: f, ad, ...(guncelleme ? { platform: `${ic.os}-${ic.arch}` } : {}), ...(imzaYolu ? { imza: readFileSync(imzaYolu, 'utf8').trim() } : {}) });
    }
  }
  const adlar = out.map(p => p.ad);
  const cift = adlar.find((a, i) => adlar.indexOf(a) !== i);
  if (cift) throw new Error(`Aynı adlı iki paket: ${cift}`);
  return out;
}

export function bildirim(paketler: readonly Paket[], surum: string, kokAdres: string, zaman = new Date()) {
  if (!/^\d+\.\d+\.\d+(-[\w.]+)?$/.test(surum)) throw new Error(`Sürüm biçimi geçersiz: ${surum}`);
  const platforms: Record<string, { signature: string; url: string }> = {};
  for (const p of paketler) if (p.platform && p.imza) platforms[p.platform] = { signature: p.imza, url: `${kokAdres.replace(/\/$/, '')}/${encodeURIComponent(p.ad)}` };
  return { version: surum, notes: `Denk ${surum}`, pub_date: zaman.toISOString(), platforms };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [kok, surum, adres, cikti] = process.argv.slice(2);
  if (!kok || !surum || !adres || !cikti) { console.error('Kullanım: node scripts/guncelleme-bildirimi.ts <paketler> <sürüm> <adres> <çıktı>'); process.exit(2); }
  const p = paketleriTopla(kok);
  mkdirSync(cikti, { recursive: true });
  for (const x of p) copyFileSync(x.kaynak, join(cikti, x.ad));
  const b = bildirim(p, surum, adres);
  writeFileSync(join(cikti, 'latest.json'), JSON.stringify(b, null, 2) + '\n');
  console.log(`${p.length} paket, güncelleme platformları: ${Object.keys(b.platforms).join(', ') || 'yok (imza anahtarı tanımlı değil)'}`);
}
