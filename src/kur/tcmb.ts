import type { DovizBilgisi } from '../cekirdek/defter.ts';
import type { KartDepo } from '../depo/sqlite.ts';

/**
 * TCMB gösterge niteliğindeki döviz kurları (hizmetler: fatura.dovizli, banka.hesap, banka.virman).
 *
 * Kaynak: https://www.tcmb.gov.tr/kurlar/today.xml (bugünün bülteni) ve
 * https://www.tcmb.gov.tr/kurlar/YYYYMM/GGAAYYYY.xml (geçmiş bültenler). TCMB her iş günü 15:30'da yayımlar;
 * hafta sonu ve resmî tatilde bülten yoktur.
 *
 * Kurallar:
 * - Kur metin olarak saklanır, kayan nokta kullanılmaz. TCMB 100 birim için verdiği kurları (JPY gibi)
 *   1 birime çevirirken ondalık kaydırılır, yuvarlama yapılmaz.
 * - İşlem kuru: işlem gününden ÖNCEKİ son yayımlanan bülten (o gün 15:30 öncesi ve tatil günleri de böylece doğru çözülür).
 *   Hangi gün ve hangi kurun (alış/satış) kullanılacağı araştırma kuyruğu madde 15 ile kesinleşecek.
 * - VUK 280: değerlemede TCMB döviz alış kuru. Varsayılan kur türü döviz alış.
 * - Alınan her bülten veritabanına aynen saklanır; internet yokken önbellekten çalışır, fişe bülten numarası yazılır.
 */
export type KurTuru = 'doviz-alis' | 'doviz-satis' | 'efektif-alis' | 'efektif-satis';

export interface DovizKuru {
  kod: string;
  ad: string;
  /** TCMB'nin kuru verdiği birim (çoğunlukla 1, JPY için 100) */
  birim: number;
  /** 1 birim için kurlar, ondalık metin. Efektif kurlar bazı dövizlerde yayımlanmaz. */
  dovizAlis?: string;
  dovizSatis?: string;
  efektifAlis?: string;
  efektifSatis?: string;
}

export interface KurBulteni {
  /** ISO tarih (bültenin yayımlandığı gün) */
  tarih: string;
  bultenNo: string;
  kurlar: Record<string, DovizKuru>;
  kaynak: string;
  alinmaZamani: string;
}

export class KurHatasi extends Error {
  readonly kod: string;
  constructor(kod: string, mesaj: string) { super(mesaj); this.kod = kod; this.name = 'KurHatasi'; }
}

const ADRES = 'https://www.tcmb.gov.tr/kurlar';
export const bugunAdresi = () => `${ADRES}/today.xml`;
export const arsivAdresi = (tarih: string) => { const [y, a, g] = tarih.split('-'); return `${ADRES}/${y}${a}/${g}${a}${y}.xml`; };

/** "34.5678" / 100 → "0.345678": ondalığı kaydırır, yuvarlamaz, TCMB'nin hanelerini korur. */
export function birimeBol(kur: string, birim: number): string {
  if (!/^\d+(\.\d+)?$/.test(kur)) throw new KurHatasi('BICIM', `Kur biçimi hatalı: ${kur}`);
  const k = Math.log10(birim);
  if (!Number.isInteger(k) || k < 0) throw new KurHatasi('BIRIM', `Beklenmeyen birim: ${birim}`);
  const [tam, kesir = ''] = kur.split('.');
  const rakam = (tam! + kesir).replace(/^0+(?=\d)/, '');
  const ondalik = kesir.length + k;
  const dolgulu = rakam.padStart(ondalik + 1, '0');
  const sonuc = `${dolgulu.slice(0, -ondalik || undefined)}${ondalik ? '.' + dolgulu.slice(-ondalik) : ''}`;
  return sonuc; // TCMB'nin yazdığı haneler korunur
}

const etiket = (blok: string, ad: string) => {
  const m = new RegExp(`<${ad}>\\s*([^<]*?)\\s*</${ad}>`).exec(blok);
  return m && m[1] ? m[1] : undefined;
};

