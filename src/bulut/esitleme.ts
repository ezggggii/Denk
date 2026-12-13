import { whatsappGelenAl } from '../belge/whatsappGelen.ts';
import { numaraBicimle, numaraOzeti } from '../belge/whatsapp.ts';
import { URUN } from '../urun.ts';
import { randomBytes } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import { DefterHatasi } from '../cekirdek/defter.ts';
import type { SqliteDepo } from '../depo/sqlite.ts';
import { anahtarCoz, type AnahtarDosyasi } from '../guvenlik/anahtar.ts';
import type { Paket } from './depo.ts';
import { ayarOku, ayarYaz, bekleyenler, bekleyenSayisi, goruntuAl, goruntuYukle, gunlukKaldir, gunlukKur, gunlukKurulu, uygula, type Degisiklik } from './gunluk.ts';
import { BulutHatasi, type BulutIstemci } from './istemci.ts';
import {
  anahtarAcAcik, anahtarCiftiUret, anahtarOzeti, anahtarSarAcik, ciftTuret, coz, davetEtiketi, esitMi, etiketDuzelt, kurtarmaCapasi, parmakIziAcik, sifrele,
  turet, vknOzeti, zarfAc, zarfla, zincirEtiketi, zinciriDogrula, type AnahtarCifti,
} from './sifre.ts';

/**
 * Bulut eşitlemesi (hizmet: ayar.bulut): yerel veritabanı ↔ Denk bulut servisi.
 *
 * Program her zaman önce yerelde çalışır; bulut kapalıyken ya da internet yokken hiçbir iş durmaz. Eşitleme açıkken:
 *  1. Yerelde yapılan her değişiklik günlüğe düşer (gunluk.ts), paketlenip şifrelenir ve buluta gönderilir.
 *  2. Diğer cihazların (müşavir, ikinci bilgisayar) paketleri alınır, açılır ve aynı sırayla uygulanır.
 *  3. İşletme sahibinin cihazı ara ara şifreli anlık görüntü bırakır; yeni cihaz önce görüntüyü, sonra kalan paketleri alır.
 *  4. Bilgisayar kaybolursa: vergi numarası + kurtarma anahtarı ile yeni bilgisayarda her şey buluttan geri gelir.
 *
 * Cihaz sırları (erişim jetonu, cihazın gizli anahtarı) bilgisayarın güvenli kasasında durur; veritabanına yazılmaz.
 * Defterin kuralları bulutta da geçerlidir: gelen değişiklik yerel bir kayıtla çakışırsa uygulanmaz, eşitleme durur ve
 * kullanıcıya açık mesajla bildirilir ("çakışma"). Sessiz birleştirme yoktur.
 */
export interface CihazSirlari { jeton: string; cift: AnahtarCifti }
export interface KurtarmaBilgisi { vkn: string; anahtarDosyasi: AnahtarDosyasi; veriAnahtari: Buffer }
/** Sunucu sırları verir vermez çağrılır (yerel yazımdan önce): kasaya yazamazsa hata fırlatmalıdır. */
export type SirSaklayici = (s: CihazSirlari) => Promise<void>;
export type EsitlemeDurumu = 'kapali' | 'anahtar-bekleniyor' | 'hazir' | 'cakisma';
export interface EsitlemeSonucu { alinan: number; gonderilen: number; bekleyen: number; durum: EsitlemeDurumu }

const PAKET_SURUMU = 1;
const paketAad = (firma: string, cihaz: string, ilk: number, son: number) => `denk-paket-1|${firma}|${cihaz}|${ilk}|${son}`;
const goruntuAad = (firma: string, sira: number) => `denk-goruntu-1|${firma}|${sira}`;
const kapat = (k: Buffer, v: Degisiklik[], aad: string) => sifrele(k, gzipSync(Buffer.from(JSON.stringify({ surum: PAKET_SURUMU, degisiklikler: v }))), aad);
function ac(k: Buffer, paket: Buffer, aad: string): Degisiklik[] {
  const v = JSON.parse(gunzipSync(coz(k, paket, aad)).toString('utf8'));
  if (v.surum !== PAKET_SURUMU) throw new DefterHatasi('BULUT', `Bu paket daha yeni bir ${URUN.ad} sürümünden geliyor; programı güncelleyin`);
  return v.degisiklikler;
}

/**
 * Yarım kalan kurulumu (açma, kurtarma) geri alır: veritabanı bağlanmamış hâline döner, yeniden denenebilir.
 * Yoksa "zaten bağlı" der ama cihazın sırları ve buluttaki görüntü eksik kalırdı.
 */
function kurulumuGeriAl(db: SqliteDepo['db'], oncedenKurulu: boolean, ayarlar: string[]) {
  if (!oncedenKurulu) { gunlukKaldir(db); return; }
  const sil = db.prepare('DELETE FROM esitleme_ayar WHERE ad = ?');
  for (const a of ayarlar) sil.run(a);
}

