import { URUN } from '../src/urun.ts';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SqliteDepo } from '../src/depo/sqlite.ts';
import { denemeVerisiKur } from '../src/genel/deneme.ts';
import { webKapisi } from '../src/web/kapi.ts';

/**
 * Web ve mobil uygulamanın önizlemesi: Lezzet Durağı Kafe deneme verisiyle (bellekte, gerçek firma değil), girişsiz.
 *   node scripts/web-onizleme.ts [--port 5175]
 * Telefonda denemek için bilgisayarla aynı ağdayken http://<bilgisayarın IP'si>:5175 açılır. Gerçek firmalar için kapı
 * bulut çalışanıyla birlikte çalışır (scripts/bulut-calisan.ts) ve yürürlüğe girene kadar kapalıdır (src/web/yururluk.ts).
 */
const arg = process.argv.slice(2);
const i = arg.indexOf('--port');
const port = Number(i >= 0 ? arg[i + 1] : 5175);
const kok = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const depo = new SqliteDepo(':memory:');
denemeVerisiKur(depo);
const kapi = webKapisi({
  firma: async () => undefined, yururlukte: false, guvenliCerez: false,
  onizleme: { depo, kullanici: { id: 'deneme', ad: 'Deneme Kullanıcısı', rol: 'sahip' } },
  arayuzKlasoru: join(kok, 'masaustu', 'arayuz'), webKlasoru: join(kok, 'web'),
  bugun: () => '2026-11-30',
});
kapi.sunucu().listen(port, () => console.log(`${URUN.ad} web ve mobil önizleme: http://localhost:${port} (deneme verisi)`));