/** TCMB XML bültenini okur. Beklenmeyen biçimde hata verir; tahmin yürütmez. */
export function bulteniOku(xml: string, kaynak: string, alinmaZamani: string): KurBulteni {
  const bas = /<Tarih_Date\b([^>]*)>/.exec(xml);
  if (!bas) throw new KurHatasi('BICIM', 'TCMB bülteninde Tarih_Date yok');
  const ozellik = (ad: string) => new RegExp(`${ad}="([^"]*)"`).exec(bas[1]!)?.[1];
  const tr = ozellik('Tarih');
  if (!tr || !/^\d{2}\.\d{2}\.\d{4}$/.test(tr)) throw new KurHatasi('BICIM', `Bülten tarihi okunamadı: ${tr}`);
  const [g, a, y] = tr.split('.');
  const kurlar: Record<string, DovizKuru> = {};
  for (const m of xml.matchAll(/<Currency\b[^>]*\bKod="([A-Z]{3})"[^>]*>([\s\S]*?)<\/Currency>/g)) {
    const kod = m[1]!, blok = m[2]!;
    const birim = Number(etiket(blok, 'Unit') ?? '1');
    const k = (ad: string) => { const v = etiket(blok, ad); return v ? birimeBol(v, birim) : undefined; };
    const d: DovizKuru = { kod, ad: etiket(blok, 'Isim') ?? kod, birim };
    const alanlar = { dovizAlis: k('ForexBuying'), dovizSatis: k('ForexSelling'), efektifAlis: k('BanknoteBuying'), efektifSatis: k('BanknoteSelling') };
    for (const [ad, v] of Object.entries(alanlar)) if (v !== undefined) (d as any)[ad] = v;
    kurlar[kod] = d;
  }
  if (!kurlar.USD || !kurlar.EUR) throw new KurHatasi('BICIM', 'TCMB bülteninde USD ve EUR bulunamadı');
  return { tarih: `${y}-${a}-${g}`, bultenNo: ozellik('Bulten_No') ?? '', kurlar, kaynak, alinmaZamani };
}

/** İnternetten metin getirir. Testlerde sahtesiyle değiştirilir. */
export type Getirici = (adres: string) => Promise<{ durum: number; metin: string }>;
export const internettenGetir: Getirici = async adres => {
  const r = await fetch(adres, { signal: AbortSignal.timeout(15_000) });
  return { durum: r.status, metin: r.status === 200 ? await r.text() : '' };
};

/** Türkiye saatine göre bugünün ISO tarihi. */
export function istanbulTarihi(an: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(an);
}

