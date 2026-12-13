import { createHash } from 'node:crypto';
import { anaHesap } from './hesapPlani.ts';
import { oranla, type Kurus } from './para.ts';

export type Rol = 'sahip' | 'calisan' | 'mali-musavir' | 'salt-okunur' | 'asistan' | 'sistem';

export interface Kullanici { id: string; ad: string; rol: Rol }

/** Dövizli satırın döviz bilgisi. Defter tutarı her zaman TL'dir; döviz tutarı ve kur yanında saklanır (VUK 215, 280). */
export interface DovizBilgisi {
  /** ISO 4217 kodu: USD, EUR, GBP... (TRY olamaz) */
  birim: string;
  /** Döviz tutarı, dövizin kuruşu (sent) cinsinden. */
  tutar: bigint;
  /** Kur, ondalık metin: "34.5678". Kayan nokta kullanılmaz. */
  kur: string;
  /** Kurun nereden alındığı: "TCMB 2026/230 (2026-11-27) doviz-alis" gibi. Elle girilen kurda boş. */
  kaynak?: string;
}

export interface FisSatiri {
  hesap: string;
  borc: Kurus;
  alacak: Kurus;
  aciklama?: string;
  doviz?: DovizBilgisi;
  /** KDV satırlarında (191, 391) bu KDV'nin matrahı: beyanname ve listeler defterden bire bir üretilir. */
  kdvMatrahi?: Kurus;
}

/** Döviz tutarı × kur, yarım kuruş sıfırdan uzağa yuvarlanmış TL kuruş. */
export function dovizTL(d: DovizBilgisi): Kurus {
  const [tam, kesir = ''] = d.kur.split('.');
  return oranla(d.tutar, BigInt(tam! + kesir), 10n ** BigInt(kesir.length));
}

export interface FisGirdisi {
  tarih: string; // ISO YYYY-MM-DD
  aciklama: string;
  satirlar: FisSatiri[];
  /** Fişi doğuran belge: fatura no, banka hareketi vb. */
  kaynakBelge?: string;
  /** Asistan önerisinden geldiyse güven skoru (0-100). */
  asistanGuveni?: number;
}

export interface Fis extends FisGirdisi {
  yevmiyeNo: number;
  kaydeden: string;
  kayitZamani: string;
  /** Bu fiş başka bir fişi iptal ediyorsa onun yevmiye no'su. */
  tersKayitOlduguFis?: number;
  /** Bu fişi iptal eden fişin yevmiye no'su. */
  iptalEdenFis?: number;
  oncekiOzet: string;
  ozet: string;
}

export interface DenetimKaydi {
  zaman: string;
  kim: string;
  islem: string;
  ayrinti: string;
}

/** Saklama katmanı. Şimdilik bellek; sonra SQLite (masaüstü) ve PostgreSQL (bulut) aynı arayüzü uygular. */
export interface Depo {
  fisler(): readonly Fis[];
  fisEkle(f: Fis): void;
  fisIsaretle(yevmiyeNo: number, iptalEden: number): void;
  kilitliDonemler(): ReadonlySet<string>;
  donemKilitle(donem: string): void;
  donemAc(donem: string): void;
  denetimEkle(k: DenetimKaydi): void;
  denetimKayitlari(): readonly DenetimKaydi[];
  /** Varsa: fiş ve denetim kaydı tek işlemde yazılır, biri olmadan öteki kalmaz. */
  islemde?<T>(f: () => T): T;
  /** Bu depo bulut çalışanınınsa true: fişleri BULUT_BOLGESI üstünde numaralanır (bkz. BULUT_BOLGESI). */
  bulutBolgesi?: boolean;
}

/**
 * Bulut çalışanının yevmiye numaraları bu sayının üstünden başlar (kullanıcı kararı 2026-12-10, bilgisayar kapalıyken
 * çalışma). Bilgisayar internetsizken fiş yazarken bulut çalışanı da (ör. planlı fatura) fiş yazarsa iki taraf aynı
 * numarayı kullanmasın diye iki ayrı numara bölgesi vardır; her bölgenin kendi özet zinciri olur. Bu numara iç kimliktir:
 * yasal yevmiye madde numarası e-Defter ve yevmiye dökümünde tarih sırasıyla yeniden verilir (src/edefter/edefter.ts
 * maddeNumaralari), bu yüzden bölgeler yasal sırayı bozmaz.
 */
export const BULUT_BOLGESI = 1_000_000_000;
const bolgesi = (no: number) => no > BULUT_BOLGESI;

