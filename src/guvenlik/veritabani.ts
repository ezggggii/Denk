import { existsSync, renameSync, rmSync } from 'node:fs';
import { DefterHatasi, type Kullanici } from '../cekirdek/defter.ts';
import { SqliteDepo, sifresizMi, veritabaniSifrele, AnahtarHatasi } from '../depo/sqlite.ts';
import {
  type AnahtarDosyasi, anahtarCoz, anahtarDosyasiOku, anahtarDosyasiYaz, anahtarDosyasiYolu, anahtarSar, kurtarmaAnahtariUret, parmakIzi, veriAnahtariUret,
} from './anahtar.ts';

/** Bilgisayarın güvenli kasası (Windows Kimlik Bilgisi Yöneticisi, macOS Anahtar Zinciri, Linux Secret Service). */
export interface AnahtarKasasi {
  /** Anahtarı kasaya yazar; kasa yoksa ya da yazamazsa false. */
  kaydet(anahtar: Buffer): Promise<boolean>;
}

export interface GuvenlikDurumu {
  /** Veritabanı açılamadı: kasada anahtar yok ya da uymuyor; kurtarma anahtarı gerekli */
  kilitli: boolean;
  sifreli: boolean;
  /** Kurtarma anahtarı henüz gösterilip onaylanmadı */
  kurtarmaOnayBekliyor: boolean;
  /** Eski şifresiz dosya, kurtarma anahtarı onaylanınca şifrelenecek */
  sifrelemeBekliyor: boolean;
  /** Anahtar bilgisayarın kasasına yazılamadı: her açılışta kurtarma anahtarı istenecek */
  kasaYok: boolean;
}

/** Kasa yokken yenilenen, henüz onaylanmamış kurtarma kodunun anahtar dosyası */
const bekleyenYolu = (yol: string) => `${anahtarDosyasiYolu(yol)}.bekleyen`;

interface KurtarmaKarti { onaylandi: boolean; tarih?: string; kim?: string; parmakIzi: string }
const KART = 'guvenlik', KURTARMA = 'kurtarma';

/**
 * Şifreli veritabanının açılışı ve anahtar yaşam döngüsü (hizmet: ayar.guvenlik).
 *
 *  - Yeni kurulum: veri anahtarı ve kurtarma anahtarı üretilir, anahtar dosyası yazılır, veritabanı şifreli oluşturulur.
 *  - Eski şifresiz dosya: veri kaybı riskine karşı şifreleme ancak anahtar kasaya yazıldıysa hemen yapılır; kasa yoksa
 *    işletme sahibi kurtarma anahtarını yazıp onaylayınca yapılır. Sıra her zaman: önce anahtar dosyası, sonra şifreleme.
 *  - Kasada anahtar yok ya da uymuyorsa program kilitli açılır; kurtarma anahtarıyla açılır ve anahtar kasaya yeniden yazılır.
 *  - Kurtarma anahtarı yalnız bellekte durur ve yalnız işletme sahibine gösterilir; onaylanmadan program kapanırsa sonraki
 *    açılışta yeni kod üretilir. İşletme sahibi kodu istediği an yenileyebilir.
 *  - Kasa yoksa yenilenen kod önce ".anahtar.bekleyen" dosyasına yazılır, onaylanınca ".anahtar"ın yerine geçer: kod
 *    görülmeden program kapanırsa onaylı eski kod geçerli kalır (tek açılış yolu o koddur).
 */
export class GuvenliVeritabani {
  depo: SqliteDepo | null = null;
  private anahtar: Buffer | undefined;
  private gosterilecekKod: string | undefined;
  private sifrelemeBekliyor = false;
  private kasaYok = false;

  readonly yol: string;
  private readonly kasa: AnahtarKasasi;
  private readonly saat: () => Date;
  private constructor(yol: string, kasa: AnahtarKasasi, saat: () => Date) { this.yol = yol; this.kasa = kasa; this.saat = saat; }

