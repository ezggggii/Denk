import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes, randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { DefterHatasi, type Kullanici } from '../cekirdek/defter.ts';
import { SqliteDepo } from '../depo/sqlite.ts';
import { cariEtiketSecici, entegratorKur } from '../ebelge/entegratorler.ts';
import type { Entegrator } from '../ebelge/entegrator.ts';
import type { Baglanti } from '../genel/baglanti.ts';
import type { Getirici } from '../kur/tcmb.ts';
import { ayarOku, ayarYaz } from './gunluk.ts';
import { BulutYoneticisi, type BulutDurumu, type SirKasasi } from './yonetici.ts';
import { GOREVLER, GorevPlanlayici, type GorevKaydi, type GorevKodu } from './gorevler.ts';
import { coz, ozet, parmakIziAcik, sifrele, sirAcAcik, type AnahtarCifti } from './sifre.ts';
import { esitMi } from './depo.ts';
import { BulutHatasi } from './istemci.ts';
import { hesapGuncelle, hesaplar, hesapOzeti, kullaniciEkle } from '../guvenlik/kullanicilar.ts';
import { WEB_YURURLUK, YURURLUKTE_DEGIL } from '../web/yururluk.ts';

/**
 * Bulut çalışanı (hizmet: ayar.bulut-calisan): kullanıcının bilgisayarı kapalıyken Denk'in işlerini yapan sunucu.
 *
 * Bulut eşitleme sunucusu (servis.ts) muhasebe verisini açamaz; bu bilinçli bir tasarımdır ve değişmedi. Bulut çalışanı
 * ayrı bir süreçtir (Huawei Cloud Türkiye'de ayrı sunucu) ve firmaya müşavirin bilgisayarı gibi DAVETLE KATILAN BİR CİHAZDIR:
 *  1. İşletme sahibi Ayarlar > Bulut'tan "bilgisayarım kapalıyken de çalışsın"ı açar. Programı "calisan" rolünde bir davet
 *     oluşturur ve kodu doğrudan bulut çalışanına verir; çalışan firmaya katılır.
 *  2. Sahibin programı çalışanın açık anahtarını iki ayrı kanaldan (çalışanın kendisinden ve eşitleme sunucusundan) alıp
 *     karşılaştırır; aynıysa firma anahtarını ona verir (müşavirdeki parmak izi onayının otomatik hâli).
 *  3. Entegratör bağlantısı ve API anahtarı yalnız bu çalışanın açabileceği biçimde mühürlenip (sirSarAcik) çalışana
 *     doğrudan gönderilir; eşitleme sunucusundan ve diğer cihazlardan (müşavir dahil) geçmez.
 *  4. Çalışan her firmanın defterinin şifreli bir kopyasını tutar, düzenli eşitler ve zamanlanmış işleri (gorevler.ts)
 *     yapar: gelen e-Fatura gece çekimi, e-Belge yeniden gönderimi, TCMB kuru, süre hatırlatmaları. Sonuçlar eşitlemeyle
 *     sahibin bilgisayarına ve müşavire gider.
 *  5. Sahip kapatınca çalışanın kopyası silinir ve cihaz erişimi kaldırılıp yeni firma anahtarına geçilir.
 *
 * Çalışan yevmiye fişi yazan iş yapmaz (fatura kesmek gibi): aynı anda internetsiz bir bilgisayar da fiş yazarsa numaralar
 * çakışırdı. Yaptığı her iş kart (belge kuyruğu, e-belge durumu, kur bülteni, bildirim) düzeyindedir.
 *
 * Sırlar: her firmanın veritabanı anahtarı, cihaz anahtarı ve mühürlü entegratör sırrı çalışanın kasasında (DosyaKasasi:
 * ana anahtarla AES-256-GCM şifreli dosya; ana anahtar üretimde Huawei Cloud KMS/DEW'den ortam değişkeniyle gelir).
 */