export class BellekDepo implements Depo {
  private f: Fis[] = [];
  private kilit = new Set<string>();
  private d: DenetimKaydi[] = [];
  fisler() { return this.f; }
  fisEkle(f: Fis) { this.f.push(f); }
  fisIsaretle(no: number, iptalEden: number) { const f = this.f.find(x => x.yevmiyeNo === no); if (f) f.iptalEdenFis = iptalEden; }
  kilitliDonemler() { return this.kilit; }
  donemKilitle(d: string) { this.kilit.add(d); }
  donemAc(d: string) { this.kilit.delete(d); }
  denetimEkle(k: DenetimKaydi) { this.d.push(k); }
  denetimKayitlari() { return this.d; }
}

export class DefterHatasi extends Error {
  readonly kod: string;
  constructor(kod: string, mesaj: string) { super(mesaj); this.kod = kod; this.name = 'DefterHatasi'; }
}

const BASLANGIC_OZETI = '0'.repeat(64);
const donemi = (tarih: string) => tarih.slice(0, 7);
// Date.parse 2026-02-30'u 2026-03-02'ye kaydırır; takvimde olmayan gün de reddedilsin diye geri yazıp karşılaştırılır.
const gecerliTarih = (t: string) => /^\d{4}-\d{2}-\d{2}$/.test(t) && !Number.isNaN(Date.parse(t)) && new Date(`${t}T00:00:00Z`).toISOString().slice(0, 10) === t;
/** e-Defter kayıtlarının kart türü (src/edefter/edefter.ts KART ile aynı; döngüsel içe aktarmayı önlemek için burada yazılı). */
const EDEFTER_KARTI = 'edefter';

function ozetle(onceki: string, f: Omit<Fis, 'ozet' | 'iptalEdenFis'>): string {
  const govde = JSON.stringify({
    onceki, no: f.yevmiyeNo, tarih: f.tarih, aciklama: f.aciklama, kaynak: f.kaynakBelge ?? null,
    ters: f.tersKayitOlduguFis ?? null, kaydeden: f.kaydeden, zaman: f.kayitZamani,
    satirlar: f.satirlar.map(s => [s.hesap, s.borc.toString(), s.alacak.toString(), s.aciklama ?? '',
      ...(s.doviz ? [s.doviz.birim, s.doviz.tutar.toString(), s.doviz.kur, ...(s.doviz.kaynak ? [s.doviz.kaynak] : [])] : []),
      ...(s.kdvMatrahi !== undefined ? ['M', s.kdvMatrahi.toString()] : [])]),
  });
  return createHash('sha256').update(govde).digest('hex');
}

const YAZABILIR: ReadonlySet<Rol> = new Set(['sahip', 'calisan', 'mali-musavir', 'sistem']);

/**
 * Yevmiye defteri. Kurallar:
 * - Her fişte borç toplamı = alacak toplamı, en az iki satır, tutarlar pozitif.
 * - Fiş silinmez, değiştirilmez; yanlış fiş ters kayıtla iptal edilir.
 * - Kilitli döneme fiş girilemez; dönemi yalnız mali müşavir açar, gerekçe zorunlu.
 * - Her fiş bir öncekinin özetini içerir; zincir bozulursa dogrula() bulur.
 * - Asistan doğrudan fiş kaydedemez; önerisi bir kişi tarafından kaydedilir.
 */
export class Defter {
  private readonly depo: Depo;
  private readonly saat: () => Date;

  constructor(depo: Depo = new BellekDepo(), saat: () => Date = () => new Date()) {
    this.depo = depo;
    this.saat = saat;
  }

  private denetim(kim: Kullanici, islem: string, ayrinti: string) {
    this.depo.denetimEkle({ zaman: this.saat().toISOString(), kim: `${kim.ad} (${kim.rol})`, islem, ayrinti });
  }