/** Davet kodunu sunucu kodu (16 karakter) ve doğrulama etiketine (12 karakter) ayırır; aradaki boşluklar serbest. */
export function davetKoduAyir(kod: string): { sunucuKodu: string; etiket: string } {
  const temiz = kod.replace(/\s/g, '');
  const sunucuKodu = temiz.slice(0, 16), etiket = etiketDuzelt(temiz.slice(16));
  if (sunucuKodu.length !== 16 || !/^[0-9A-Z]{12}$/.test(etiket)) throw new DefterHatasi('BULUT', 'Davet kodu eksik: kodun tamamını (28 karakter) girin');
  return { sunucuKodu, etiket };
}

/** Sunucudan gelen sarılı anahtarları açar ve zincirle doğrular; açılamayan ya da doğrulanamayanlar `reddedilen`de döner. */
function adaylariAc(liste: { anahtarNo: number; veri: Buffer }[], cift: AnahtarCifti, firmaId: string, guvenilir: (no: number, k: Buffer, z: ReturnType<typeof zarfAc>) => boolean) {
  const adaylar = new Map<number, { anahtar: Buffer; zincir?: Buffer; z: ReturnType<typeof zarfAc> }>();
  const reddedilen: number[] = [];
  for (const a of liste) {
    try { const z = zarfAc(a.veri); adaylar.set(a.anahtarNo, { anahtar: anahtarAcAcik(z.sarili, cift), ...(z.zincir ? { zincir: z.zincir } : {}), z }); }
    catch { reddedilen.push(a.anahtarNo); }
  }
  const dogru = zinciriDogrula(firmaId, adaylar, (no, k) => guvenilir(no, k, adaylar.get(no)!.z));
  for (const no of adaylar.keys()) if (!dogru.has(no)) reddedilen.push(no);
  return { dogru, reddedilen };
}

/** Eşitlenen onay kaydı: sahip bir cihazın parmak izini onayladığında yazılır (kart türü bulut-onay). */
export interface BulutOnayi { parmakIzi: string; ad: string; rol: string; zaman: string }
export const ONAY_KARTI = 'bulut-onay';

export class Esitleyici {
  readonly depo: SqliteDepo;
  readonly istemci: BulutIstemci;
  private readonly sirlar: CihazSirlari;
  private readonly anahtarlar = new Map<number, Buffer>();
  private calisiyor: Promise<EsitlemeSonucu> | undefined;

  constructor(depo: SqliteDepo, istemci: BulutIstemci, sirlar: CihazSirlari) {
    this.depo = depo; this.istemci = istemci; this.sirlar = sirlar;
    istemci.jeton = sirlar.jeton;
    // Daha önce buluta bağlanmış veritabanında tetikleyiciler güncel yerel kart listesiyle yenilenir.
    if (gunlukKurulu(depo.db)) gunlukKur(depo.db);
  }

  private get db() { return this.depo.db; }
  private ayar(ad: string) { return gunlukKurulu(this.db) ? ayarOku(this.db, ad) : undefined; }
  private sayi(ad: string) { return Number(this.ayar(ad) ?? 0); }
  get firmaId() { const f = this.ayar('firma'); if (!f) throw new DefterHatasi('BULUT', 'Bu veritabanı buluta bağlı değil'); return f; }
  get cihazId() { const c = this.ayar('cihaz'); if (!c) throw new DefterHatasi('BULUT', 'Bu veritabanı buluta bağlı değil'); return c; }
  /** Bu cihazın parmak izi: işletme sahibi müşavire anahtar vermeden önce telefonda karşılaştırır. */
  get parmakIzi() { return parmakIziAcik(this.sirlar.cift.acik); }

  // ── Kurulum ──

  /**
   * İşletme sahibinin bilgisayarında eşitlemeyi ilk kez açar: buluttaki firma alanı açılır, mevcut veri şifreli anlık
   * görüntü olarak gönderilir, bundan sonraki değişiklikler günlüğe düşer. Dönen sırlar kasaya yazılmalıdır
   * (`sakla` verilirse sunucu yanıt verir vermez, yerel yazımdan önce onunla yazılır). Buluta gönderim yarıda kalırsa
   * yerel değişiklikler geri alınır; açma yeniden denenebilir.
   */
  static async firmaAc(depo: SqliteDepo, istemci: BulutIstemci, cihazAdi: string, kurtarma?: KurtarmaBilgisi, sakla?: SirSaklayici): Promise<{ esitleyici: Esitleyici; sirlar: CihazSirlari }> {
    const oncedenKurulu = gunlukKurulu(depo.db);
    if (oncedenKurulu && ayarOku(depo.db, 'firma')) throw new DefterHatasi('BULUT', 'Bu veritabanı zaten buluta bağlı');
    const cift = anahtarCiftiUret();
    const g = await istemci.firmaOlustur({ ad: cihazAdi, acikAnahtar: cift.acik });
    const sirlar = { jeton: g.jeton, cift };
    await sakla?.(sirlar);
    const e = new Esitleyici(depo, istemci, sirlar);
    const anahtar = randomBytes(32);
    // Görüntü ve günlüğün başlangıcı aynı işlemde: arada yapılan değişiklik ne kaybolur ne iki kez gider.
    const goruntu = depo.islemde(() => {
      gunlukKur(depo.db);
      ayarYaz(depo.db, 'firma', g.firmaId); ayarYaz(depo.db, 'cihaz', g.cihazId); ayarYaz(depo.db, 'rol', 'sahip');
      ayarYaz(depo.db, 'anahtar_no', 1); ayarYaz(depo.db, 'anahtar:1', anahtarOzeti(g.firmaId, 1, anahtar)); ayarYaz(depo.db, 'son_sunucu', 0); ayarYaz(depo.db, `onayli:${g.cihazId}`, parmakIziAcik(cift.acik));
      ayarYaz(depo.db, 'son_gonderilen', (depo.db.prepare('SELECT coalesce(max(id), 0) n FROM esitleme_degisiklik').get() as { n: number }).n);
      return goruntuAl(depo.db);
    });
    try {
      e.anahtarlar.set(1, anahtar);
      await istemci.anahtarBirak(g.cihazId, { anahtarNo: 1, veri: e.sar(1, cift.acik) });
      await istemci.goruntuYaz({ sira: 0, anahtarNo: 1, veri: kapat(anahtar, goruntu, goruntuAad(g.firmaId, 0)) });
      if (kurtarma) await e.kurtarmaGuncelle(kurtarma);
    } catch (x) {
      depo.islemde(() => kurulumuGeriAl(depo.db, oncedenKurulu, ['firma', 'cihaz', 'rol', 'anahtar_no', 'anahtar:1', 'son_sunucu', `onayli:${g.cihazId}`, 'son_gonderilen', 'kurtarma_acik']));
      throw x;
    }
    // Denetim kaydı görüntüden sonra: katılan cihaza yalnız ilk paketle bir kez gider; açma başarısızsa hiç yazılmaz.
    depo.denetimEkle({ zaman: new Date().toISOString(), kim: 'Sistem', islem: 'bulut eşitlemesi açıldı', ayrinti: `cihaz ${cihazAdi}` });
    return { esitleyici: e, sirlar };
  }