export const CALISAN: Kullanici = { id: 'bulut-calisani', ad: 'Bulut çalışanı', rol: 'sistem' };
export const CALISAN_SIR_AMACI = 'calisan-sir';
/** Web ve mobil hesap işlemleri sahibin bilgisayarından bu amaçla mühürlenip gelir (parola eşitleme sunucusundan geçmez). */
export const CALISAN_WEB_AMACI = 'calisan-web-hesap';
/** Web hesabı işlemini yapan: sahibin masaüstü programı (çalışan bunu yalnız sahibin jetonuyla gelen mühürlü istekte kullanır). */
const MASAUSTU_SAHIBI: Kullanici = { id: 'masaustu-sahip', ad: 'İşletme sahibi (masaüstü)', rol: 'sahip' };
/** Sahibin bilgisayarından gelen web hesabı işlemi */
export type WebHesapIslemi =
  | { islem: 'ekle'; ad: string; rol: 'sahip' | 'calisan' | 'mali-musavir' | 'salt-okunur'; parola: string; eposta?: string }
  | { islem: 'guncelle'; id: string; rol?: 'sahip' | 'calisan' | 'mali-musavir' | 'salt-okunur'; aktif?: boolean };
/** Web kapısının bir firmayı açması için gereken her şey (src/web/kapi.ts) */
export interface WebFirmasi { yer: string; kod: string; depo: SqliteDepo; entegrator: () => Promise<Entegrator | undefined>; bulut: BulutYoneticisi }
/** Firma kodu: karışan harfler (0/O, 1/I/L) yok; 10 hane, ortada tire. Gizli değildir; güvenlik parolada ve hız sınırında. */
const KOD_HARFLERI = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const kodUret = () => { const b = randomBytes(10); let s = ''; for (const x of b) s += KOD_HARFLERI[x % KOD_HARFLERI.length]; return `${s.slice(0, 5)}-${s.slice(5)}`; };
export const kodDuzelt = (k: string) => { const t = k.toUpperCase().replace(/[^A-Z0-9]/g, ''); return t.length === 10 ? `${t.slice(0, 5)}-${t.slice(5)}` : t; };

/** Sahibin programının bulut çalışanına mühürleyerek verdiği sırlar. */
export interface CalisanSirri { baglanti?: Pick<Baglanti, 'tur' | 'acik' | 'ayarlar'>; anahtar?: string }

/** Eşitlenen ayar kartı: hangi işlerin bulutta yapılacağı (sır içermez). */
export interface CalisanAyari {
  etkin: boolean; cihazId: string; adres: string; gorevler: GorevKodu[]; acan: string; zaman: string;
  /** Bulut çalışanının kestiği faturaların serileri (e-Fatura ve e-Arşiv ayrı); entegratörde de tanımlı olmalı */
  seriler?: { eFatura: string; eArsiv: string };
}
/** Bulut çalışanının varsayılan fatura serileri */
export const CALISAN_SERILERI = { eFatura: 'BLF', eArsiv: 'BLA' } as const;
export const CALISAN_KARTI = 'bulut-calisan', CALISAN_ANAHTARI = 'ayar';

/** Ana anahtarla şifreli tek dosyada duran kasa (bulut çalışanı sunucusu). Yazma atomiktir (geçici dosya + yeniden adlandırma). */
export class DosyaKasasi implements SirKasasi {
  private readonly dosya: string;
  private readonly anahtar: Buffer;
  private v: Record<string, string>;
  constructor(dosya: string, anaAnahtar: Buffer) {
    if (anaAnahtar.length !== 32) throw new Error('Kasa ana anahtarı 32 bayt olmalı');
    this.dosya = dosya; this.anahtar = anaAnahtar;
    this.v = existsSync(dosya) ? JSON.parse(coz(anaAnahtar, readFileSync(dosya), 'denk-calisan-kasa-1').toString('utf8')) : {};
  }
  async oku(ad: string) { return this.v[ad]; }
  async yaz(ad: string, deger: string) { this.v[ad] = deger; return this.kaydet(); }
  async sil(onEk: string) { for (const k of Object.keys(this.v)) if (k.startsWith(onEk)) delete this.v[k]; return this.kaydet(); }
  private kaydet() {
    try {
      const gecici = `${this.dosya}.${randomBytes(4).toString('hex')}.tmp`;
      writeFileSync(gecici, sifrele(this.anahtar, Buffer.from(JSON.stringify(this.v)), 'denk-calisan-kasa-1'), { mode: 0o600 });
      renameSync(gecici, this.dosya);
      return true;
    } catch { return false; }
  }
}
type SilinebilirKasa = SirKasasi & { sil?(onEk: string): Promise<boolean> };