  static async ac(yol: string, kasadakiAnahtar: Buffer | undefined, kasa: AnahtarKasasi, saat: () => Date = () => new Date()): Promise<GuvenliVeritabani> {
    const v = new GuvenliVeritabani(yol, kasa, saat);
    const dosyaYolu = anahtarDosyasiYolu(yol);
    // Onaylanmamış yenileme artığı: geçerli kod hâlâ .anahtar'daki
    rmSync(bekleyenYolu(yol), { force: true });
    if (!existsSync(yol)) {
      // Yeni kurulum
      const anahtar = veriAnahtariUret(), kod = kurtarmaAnahtariUret();
      anahtarDosyasiYaz(dosyaYolu, anahtarSar(anahtar, kod, saat()));
      v.kasaYok = !(await kasa.kaydet(anahtar));
      v.anahtar = anahtar; v.gosterilecekKod = kod;
      if (!v.kasaYok) {
        v.depo = new SqliteDepo(yol, { anahtar });
        v.kurtarmaKartiYaz(false);
        v.denetim('Sistem', 'veritabanı şifreli oluşturuldu', `parmak izi ${parmakIzi(anahtar)}`);
      } else {
        // Kasa yok: tek açılış yolu henüz görülmemiş kod. Kod onaylanmadan kapanırsa kilitlenmesin diye eski şifresiz dosya
        // gibi davranılır; şifreleme onayda yapılır, sonraki açılışta onaylanmamışsa yeni anahtar ve kod üretilir.
        v.depo = new SqliteDepo(yol);
        v.sifrelemeBekliyor = true;
        v.kurtarmaKartiYaz(false);
      }
      return v;
    }
    if (sifresizMi(yol)) {
      // Eski şifresiz kurulum: anahtar dosyası önce, şifreleme sonra.
      const anahtar = veriAnahtariUret(), kod = kurtarmaAnahtariUret();
      anahtarDosyasiYaz(dosyaYolu, anahtarSar(anahtar, kod, saat()));
      v.anahtar = anahtar; v.gosterilecekKod = kod;
      v.kasaYok = !(await kasa.kaydet(anahtar));
      if (!v.kasaYok) {
        veritabaniSifrele(yol, anahtar);
        v.depo = new SqliteDepo(yol, { anahtar });
        v.denetim('Sistem', 'eski şifresiz veritabanı şifrelendi', `parmak izi ${parmakIzi(anahtar)}`);
      } else {
        v.depo = new SqliteDepo(yol);
        v.sifrelemeBekliyor = true;
      }
      v.kurtarmaKartiYaz(false);
      return v;
    }
    // Şifreli dosya
    if (kasadakiAnahtar) {
      try {
        v.depo = new SqliteDepo(yol, { anahtar: kasadakiAnahtar });
        v.anahtar = kasadakiAnahtar;
        const k = v.depo.kart<KurtarmaKarti>(KART, KURTARMA);
        if (k && !k.onaylandi) v.yeniKodUret('Sistem'); // önceki kod gösterilmeden kapanmış
        return v;
      } catch (e) { if (!(e instanceof AnahtarHatasi)) throw e; }
    }
    if (!anahtarDosyasiOku(dosyaYolu)) throw new DefterHatasi('ANAHTAR', `Veritabanı şifreli ama anahtar dosyası (${dosyaYolu}) yok; yedekten geri dönün`);
    return v; // kilitli
  }

  durum(): GuvenlikDurumu {
    const k = this.depo?.kart<KurtarmaKarti>(KART, KURTARMA);
    return { kilitli: !this.depo, sifreli: !!this.depo?.sifreli, kurtarmaOnayBekliyor: !!this.depo && !!k && !k.onaylandi, sifrelemeBekliyor: this.sifrelemeBekliyor, kasaYok: this.kasaYok };
  }

  /** Kilitli veritabanını kurtarma anahtarıyla açar ve anahtarı kasaya yeniden yazar. */
  async kilitAc(kod: string): Promise<void> {
    if (this.depo) return;
    const d = anahtarDosyasiOku(anahtarDosyasiYolu(this.yol));
    if (!d) throw new DefterHatasi('ANAHTAR', 'Anahtar dosyası yok');
    const anahtar = anahtarCoz(d, kod);
    this.depo = new SqliteDepo(this.yol, { anahtar });
    this.anahtar = anahtar;
    this.kasaYok = !(await this.kasa.kaydet(anahtar));
    this.denetim('Sistem', 'veritabanı kurtarma anahtarıyla açıldı', this.kasaYok ? 'anahtar kasaya yazılamadı' : 'anahtar kasaya yeniden yazıldı');
  }

  /** Gösterilmeyi bekleyen kurtarma anahtarı; yalnız işletme sahibi görür. */
  kurtarmaKodu(kim: Kullanici): string | undefined {
    if (kim.rol !== 'sahip') throw new DefterHatasi('YETKI', 'Kurtarma anahtarını yalnız işletme sahibi görür');
    return this.gosterilecekKod;
  }