  /** `eskiHesaplar`: ters kayıtta asıl fişin hesapları (plandan sonradan çıkan bir hesaptaki eski kayıt da iptal edilebilsin). */
  private dogrula_(g: FisGirdisi, eskiHesaplar?: ReadonlySet<string>) {
    if (!gecerliTarih(g.tarih)) throw new DefterHatasi('TARIH', `Geçersiz tarih: ${g.tarih}`);
    if (!g.aciklama.trim()) throw new DefterHatasi('ACIKLAMA', 'Fiş açıklaması boş olamaz');
    if (g.satirlar.length < 2) throw new DefterHatasi('SATIR', 'Fişte en az iki satır olmalı');
    let borc = 0n, alacak = 0n;
    for (const s of g.satirlar) {
      if (!anaHesap(s.hesap) && !eskiHesaplar?.has(s.hesap)) throw new DefterHatasi('HESAP', `Hesap planında yok: ${s.hesap}`);
      if (s.borc < 0n || s.alacak < 0n) throw new DefterHatasi('NEGATIF', `Negatif tutar: ${s.hesap}`);
      if ((s.borc === 0n) === (s.alacak === 0n)) throw new DefterHatasi('TARAF', `Satır ya borç ya alacak olmalı: ${s.hesap}`);
      if (s.doviz) {
        const d = s.doviz;
        if (!/^[A-Z]{3}$/.test(d.birim) || d.birim === 'TRY') throw new DefterHatasi('DOVIZ', `Geçersiz döviz birimi: ${d.birim}`);
        if (!/^\d{1,6}(\.\d{1,8})?$/.test(d.kur) || /^0+(\.0*)?$/.test(d.kur)) throw new DefterHatasi('DOVIZ', `Geçersiz kur: ${d.kur}`);
        if (d.tutar <= 0n) throw new DefterHatasi('DOVIZ', `Döviz tutarı pozitif olmalı: ${s.hesap}`);
        const tl = s.borc + s.alacak, hesaplanan = dovizTL(d);
        if (tl - hesaplanan > 1n || hesaplanan - tl > 1n) throw new DefterHatasi('DOVIZ', `${s.hesap}: TL tutarı döviz × kur ile tutmuyor (${hesaplanan} beklenirdi)`);
      }
      if (s.kdvMatrahi !== undefined && (s.kdvMatrahi < 0n || !/^(191|391)(\.|$)/.test(s.hesap))) throw new DefterHatasi('KDV_MATRAHI', `KDV matrahı yalnız 191/391 satırında ve eksi olmadan yazılır: ${s.hesap}`);
      borc += s.borc; alacak += s.alacak;
    }
    if (borc !== alacak) throw new DefterHatasi('DENGE', `Borç (${borc}) ve alacak (${alacak}) eşit değil`);
    if (this.depo.kilitliDonemler().has(donemi(g.tarih))) throw new DefterHatasi('KILITLI', `${donemi(g.tarih)} dönemi kilitli`);
  }

  private yaz(g: FisGirdisi, kim: Kullanici, tersKayitOlduguFis?: number): Fis {
    const bulut = this.depo.bulutBolgesi === true;
    const onceki = [...this.depo.fisler()].reverse().find(f => bolgesi(f.yevmiyeNo) === bulut);
    const taslak = {
      ...g,
      satirlar: g.satirlar.map(s => ({ ...s, ...(s.doviz ? { doviz: { ...s.doviz } } : {}) })),
      yevmiyeNo: (onceki?.yevmiyeNo ?? (bulut ? BULUT_BOLGESI : 0)) + 1,
      kaydeden: kim.id,
      kayitZamani: this.saat().toISOString(),
      tersKayitOlduguFis,
      oncekiOzet: onceki?.ozet ?? BASLANGIC_OZETI,
    };
    const fis: Fis = { ...taslak, ozet: ozetle(taslak.oncekiOzet, taslak) };
    this.depo.fisEkle(fis);
    return fis;
  }

  private islemde<T>(f: () => T): T { return this.depo.islemde ? this.depo.islemde(f) : f(); }

  kaydet(g: FisGirdisi, kim: Kullanici): Fis {
    if (!YAZABILIR.has(kim.rol)) throw new DefterHatasi('YETKI', `${kim.rol} rolü fiş kaydedemez`);
    this.dogrula_(g);
    return this.islemde(() => {
      const f = this.yaz(g, kim);
      this.denetim(kim, 'fiş kaydı', `#${f.yevmiyeNo} ${f.aciklama}${g.asistanGuveni !== undefined ? ` · asistan önerisi, güven %${g.asistanGuveni}` : ''}`);
      return f;
    });
  }