export interface CalisanSecenegi {
  /** Firma kopyalarının klasörü */
  klasor: string;
  kasa: SilinebilirKasa;
  /** Katılmaya izin verilen eşitleme sunucusu adresleri (başka adrese istek atılmaz) */
  bulutAdresleri: readonly string[];
  fetch?: typeof fetch;
  saat?: () => Date;
  getir?: Getirici;
  /** Eşitleme aralığı (varsayılan 5 dk) */
  esitlemeAraligiMs?: number;
  /** Görev turu aralığı (varsayılan 60 sn) */
  gorevAraligiMs?: number;
  /** Yalnız test: veritabanları şifresiz */
  sifresiz?: boolean;
  /** Web ve mobil yürürlükte mi (varsayılan src/web/yururluk.ts); testler seçenekle verir */
  webYururlukte?: boolean;
  /** Yalnız test: mühürlü sırdan entegratör kurulumu (varsayılan entegratorKur) */
  entegratorUret?: (s: CalisanSirri, depo: SqliteDepo) => Entegrator | undefined;
}

interface Kayit { yer: string; adres: string; jetonOzeti: string; eklenme: string; web?: { kod: string; acik: boolean; zaman: string } }
export interface WebDurumu { acik: boolean; kod?: string; hesaplar: ReturnType<typeof hesapOzeti>[] }
interface Acik { depo: SqliteDepo; bulut: BulutYoneticisi; plan: GorevPlanlayici }
export interface CalisanDurumu { bulut: BulutDurumu; gorevler: Record<string, GorevKaydi>; sirVar: boolean; isler: GorevKodu[] }

const KAYITLAR = 'firmalar';
const onEkliKasa = (kasa: SirKasasi, on: string): SirKasasi => ({ oku: ad => kasa.oku(`${on}${ad}`), yaz: (ad, d) => kasa.yaz(`${on}${ad}`, d) });

export class BulutCalisani {
  private readonly s: CalisanSecenegi;
  private readonly acik = new Map<string, Acik>();
  private readonly hatalar = new Map<string, string>();
  constructor(s: CalisanSecenegi) { this.s = s; }

  private async kayitlar(): Promise<Kayit[]> { return JSON.parse((await this.s.kasa.oku(KAYITLAR)) ?? '[]') as Kayit[]; }
  private async kayitlarYaz(l: Kayit[]) { if (!(await this.s.kasa.yaz(KAYITLAR, JSON.stringify(l)))) throw new DefterHatasi('KASA', 'Bulut çalışanının kasasına yazılamadı'); }
  private yol(yer: string) { return join(this.s.klasor, `${yer}.denk`); }
  private firmaKasasi(yer: string) { return onEkliKasa(this.s.kasa, `yer:${yer}:`); }

  /** Açılışta kayıtlı her firmanın kopyasını açar ve işlerini başlatır. Biri açılamazsa diğerleri çalışır. */
  async baslat() {
    for (const k of await this.kayitlar()) {
      try { await this.ac(k.yer, false); this.hatalar.delete(k.yer); }
      catch (e) { this.hatalar.set(k.yer, (e as Error).message); }
    }
  }

