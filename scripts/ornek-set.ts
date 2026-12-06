// Mali müşavirin örnek işlem setlerini çalıştırır: npm run ornek-set [klasör]
// Her set boş bir defterde uygulanır, sonuçlar kuruşu kuruşuna karşılaştırılır. Geçmeyen set varsa çıkış kodu 1'dir.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ornekSetiCalistir, yayinSarti, type OrnekSet } from '../src/dogrulama/ornekSet.ts';

const klasor = process.argv[2] ?? 'ornek-set';
const dosyalar = readdirSync(klasor).filter(d => d.endsWith('.json')).sort();
const sonuclar = dosyalar.map(d => {
  const s = ornekSetiCalistir(JSON.parse(readFileSync(join(klasor, d), 'utf8')) as OrnekSet);
  console.log(`${s.gecti ? 'GEÇTİ ' : 'GEÇMEDİ'}  ${d}  (${s.kontrolSayisi} kontrol${s.onayli ? ', mali müşavir onaylı' : ', onaysız'})`);
  for (const f of s.farklar) console.log(`         ${f.alan}: beklenen ${f.beklenen}, program ${f.bulunan}`);
  for (const h of s.hatalar) console.log(`         ${h}`);
  return s;
});
const y = yayinSarti(sonuclar);
console.log(`\nYayın şartı: ${y.hazir ? 'karşılandı' : 'karşılanmadı'}. ${y.neden}.`);
process.exit(sonuclar.every(s => s.gecti) ? 0 : 1);