  /** İşletme sahibi kodu yazdığını onaylar; bekleyen şifreleme varsa şimdi yapılır. */
  kurtarmaOnayla(kim: Kullanici): void {
    if (kim.rol !== 'sahip') throw new DefterHatasi('YETKI', 'Kurtarma anahtarını yalnız işletme sahibi onaylar');
    if (!this.depo || !this.anahtar || !this.gosterilecekKod) throw new DefterHatasi('KURTARMA', 'Onaylanacak kurtarma anahtarı yok');
    // Kasa yokken yenilenen kod: onaylanınca eskisinin yerine geçer
    if (existsSync(bekleyenYolu(this.yol))) renameSync(bekleyenYolu(this.yol), anahtarDosyasiYolu(this.yol));
    if (this.sifrelemeBekliyor) {
      this.depo.kapat();
      veritabaniSifrele(this.yol, this.anahtar);
      this.depo = new SqliteDepo(this.yol, { anahtar: this.anahtar });
      this.sifrelemeBekliyor = false;
      this.denetim(`${kim.ad} (${kim.rol})`, 'eski şifresiz veritabanı şifrelendi', `parmak izi ${parmakIzi(this.anahtar)}`);
    }
    this.gosterilecekKod = undefined;
    this.kurtarmaKartiYaz(true, kim);
    this.denetim(`${kim.ad} (${kim.rol})`, 'kurtarma anahtarı onaylandı', '');
  }

  /**
   * Yeni kurtarma anahtarı üretir; bu veritabanı için eski kodun yerine geçer (kasa yoksa onaylanınca). Eski yedekler
   * yanlarındaki anahtar dosyasıyla eski kodla açılmaya devam eder. İşletme sahibi; kod onaylanana kadar uyarı sürer.
   */
  kurtarmaYenile(kim: Kullanici): string {
    if (kim.rol !== 'sahip') throw new DefterHatasi('YETKI', 'Kurtarma anahtarını yalnız işletme sahibi yeniler');
    return this.yeniKodUret(`${kim.ad} (${kim.rol})`);
  }

  /**
   * Bulut kurtarma kaydı için anahtar dosyası (kurtarma koduyla sarılı) ve veri anahtarı. Yalnız motorun bulut yöneticisi
   * kullanır; veri anahtarı buluta gitmez, yalnız ondan türetilen kurtarma anahtar çiftinin açık yarısı gider.
   */
  bulutKurtarmaBilgisi(): { anahtarDosyasi: AnahtarDosyasi; veriAnahtari: Buffer } | undefined {
    if (!this.anahtar) return undefined;
    const d = anahtarDosyasiOku(anahtarDosyasiYolu(this.yol));
    return d ? { anahtarDosyasi: d, veriAnahtari: this.anahtar } : undefined;
  }

  kapat() { this.depo?.kapat(); this.depo = null; }

  private yeniKodUret(kim: string): string {
    if (!this.anahtar || !this.depo) throw new DefterHatasi('ANAHTAR', 'Veritabanı açık değil');
    const kod = kurtarmaAnahtariUret();
    // Kasa yoksa veritabanı yalnız onaylı kodla açılır; yeni kod onaylanana kadar eskisinin yerine yazılmaz.
    anahtarDosyasiYaz(this.kasaYok ? bekleyenYolu(this.yol) : anahtarDosyasiYolu(this.yol), anahtarSar(this.anahtar, kod, this.saat()));
    this.gosterilecekKod = kod;
    this.kurtarmaKartiYaz(false);
    this.denetim(kim, 'kurtarma anahtarı yenilendi', this.kasaYok ? 'eski kod yeni kod onaylanana kadar geçerli; eski yedekler eski kodla açılır' : 'eski kod bu veritabanında geçersiz; eski yedekler eski kodla açılır');
    return kod;
  }
  private kurtarmaKartiYaz(onaylandi: boolean, kim?: Kullanici) {
    this.depo!.kartYaz<KurtarmaKarti>(KART, KURTARMA, { onaylandi, parmakIzi: parmakIzi(this.anahtar!), ...(onaylandi ? { tarih: this.saat().toISOString(), kim: kim!.id } : {}) });
  }
  private denetim(kim: string, islem: string, ayrinti: string) {
    this.depo?.denetimEkle({ zaman: this.saat().toISOString(), kim, islem, ayrinti });
  }
}