  private async ac(yer: string, yeni: boolean): Promise<Acik> {
    const kasa = this.firmaKasasi(yer);
    let depo: SqliteDepo;
    if (this.s.sifresiz) { if (yeni) mkdirSync(this.s.klasor, { recursive: true }); depo = new SqliteDepo(this.s.klasor === ':memory:' ? ':memory:' : this.yol(yer)); }
    else if (yeni) {
      mkdirSync(this.s.klasor, { recursive: true });
      const a = randomBytes(32);
      if (!(await kasa.yaz('db', a.toString('hex')))) throw new DefterHatasi('KASA', 'Veritabanı anahtarı kasaya yazılamadı');
      depo = new SqliteDepo(this.yol(yer), { anahtar: a });
    } else {
      const h = await kasa.oku('db');
      if (!h) throw new DefterHatasi('ANAHTAR', 'Firma kopyasının anahtarı kasada yok');
      depo = new SqliteDepo(this.yol(yer), { anahtar: Buffer.from(h, 'hex') });
    }
    // Fiş ve iç seri numaraları bulut bölgesinde: bilgisayarın internetsiz yazdıklarıyla çakışmaz (src/cekirdek/defter.ts).
    depo.bulutBolgesi = true;
    depo.bulutSerileri = { ...CALISAN_SERILERI };
    const depoAl = () => (depo.db.open ? depo : undefined);
    const bulut = new BulutYoneticisi(depoAl, kasa, {
      yetkiliRoller: ['sistem'], aralikMs: this.s.esitlemeAraligiMs ?? 5 * 60_000, gecikmeMs: 1000,
      ...(this.s.fetch ? { fetch: this.s.fetch } : {}), ...(this.s.saat ? { saat: this.s.saat } : {}),
    });
    const plan = new GorevPlanlayici({
      depo: depoAl, kim: CALISAN, yer: 'bulut',
      gorevler: () => this.isler(depo),
      entegrator: () => this.entegrator(yer, depo),
      once: async () => {
        await bulut.esitle();
        // Bulutta kesilen her satış faturası (planlı fatura) bulut çalışanının serisini alır (src/belge/fatura.ts).
        if (depo.db.open) depo.bulutSerileri = depo.kart<CalisanAyari>(CALISAN_KARTI, CALISAN_ANAHTARI)?.seriler ?? { ...CALISAN_SERILERI };
      },
      sonra: async () => { await bulut.esitle(); },
      aralikMs: this.s.gorevAraligiMs ?? 60_000,
      ...(this.s.saat ? { saat: this.s.saat } : {}), ...(this.s.getir ? { getir: this.s.getir } : {}),
    });
    const x = { depo, bulut, plan };
    this.acik.set(yer, x);
    if (!yeni) { await bulut.baslat(); plan.baslat(); }
    return x;
  }

  /** Sahibin eşitlenen ayar kartına göre bu çalışanın yapacağı işler. */
  private isler(depo: SqliteDepo): GorevKodu[] {
    if (!depo.db.open) return [];
    const a = depo.kart<CalisanAyari>(CALISAN_KARTI, CALISAN_ANAHTARI);
    const ben = ayarOku(depo.db, 'cihaz');
    if (!a?.etkin || !ben || a.cihazId !== ben) return [];
    const bilinen = new Set(GOREVLER.map(g => g.kod));
    return a.gorevler.filter(k => bilinen.has(k));
  }

  private async cift(yer: string): Promise<AnahtarCifti> {
    const s = await this.firmaKasasi(yer).oku('bulut-cihaz');
    if (!s) throw new DefterHatasi('BULUT', 'Bulut çalışanının cihaz anahtarı yok');
    return (JSON.parse(s) as { cift: AnahtarCifti }).cift;
  }

  private async sir(yer: string): Promise<CalisanSirri | undefined> {
    const m = await this.firmaKasasi(yer).oku('sir');
    if (!m) return undefined;
    return JSON.parse(sirAcAcik(Buffer.from(m, 'base64'), await this.cift(yer), CALISAN_SIR_AMACI).toString('utf8')) as CalisanSirri;
  }

