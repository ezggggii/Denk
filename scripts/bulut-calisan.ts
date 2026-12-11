import { URUN } from '../src/urun.ts';
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { BulutCalisani, DosyaKasasi, calisanServisi } from '../src/bulut/calisan.ts';

/**
 * Denk bulut çalışanını başlatır: kullanıcının bilgisayarı kapalıyken gece işlerini yapan sunucu (src/bulut/calisan.ts).
 * Eşitleme sunucusundan (scripts/bulut-sunucu.ts) AYRI bir sunucuda çalışır; Huawei Cloud Türkiye (İstanbul).
 *   DENK_CALISAN_KLASOR    firma kopyalarının ve kasanın klasörü (şifreli disk)
 *   DENK_CALISAN_ANAHTAR   kasanın ana anahtarı, 64 onaltılık hane (Huawei Cloud DEW/KMS'ten verilir; koda ve depoya yazılmaz)
 *   DENK_BULUT_ADRESLERI   katılmaya izin verilen eşitleme sunucusu adresleri (virgülle)
 *   DENK_CALISAN_PORT      dinlenecek port (varsayılan 8090)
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
const kapat = () => sunucu.close(() => { calisan.kapat(); process.exit(0); });
process.on('SIGTERM', kapat);
process.on('SIGINT', kapat);
