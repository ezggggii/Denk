import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { join, basename } from 'node:path';
import { randomBytes } from 'node:crypto';
import { DefterHatasi, type Kullanici } from '../cekirdek/defter.ts';
import { SqliteDepo, type TamDepo } from '../depo/sqlite.ts';
import { BulutYoneticisi, type BulutDurumu, type SirKasasi, type YoneticiAyari } from '../bulut/yonetici.ts';
import { gorulebilirMukellefler, mukellefEkle, mukellefler, type Mukellef, type OfisBaglantisi } from './panel.ts';

/**
 * Mali müşavir ofisinde mükellef dosyaları (hizmet: musavir.panel, ayar.bulut).
 *
 * Her mükellefin defteri müşavirin bilgisayarında ayrı, şifreli bir veritabanı dosyasıdır (`<klasör>/<vkn>.denk`) ve
 * içeriği mükellefin kendi programından bulut eşitlemesiyle gelir: mükellef (işletme sahibi) Ayarlar > Bulut'tan "mali
 * müşavir" daveti oluşturur, müşavir bu kodu Mükellefler ekranında girer, mükellef müşavirin bilgisayarını parmak iziyle
 * onaylayınca defter gelir. Müşavirin yazdığı kayıt da aynı yoldan mükellefe döner. Bulut sunucusu veriyi okuyamaz.
 *
 * Dosya anahtarı: her mükellef dosyası için rastgele 32 baytlık anahtar bilgisayarın güvenli kasasında
 * (`mukellef-<vkn>-dosya`) durur. Kurtarma anahtarı yoktur, gerekmez: müşavirdeki dosya buluttaki defterin kopyasıdır;
 * kasa kaybolursa mükelleften yeni davet alınır ve defter yeniden gelir. Kasaya yazılamıyorsa dosya oluşturulmaz.
 *
 * Bir mükellefin dosyası açılamazsa (anahtar yok, dosya bozuk) yalnız o mükellefin satırı hata gösterir; ofis çalışır.
 * Ofisten bırakılan (pasif) mükellefin eşitlemesi durur, dosyası silinmez (VUK 253: saklama).
 */
export interface OfisAyari {
  /** Mükellef dosyalarının klasörü */
  klasor: string;
  /** Ofisin kendi veritabanı (kullanıcılar, mükellef listesi, çalışanlar); kilitliyse undefined */
  ofisDepo: () => TamDepo | undefined;
  /** Bilgisayarın güvenli kasası (dosya anahtarları ve her mükellefin bulut cihaz sırları) */
  kasa: SirKasasi;
  /** Mükellef dosyalarının bulut eşitleme ayarı */
  bulut?: Omit<YoneticiAyari, 'yetkiliRoller'>;
  /** Yalnız testte: dosyalar şifresiz açılır */
  sifresiz?: boolean;
}

interface Acik { depo: SqliteDepo; bulut: BulutYoneticisi }

/** Ofis kasasında her mükellefin sırları ayrı adla durur; mükellefin yöneticisi yalnız kendi adlarını görür. */
const onEkliKasa = (kasa: SirKasasi, on: string): SirKasasi => ({ oku: ad => kasa.oku(`${on}${ad}`), yaz: (ad, d) => kasa.yaz(`${on}${ad}`, d) });
const yetkili = (kim: Kullanici) => { if (kim.rol !== 'mali-musavir') throw new DefterHatasi('YETKI', 'Mükellef bağlantısını mali müşavir kurar'); };

export class MukellefDosyalari implements OfisBaglantisi {
  private readonly a: OfisAyari;
  private readonly acik = new Map<string, Acik>();
  private readonly hatalar = new Map<string, string>();
  private readonly baglaniyor = new Set<string>();

  constructor(a: OfisAyari) {
    this.a = a; // klasör ilk mükellef bağlanınca oluşturulur (işletme kipinde hiç oluşmaz)
  }

  /** Ofis veritabanı (motorun `ofis.depo`'su). Kilitliyse hata. */
  get depo(): TamDepo {
    const d = this.a.ofisDepo();
    if (!d) throw new DefterHatasi('KILITLI', 'Ofis veritabanı kilitli');
    return d;
  }