  private async entegrator(yer: string, depo: SqliteDepo): Promise<Entegrator | undefined> {
    const s = await this.sir(yer);
    if (!s?.baglanti) return undefined;
    if (this.s.entegratorUret) return this.s.entegratorUret(s, depo);
    const firma = depo.kart<{ testFirmasi?: boolean }>('firma', 'firma');
    return entegratorKur(s.baglanti, () => s.anahtar, { etiketSec: cariEtiketSecici(depo), testFirmasi: firma?.testFirmasi === true, ...(this.s.fetch ? { fetch: this.s.fetch } : {}) });
  }

  /**
   * Sahibin programından gelen davet koduyla firmaya katılır. Dönen `jeton` sahibin programının bu çalışanla sonraki
   * konuşmalarında (sır verme, durum, bırakma) kullanılır; çalışanda yalnız özeti durur.
   */
  async katil(adres: string, kod: string): Promise<{ cihazId: string; acikAnahtar: string; parmakIzi: string; jeton: string }> {
    const a = adres.replace(/\/+$/, '');
    if (!this.s.bulutAdresleri.map(x => x.replace(/\/+$/, '')).includes(a)) throw new DefterHatasi('BULUT', 'Bu bulut adresi bulut çalışanında tanımlı değil');
    const yer = randomUUID();
    const x = await this.ac(yer, true);
    try {
      await x.bulut.katil(a, kod, 'Denk bulut çalışanı', CALISAN);
      // Sunucudaki rolü: anlık görüntü bırakabilir (yonetici.esitle günde bir).
      ayarYaz(x.depo.db, 'rol', 'calisan');
      const cihazId = ayarOku(x.depo.db, 'cihaz')!;
      const acikAnahtar = (await this.cift(yer)).acik;
      const jeton = randomBytes(32).toString('base64url');
      await this.kayitlarYaz([...(await this.kayitlar()), { yer, adres: a, jetonOzeti: ozet(jeton).toString('hex'), eklenme: this.simdi().toISOString() }]);
      x.plan.baslat();
      return { cihazId, acikAnahtar, parmakIzi: parmakIziAcik(acikAnahtar), jeton };
    } catch (e) {
      await this.temizle(yer);
      throw e;
    }
  }

  private simdi() { return (this.s.saat ?? (() => new Date()))(); }

  /** Jetonu doğrular, firmanın yerini döndürür. */
  async yer(jeton: string): Promise<string | undefined> {
    const o = ozet(jeton);
    return (await this.kayitlar()).find(k => esitMi(Buffer.from(k.jetonOzeti, 'hex'), o))?.yer;
  }

  /** Mühürlü sırrı saklar; önce açılabildiği denenir (yanlış anahtarla mühürlenmişse reddedilir). */
  async sirYaz(yer: string, muhurlu: string) {
    const b = Buffer.from(muhurlu, 'base64');
    try { JSON.parse(sirAcAcik(b, await this.cift(yer), CALISAN_SIR_AMACI).toString('utf8')); }
    catch { throw new DefterHatasi('BULUT', 'Gelen sır bu çalışan için mühürlenmemiş'); }
    if (!(await this.firmaKasasi(yer).yaz('sir', muhurlu))) throw new DefterHatasi('KASA', 'Sır kasaya yazılamadı');
  }

  durum(yer: string): CalisanDurumu {
    const x = this.acik.get(yer);
    if (!x) return { bulut: { bagli: false, durum: 'kapali', bekleyen: 0, ...(this.hatalar.has(yer) ? { mesaj: this.hatalar.get(yer)! } : {}) }, gorevler: {}, sirVar: false, isler: [] };
    return { bulut: x.bulut.durum(), gorevler: x.plan.durum(), sirVar: false, isler: this.isler(x.depo) };
  }
  async durumSirli(yer: string): Promise<CalisanDurumu> {
    return { ...this.durum(yer), sirVar: !!(await this.firmaKasasi(yer).oku('sir')) };
  }

