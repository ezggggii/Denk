import { DefterHatasi, type Kullanici } from '../cekirdek/defter.ts';
import type { SqliteDepo } from '../depo/sqlite.ts';
import { firmaOku } from '../kartlar/firma.ts';
import type { AnahtarDosyasi } from '../guvenlik/anahtar.ts';
import { Esitleyici, type CihazSirlari, type EsitlemeSonucu } from './esitleme.ts';
import { ayarOku, ayarYaz, gunlukKurulu } from './gunluk.ts';
import { BulutHatasi, BulutIstemci } from './istemci.ts';

/**
 * Masaüstü motorunda bulutun yönetimi (hizmet: ayar.bulut): eşitlemeyi açma, davetle katılma, kurtarma, cihaz yönetimi ve
 * arka planda düzenli eşitleme. Ekranlar yalnız bu sınıfı çağırır.
 *
 * Cihaz sırları (erişim jetonu, cihazın gizli anahtarı) bilgisayarın güvenli kasasında durur (Tauri kabuğu üzerinden
 * Windows Kimlik Bilgisi Yöneticisi / macOS Anahtar Zinciri). Kasaya yazılamıyorsa bulut açılmaz: program kapanınca cihaz
 * buluttaki firmaya bir daha bağlanamazdı.
 *
 * Bulut hatası işi durdurmaz: internet yoksa ya da sunucu yanıt vermiyorsa durum "bağlantı yok" olur, sonra tekrar denenir.
 */
export interface SirKasasi {
  oku(ad: string): Promise<string | undefined>;
  /** Kasaya yazar; yazamazsa false */
  yaz(ad: string, deger: string): Promise<boolean>;
}
export interface YoneticiAyari {
  /** Düzenli eşitleme aralığı (varsayılan 60 sn) */
  aralikMs?: number;
  /** Bir değişiklikten sonra eşitlemeye kadar bekleme (varsayılan 3 sn; art arda kayıtlar tek pakette gider) */
  gecikmeMs?: number;
  /** Anlık görüntü aralığı (varsayılan 24 saat; yalnız işletme sahibinin cihazı) */
  goruntuAraligiMs?: number;
  /** Yeni firma açmak için lisans anahtarı */
  lisans?: string;
  fetch?: typeof fetch;
  saat?: () => Date;
  /**
   * Bulut ayarını yapabilecek roller (varsayılan yalnız işletme sahibi). Mali müşavir ofisinde mükellef dosyasının
   * eşitlemesini ofisin mali müşaviri yönetir: o dosyada "sahip" yoktur, müşavir davetle katılmış bir cihazdır.
   */
  yetkiliRoller?: readonly Kullanici['rol'][];
}
export interface KurtarmaKaynagi { bulutKurtarmaBilgisi(): { anahtarDosyasi: AnahtarDosyasi; veriAnahtari: Buffer } | undefined }

export interface BulutDurumu {
  bagli: boolean;
  adres?: string;
  rol?: string;
  durum: 'kapali' | 'anahtar-bekleniyor' | 'hazir' | 'cakisma' | 'baglanti-yok';
  bekleyen: number;
  sonEsitleme?: string;
  mesaj?: string;
  parmakIzi?: string;
}

const SIR = 'bulut-cihaz';

export class BulutYoneticisi {
  private readonly depoAl: () => SqliteDepo | undefined;
  private readonly kasa: SirKasasi;
  private readonly ayar: YoneticiAyari;
  private readonly kurtarmaKaynagi: KurtarmaKaynagi | undefined;
  private e: Esitleyici | undefined;
  private zamanlayici: ReturnType<typeof setInterval> | undefined;
  private gecikme: ReturnType<typeof setTimeout> | undefined;
  private sonHata: string | undefined;
  private sonEsitleme: string | undefined;

  constructor(depoAl: () => SqliteDepo | undefined, kasa: SirKasasi, ayar: YoneticiAyari = {}, kurtarmaKaynagi?: KurtarmaKaynagi) {
    this.depoAl = depoAl; this.kasa = kasa; this.ayar = ayar; this.kurtarmaKaynagi = kurtarmaKaynagi;
  }

  private sahip(kim: Kullanici) {
    if (!(this.ayar.yetkiliRoller ?? ['sahip']).includes(kim.rol)) throw new DefterHatasi('YETKI', 'Bulut ayarlarını işletme sahibi yapar');
  }
  private get saat() { return this.ayar.saat ?? (() => new Date()); }
  private depo(): SqliteDepo {
    const d = this.depoAl();
    if (!d) throw new DefterHatasi('KILITLI', 'Veritabanı kilitli');
    return d;
  }
  private istemci(adres: string) {
    return new BulutIstemci({ adres, ...(this.ayar.fetch ? { fetch: this.ayar.fetch } : {}), ...(this.ayar.lisans ? { lisans: this.ayar.lisans } : {}) });
  }