  private yol(m: Mukellef) {
    // Dosya adı kullanıcıdan gelebilir (Excel'den alma); klasör dışına çıkamaz.
    const ad = basename(m.dosya || `${m.vkn}.denk`);
    return join(this.a.klasor, ad);
  }
  private yonetici(vkn: string, depo: SqliteDepo) {
    // Dosya kapanınca (bırakma, program kapanışı) yarıda kalan eşitleme turu kapalı veritabanına dokunmaz.
    const depoAl = () => (depo.db.open ? depo : undefined);
    return new BulutYoneticisi(depoAl, onEkliKasa(this.a.kasa, `mukellef-${vkn}-`), { ...this.a.bulut, yetkiliRoller: ['mali-musavir'] });
  }

  /** Program açılışında: dosyası olan her etkin mükellefi açar ve eşitlemesini başlatır. Hata işi durdurmaz. */
  async baslat(): Promise<void> {
    const d = this.a.ofisDepo();
    if (!d) return;
    for (const m of mukellefler(d)) {
      if (this.acik.has(m.vkn) || !existsSync(this.yol(m))) continue;
      try {
        const depo = await this.dosyaAc(m, false);
        const bulut = this.yonetici(m.vkn, depo);
        this.acik.set(m.vkn, { depo, bulut });
        this.hatalar.delete(m.vkn);
        await bulut.baslat();
      } catch (e) { this.hatalar.set(m.vkn, (e as Error).message); }
    }
  }

  private async dosyaAc(m: Mukellef, yeni: boolean): Promise<SqliteDepo> {
    const yol = this.yol(m);
    if (yeni) mkdirSync(this.a.klasor, { recursive: true });
    if (this.a.sifresiz) return new SqliteDepo(yol);
    const ad = `mukellef-${m.vkn}-dosya`;
    if (yeni) {
      const anahtar = randomBytes(32);
      if (!(await this.a.kasa.yaz(ad, anahtar.toString('hex')))) throw new DefterHatasi('KASA', 'Dosya anahtarı bilgisayarın kasasına yazılamadı; mükellef dosyası oluşturulmadı');
      return new SqliteDepo(yol, { anahtar });
    }
    const h = await this.a.kasa.oku(ad);
    if (!h || !/^[0-9a-f]{64}$/.test(h)) throw new DefterHatasi('ANAHTAR', 'Dosyanın anahtarı bu bilgisayarın kasasında yok; mükelleften yeni davet kodu alıp yeniden bağlayın');
    return new SqliteDepo(yol, { anahtar: Buffer.from(h, 'hex') });
  }

  /** Mükellefin defterini döndürür (motor ve dönem kontrol tablosu). Açılmamışsa nedeniyle hata. */
  ac(m: Mukellef): TamDepo {
    const x = this.acik.get(m.vkn);
    if (x) return x.depo;
    throw new DefterHatasi('DOSYA', this.hatalar.get(m.vkn) ?? 'Defter bu bilgisayarda yok: mükelleften davet kodu alıp "Davetle bağla" ile bağlayın');
  }

