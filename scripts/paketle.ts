// Motoru Node kurulu olmayan bilgisayarda çalışacak tek dosyaya çevirir (Node "single executable application").
//   node scripts/paketle.ts            → masaustu/src-tauri/binaries/denk-motor-<hedef üçlüsü>[.exe]
// Adımlar: esbuild ile TypeScript tek CommonJS dosyaya paketlenir, Node SEA blob'u üretilir, çalışan node ikilisinin
// kopyasına postject ile gömülür. Tauri bu dosyayı "externalBin" olarak uygulamanın yanına koyar. Her işletim sistemi
// için o sistemde derlenir (çapraz derleme yok); CI üç sistemde de yapar.
import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, mkdirSync, readFileSync, rmSync, writeFileSync, chmodSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { build } from 'esbuild';

const kok = join(import.meta.dirname, '..');
const gecici = join(kok, 'dist', 'sea');
rmSync(gecici, { recursive: true, force: true });
mkdirSync(gecici, { recursive: true });

await build({
  entryPoints: [join(kok, 'scripts', 'motor.ts')], bundle: true, platform: 'node', target: 'node22', format: 'cjs',
  outfile: join(gecici, 'motor.cjs'), legalComments: 'none',
  // import.meta.url yalnız geliştirme kipinde (--arayuz) kök klasörü bulmak için kullanılır; pakette __filename yeterli.
  define: { 'import.meta.url': 'IMPORT_META_URL', 'import.meta.dirname': '__dirname' },
  banner: { js: 'const IMPORT_META_URL = require("node:url").pathToFileURL(__filename).href;' },
  logLevel: 'warning',
});
writeFileSync(join(gecici, 'sea.json'), JSON.stringify({ main: join(gecici, 'motor.cjs'), output: join(gecici, 'motor.blob'), disableExperimentalSEAWarning: true, useCodeCache: false }));
execFileSync(process.execPath, ['--experimental-sea-config', join(gecici, 'sea.json')], { stdio: 'inherit' });

const uclu = execFileSync('rustc', ['-vV'], { encoding: 'utf8' }).match(/host: (\S+)/)?.[1] ?? process.env.DENK_HEDEF;
if (!uclu) throw new Error('Hedef üçlüsü bulunamadı (rustc yok); DENK_HEDEF ile verin, örn. x86_64-pc-windows-msvc');
const win = process.platform === 'win32';
const hedefKlasor = join(kok, 'masaustu', 'src-tauri', 'binaries');
mkdirSync(hedefKlasor, { recursive: true });
const cikti = join(hedefKlasor, `denk-motor-${uclu}${win ? '.exe' : ''}`);
copyFileSync(process.execPath, cikti);
chmodSync(cikti, 0o755);
if (process.platform === 'darwin') execFileSync('codesign', ['--remove-signature', cikti]);
execFileSync(process.execPath, [join(kok, 'node_modules', 'postject', 'dist', 'cli.js'), cikti, 'NODE_SEA_BLOB', join(gecici, 'motor.blob'),
  '--sentinel-fuse', 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2', ...(process.platform === 'darwin' ? ['--macho-segment-name', 'NODE_SEA'] : [])], { stdio: 'inherit' });
if (process.platform === 'darwin') execFileSync('codesign', ['--sign', '-', cikti]);
// Şifreli SQLite'ın yerel eklentisi pakete gömülemez; programın yanına (Tauri'de kaynak dosyası olarak) konur.
const eklenti = join(kok, 'node_modules', 'better-sqlite3-multiple-ciphers', 'prebuilds', `${process.platform}-${process.arch}.node`);
copyFileSync(eklenti, join(hedefKlasor, 'denk-sqlite.node'));

// Belge okuma (OCR ve PDF) modülleri işçi dosyalarını ve Türkçe eğitim verisini diskten açar; pakete gömülmez,
// "denk-okuyucu/node_modules" klasörüne bağımlılıklarıyla birlikte kopyalanır (src/belge/okuyucu.ts buradan yükler).
const okuyucu = join(hedefKlasor, 'denk-okuyucu');
rmSync(okuyucu, { recursive: true, force: true });
const nm = join(kok, 'node_modules');
// Gereksiz büyük parçalar atılır: pdf.js'nin yalnız legacy derlemesi, Türkçe verinin yalnız 2 MB'lık LSTM modeli.
const sec: Record<string, (yol: string) => boolean> = {
  'pdfjs-dist': y => y === '' || y === 'package.json' || y === 'LICENSE' || y === 'legacy' || y === join('legacy', 'build') || /^legacy[\\/]build[\\/]pdf(\.worker)?\.mjs$/.test(y),
  '@tesseract.js-data/tur': y => !(y === '4.0.0' || y.startsWith(`4.0.0${sep}`)),
  // Okuyucu yalnız LSTM motorunu (OEM 1) kullanır; tesseract.js Node'da işlemciye göre bu üç çekirdekten birini seçer.
  'tesseract.js-core': y => !/^tesseract-core/.test(y) || /^tesseract-core(-simd|-relaxedsimd)?-lstm\.(js|wasm)$/.test(y),
};
const kuyruk = ['tesseract.js', 'pdfjs-dist', '@tesseract.js-data/tur'], kopyalanan = new Set<string>();
while (kuyruk.length) {
  const ad = kuyruk.shift()!;
  if (kopyalanan.has(ad)) continue;
  kopyalanan.add(ad);
  const kaynak = join(nm, ...ad.split('/'));
  cpSync(kaynak, join(okuyucu, 'node_modules', ...ad.split('/')), { recursive: true, filter: k => (sec[ad] ?? (() => true))(relative(kaynak, k)) });
  const pj = JSON.parse(readFileSync(join(kaynak, 'package.json'), 'utf8')) as { dependencies?: Record<string, string> };
  kuyruk.push(...Object.keys(pj.dependencies ?? {})); // isteğe bağlı bağımlılıklar (pdf.js çizim modülü) alınmaz
}
console.log(`Motor paketlendi: ${cikti} (+ denk-sqlite.node, denk-okuyucu: ${kopyalanan.size} modül)`);