  // ── Web ve mobil erişim (hizmet: ayar.web-mobil) ──
  // Web ve mobil uygulama ayrı bir program değildir: masaüstündeki motorun (src/arayuz/motor.ts) aynısı bu çalışanın
  // firma kopyası üzerinde çalışır (src/web/kapi.ts). Hesaplar firma kopyasında, cihaza özel kart olarak durur
  // (eşitlenmez); yalnız sahibin bilgisayarı yönetir.

  private kopya(yer: string) { const x = this.acik.get(yer); if (!x || !x.depo.db.open) throw new DefterHatasi('BULUT', 'Firma kopyası açık değil'); return x; }
  private async kayitGuncelle(yer: string, f: (k: Kayit) => Kayit) {
    const l = await this.kayitlar();
    if (!l.some(k => k.yer === yer)) throw new DefterHatasi('BULUT', 'Firma bulunamadı');
    await this.kayitlarYaz(l.map(k => (k.yer === yer ? f(k) : k)));
  }

  /** Web erişimini açar; firma kodunu döndürür (yeniden açılınca aynı kod). Yürürlükte değilse açılmaz. */
  async webAc(yer: string): Promise<WebDurumu> {
    if (!(this.s.webYururlukte ?? WEB_YURURLUK.yururlukte)) throw new DefterHatasi('YURURLUK', YURURLUKTE_DEGIL);
    this.kopya(yer);
    const l = await this.kayitlar();
    let kod = l.find(k => k.yer === yer)?.web?.kod;
    while (!kod || l.some(k => k.yer !== yer && k.web?.kod === kod)) kod = kodUret();
    await this.kayitGuncelle(yer, k => ({ ...k, web: { kod: kod!, acik: true, zaman: this.simdi().toISOString() } }));
    return this.webDurum(yer);
  }

  /** Web erişimini kapatır: kod geçersiz olur, açık oturumlar bir sonraki istekte düşer. Hesaplar silinmez. */
  async webKapat(yer: string): Promise<WebDurumu> {
    await this.kayitGuncelle(yer, k => (k.web ? { ...k, web: { ...k.web, acik: false, zaman: this.simdi().toISOString() } } : k));
    return this.webDurum(yer);
  }

  async webDurum(yer: string): Promise<WebDurumu> {
    const k = (await this.kayitlar()).find(x => x.yer === yer);
    const x = this.acik.get(yer);
    return { acik: !!k?.web?.acik, ...(k?.web?.acik ? { kod: k.web.kod } : {}), hesaplar: x?.depo.db.open ? hesaplar(x.depo).map(hesapOzeti) : [] };
  }

  /** Sahibin bilgisayarından mühürlü gelen hesap işlemi (ekle, rol/etkinlik değiştir). İlk hesap işletme sahibi olmalı. */
  async webHesap(yer: string, muhurlu: string) {
    let g: WebHesapIslemi;
    try { g = JSON.parse(sirAcAcik(Buffer.from(muhurlu, 'base64'), await this.cift(yer), CALISAN_WEB_AMACI).toString('utf8')) as WebHesapIslemi; }
    catch { throw new DefterHatasi('BULUT', 'Gelen hesap işlemi bu çalışan için mühürlenmemiş'); }
    const { depo } = this.kopya(yer);
    const an = this.simdi();
    const ROLLER = ['sahip', 'calisan', 'mali-musavir', 'salt-okunur'];
    if (g.islem === 'ekle') {
      if (!ROLLER.includes(g.rol)) throw new DefterHatasi('GIRDI', 'Rol geçersiz');
      return hesapOzeti(kullaniciEkle(depo, { ad: g.ad, rol: g.rol, parola: g.parola, ...(g.eposta ? { eposta: g.eposta } : {}) }, hesaplar(depo).length ? MASAUSTU_SAHIBI : null, an));
    }
    if (g.islem === 'guncelle') {
      if (g.rol && !ROLLER.includes(g.rol)) throw new DefterHatasi('GIRDI', 'Rol geçersiz');
      return hesapOzeti(hesapGuncelle(depo, g.id, { ...(g.rol ? { rol: g.rol } : {}), ...(g.aktif !== undefined ? { aktif: g.aktif } : {}) }, MASAUSTU_SAHIBI, an));
    }
    throw new DefterHatasi('GIRDI', 'Bilinmeyen hesap işlemi');
  }