  /**
   * Mükellefin davet koduyla defterini bağlar. Mükellef listede yoksa eklenir. Bağlantı kurulamazsa boş dosya silinir ve
   * (bu işlemde eklendiyse) mükellef listeden çıkarılır; yarım kayıt kalmaz.
   */
  async davetleBagla(g: { vkn: string; unvan?: string; adres: string; kod: string; cihazAdi: string }, kim: Kullanici, zaman = new Date()): Promise<BulutDurumu> {
    yetkili(kim);
    const ofis = this.depo;
    const vkn = g.vkn.replace(/\s/g, '');
    if (this.acik.has(vkn)) throw new DefterHatasi('BULUT', 'Bu mükellefin defteri zaten bağlı');
    // Aynı mükellef için iki bağlama aynı anda yürürse biri ötekinin anahtarını ezer ve dosyasını siler.
    if (this.baglaniyor.has(vkn)) throw new DefterHatasi('BULUT', 'Bu mükellef için bağlantı zaten kuruluyor; bitmesini bekleyin');
    this.baglaniyor.add(vkn);
    try {
      const var_ = mukellefler(ofis).find(x => x.vkn === vkn);
      // Denetimler listeye eklemeden önce: yarım kayıt kalmasın.
      const yol = this.yol(var_ ?? { vkn, unvan: '', dosya: `${vkn}.denk`, atananlar: [], eklenme: '', pasif: false });
      // Bu bilgisayarda açılamayan eski dosya (ör. kasadaki anahtarı kaybolmuş) silinmez, kenara alınır: kayıtlar saklanmalı
      // (VUK 253), bağlantı da yeniden kurulabilmeli. Defterin tamamı buluttan yeniden gelir.
      const yeniKayit = !var_;
      const m = var_ ?? mukellefEkle(ofis, { vkn, unvan: g.unvan ?? '', dosya: `${vkn}.denk` }, kim, zaman);
      try {
        if (existsSync(yol)) {
          const eski = `${yol}.eski-${zaman.toISOString().replace(/[:.]/g, '-')}`;
          for (const ek of ['', '-wal', '-shm']) if (existsSync(`${yol}${ek}`)) renameSync(`${yol}${ek}`, `${eski}${ek}`);
        }
      } catch (e) { if (yeniKayit) ofis.kartSil('ofis-mukellef', vkn); throw e; }
      let depo: SqliteDepo | undefined;
      try {
        depo = await this.dosyaAc(m, true);
        const bulut = this.yonetici(vkn, depo);
        const d = await bulut.katil(g.adres, g.kod, g.cihazAdi, kim);
        // Bağlantı sürerken mükellef bırakıldıysa dosya açık kalıp eşitlemeye devam etmesin.
        if (!mukellefler(ofis).some(x => x.vkn === vkn)) { bulut.durdur(); throw new DefterHatasi('BULUT', 'Mükellef bağlantı sırasında bırakıldı'); }
        this.acik.set(vkn, { depo, bulut });
        this.hatalar.delete(vkn);
        return d;
      } catch (e) {
        depo?.kapat();
        for (const ek of ['', '-wal', '-shm']) rmSync(`${yol}${ek}`, { force: true });
        if (yeniKayit) ofis.kartSil('ofis-mukellef', vkn);
        throw e;
      }
    } finally { this.baglaniyor.delete(vkn); }
  }

  /** Görülebilir mükelleflerin eşitleme durumu (tablodaki "Defter" sütunu). */
  durumlar(kim: Kullanici): Record<string, BulutDurumu & { dosya: boolean; hata?: string }> {
    return Object.fromEntries(gorulebilirMukellefler(this.depo, kim).map(m => {
      const x = this.acik.get(m.vkn);
      const h = this.hatalar.get(m.vkn);
      return [m.vkn, { ...(x ? x.bulut.durum() : { bagli: false, durum: 'kapali' as const, bekleyen: 0 }), dosya: !!x, ...(h ? { hata: h } : {}) }];
    }));
  }

  async esitle(vkn: string, kim: Kullanici): Promise<BulutDurumu> {
    if (!gorulebilirMukellefler(this.depo, kim).some(m => m.vkn === vkn)) throw new DefterHatasi('YETKI', 'Bu mükellef size atanmamış');
    const x = this.acik.get(vkn);
    if (!x) throw new DefterHatasi('BULUT', 'Bu mükellefin defteri bağlı değil');
    return x.bulut.esitle();
  }

  /** Mükellefe özel kasa: o mükellefin entegratör anahtarı gibi sırlar (ofisin kendi sırlarından ayrı). */
  kasa(vkn: string): SirKasasi { return onEkliKasa(this.a.kasa, `mukellef-${vkn}-`); }

  /** Müşavir mükellef defterine yazınca: kısa bekleyip eşitler. */
  degisti(vkn: string) { this.acik.get(vkn)?.bulut.degisti(); }

  /** Mükellef bırakılınca eşitleme durur; dosya kapanır ama silinmez. */
  birakildi(vkn: string) {
    const x = this.acik.get(vkn);
    if (!x) return;
    x.bulut.durdur(); x.depo.kapat(); this.acik.delete(vkn);
  }

  kapat() { for (const vkn of [...this.acik.keys()]) this.birakildi(vkn); }
}
