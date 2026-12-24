import { URUN } from '../src/urun.ts';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { SqliteDepo } from '../src/depo/sqlite.ts';
import { denemeOfisiKur, denemeVerisiKur } from '../src/genel/deneme.ts';
import { motorBaslat } from '../src/arayuz/motor.ts';
import { AnthropicIstemcisi } from '../src/asistan/anthropic.ts';
import { GuvenliVeritabani, type AnahtarKasasi } from '../src/guvenlik/veritabani.ts';
import { BulutYoneticisi, type SirKasasi } from '../src/bulut/yonetici.ts';
import { GeceZamanlayici } from '../src/ebelge/gece.ts';
import { BulutCalisaniBaglantisi } from '../src/bulut/calisanBaglanti.ts';
import { GorevPlanlayici } from '../src/bulut/gorevler.ts';
import { acikEntegrator } from '../src/ebelge/entegratorler.ts';
import type { TamDepo } from '../src/depo/sqlite.ts';
import { mcpKopruCalistir } from '../src/mcp/kopru.ts';
import { MukellefDosyalari } from '../src/musavir/ofis.ts';
import type { MuhurKoprusu, MuhurYaniti } from '../src/edefter/kart.ts';

/**
 * Arayüz motorunu başlatır.
 *   node scripts/motor.ts --veri <dosya.db>      Tauri bunu yan süreç olarak açar.
 *   node scripts/motor.ts --deneme --arayuz      Geliştirme: Lezzet Durağı Kafe deneme verisiyle (bellekte) tarayıcıda açılır.
 *   node scripts/motor.ts --deneme --ofis --arayuz   Aynısı, mali müşavir ofis kipinde (Mükellefler ekranı, üç deneme mükellefi).
 *   node scripts/motor.ts --ofis --veri <ofis.db>  Gerçek mali müşavir ofisi: <ofis.db> ofisin kendi veritabanı (kullanıcılar,
 *     mükellef listesi); mükellef defterleri <ofis.db>.mukellefler/ klasöründe, her biri bulut davetiyle gelir (src/musavir/ofis.ts).
 *
 * Kabukla konuşma (her satır bir JSON; girdi ve çıktı akışı yalnız bu iki süreç arasında, başkası göremez):
 *   kabuk → motor  ilk satır: {"anahtar": "<hex>" | null}   bilgisayarın kasasındaki veritabanı anahtarı
 *   motor → kabuk  {"anahtarKaydet": "<hex>"}                 yeni anahtar: kasaya yaz
 *   kabuk → motor  {"anahtarKaydedildi": true | false}        kasaya yazılabildi mi
 *   motor → kabuk  {"port": n, "belirtec": "..."}             motor hazır
 *   motor → kabuk  {"sirIstek": {"no", "islem": "oku"|"yaz", "ad", "deger"?}}   bulut cihaz sırları (erişim jetonu, cihaz anahtarı)
 *   kabuk → motor  {"sirYanit": {"no", "deger"?: string|null, "tamam"?: bool}}
 *   motor → kabuk  {"muhurIstek": {"no", "islem": "listele"|"imzala", ...}}   mali mühür kartı (src/edefter/kart.ts)
 *   kabuk → motor  {"muhurYanit": {"no", "kartlar"? | "imza"? | "hata"?}}
 *   Girdi akışı kapanınca motor veritabanını kapatıp çıkar.
 *   node scripts/motor.ts --mcp --veri <dosya.db>   Yapay zekâ uygulaması için salt okunur MCP köprüsü (src/mcp/kopru.ts).
 * DENK_BULUT_ADRES: bulut servisinin adresi (https); verilmezse kullanıcı Ayarlar'da yazar.
 * DENK_CALISAN_ADRES: bulut çalışanının adresi (https); verilirse Ayarlar > Bulut'ta "bilgisayarım kapalıyken de çalışsın" açılabilir.
 * --gelistirme-kasasi: kabuk olmadan denemek için anahtarı <veri>.gelistirme-anahtari dosyasında tutar. GÜVENSİZ; yalnız geliştirme.
 *
 * Yapay zekâ yalnız ANTHROPIC_API_KEY (ya da `ant auth login`) varsa ve işletme sahibi yurt dışı onayını verdiyse kullanılır.
 */
