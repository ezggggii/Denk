import { URUN } from '../src/urun.ts';
import { readFileSync } from 'node:fs';
import { PostgresBulut } from '../src/bulut/postgres.ts';
import { bulutServisi } from '../src/bulut/servis.ts';

/**
 * Denk bulut servisini başlatır (Huawei Cloud Türkiye ECS sunucusunda; önünde TLS sonlandıran yük dengeleyici).
 *   DENK_BULUT_PG       PostgreSQL bağlantı adresi (RDS for PostgreSQL, İstanbul). Koda ve depoya yazılmaz.
 *   DENK_BULUT_PG_CA    RDS'in TLS kök sertifikası dosyası (verilirse sertifika doğrulanarak bağlanılır)
 *   DENK_BULUT_PORT     dinlenecek port (varsayılan 8080)
 *   DENK_LISANSLAR      virgülle ayrılmış lisans anahtarları; verilirse yeni firma açmak için biri gerekir
 *   DENK_WA_DOGRULAMA, DENK_WA_SIR, DENK_WA_JETON, DENK_WA_BIBER
 *                       WhatsApp kanalı (Meta webhook doğrulama jetonu, uygulama sırrı, kalıcı erişim jetonu, numara özeti
 *                       biberi); dördü de verilirse /v1/whatsapp uçları açılır. Webhook adresi: https://<alan>/v1/whatsapp/webhook
 * Yerel deneme: DENK_BULUT_PG=postgres://denk:deneme@localhost/denk_test node scripts/bulut-sunucu.ts
 */
const url = process.env.DENK_BULUT_PG;
if (!url) { console.error('DENK_BULUT_PG tanımlı değil'); process.exit(1); }
const ca = process.env.DENK_BULUT_PG_CA;
const depo = new PostgresBulut({ connectionString: url, max: 20, ...(ca ? { ssl: { ca: readFileSync(ca, 'utf8'), rejectUnauthorized: true } } : {}) });
await depo.kur();
const lisans = process.env.DENK_LISANSLAR?.split(',').map(s => s.trim()).filter(Boolean);
const e = process.env;
const whatsapp = e.DENK_WA_DOGRULAMA && e.DENK_WA_SIR && e.DENK_WA_JETON && e.DENK_WA_BIBER
  ? { dogrulamaJetonu: e.DENK_WA_DOGRULAMA, uygulamaSirri: e.DENK_WA_SIR, erisimJetonu: e.DENK_WA_JETON, biber: e.DENK_WA_BIBER } : undefined;
const sunucu = bulutServisi(depo, { ...(lisans?.length ? { lisansAnahtarlari: new Set(lisans) } : {}), ...(whatsapp ? { whatsapp } : {}) }).sunucu();
const port = Number(process.env.DENK_BULUT_PORT ?? 8080);
sunucu.listen(port, () => console.log(`${URUN.ad} bulut servisi ${port} portunda çalışıyor`));
const kapat = () => sunucu.close(() => { void depo.kapat().then(() => process.exit(0)); });
process.on('SIGTERM', kapat);
process.on('SIGINT', kapat);