const gunEkle = (tarih: string, gun: number) => { const d = new Date(`${tarih}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + gun); return d.toISOString().slice(0, 10); };

/** Bir sonraki bülten yayımı: hafta içi 15:30 Türkiye saati (UTC+3). Tatilde bülten çıkmazsa ertesi deneme yine sorun değildir. */
export function sonrakiYayin(simdi: Date): Date {
  for (let i = 0; i < 8; i++) {
    const gun = gunEkle(istanbulTarihi(simdi), i);
    const yayin = new Date(`${gun}T12:30:00Z`); // 15:30 TSİ
    const hg = yayin.getUTCDay();
    if (hg !== 0 && hg !== 6 && yayin > simdi) return yayin;
  }
  throw new Error('ulaşılamaz');
}

const KART = 'kur-bulteni';
const TATIL = 'kur-yok';
/** Bülten aranırken geriye en fazla kaç gün gidilir (uzun bayram tatilleri dahil). */
const EN_FAZLA_GERI = 15;

export interface IslemKuru {
  birim: string;
  kur: string;
  tur: KurTuru;
  bultenTarihi: string;
  bultenNo: string;
}

const KUR_ALANI: Record<KurTuru, keyof DovizKuru> = { 'doviz-alis': 'dovizAlis', 'doviz-satis': 'dovizSatis', 'efektif-alis': 'efektifAlis', 'efektif-satis': 'efektifSatis' };

/** TCMB kurlarını getirir, saklar ve işlem kurunu seçer. */
export class KurServisi {
  private readonly depo: KartDepo;
  private readonly getir: Getirici;
  private readonly saat: () => Date;

  constructor(depo: KartDepo, getir: Getirici = internettenGetir, saat: () => Date = () => new Date()) {
    this.depo = depo; this.getir = getir; this.saat = saat;
  }

  /** Önbellekteki bülten. */
  saklanan(tarih: string): KurBulteni | undefined { return this.depo.kart<KurBulteni>(KART, tarih); }

  private sakla(b: KurBulteni) { if (!this.saklanan(b.tarih)) this.depo.kartYaz(KART, b.tarih, b); }

  /** Canlı kur: bugünün bülteni (15:30'dan önce son iş günününki). Bağlantı yoksa saklanan en yeni bülten. */
  async guncel(): Promise<{ bulten: KurBulteni; canli: boolean }> {
    try {
      const r = await this.getir(bugunAdresi());
      if (r.durum !== 200) throw new KurHatasi('BAGLANTI', `TCMB yanıtı ${r.durum}`);
      const b = bulteniOku(r.metin, bugunAdresi(), this.saat().toISOString());
      this.sakla(b);
      return { bulten: this.saklanan(b.tarih)!, canli: true };
    } catch (e) {
      const son = this.depo.kartlar<KurBulteni>(KART).at(-1);
      if (!son) throw e instanceof KurHatasi ? e : new KurHatasi('BAGLANTI', `TCMB'ye ulaşılamadı ve saklı kur yok: ${(e as Error).message}`);
      return { bulten: son, canli: false };
    }
  }

  /** Belirli günün bülteni. O gün bülten yoksa (hafta sonu, tatil) null. */
  async bulten(tarih: string): Promise<KurBulteni | null> {
    const s = this.saklanan(tarih);
    if (s) return s;
    if (this.depo.kart(TATIL, tarih)) return null;
    const bugun = istanbulTarihi(this.saat());
    if (tarih > bugun) return null;
    const adres = arsivAdresi(tarih);
    const r = await this.getir(adres);
    if (r.durum === 404) {
      if (tarih < bugun) this.depo.kartYaz(TATIL, tarih, { tarih }); // bugünün bülteni henüz çıkmamış olabilir, işaretlenmez
      return null;
    }
    if (r.durum !== 200) throw new KurHatasi('BAGLANTI', `TCMB yanıtı ${r.durum}: ${adres}`);
    const b = bulteniOku(r.metin, adres, this.saat().toISOString());
    if (b.tarih !== tarih) throw new KurHatasi('BICIM', `${adres} beklenen ${tarih} yerine ${b.tarih} bültenini verdi`);
    this.sakla(b);
    return b;
  }

  /** İşlem gününden önceki son bülten. */
  async islemBulteni(islemTarihi: string): Promise<KurBulteni> {
    const bugun = istanbulTarihi(this.saat());
    for (let i = 1; i <= EN_FAZLA_GERI; i++) {
      const gun = gunEkle(islemTarihi, -i);
      // Gerekli bülten bugünün ya da geleceğin bülteniyse ve henüz yoksa, eski kura düşülmez: doğru kur henüz bilinmiyor.
      if (gun > bugun) throw new KurHatasi('HENUZ_YOK', `${islemTarihi} işlemi için kur henüz yayımlanmadı`);
      const b = await this.bulten(gun);
      if (b) return b;
      if (gun === bugun) throw new KurHatasi('HENUZ_YOK', `${islemTarihi} işlemi için bugünün kuru gerekiyor; TCMB 15:30'da yayımlar`);
    }
    throw new KurHatasi('BULTEN_YOK', `${islemTarihi} öncesindeki ${EN_FAZLA_GERI} günde TCMB bülteni bulunamadı`);
  }

  /** İşlem kuru (1 birim döviz kaç TL). */
  async islemKuru(birim: string, islemTarihi: string, tur: KurTuru = 'doviz-alis'): Promise<IslemKuru> {
    return kurSec(await this.islemBulteni(islemTarihi), birim, tur);
  }

  /** İnternet olmadan, yalnız saklı bültenlerden işlem kuru. */
  islemKuruSakli(birim: string, islemTarihi: string, tur: KurTuru = 'doviz-alis'): IslemKuru {
    const b = this.depo.kartlar<KurBulteni>(KART).filter(x => x.tarih < islemTarihi).at(-1);
    if (!b) throw new KurHatasi('BULTEN_YOK', `${islemTarihi} için saklı kur yok; internete bağlanınca alınacak`);
    return kurSec(b, birim, tur);
  }

  /** Fiş satırına yazılacak döviz bilgisi: tutar, kur ve kaynağı. */
  async dovizBilgisi(birim: string, tutar: bigint, islemTarihi: string, tur: KurTuru = 'doviz-alis'): Promise<DovizBilgisi> {
    const k = await this.islemKuru(birim, islemTarihi, tur);
    return { birim, tutar, kur: k.kur, kaynak: `TCMB ${k.bultenNo} (${k.bultenTarihi}) ${tur}` };
  }
}