const arg = process.argv.slice(2);
const deger = (ad: string) => { const i = arg.indexOf(ad); return i >= 0 ? arg[i + 1] : undefined; };
const deneme = arg.includes('--deneme');
const ofisKipi = arg.includes('--ofis');
const kok = join(dirname(fileURLToPath(import.meta.url)), '..');
const yapayZeka = process.env.ANTHROPIC_API_KEY ? new AnthropicIstemcisi() : undefined;
const yaz = (v: object) => process.stdout.write(JSON.stringify(v) + '\n');

// Girdi satırlarını sırayla bekleyen basit kuyruk
const satirlar: string[] = [], bekleyenler: ((s: string | undefined) => void)[] = [];
let girdiBitti = false;
const mcpKipi = arg.includes('--mcp');
// MCP kipinde girdi akışı köprünündür; kabuk protokolü kurulmaz (aşağıdaki girdi okuyucusu hiç açılmaz).
const girdi = mcpKipi ? undefined : createInterface({ input: process.stdin });
// Kasa yanıtları numarayla eşleşir (aynı anda birden çok istek olabilir); diğer satırlar sıradaki bekleyene gider.
const sirBekleyen = new Map<number, (v: { deger?: string | null; tamam?: boolean }) => void>();
const muhurBekleyen = new Map<number, (v: MuhurYaniti) => void>();
girdi?.on('line', s => {
  if (s.startsWith('{"sirYanit"')) {
    try { const y = (JSON.parse(s) as { sirYanit: { no: number; deger?: string | null; tamam?: boolean } }).sirYanit; sirBekleyen.get(y.no)?.(y); sirBekleyen.delete(y.no); } catch { /* bozuk satır */ }
    return;
  }
  if (s.startsWith('{"muhurYanit"')) {
    try { const y = (JSON.parse(s) as { muhurYanit: MuhurYaniti & { no: number } }).muhurYanit; muhurBekleyen.get(y.no)?.(y); muhurBekleyen.delete(y.no); } catch { /* bozuk satır */ }
    return;
  }
  const b = bekleyenler.shift(); if (b) b(s); else satirlar.push(s);
});
girdi?.on('close', () => { girdiBitti = true; for (const b of bekleyenler.splice(0)) b(undefined); });
const satirBekle = (ms: number) => new Promise<string | undefined>(ok => {
  if (satirlar.length) return ok(satirlar.shift());
  if (girdiBitti) return ok(undefined);
  const t = setTimeout(() => { bekleyenler.splice(bekleyenler.indexOf(f), 1); ok(undefined); }, ms);
  const f = (s: string | undefined) => { clearTimeout(t); ok(s); };
  bekleyenler.push(f);
});

async function veritabani(yol: string): Promise<GuvenliVeritabani> {
  if (arg.includes('--gelistirme-kasasi')) {
    const dosya = `${yol}.gelistirme-anahtari`;
    console.error('UYARI: geliştirme kasası; anahtar düz dosyada. Gerçek veride kullanmayın.');
    const kasa: AnahtarKasasi = { async kaydet(a) { writeFileSync(dosya, a.toString('hex'), { mode: 0o600 }); return true; } };
    return GuvenliVeritabani.ac(yol, existsSync(dosya) ? Buffer.from(readFileSync(dosya, 'utf8').trim(), 'hex') : undefined, kasa);
  }
  const ilk = await satirBekle(30_000);
  if (ilk === undefined) throw new Error('Kabuktan anahtar bilgisi gelmedi');
  const { anahtar } = JSON.parse(ilk) as { anahtar?: string | null };
  const kasa: AnahtarKasasi = {
    async kaydet(a) {
      yaz({ anahtarKaydet: a.toString('hex') });
      const c = await satirBekle(15_000);
      try { return c !== undefined && (JSON.parse(c) as { anahtarKaydedildi?: boolean }).anahtarKaydedildi === true; } catch { return false; }
    },
  };
  return GuvenliVeritabani.ac(yol, anahtar && /^[0-9a-f]{64}$/.test(anahtar) ? Buffer.from(anahtar, 'hex') : undefined, kasa);
}