  /** Web kapısı için: firma kodu açık bir firmanınsa o firmanın kopyası. Yürürlükte değilse hiçbir firma açılmaz. */
  async webFirmasi(kod: string): Promise<WebFirmasi | undefined> {
    if (!(this.s.webYururlukte ?? WEB_YURURLUK.yururlukte)) return undefined;
    const d = kodDuzelt(kod);
    const k = (await this.kayitlar()).find(x => x.web?.acik && esitMi(Buffer.from(x.web.kod), Buffer.from(d)));
    const x = k && this.acik.get(k.yer);
    if (!k || !x || !x.depo.db.open) return undefined;
    return { yer: k.yer, kod: k.web!.kod, depo: x.depo, entegrator: () => this.entegrator(k.yer, x.depo), bulut: x.bulut };
  }

  /** Hemen eşitler (test ve yönetim; olağan durumda kendi aralığıyla eşitler). */
  async esitle(yer: string) { return this.acik.get(yer)?.bulut.esitle(); }

  /** Bir turu hemen çalıştırır (test ve yönetim). */
  async tur(yer: string) { const x = this.acik.get(yer); return x ? x.plan.tur() : []; }

  /** Sahip kapatınca: işler durur, kopya ve sırlar silinir. */
  async birak(yer: string) {
    await this.kayitlarYaz((await this.kayitlar()).filter(k => k.yer !== yer));
    await this.temizle(yer);
  }

  private async temizle(yer: string) {
    const x = this.acik.get(yer);
    if (x) { x.plan.durdur(); x.bulut.durdur(); x.depo.kapat(); this.acik.delete(yer); }
    if (!this.s.sifresiz || this.s.klasor !== ':memory:') for (const ek of ['', '-wal', '-shm']) rmSync(`${this.yol(yer)}${ek}`, { force: true });
    if (this.s.kasa.sil) await this.s.kasa.sil(`yer:${yer}:`);
    else for (const ad of ['db', 'bulut-cihaz', 'sir']) await this.s.kasa.yaz(`yer:${yer}:${ad}`, '');
  }

  kapat() { for (const x of this.acik.values()) { x.plan.durdur(); x.bulut.durdur(); x.depo.kapat(); } this.acik.clear(); }
}

class IstekHatasi extends Error { readonly durum: number; constructor(d: number, m: string) { super(m); this.durum = d; } }

/**
 * Bulut çalışanının web servisi (yalnız sahibin programı konuşur; önünde TLS sonlandıran yük dengeleyici):
 *   POST /v1/calisan/katil   {adres, kod}           → {cihazId, acikAnahtar, parmakIzi, jeton}   (davet kodu kimliktir)
 *   PUT  /v1/calisan/sir     {muhurlu}  Bearer jeton → {tamam}
 *   GET  /v1/calisan/durum              Bearer jeton → CalisanDurumu
 *   POST /v1/calisan/birak              Bearer jeton → {tamam}
 *   GET  /v1/calisan/web                Bearer jeton → WebDurumu (web ve mobil erişim: açık mı, firma kodu, hesaplar)
 *   POST /v1/calisan/web/ac | /kapat    Bearer jeton → WebDurumu
 *   PUT  /v1/calisan/web/hesap {muhurlu} Bearer jeton → hesap özeti (parola sahibin bilgisayarından mühürlü gelir)
 * Kimliksiz uç IP başına dakikada sınırlıdır.
 */
