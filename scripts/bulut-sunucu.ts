import { URUN } from '../src/urun.ts';
import { readFileSync } from 'node:fs';
import { PostgresBulut } from '../src/bulut/postgres.ts';
import { bulutServisi } from '../src/bulut/servis.ts';

/**
 * Nizam bulut servisini başlatır (Huawei Cloud Türkiye ECS sunucusunda; önünde TLS sonlandıran yük dengeleyici).
 *   NIZAM_BULUT_PG       PostgreSQL bağlantı adresi (RDS for PostgreSQL, İstanbul). Koda ve depoya yazılmaz.
 *   NIZAM_BULUT_PG_CA    RDS'in TLS kök sertifikası dosyası (verilirse sertifika doğrulanarak bağlanılır)
 *   NIZAM_BULUT_PORT     dinlenecek port (varsayılan 8080)
 *   NIZAM_LISANSLAR      virgülle ayrılmış lisans anahtarları; verilirse yeni firma açmak için biri gerekir
 * Yerel deneme: NIZAM_BULUT_PG=postgres://nizam:deneme@localhost/nizam_test node scripts/bulut-sunucu.ts
 */
const url = process.env.NIZAM_BULUT_PG;
if (!url) { console.error('NIZAM_BULUT_PG tanımlı değil'); process.exit(1); }
const ca = process.env.NIZAM_BULUT_PG_CA;
const depo = new PostgresBulut({ connectionString: url, max: 20, ...(ca ? { ssl: { ca: readFileSync(ca, 'utf8'), rejectUnauthorized: true } } : {}) });
await depo.kur();
const lisans = process.env.NIZAM_LISANSLAR?.split(',').map(s => s.trim()).filter(Boolean);
const sunucu = bulutServisi(depo, lisans?.length ? { lisansAnahtarlari: new Set(lisans) } : {}).sunucu();
const port = Number(process.env.NIZAM_BULUT_PORT ?? 8080);
sunucu.listen(port, () => console.log(`${URUN.ad} bulut servisi ${port} portunda çalışıyor`));
const kapat = () => sunucu.close(() => { void depo.kapat().then(() => process.exit(0)); });
process.on('SIGTERM', kapat);
process.on('SIGINT', kapat);