  /** Davet koduyla (müşavir ya da ikinci bilgisayar) katılır. Veri, işletme sahibi parmak izini onaylayıp anahtar verince gelir. */
  static async davetleKatil(bosDepo: SqliteDepo, istemci: BulutIstemci, kod: string, cihazAdi: string, sakla?: SirSaklayici): Promise<{ esitleyici: Esitleyici; sirlar: CihazSirlari }> {
    const { sunucuKodu, etiket } = davetKoduAyir(kod);
    const cift = anahtarCiftiUret();
    const g = await istemci.davetKullan(sunucuKodu, { ad: cihazAdi, acikAnahtar: cift.acik });
    const sirlar = { jeton: g.jeton, cift };
    await sakla?.(sirlar);
    bosDepo.islemde(() => {
      gunlukKur(bosDepo.db);
      ayarYaz(bosDepo.db, 'firma', g.firmaId); ayarYaz(bosDepo.db, 'cihaz', g.cihazId); ayarYaz(bosDepo.db, 'kurulum', 'bekliyor');
      // Gelecek anahtar bu etiketle doğrulanır: sunucu kendi anahtarını koyarsa etiket tutmaz, anahtar kullanılmaz.
      ayarYaz(bosDepo.db, 'davet_capa', JSON.stringify({ kod: sunucuKodu, etiket }));
    });
    return { esitleyici: new Esitleyici(bosDepo, istemci, sirlar), sirlar };
  }