export function calisanServisi(c: BulutCalisani, ayar: { dakikadaSinir?: number; saat?: () => Date } = {}) {
  const saat = ayar.saat ?? (() => new Date());
  const sayac = new Map<string, { dakika: number; n: number }>();
  const sinirla = (ip: string) => {
    const dakika = Math.floor(saat().getTime() / 60000);
    const s = sayac.get(ip);
    if (!s || s.dakika !== dakika) { sayac.set(ip, { dakika, n: 1 }); if (sayac.size > 10000) sayac.clear(); return; }
    if (++s.n > (ayar.dakikadaSinir ?? 10)) throw new IstekHatasi(429, 'Çok fazla deneme; bir dakika sonra tekrar deneyin');
  };
  const govde = async (r: IncomingMessage) => {
    const p: Buffer[] = []; let n = 0;
    for await (const x of r) { n += (x as Buffer).length; if (n > 1024 * 1024) throw new IstekHatasi(413, 'İstek çok büyük'); p.push(x as Buffer); }
    try { return JSON.parse(Buffer.concat(p).toString('utf8') || '{}') as Record<string, unknown>; } catch { throw new IstekHatasi(400, 'Geçersiz JSON'); }
  };
  const metin = (v: unknown, ad: string, en = 500) => { if (typeof v !== 'string' || !v.trim() || v.length > en) throw new IstekHatasi(400, `${ad} geçersiz`); return v.trim(); };

  async function yonlendir(r: IncomingMessage) {
    const yol = new URL(r.url ?? '/', 'http://x').pathname, y = r.method ?? 'GET';
    if (y === 'GET' && yol === '/v1/saglik') return { durum: 'calisiyor' };
    if (y === 'POST' && yol === '/v1/calisan/katil') {
      sinirla(r.socket.remoteAddress ?? '?');
      const g = await govde(r);
      return c.katil(metin(g.adres, 'adres'), metin(g.kod, 'davet kodu', 200));
    }
    const m = /^Bearer ([A-Za-z0-9_-]{20,100})$/.exec(r.headers.authorization ?? '');
    const yer = m ? await c.yer(m[1]!) : undefined;
    if (!yer) { sinirla(r.socket.remoteAddress ?? '?'); throw new IstekHatasi(401, 'Kimlik doğrulanamadı'); }
    if (y === 'PUT' && yol === '/v1/calisan/sir') { await c.sirYaz(yer, metin((await govde(r)).muhurlu, 'sır', 100_000)); return { tamam: true }; }
    if (y === 'GET' && yol === '/v1/calisan/durum') return c.durumSirli(yer);
    if (y === 'POST' && yol === '/v1/calisan/birak') { await c.birak(yer); return { tamam: true }; }
    // Web ve mobil erişim (yalnız sahibin programı; hesap işlemi mühürlü gelir)
    if (y === 'GET' && yol === '/v1/calisan/web') return c.webDurum(yer);
    if (y === 'POST' && yol === '/v1/calisan/web/ac') return c.webAc(yer);
    if (y === 'POST' && yol === '/v1/calisan/web/kapat') return c.webKapat(yer);
    if (y === 'PUT' && yol === '/v1/calisan/web/hesap') return c.webHesap(yer, metin((await govde(r)).muhurlu, 'hesap işlemi', 100_000));
    throw new IstekHatasi(404, 'Böyle bir uç yok');
  }

  async function isle(r: IncomingMessage, s: ServerResponse) {
    let durum = 200, g: unknown;
    try { g = await yonlendir(r); }
    catch (e) {
      if (e instanceof IstekHatasi) { durum = e.durum; g = { hata: e.message }; }
      else if (e instanceof BulutHatasi) { durum = e.durum >= 400 && e.durum < 500 ? 400 : 502; g = { hata: e.message }; }
      else if (e instanceof DefterHatasi) { durum = 400; g = { hata: e.message }; }
      else { durum = 500; g = { hata: 'Sunucu hatası' }; console.error('bulut çalışanı:', e); }
    }
    const b = Buffer.from(JSON.stringify(g));
    s.writeHead(durum, { 'content-type': 'application/json; charset=utf-8', 'content-length': b.length, 'cache-control': 'no-store' });
    s.end(b);
  }
  return { isle, sunucu: (): Server => createServer((r, s) => { void isle(r, s); }) };
}