  /** Program açılışında: veritabanı buluta bağlıysa kasadaki sırlarla eşitleyiciyi kurar ve zamanlayıcıyı başlatır. */
  async baslat(): Promise<void> {
    const d = this.depoAl();
    if (!d || this.e || !gunlukKurulu(d.db)) return;
    const adres = ayarOku(d.db, 'adres');
    if (!adres || !ayarOku(d.db, 'firma')) return;
    const s = await this.kasa.oku(SIR);
    if (!s) { this.sonHata = 'Bu bilgisayarın bulut anahtarı kasada bulunamadı; işletme sahibinden yeni davet isteyin ya da kurtarma yapın'; return; }
    this.e = new Esitleyici(d, this.istemci(adres), JSON.parse(s) as CihazSirlari);
    this.zamanlayiciKur();
    void this.esitle();
  }

  durdur() {
    if (this.zamanlayici) clearInterval(this.zamanlayici);
    if (this.gecikme) clearTimeout(this.gecikme);
    this.zamanlayici = this.gecikme = undefined;
  }

  private zamanlayiciKur() {
    if (this.zamanlayici) return;
    this.zamanlayici = setInterval(() => { void this.esitle(); }, this.ayar.aralikMs ?? 60_000);
    this.zamanlayici.unref?.();
  }

  /** Kayıt yazıldıktan sonra çağrılır: kısa bir beklemeden sonra eşitlenir. */
  degisti() {
    if (!this.e) return;
    if (this.gecikme) clearTimeout(this.gecikme);
    this.gecikme = setTimeout(() => { this.gecikme = undefined; void this.esitle(); }, this.ayar.gecikmeMs ?? 3000);
    this.gecikme.unref?.();
  }

  durum(): BulutDurumu {
    const d = this.depoAl();
    if (!this.e || !d) return { bagli: false, durum: 'kapali', bekleyen: 0, ...(this.sonHata ? { mesaj: this.sonHata } : {}) };
    const x = this.e.durum();
    const baglantiYok = x.durum === 'hazir' && !!this.sonHata;
    return {
      bagli: true, adres: ayarOku(d.db, 'adres')!, rol: ayarOku(d.db, 'rol') ?? 'cihaz', durum: baglantiYok ? 'baglanti-yok' : x.durum, bekleyen: x.bekleyen,
      parmakIzi: this.e.parmakIzi,
      ...(this.sonEsitleme ? { sonEsitleme: this.sonEsitleme } : {}),
      ...(x.mesaj ?? this.sonHata ? { mesaj: x.mesaj ?? this.sonHata } : {}),
    };
  }

  /** Bir eşitleme turu. Hata fırlatmaz; sonucu durumda gösterir. Sahip cihazında günde bir şifreli anlık görüntü bırakır. */
  async esitle(): Promise<BulutDurumu> {
    const e = this.e;
    if (!e) return this.durum();
    try {
      const s: EsitlemeSonucu = await e.esitle();
      this.sonHata = undefined;
      this.sonEsitleme = this.saat().toISOString();
      const d = this.depo();
      // WhatsApp gelen kutusu: sunucuda kanal kapalıysa (404) sessizce geçilir; başka hata eşitlemeyi bozmaz, durumda görünür.
      if (s.durum === 'hazir') {
        try { await e.whatsappAl(this.saat()); }
        catch (x) { if (!(x instanceof BulutHatasi && x.durum === 404)) this.sonHata = `WhatsApp belgeleri alınamadı: ${(x as Error).message}`; }
      }
      if (s.durum === 'hazir' && (ayarOku(d.db, 'rol') === 'sahip' || ayarOku(d.db, 'rol') === 'calisan')) {
        const son = Date.parse(ayarOku(d.db, 'son_goruntu') ?? '1970-01-01T00:00:00Z');
        if (this.saat().getTime() - son >= (this.ayar.goruntuAraligiMs ?? 86_400_000)) {
          await e.goruntuGonder();
          ayarYaz(d.db, 'son_goruntu', this.saat().toISOString());
        }
      }
    } catch (x) {
      this.sonHata = x instanceof BulutHatasi && x.gecici ? `Buluta ulaşılamadı; kayıtlarınız bu bilgisayarda güvende, sonra tekrar denenecek (${x.message})` : (x as Error).message;
    }
    return this.durum();
  }