  /**
   * Bilgisayar kaybolduğunda: vergi numarası ve kurtarma anahtarıyla buluttaki veriyi boş bir veritabanına geri getirir.
   * Bu bilgisayar yeni işletme sahibi cihazı olur. Kurtarma kaydı hemen bu bilgisayarın yeni anahtarıyla yenilenmelidir
   * (kurtarmaGuncelle); eski kurtarma anahtarı o zamana kadar geçerli kalır. Görüntü yüklenemezse yerel değişiklikler
   * geri alınır ve kurtarma yeniden denenebilir; görüntü yüklendikten sonraki eşitleme hatası sonra tekrar denenir.
   */
  static async kurtar(bosDepo: SqliteDepo, istemci: BulutIstemci, vkn: string, kurtarmaKodu: string, cihazAdi: string, sakla?: SirSaklayici): Promise<{ esitleyici: Esitleyici; sirlar: CihazSirlari }> {
    const kayitlar = await istemci.kurtarmaAra(vknOzeti(vkn));
    if (!kayitlar.length) throw new DefterHatasi('KURTARMA', 'Bu vergi numarasıyla bulutta kayıt bulunamadı');
    let bulunan: { firmaId: string; veriAnahtari: Buffer } | undefined;
    for (const k of kayitlar) {
      try { bulunan = { firmaId: k.firmaId, veriAnahtari: anahtarCoz(JSON.parse(k.anahtarDosyasi) as AnahtarDosyasi, kurtarmaKodu) }; break; }
      catch { /* sıradaki */ }
    }
    if (!bulunan) throw new DefterHatasi('KURTARMA', 'Kurtarma anahtarı uymuyor');
    const cift = anahtarCiftiUret();
    const g = await istemci.kurtarmaGiris(bulunan.firmaId, turet(bulunan.veriAnahtari, 'kurtarma-giris'), { ad: cihazAdi, acikAnahtar: cift.acik });
    const sirlar = { jeton: g.jeton, cift };
    await sakla?.(sirlar);
    const e = new Esitleyici(bosDepo, istemci, sirlar);
    const kurtarmaCifti = ciftTuret(turet(bulunan.veriAnahtari, 'kurtarma-cifti'));
    // Kurtarma kaydındaki anahtarlar ancak çapası (veritabanı anahtarıyla) ya da zinciri tutarsa kullanılır.
    const firma = bulunan.firmaId, veriAnahtari = bulunan.veriAnahtari;
    const { dogru } = adaylariAc(await istemci.anahtarlar(true), kurtarmaCifti, firma, (no, k, z) => esitMi(z.capa, kurtarmaCapasi(veriAnahtari, firma, no, k)));
    if (!dogru.size) throw new DefterHatasi('KURTARMA', 'Buluttaki kurtarma kaydı doğrulanamadı; eski bilgisayardan kurtarma anahtarını yenileyin');
    for (const [no, k] of dogru) e.anahtarlar.set(no, k);
    const oncedenKurulu = gunlukKurulu(bosDepo.db);
    bosDepo.islemde(() => {
      gunlukKur(bosDepo.db);
      ayarYaz(bosDepo.db, 'firma', g.firmaId); ayarYaz(bosDepo.db, 'cihaz', g.cihazId); ayarYaz(bosDepo.db, 'rol', 'sahip');
      ayarYaz(bosDepo.db, 'kurulum', 'bekliyor'); ayarYaz(bosDepo.db, 'anahtar_no', Math.max(...e.anahtarlar.keys()));
      ayarYaz(bosDepo.db, `onayli:${g.cihazId}`, parmakIziAcik(cift.acik));
      ayarYaz(bosDepo.db, 'kurtarma_acik', kurtarmaCifti.acik); // yeni kurtarma kaydı yazılana kadar eski kod geçerli
      ayarYaz(bosDepo.db, 'sahip_devri', 'bekliyor'); // kaybolan eski sahip cihazı ilk eşitlemede kaldırılır
      for (const [no, k] of e.anahtarlar) ayarYaz(bosDepo.db, `anahtar:${no}`, anahtarOzeti(g.firmaId, no, k));
    });
    try {
      for (const no of e.anahtarlar.keys()) await istemci.anahtarBirak(g.cihazId, { anahtarNo: no, veri: e.sar(no, cift.acik) });
      await e.esitle();
    } catch (x) {
      // Görüntü yüklendiyse kurulum tamam: kalan paketler sonraki eşitlemede gelir. Yüklenmediyse baştan denenebilsin.
      if (ayarOku(bosDepo.db, 'kurulum') === 'bekliyor') {
        bosDepo.islemde(() => kurulumuGeriAl(bosDepo.db, oncedenKurulu, ['firma', 'cihaz', 'rol', 'kurulum', 'anahtar_no', `onayli:${g.cihazId}`, 'kurtarma_acik', 'sahip_devri', ...[...e.anahtarlar.keys()].map(n => `anahtar:${n}`)]));
        throw x;
      }
    }
    return { esitleyici: e, sirlar };
  }

  /**
   * Kurtarma kaydını bu bilgisayarın veritabanı anahtarıyla yeniler: anahtar dosyası (kurtarma koduyla sarılı) ve firma
   * anahtarları buluta bırakılır. Kurtarma kodu değiştiğinde de çağrılır. Kod bilinmeden bu kayıt açılamaz (120 bit + scrypt).
   */
  async kurtarmaGuncelle(k: KurtarmaBilgisi) {
    this.sahipMi();
    const cift = ciftTuret(turet(k.veriAnahtari, 'kurtarma-cifti'));
    await this.anahtarlariYukle();
    for (const no of this.anahtarlar.keys()) await this.istemci.anahtarBirak('kurtarma', { anahtarNo: no, veri: this.sar(no, cift.acik, k.veriAnahtari) });
    ayarYaz(this.db, 'kurtarma_acik', cift.acik);
    await this.istemci.kurtarmaYaz(vknOzeti(k.vkn), JSON.stringify(k.anahtarDosyasi), turet(k.veriAnahtari, 'kurtarma-giris'));
  }

  // ── Cihaz yönetimi (işletme sahibi) ──

  private sahipMi() { if (this.ayar('rol') !== 'sahip') throw new DefterHatasi('YETKI', 'Bu işlemi işletme sahibinin bilgisayarı yapar'); }

  /**
   * Davet kodu iki parçadır: sunucunun verdiği kod ve bu bilgisayarın firma anahtarıyla hesaplanan 12 karakterlik etiket.
   * Katılan cihaz, gelen anahtarı etiketle doğrular; böylece sunucu araya kendi anahtarını koyamaz.
   */
  async davetOlustur(rol: 'musavir' | 'cihaz' | 'calisan', gun = 7) {
    this.sahipMi();
    await this.anahtarlariYukle();
    const no = this.sayi('anahtar_no') || 1, k = this.anahtarlar.get(no);
    if (!k) throw new DefterHatasi('BULUT', 'Firma anahtarı yok');
    const d = await this.istemci.davetOlustur(rol, gun);
    return { ...d, kod: `${d.kod} ${davetEtiketi(k, this.firmaId, d.kod)}` };
  }