export function kurSec(b: KurBulteni, birim: string, tur: KurTuru): IslemKuru {
  const d = b.kurlar[birim];
  if (!d) throw new KurHatasi('BIRIM_YOK', `TCMB ${birim} için kur yayımlamıyor`);
  const kur = d[KUR_ALANI[tur]] as string | undefined;
  if (!kur) throw new KurHatasi('KUR_YOK', `TCMB ${birim} için ${tur} kuru yayımlamıyor`);
  return { birim, kur, tur, bultenTarihi: b.tarih, bultenNo: b.bultenNo };
}

/** Ondalık metin farkı (a − b), kayan nokta kullanmadan. "34.5678" − "34.5000" → "0.0678". */
export function ondalikFark(a: string, b: string): string {
  const h = Math.max((a.split('.')[1] ?? '').length, (b.split('.')[1] ?? '').length);
  const say = (x: string) => { const [t, k = ''] = x.split('.'); return BigInt(t! + k.padEnd(h, '0')); };
  const f = say(a) - say(b), m = f < 0n ? -f : f, s = m.toString().padStart(h + 1, '0');
  return `${f < 0n ? '-' : ''}${h ? `${s.slice(0, -h)}.${s.slice(-h)}` : s}`;
}

export interface KurOzetiSatiri {
  kod: string;
  ad: string;
  /** TCMB döviz alış ve satış (1 birim) */
  alis?: string;
  satis?: string;
  /** Önceki bültene göre satış kuru farkı (TL) ve yüzde (on binde bir hassasiyetle, iki ondalık) */
  fark?: string;
  yuzde?: string;
}

export interface KurOzeti {
  tarih: string;
  bultenNo: string;
  oncekiTarih?: string;
  kurlar: KurOzetiSatiri[];
}

/**
 * Ana sayfa döviz köşesi: saklı en yeni TCMB bülteni ve bir önceki bültene göre değişim. TCMB kuru günde bir yayımlanır;
 * bu canlı piyasa kuru değildir, ekranda bülten tarihi gösterilir. Saklı bülten yoksa null.
 */
export function kurOzeti(depo: KartDepo, kodlar: string[] = ['USD', 'EUR']): KurOzeti | null {
  const hepsi = depo.kartlar<KurBulteni>(KART);
  const son = hepsi.at(-1), onceki = hepsi.at(-2);
  if (!son) return null;
  const kurlar = kodlar.filter(k => son.kurlar[k]).map(k => {
    const d = son.kurlar[k]!, o = onceki?.kurlar[k];
    const s: KurOzetiSatiri = { kod: k, ad: d.ad };
    if (d.dovizAlis) s.alis = d.dovizAlis;
    if (d.dovizSatis) s.satis = d.dovizSatis;
    if (d.dovizSatis && o?.dovizSatis) {
      s.fark = ondalikFark(d.dovizSatis, o.dovizSatis);
      // Yüzde (iki ondalık, yarım yukarı): yalnız gösterim içindir, kayda girmez.
      const h = 8, olc = (x: string) => { const neg = x.startsWith('-'); const [t, kk = ''] = x.replace('-', '').split('.'); const v = BigInt(t! + kk.padEnd(h, '0').slice(0, h)); return neg ? -v : v; };
      const F = olc(s.fark), O = olc(o.dovizSatis), mF = F < 0n ? -F : F;
      const q = (mF * 20_000n / O + 1n) / 2n; // |yüzde| × 100
      const m = q.toString().padStart(3, '0');
      s.yuzde = `${F < 0n && q > 0n ? '-' : ''}${m.slice(0, -2)}.${m.slice(-2)}`;
    }
    return s;
  });
  return { tarih: son.tarih, bultenNo: son.bultenNo, ...(onceki ? { oncekiTarih: onceki.tarih } : {}), kurlar };
}

/** Deneme verisi ve testler için bülten saklar (gerçek kurda yalnız KurServisi yazar). */
export function bulteniSakla(depo: KartDepo, b: KurBulteni) { if (!depo.kart(KART, b.tarih)) depo.kartYaz(KART, b.tarih, b); }