let sirNo = 0;
function kabukKasasi(): SirKasasi {
  const iste = (islem: 'oku' | 'yaz', ad: string, deger?: string) => new Promise<{ deger?: string | null; tamam?: boolean }>(ok => {
    const no = ++sirNo;
    const t = setTimeout(() => { sirBekleyen.delete(no); ok({}); }, 15_000);
    sirBekleyen.set(no, v => { clearTimeout(t); ok(v); });
    yaz({ sirIstek: { no, islem, ad, ...(deger !== undefined ? { deger } : {}) } });
  });
  return {
    async oku(ad) { return (await iste('oku', ad)).deger ?? undefined; },
    async yaz(ad, deger) { return (await iste('yaz', ad, deger)).tamam === true; },
  };
}
/** Mali mühür kartı kabukta (PKCS#11). Kartla konuşma yavaş olabilir; 60 sn beklenir. */
let muhurNo = 0;
const kabukMuhuru: MuhurKoprusu = istek => new Promise(ok => {
  const no = ++muhurNo;
  const t = setTimeout(() => { muhurBekleyen.delete(no); ok({ hata: 'Mali mühür kartı yanıt vermedi' }); }, 60_000);
  muhurBekleyen.set(no, v => { clearTimeout(t); ok(v); });
  // son: kabuk isteği bu andan sonra sıradan alırsa kartla konuşmadan reddeder (motor artık beklemiyor; PIN boşa harcanmaz).
  yaz({ muhurIstek: { no, son: Date.now() + 55_000, ...istek } });
});

/** Geliştirme kasası: sırlar düz dosyada. GÜVENSİZ; yalnız geliştirme ve deneme. */
function dosyaKasasi(dosya: string | undefined): SirKasasi {
  const bellek = new Map<string, string>();
  const oku = () => (dosya && existsSync(dosya) ? JSON.parse(readFileSync(dosya, 'utf8')) as Record<string, string> : Object.fromEntries(bellek));
  return {
    async oku(ad) { return oku()[ad]; },
    async yaz(ad, deger) { const v = { ...oku(), [ad]: deger }; if (dosya) writeFileSync(dosya, JSON.stringify(v), { mode: 0o600 }); else bellek.set(ad, deger); return true; },
  };
}