  /** Cihazlar ve parmak izleri; anahtarı olmayanlar "onay bekliyor" görünür. */
  /**
   * WhatsApp'tan belge gönderebilecek numaraları sunucuya kaydeder (yalnız özetleri; numara sunucuda açık durmaz).
   * Başka firmaya kayıtlı numara alınmaz, "cakisan" listesinde döner.
   */
  async whatsappNumaralari(numaralar: readonly string[]): Promise<{ kayitli: string[]; cakisan: string[] }> {
    const bicimli = [...new Set(numaralar.map(numaraBicimle))];
    const { biber } = await this.istemci.waAyar();
    const ozetler = new Map(bicimli.map(n => [numaraOzeti(n, biber), n]));
    const { cakisan } = await this.istemci.waNumaraYaz([...ozetler.keys()]);
    const c = cakisan.map(o => ozetler.get(o)!);
    return { kayitli: bicimli.filter(n => !c.includes(n)), cakisan: c };
  }
  /** Gelen kutusundaki WhatsApp belgelerini onay kuyruğuna alır. */
  whatsappAl(zaman = new Date()) {
    return whatsappGelenAl(this.depo, this.istemci, this.firmaId, this.sirlar.cift, { id: 'whatsapp', ad: 'WhatsApp kanalı', rol: 'sistem' }, zaman);
  }
  async cihazlar() {
    const l = await this.istemci.cihazlar();
    return l.map(c => ({ ...c, parmakIzi: parmakIziAcik(c.acikAnahtar) }));
  }

  /**
   * Yeni cihaza firma anahtarını verir. `parmakIzi`, işletme sahibinin müşavirle telefonda ya da yüz yüze karşılaştırıp
   * onayladığı değerdir; sunucudaki kayıtla birebir uymazsa anahtar verilmez (araya girme saldırısına karşı).
   */
  async anahtarVer(cihazId: string, parmakIzi: string) {
    this.sahipMi();
    const c = (await this.istemci.cihazlar()).find(x => x.id === cihazId && !x.iptal);
    if (!c) throw new DefterHatasi('BULUNAMADI', 'Cihaz bulunamadı ya da erişimi kaldırılmış');
    if (parmakIziAcik(c.acikAnahtar) !== parmakIzi.toUpperCase().replace(/[^0-9A-F]/g, '').match(/.{4}/g)?.join(' ')) throw new DefterHatasi('BULUT', 'Parmak izi uymuyor; anahtar verilmedi. Cihazın ekranındaki parmak izini tekrar kontrol edin.');
    await this.anahtarlariYukle();
    for (const no of this.anahtarlar.keys()) await this.istemci.anahtarBirak(cihazId, { anahtarNo: no, veri: this.sar(no, c.acikAnahtar) });
    this.depo.islemde(() => {
      ayarYaz(this.db, `onayli:${cihazId}`, parmakIziAcik(c.acikAnahtar));
      // Onay defterle birlikte (şifreli) eşitlenir: bilgisayar kaybolup kurtarılınca yeni bilgisayar kimi onayladığını bilir.
      this.depo.kartYaz<BulutOnayi>(ONAY_KARTI, cihazId, { parmakIzi: parmakIziAcik(c.acikAnahtar), ad: c.ad, rol: c.rol, zaman: new Date().toISOString() });
    });
    this.depo.denetimEkle({ zaman: new Date().toISOString(), kim: 'İşletme sahibi', islem: 'bulut erişimi verildi', ayrinti: `${c.ad} (${c.rol}) parmak izi ${parmakIzi}` });
  }

  /**
   * Cihazın erişimini kaldırır ve yeni firma anahtarına geçer: kaldırılan cihaz bundan sonraki değişiklikleri açamaz.
   * (Daha önce eriştiği veri o cihazda kalır; bu, KVKK aydınlatmasında ve müşavir sözleşmesinde belirtilmelidir.)
   */
  async cihazKaldir(cihazId: string) {
    this.sahipMi();
    try { await this.istemci.cihazIptal(cihazId); }
    catch (x) {
      // Önceki denemede iptal edilmiş ama yeni anahtar dağıtılamamışsa: anahtar yenilemeye devam edilir.
      if (!(x instanceof BulutHatasi && x.durum === 404 && (await this.istemci.cihazlar()).some(c => c.id === cihazId && c.iptal))) throw x;
    }
    const no = await this.anahtarYenile();
    if (this.depo.kart(ONAY_KARTI, cihazId)) this.depo.kartSil(ONAY_KARTI, cihazId);
    this.depo.denetimEkle({ zaman: new Date().toISOString(), kim: 'İşletme sahibi', islem: 'bulut erişimi kaldırıldı', ayrinti: `cihaz ${cihazId}, yeni anahtar ${no}` });
  }

  /** Cihaz, parmak izi bu bilgisayarda ya da eşitlenen onay kaydında birebir aynıysa onaylıdır. */
  onayliMi(cihazId: string, acikAnahtar: string): boolean {
    const p = parmakIziAcik(acikAnahtar);
    return this.ayar(`onayli:${cihazId}`) === p || this.depo.kart<BulutOnayi>(ONAY_KARTI, cihazId)?.parmakIzi === p;
  }