  /** Bir fişi silmeden iptal eder: borç ve alacakları yer değiştirmiş yeni bir fiş yazar. */
  tersKayit(yevmiyeNo: number, tarih: string, gerekce: string, kim: Kullanici): Fis {
    if (!YAZABILIR.has(kim.rol)) throw new DefterHatasi('YETKI', `${kim.rol} rolü ters kayıt yapamaz`);
    if (!gerekce.trim()) throw new DefterHatasi('GEREKCE', 'Ters kayıt için gerekçe zorunlu');
    const asil = this.depo.fisler().find(f => f.yevmiyeNo === yevmiyeNo);
    if (!asil) throw new DefterHatasi('BULUNAMADI', `#${yevmiyeNo} yok`);
    if (asil.iptalEdenFis) throw new DefterHatasi('ZATEN_IPTAL', `#${yevmiyeNo} zaten #${asil.iptalEdenFis} ile iptal edildi`);
    if (asil.tersKayitOlduguFis) throw new DefterHatasi('TERSIN_TERSI', 'Ters kayıt fişi tekrar ters kayıtla iptal edilemez; yeni doğru fiş girilmeli');
    const g: FisGirdisi = {
      tarih, aciklama: `İptal: #${yevmiyeNo} · ${gerekce}`, kaynakBelge: asil.kaynakBelge,
      satirlar: asil.satirlar.map(s => ({ hesap: s.hesap, borc: s.alacak, alacak: s.borc, ...(s.aciklama !== undefined ? { aciklama: s.aciklama } : {}), ...(s.doviz ? { doviz: { ...s.doviz } } : {}), ...(s.kdvMatrahi !== undefined ? { kdvMatrahi: s.kdvMatrahi } : {}) })),
    };
    this.dogrula_(g, new Set(asil.satirlar.map(s => s.hesap)));
    // İptal, iptal ettiği fişten önceki bir güne yazılamaz (yevmiye sırası ve dönem bakiyeleri bozulur).
    if (tarih < asil.tarih) throw new DefterHatasi('TARIH', `Ters kayıt tarihi (${tarih}) asıl fişin tarihinden (${asil.tarih}) önce olamaz`);
    return this.islemde(() => {
      const f = this.yaz(g, kim, yevmiyeNo);
      this.depo.fisIsaretle(yevmiyeNo, f.yevmiyeNo);
      this.denetim(kim, 'ters kayıt', `#${yevmiyeNo} → #${f.yevmiyeNo} · ${gerekce}`);
      return f;
    });
  }

  donemKilitle(donem: string, kim: Kullanici, gerekce: string) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(donem)) throw new DefterHatasi('DONEM', `Geçersiz dönem: ${donem}`);
    if (kim.rol !== 'mali-musavir' && kim.rol !== 'sistem') throw new DefterHatasi('YETKI', 'Dönemi yalnız mali müşavir veya sistem kilitler');
    this.depo.donemKilitle(donem);
    this.denetim(kim, 'dönem kilidi', `${donem} · ${gerekce}`);
  }

  donemAc(donem: string, kim: Kullanici, gerekce: string) {
    if (kim.rol !== 'mali-musavir') throw new DefterHatasi('YETKI', 'Kilitli dönemi yalnız mali müşavir açabilir');
    if (!gerekce.trim()) throw new DefterHatasi('GEREKCE', 'Dönem açmak için gerekçe zorunlu');
    // Beratı alınmış ayın yevmiye numaraları GİB'e gitti; dönem açılıp fiş eklenirse defter beratla tutmaz.
    const kartlar = this.depo as Depo & { kart?: <T>(tur: string, anahtar: string) => T | undefined };
    if (typeof kartlar.kart === 'function' && kartlar.kart<{ durum?: string }>(EDEFTER_KARTI, donem)?.durum === 'berat-alindi')
      throw new DefterHatasi('BERAT', `${donem} döneminin e-Defter beratı alındı; dönem açılamaz, düzeltme sonraki aya kayıtla yapılır`);
    this.depo.donemAc(donem);
    this.denetim(kim, 'dönem açma', `${donem} · ${gerekce}`);
  }

  fisler(): readonly Fis[] { return this.depo.fisler(); }
  denetimKayitlari(): readonly DenetimKaydi[] { return this.depo.denetimKayitlari(); }

  /** Özet zincirini baştan sona kontrol eder (bilgisayar ve bulut bölgesi ayrı zincir). Bozuk ilk fişin numarasını döndürür; sağlamsa null. */
  dogrula(): number | null {
    const onceki = [BASLANGIC_OZETI, BASLANGIC_OZETI];
    for (const f of this.depo.fisler()) {
      const b = bolgesi(f.yevmiyeNo) ? 1 : 0;
      if (f.oncekiOzet !== onceki[b] || ozetle(onceki[b]!, f) !== f.ozet) return f.yevmiyeNo;
      onceki[b] = f.ozet;
    }
    return null;
  }
}