// Üst düzey await yok: tek dosyalık pakette (CommonJS) de çalışsın.
async function calistir() {
  let kaynak: SqliteDepo | GuvenliVeritabani;
  if (deneme) { const d = new SqliteDepo(':memory:'); denemeVerisiKur(d); kaynak = d; }
  else kaynak = await veritabani(deger('--veri') ?? 'denk.db');
  const gelistirme = arg.includes('--gelistirme-kasasi') || deneme;
  const kasa = gelistirme ? dosyaKasasi(deneme ? undefined : `${deger('--veri') ?? 'denk.db'}.gelistirme-sirlari`) : kabukKasasi();
  const k = kaynak;
  const bulut = new BulutYoneticisi(() => (k instanceof GuvenliVeritabani ? k.depo ?? undefined : k), kasa, {}, k instanceof GuvenliVeritabani ? k : undefined);
  await bulut.baslat().catch(e => console.error(`Bulut başlatılamadı: ${(e as Error).message}`));
  const depoAl = () => (k instanceof GuvenliVeritabani ? k.depo ?? undefined : k);
  const entegrator = (d: TamDepo, k: { oku(ad: string): Promise<string | undefined> } = kasa) => acikEntegrator(d, { oku: async ad => (await k.oku(ad)) ?? undefined });
  // Bilgisayar kapalıyken işleri yapan bulut çalışanı: açıksa ve ulaşılabilirse aşağıdaki işler bu bilgisayarda atlanır.
  const calisan = deneme ? undefined : new BulutCalisaniBaglantisi({ depo: depoAl, bulut, kasa, ...(process.env.DENK_CALISAN_ADRES ? { adres: process.env.DENK_CALISAN_ADRES } : {}) });
  // Deneme verisinde gece işleri çalışmaz (gerçek entegratöre bağlanılmaz).
  const gece = deneme ? undefined : new GeceZamanlayici({
    depo: depoAl, entegrator: () => { const d = depoAl(); return d ? entegrator(d) : undefined; },
    ...(calisan ? { bulutta: () => calisan.bulutta('ebelge-gece') } : {}),
  });
  gece?.baslat();
  // Diğer zamanlanmış işler (e-Belge yeniden gönderimi, TCMB kuru, hatırlatmalar): bulut çalışanı yoksa ya da ulaşılamıyorsa burada.
  const plan = deneme || !calisan ? undefined : new GorevPlanlayici({
    depo: depoAl, gorevler: () => ['ebelge-yeniden', 'kur', 'uyarilar', 'edefter-hazirlik'], yer: 'cihaz',
    kim: { id: 'sistem-zamanlayici', ad: 'Zamanlanmış işler', rol: 'sistem' },
    entegrator: async () => { const d = depoAl(); return d ? entegrator(d) : undefined; },
    atla: kod => calisan.bulutta(kod),
    sonra: () => bulut.degisti(),
  });
  plan?.baslat();
  // Gerçek veride ofis bağlantısı hep kurulur; ofis kipi ya --ofis ile ya da ilk kurulumda "mali müşavir ofisi" seçilince açılır.
  const ofis = deneme ? undefined : new MukellefDosyalari({ klasor: `${deger('--veri') ?? 'denk.db'}.mukellefler`, ofisDepo: depoAl, kasa });
  await ofis?.baslat().catch(e => console.error(`Mükellef defterleri açılamadı: ${(e as Error).message}`));
  const m = await motorBaslat(kaynak, {
    bulut, entegrator, sirKasasi: kasa,
    // Kart yalnız kabukla (masaüstü) çalışır; deneme ve geliştirme kasasında kabuk yok.
    ...(gelistirme ? {} : { muhur: kabukMuhuru }), ...(gece ? { gece } : {}), ...(calisan ? { bulutCalisani: calisan } : {}), ...(process.env.DENK_BULUT_ADRES ? { bulutAdresi: process.env.DENK_BULUT_ADRES } : {}),
    port: Number(deger('--port') ?? 0),
    ...(deneme ? {} : { mcpDosyasi: `${deger('--veri') ?? 'denk.db'}.mcp.json` }),
    // Deneme verisinde girişsiz çalışılır; gerçek veride kullanıcı girişi zorunludur (ilk açılışta işletme sahibi hesabı kurulur).
    ...(deneme ? { kullanici: ofisKipi ? { id: 'deneme-mm', ad: 'Deneme Mali Müşavir', rol: 'mali-musavir' as const } : { id: 'sahip', ad: 'İşletme sahibi', rol: 'sahip' as const }, bugun: () => '2026-11-30', kurGetir: false as const } : {}),
    // Ofis kipi: denemede bellekte üç mükellef; gerçekte mükellef defterleri bulut davetiyle gelir.
    ...(deneme && ofisKipi && k instanceof SqliteDepo ? { ofis: denemeOfisiKur(k) } : ofis ? { ofis, ofisKipineBagli: !ofisKipi } : {}),
    ...(arg.includes('--arayuz') ? { arayuzKlasoru: join(kok, 'masaustu', 'arayuz') } : {}),
    ...(yapayZeka ? { yapayZeka } : {}),
  });
  yaz({ port: m.port, belirtec: m.belirtec });
  if (arg.includes('--arayuz')) console.error(`${URUN.ad} arayüzü: http://127.0.0.1:${m.port}/`);
  const kapat = () => { bulut.durdur(); ofis?.kapat(); gece?.durdur(); plan?.durdur(); m.sunucu.close(); kaynak.kapat(); process.exit(0); };
  process.on('SIGINT', kapat); process.on('SIGTERM', kapat);
  // Tauri penceresi kapanınca girdi akışı kapanır; motor da kapanır (yetim süreç kalmaz).
  if (!arg.includes('--arayuz')) { if (girdiBitti) kapat(); else girdi!.on('close', kapat); }
  else girdi!.close();
}
if (mcpKipi) mcpKopruCalistir(deger('--veri') ?? 'denk.db');
else calistir().catch(e => { console.error(`Motor başlatılamadı: ${(e as Error).message}`); process.exit(1); });