  /**
   * Yeni firma anahtarına geçer: anahtar yalnız bu bilgisayara, onaylı ve kaldırılmamış cihazlara ve kurtarma kaydına
   * verilir. Dağıtım yarıda kalırsa yeni anahtar kullanılmaz; yeniden denenince yine yeni bir anahtar üretilir.
   */
  private async anahtarYenile(): Promise<number> {
    await this.anahtarlariYukle();
    const no = Math.max(0, ...this.anahtarlar.keys()) + 1, yeni = randomBytes(32);
    const ben = this.cihazId;
    const kalanlar = (await this.istemci.cihazlar()).filter(c => !c.iptal && (c.id === ben || this.onayliMi(c.id, c.acikAnahtar)));
    if (!kalanlar.some(c => c.id === ben)) kalanlar.push({ id: ben, acikAnahtar: this.sirlar.cift.acik } as (typeof kalanlar)[number]);
    this.anahtarlar.set(no, yeni);
    try {
      for (const c of kalanlar) await this.istemci.anahtarBirak(c.id, { anahtarNo: no, veri: this.sar(no, c.acikAnahtar) });
      const kurtarmaAcik = this.ayar('kurtarma_acik');
      if (kurtarmaAcik) await this.istemci.anahtarBirak('kurtarma', { anahtarNo: no, veri: this.sar(no, kurtarmaAcik) });
    } catch (x) { this.anahtarlar.delete(no); throw x; }
    this.depo.islemde(() => { ayarYaz(this.db, `anahtar:${no}`, anahtarOzeti(this.firmaId, no, yeni)); ayarYaz(this.db, 'anahtar_no', no); });
    return no;
  }

  /**
   * Kurtarmadan sonra: kaybolan (ya da çalınan) eski sahip cihazlarının buluttaki erişimi kaldırılır ve yeni anahtara
   * geçilir. Müşavir ve diğer cihazlar onay kaydı eşitlenmişse yeni anahtarı alır; onayı bulunamayan cihaz "onay
   * bekliyor" görünür, sahip parmak izini yeniden onaylar. Yarıda kalırsa sonraki eşitlemede tekrar denenir.
   */
  private async sahipDevri() {
    const ben = this.cihazId;
    const eskiler = (await this.istemci.cihazlar()).filter(c => c.rol === 'sahip' && c.id !== ben && !c.iptal);
    for (const c of eskiler) {
      try { await this.istemci.cihazIptal(c.id); }
      catch (x) { if (!(x instanceof BulutHatasi && x.durum === 404)) throw x; }
    }
    const no = await this.anahtarYenile();
    this.depo.islemde(() => {
      for (const c of eskiler) if (this.depo.kart(ONAY_KARTI, c.id)) this.depo.kartSil(ONAY_KARTI, c.id);
      this.db.prepare("DELETE FROM esitleme_ayar WHERE ad = 'sahip_devri'").run();
      this.depo.denetimEkle({ zaman: new Date().toISOString(), kim: 'Sistem', islem: 'kurtarma: eski sahip cihazı kaldırıldı', ayrinti: `${eskiler.map(c => c.ad).join(', ') || 'kaldırılacak cihaz yok'}; yeni anahtar ${no}` });
    });
  }

  /**
   * Firma anahtarını alıcı için sarar; anahtar 2 ve sonrası bir önceki anahtarla zincir etiketi taşır, kurtarma kaydı için
   * `veriAnahtari` verilirse çapa da eklenir.
   */
  private sar(no: number, aliciAcik: string, veriAnahtari?: Buffer): Buffer {
    const k = this.anahtarlar.get(no)!, onceki = this.anahtarlar.get(no - 1);
    if (no > 1 && !onceki) throw new DefterHatasi('BULUT', `Anahtar ${no - 1} bu bilgisayarda yok; anahtar ${no} dağıtılamıyor`);
    return zarfla({
      sarili: anahtarSarAcik(k, aliciAcik),
      ...(onceki ? { zincir: zincirEtiketi(onceki, this.firmaId, no, k) } : {}),
      ...(veriAnahtari ? { capa: kurtarmaCapasi(veriAnahtari, this.firmaId, no, k) } : {}),
    });
  }