  private async sirlariSakla(s: CihazSirlari) {
    if (!(await this.kasa.yaz(SIR, JSON.stringify(s)))) throw new DefterHatasi('BULUT', 'Bulut anahtarı bilgisayarın kasasına yazılamadı; eşitleme açılmadı');
  }
  private async kasaYazilabilir() {
    if (!(await this.kasa.yaz('bulut-deneme', '1'))) throw new DefterHatasi('BULUT', 'Bilgisayarın güvenli kasasına yazılamıyor; bulut açılamaz');
  }
  private bagla(e: Esitleyici, adres: string) {
    ayarYaz(e.depo.db, 'adres', adres);
    this.e = e;
    this.sonHata = undefined;
    this.zamanlayiciKur();
  }
  private baglanmamis() { if (this.e) throw new DefterHatasi('BULUT', 'Bu veritabanı zaten buluta bağlı'); }
  private kurtarmaBilgisi() {
    const k = this.kurtarmaKaynagi?.bulutKurtarmaBilgisi();
    const f = firmaOku(this.depo());
    return k && f ? { vkn: f.vergiNo, ...k } : undefined;
  }

  /** İşletme sahibi eşitlemeyi açar. Kurtarma kaydı varsa (şifreli veritabanı) hemen yazılır. */
  async ac(adres: string, cihazAdi: string, kim: Kullanici): Promise<BulutDurumu> {
    this.sahip(kim); this.baglanmamis();
    const d = this.depo();
    if (!firmaOku(d)) throw new DefterHatasi('FIRMA', 'Önce firma bilgilerini girin; kurtarma vergi numarasıyla yapılır');
    await this.kasaYazilabilir();
    // Sırlar sunucu yanıt verir vermez kasaya: yerel veritabanı "bağlı" derken kasada sır yok durumu olmasın.
    const { esitleyici } = await Esitleyici.firmaAc(d, this.istemci(adres), cihazAdi, this.kurtarmaBilgisi(), s => this.sirlariSakla(s));
    this.bagla(esitleyici, adres);
    return this.esitle();
  }

  /** Davet koduyla katılır (müşavir ya da ikinci bilgisayar). Veritabanı boş olmalı. */
  async katil(adres: string, kod: string, cihazAdi: string, kim: Kullanici): Promise<BulutDurumu> {
    this.sahip(kim); this.baglanmamis();
    await this.kasaYazilabilir();
    const { esitleyici } = await Esitleyici.davetleKatil(this.depo(), this.istemci(adres), kod, cihazAdi, s => this.sirlariSakla(s));
    this.bagla(esitleyici, adres);
    return this.esitle();
  }

  /** Kaybolan bilgisayarın verisini buluttan geri getirir; kurtarma kaydı hemen bu bilgisayarın anahtarıyla yenilenir. */
  async kurtar(adres: string, vkn: string, kurtarmaKodu: string, cihazAdi: string, kim: Kullanici): Promise<BulutDurumu> {
    this.sahip(kim); this.baglanmamis();
    await this.kasaYazilabilir();
    const { esitleyici } = await Esitleyici.kurtar(this.depo(), this.istemci(adres), vkn, kurtarmaKodu, cihazAdi, s => this.sirlariSakla(s));
    this.bagla(esitleyici, adres);
    await this.kurtarmaGuncelle();
    return this.esitle();
  }

  /** Kurtarma anahtarı onaylanınca ya da yenilenince buluttaki kurtarma kaydını günceller (bağlı değilse bir şey yapmaz). */
  async kurtarmaGuncelle(): Promise<void> {
    if (!this.e || ayarOku(this.depo().db, 'rol') !== 'sahip') return;
    const k = this.kurtarmaBilgisi();
    if (k) await this.e.kurtarmaGuncelle(k);
  }

  private bagli(): Esitleyici { if (!this.e) throw new DefterHatasi('BULUT', 'Bulut eşitlemesi açık değil'); return this.e; }
  async davetOlustur(rol: 'musavir' | 'cihaz' | 'calisan', kim: Kullanici) { this.sahip(kim); return this.bagli().davetOlustur(rol); }
  async cihazlar() {
    const e = this.bagli();
    return (await e.cihazlar()).map(c => ({ ...c, onayli: e.onayliMi(c.id, c.acikAnahtar) }));
  }
  async anahtarVer(cihazId: string, parmakIzi: string, kim: Kullanici) { this.sahip(kim); await this.bagli().anahtarVer(cihazId, parmakIzi); this.degisti(); }
  /** İşletme sahibi, belge gönderebilecek WhatsApp numaralarını belirler (en çok 20). */
  async whatsappNumaralari(numaralar: readonly string[], kim: Kullanici) {
    this.sahip(kim);
    if (numaralar.length > 20) throw new DefterHatasi('ALAN', 'En çok 20 numara kaydedilir');
    const r = await this.bagli().whatsappNumaralari(numaralar);
    ayarYaz(this.depo().db, 'whatsapp_numaralar', JSON.stringify(r.kayitli));
    return r;
  }
  whatsappNumaralariOku(): string[] { const d = this.depoAl(); const v = d && ayarOku(d.db, 'whatsapp_numaralar'); return v ? JSON.parse(v) as string[] : []; }
  async cihazKaldir(cihazId: string, kim: Kullanici) { this.sahip(kim); await this.bagli().cihazKaldir(cihazId); this.degisti(); }
}
