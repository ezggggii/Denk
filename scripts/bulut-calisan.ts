import { URUN } from '../src/urun.ts';
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BulutCalisani, DosyaKasasi, calisanServisi } from '../src/bulut/calisan.ts';
import { webKapisi } from '../src/web/kapi.ts';
import { WEB_YURURLUK } from '../src/web/yururluk.ts';

/**
 * Denk bulut çalışanını başlatır: kullanıcının bilgisayarı kapalıyken gece işlerini yapan sunucu (src/bulut/calisan.ts).
 * Eşitleme sunucusundan (scripts/bulut-sunucu.ts) AYRI bir sunucuda çalışır; Huawei Cloud Türkiye (İstanbul).
 *   DENK_CALISAN_KLASOR    firma kopyalarının ve kasanın klasörü (şifreli disk)
 *   DENK_CALISAN_ANAHTAR   kasanın ana anahtarı, 64 onaltılık hane (Huawei Cloud DEW/KMS'ten verilir; koda ve depoya yazılmaz)
 *   DENK_BULUT_ADRESLERI   katılmaya izin verilen eşitleme sunucusu adresleri (virgülle)
 *   DENK_CALISAN_PORT      dinlenecek port (varsayılan 8090)
 *   DENK_WEB_PORT          web ve mobil kapısının portu (varsayılan 8095; src/web/kapi.ts). Aynı süreçte, aynı firma
 *                          kopyalarıyla çalışır. Yürürlüğe girene kadar (src/web/yururluk.ts) hiçbir firmaya açılmaz.
 */
const klasor = process.env.DENK_CALISAN_KLASOR;
const anahtar = process.env.DENK_CALISAN_ANAHTAR;
const adresler = (process.env.DENK_BULUT_ADRESLERI ?? '').split(',').map(s => s.trim()).filter(Boolean);
if (!klasor || !anahtar || !/^[0-9a-f]{64}$/i.test(anahtar) || !adresler.length) {
  console.error('DENK_CALISAN_KLASOR, DENK_CALISAN_ANAHTAR (64 hane) ve DENK_BULUT_ADRESLERI gerekli');
  process.exit(1);
}
mkdirSync(klasor, { recursive: true, mode: 0o700 });
const calisan = new BulutCalisani({ klasor: join(klasor, 'firmalar'), kasa: new DosyaKasasi(join(klasor, 'kasa.bin'), Buffer.from(anahtar, 'hex')), bulutAdresleri: adresler });
await calisan.baslat();
const sunucu = calisanServisi(calisan).sunucu();
const port = Number(process.env.DENK_CALISAN_PORT ?? 8090);
sunucu.listen(port, () => console.log(`${URUN.ad} bulut çalışanı ${port} portunda çalışıyor`));
const kok = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const kapi = webKapisi({ firma: kod => calisan.webFirmasi(kod), arayuzKlasoru: join(kok, 'masaustu', 'arayuz'), webKlasoru: join(kok, 'web'), vekilArkasinda: true });
const webSunucu = kapi.sunucu();
const webPort = Number(process.env.DENK_WEB_PORT ?? 8095);
webSunucu.listen(webPort, () => console.log(`${URUN.ad} web ve mobil kapısı ${webPort} portunda (${WEB_YURURLUK.yururlukte ? 'yürürlükte' : 'henüz kapalı'})`));
const kapat = () => { kapi.kapat(); webSunucu.close(); sunucu.close(() => { calisan.kapat(); process.exit(0); }); };
process.on('SIGTERM', kapat);
process.on('SIGINT', kapat);