  /**
   * Bu cihaza bırakılmış anahtarları açar; yeni anahtara geçilmişse sonraki paketler yenisiyle şifrelenir.
   * Yalnız doğrulanan anahtar kullanılır: bu cihazda özeti saklı olan, davet etiketini tutturan ya da bunlardan birine
   * zincirle bağlanan. Sunucunun bıraktığı uydurma anahtar reddedilir ve denetim kaydına yazılır.
   */
  private async anahtarlariYukle() {
    const firma = this.firmaId;
    const capa = this.ayar('davet_capa') ? JSON.parse(this.ayar('davet_capa')!) as { kod: string; etiket: string } : undefined;
    // Bu sürümden önce bağlanmış cihaz: saklı özet yoksa elindekine bir kez güvenir (eski davranış) ve özetleri yazar.
    const eskiCihaz = !capa && !this.ayar('kurulum') && !(this.db.prepare("SELECT 1 FROM esitleme_ayar WHERE ad LIKE 'anahtar:%' LIMIT 1").get());
    const { dogru, reddedilen } = adaylariAc(await this.istemci.anahtarlar(), this.sirlar.cift, firma, (no, k) =>
      eskiCihaz || esitMi(this.anahtarlar.get(no), k) || this.ayar(`anahtar:${no}`) === anahtarOzeti(firma, no, k) || (!!capa && davetEtiketi(k, firma, capa.kod) === capa.etiket));
    // Bellekteki anahtarlar zaten doğrulandı; sunucudaki kopya eksik ya da bozuk olsa da kalırlar.
    const yeniler = [...dogru].filter(([no]) => !this.anahtarlar.has(no));
    const redYeni = reddedilen.filter(no => !this.anahtarlar.has(no) && !this.ayar(`anahtar_red:${no}`));
    if (yeniler.length || redYeni.length) this.depo.islemde(() => {
      for (const [no, k] of yeniler) { this.anahtarlar.set(no, k); ayarYaz(this.db, `anahtar:${no}`, anahtarOzeti(firma, no, k)); }
      for (const no of redYeni) {
        ayarYaz(this.db, `anahtar_red:${no}`, new Date().toISOString());
        this.depo.denetimEkle({ zaman: new Date().toISOString(), kim: 'Sistem', islem: 'bulut anahtarı reddedildi', ayrinti: `anahtar ${no} doğrulanamadı (sunucuda değiştirilmiş olabilir); kullanılmadı` });
      }
    });
    const enYeni = Math.max(0, ...this.anahtarlar.keys());
    if (enYeni > this.sayi('anahtar_no') && !this.ayar('kurulum')) ayarYaz(this.db, 'anahtar_no', enYeni);
  }
  private async anahtar(no: number): Promise<Buffer | undefined> {
    if (!this.anahtarlar.has(no)) await this.anahtarlariYukle();
    return this.anahtarlar.get(no);
  }

  // ── Eşitleme ──

  durum(): { durum: EsitlemeDurumu; bekleyen: number; sonSunucu: number; mesaj?: string } {
    if (!this.ayar('firma')) return { durum: 'kapali', bekleyen: 0, sonSunucu: 0 };
    const c = this.ayar('cakisma');
    if (c) return { durum: 'cakisma', bekleyen: bekleyenSayisi(this.db, this.sayi('son_gonderilen')), sonSunucu: this.sayi('son_sunucu'), mesaj: c };
    if (this.ayar('kurulum') === 'bekliyor') return { durum: 'anahtar-bekleniyor', bekleyen: 0, sonSunucu: 0 };
    return { durum: 'hazir', bekleyen: bekleyenSayisi(this.db, this.sayi('son_gonderilen')), sonSunucu: this.sayi('son_sunucu') };
  }

  /** Bir eşitleme turu: önce al, sonra gönder. Aynı anda ikinci tur başlamaz, çalışanı bekler. */
  esitle(): Promise<EsitlemeSonucu> {
    this.calisiyor ??= this.tur().finally(() => { this.calisiyor = undefined; });
    return this.calisiyor;
  }

  private async tur(): Promise<EsitlemeSonucu> {
    if (this.ayar('cakisma')) throw new DefterHatasi('CAKISMA', `Eşitleme durdu: ${this.ayar('cakisma')}`);
    if (this.ayar('kurulum') === 'bekliyor' && !(await this.kurulumuTamamla())) return { alinan: 0, gonderilen: 0, bekleyen: 0, durum: 'anahtar-bekleniyor' };
    await this.anahtarlariYukle();
    let alinan = 0, gonderilen = 0;
    if (this.ayar('sahip_devri')) { alinan += await this.al(); await this.sahipDevri(); }
    for (let deneme = 0; deneme < 5; deneme++) {
      alinan += await this.al();
      const g = await this.gonder();
      gonderilen += g.adet;
      if (!g.geride) return { alinan, gonderilen, bekleyen: bekleyenSayisi(this.db, this.sayi('son_gonderilen')), durum: 'hazir' };
    }
    throw new BulutHatasi(503, 'Bulut yoğun; eşitleme biraz sonra tekrar denenecek');
  }

  /** Davetle ya da kurtarmayla gelen cihazda: anahtar geldiyse görüntüyü yükler. */
  private async kurulumuTamamla(): Promise<boolean> {
    const g = await this.istemci.sonGoruntu();
    if (!g) throw new DefterHatasi('BULUT', 'Bulutta bu firmanın anlık görüntüsü yok');
    const k = await this.anahtar(g.anahtarNo);
    if (!k) return false;
    const veri = ac(k, g.veri, goruntuAad(this.firmaId, g.sira));
    this.depo.islemde(() => {
      goruntuYukle(this.db, veri);
      ayarYaz(this.db, 'son_sunucu', g.sira);
      ayarYaz(this.db, 'son_gonderilen', (this.db.prepare('SELECT coalesce(max(id), 0) n FROM esitleme_degisiklik').get() as { n: number }).n);
      ayarYaz(this.db, 'anahtar_no', Math.max(...this.anahtarlar.keys()));
      this.db.prepare("DELETE FROM esitleme_ayar WHERE ad IN ('kurulum', 'davet_capa')").run();
    });
    return true;
  }

  private async al(): Promise<number> {
    let n = 0;
    for (;;) {
      const paketler = await this.istemci.paketler(this.sayi('son_sunucu'), 100);
      if (!paketler.length) return n;
      for (const p of paketler) { await this.paketUygula(p); n++; }
    }
  }

  private async paketUygula(p: Paket) {
    const ben = this.cihazId;
    const sonKaynak = this.sayi(`kaynak:${p.cihazId}`);
    if (p.cihazId === ben || p.sonSira <= sonKaynak) { ayarYaz(this.db, 'son_sunucu', p.sira); return; } // kendi paketimiz ya da tekrar
    // Sunucu bir cihazın paketini atlayamaz: aynı cihazın sıra numaraları kesintisiz gelmeli.
    if (sonKaynak && p.ilkSira !== sonKaynak + 1) throw new DefterHatasi('BULUT', `Bulutta eksik paket var (cihaz ${p.cihazId}, ${sonKaynak + 1}–${p.ilkSira - 1}); eşitleme durduruldu`);
    const k = await this.anahtar(p.anahtarNo);
    if (!k) throw new DefterHatasi('BULUT', `Paket ${p.sira} için anahtar yok (anahtar ${p.anahtarNo}); işletme sahibinin erişim vermesi gerekiyor`);
    let degisiklikler = ac(k, p.veri, paketAad(this.firmaId, p.cihazId, p.ilkSira, p.sonSira));
    // Cihaz onayını yalnız sahip cihazı yazar: müşavirin (ya da başka bir cihazın) gönderdiği onay kaydı uygulanmaz,
    // yoksa kaldırılan bir müşavir kendi seçtiği bir cihazı onaylatıp kurtarmadan sonra yeni anahtarı ona aldırabilirdi.
    const onayMi = (d: Degisiklik) => d.t === 'kart' && d.v.tur === ONAY_KARTI;
    if (degisiklikler.some(onayMi) && (await this.istemci.cihazlar()).find(c => c.id === p.cihazId)?.rol !== 'sahip') {
      degisiklikler = degisiklikler.filter(d => !onayMi(d));
      this.depo.denetimEkle({ zaman: new Date().toISOString(), kim: 'Sistem', islem: 'bulut onay kaydı yok sayıldı', ayrinti: `paket ${p.sira}, cihaz ${p.cihazId}: cihaz onayını yalnız işletme sahibi verir` });
    }
    try {
      this.depo.islemde(() => {
        uygula(this.db, degisiklikler);
        ayarYaz(this.db, 'son_sunucu', p.sira);
        ayarYaz(this.db, `kaynak:${p.cihazId}`, p.sonSira);
      });
    } catch (e) {
      if (e instanceof DefterHatasi && e.kod === 'CAKISMA') {
        ayarYaz(this.db, 'cakisma', `Bulut paketi ${p.sira}: ${e.message}`);
        this.depo.denetimEkle({ zaman: new Date().toISOString(), kim: 'Sistem', islem: 'bulut eşitleme çakışması', ayrinti: e.message.slice(0, 500) });
      }
      throw e;
    }
  }

  private async gonder(): Promise<{ adet: number; geride: boolean }> {
    let adet = 0;
    for (;;) {
      const l = bekleyenler(this.db, this.sayi('son_gonderilen'));
      if (!l.length) return { adet, geride: false };
      const no = this.sayi('anahtar_no') || 1;
      const k = await this.anahtar(no);
      if (!k) throw new DefterHatasi('BULUT', 'Firma anahtarı yok; işletme sahibinin erişim vermesi gerekiyor');
      const ilk = l[0]!.id, son = l.at(-1)!.id;
      const r = await this.istemci.paketGonder(this.sayi('son_sunucu'), { ilkSira: ilk, sonSira: son, anahtarNo: no, veri: kapat(k, l.map(x => x.degisiklik), paketAad(this.firmaId, this.cihazId, ilk, son)) });
      if (r.durum === 'geride') return { adet, geride: true };
      if (r.durum === 'tekrar') { ayarYaz(this.db, 'son_gonderilen', Math.max(r.sonCihazSira, this.sayi('son_gonderilen'))); continue; }
      this.depo.islemde(() => { ayarYaz(this.db, 'son_gonderilen', son); ayarYaz(this.db, 'son_sunucu', r.sira); });
      adet++;
    }
  }

  /**
   * Şifreli anlık görüntü bırakır (işletme sahibi; örneğin her gece). Yalnız tam eşitken yapılır: görüntü buluttaki
   * belirli bir sıranın birebir karşılığıdır. Yeni cihazlar eski paketleri tek tek almak yerine buradan başlar.
   */
  async goruntuGonder(): Promise<number> {
    if (this.ayar('rol') !== 'calisan') this.sahipMi(); // bulut çalışanı da bırakır (sahibin bilgisayarı kapalıyken)
    const s = await this.esitle();
    if (s.bekleyen) throw new DefterHatasi('BULUT', 'Gönderilmemiş değişiklik var; görüntü sonra alınacak');
    const no = this.sayi('anahtar_no') || 1, k = await this.anahtar(no);
    if (!k) throw new DefterHatasi('BULUT', 'Firma anahtarı yok');
    const sira = this.sayi('son_sunucu');
    await this.istemci.goruntuYaz({ sira, anahtarNo: no, veri: kapat(k, goruntuAl(this.db), goruntuAad(this.firmaId, sira)) });
    return sira;
  }
}
