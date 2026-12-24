import { DefterHatasi, dovizTL, type Defter, type DovizBilgisi, type Fis, type FisSatiri, type Kullanici } from '../cekirdek/defter.ts';
import { stopajOrani, stopajTuru } from '../vergi/stopaj.ts';
import { turkiyeGunu } from '../genel/tarih.ts';
import { anaHesap } from '../cekirdek/hesapPlani.ts';
import { EBELGE_ESIKLERI, FATURA_SURESI, KDV_INDIRIM_SURESI, TEVKIFAT_ORANLARI, VUK_TUTARLARI, kdvOraniGecerliMi } from '../cekirdek/kurallar.ts';
import { oranla, tlYaz, type Kurus } from '../cekirdek/para.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { cariOku, type Cari } from '../kartlar/cari.ts';
import { firmaOku } from '../kartlar/firma.ts';
import { naceKdvUyarilari } from '../vergi/nace.ts';
import { faturaTevsikUyarisi } from '../vergi/tevsik.ts';
import { kkegKalemi } from '../vergi/kkeg.ts';
import { miktarOku, stokHareketiKontrol, stokHareketiOku, stokHareketiYaz, stokOku, type LotPayi } from '../stok/stok.ts';

/**
 * Satış ve alış faturası (hizmetler: fatura.satis, fatura.alis, fatura.tevkifat, fatura.dovizli).
 *
 * Kurallar:
 * - Satış faturası numarası GİB biçiminde: 3 harf seri + 4 hane yıl + 9 hane sıra (DNF2026000000001).
 *   Seri yıl içinde atlamaz, tekrar etmez; yeni faturanın tarihi aynı serideki son faturadan önce olamaz.
 * - Fatura kesinleşince değiştirilemez ve silinemez (veritabanı tetikleyicisi); iptal ters kayıtla, numara yeniden kullanılmaz.
 * - Alıcı e-Fatura kullanıcısıysa e-Fatura, değilse e-Arşiv. Kâğıt fatura modülü yoktur.
 * - KDV satır bazında hesaplanır; oran tarihteki kural tablosundan doğrulanır. %0 satırda istisna kodu zorunlu.
 * - Kısmi tevkifat oranı iş türüne göre tablodan; KDV dahil tutar fatura sınırının altındaysa uygulanmaz.
 * - Teslimden itibaren 7 gün geçmişse fatura yine kesilir ama uyarı verilir (VUK 231/5: süresinde kesilmeyen fatura hiç kesilmemiş sayılır; satış kayıt dışı kalmasın diye kesim engellenmez).
 * - Alış faturası aynı tedarikçiden aynı numarayla ikinci kez kaydedilemez. KDV indirim süresi (KDVK 29/3) geçmiş faturada
 *   KDV indirime alınmaz: kayıt reddedilir, nasıl kaydedileceğine mali müşavir karar verir.
 * - Dövizli faturada tutarlar döviz cinsinden girilir; TL karşılığı kurla hesaplanır, kur ve kaynağı fişe yazılır.
 *   Ödenecek toplamın TL'si doğrudan toplam × kur'dur; kalem yuvarlamalarından doğan kuruş farkı en büyük kalemin matrahına yansıtılır.
 */
export type FaturaTuru = 'satis' | 'alis';
export type EBelgeTuru = 'e-fatura' | 'e-arsiv';

export interface FaturaKalemi {
  aciklama: string;
  /** Ondalık metin: "1", "2.5" (en fazla 4 hane) */
  miktar: string;
  /** UN/ECE birim kodu: C62 adet, KGM kg, LTR litre, MTR metre, HUR saat... */
  birim: string;
  /** KDV hariç birim fiyat; fatura para biriminin kuruşu */
  birimFiyat: bigint;
  /** İskonto yüzdesi, ondalık metin: "10" ya da "2.5" */
  iskonto?: string;
  kdvOrani: bigint;
  /** KDV %0 ise zorunlu: GİB istisna / muafiyet kodu (301 ihracat gibi) */
  istisnaKodu?: string;
  /** Kısmi tevkifata tabi iş türü (tevkifat tablosundaki anahtar: temizlik, isgucu, yapim...) */
  tevkifatIsTuru?: string;
  /** GİB 555 "KDV oran kontrolüne tabi olmayan satış": yansıtma faturası, demirbaş satışı gibi faaliyet kodu dışındaki oranlar */
  oranKontroluDisi?: boolean;
  /** Satışta gelir, alışta gider/stok hesabı. Satışta varsayılan 600. */
  hesap?: string;
  stokKodu?: string;
  /** Çoklu depoda malın çıktığı/girdiği depo; yoksa merkez depo */
  depoKodu?: string;
  /** Seri/lot takipli üründe lot ya da seri numaraları (miktar kalem miktarı gibi ondalık metin) */
  lotlar?: { no: string; miktar: string; skt?: string }[];
}

export interface FaturaGirdisi {
  cariKodu: string;
  tarih: string;
  /** Mal tesliminin ya da hizmetin yapıldığı gün (7 gün kontrolü) */
  teslimTarihi?: string;
  vadeTarihi?: string;
  /** TRY ya da ISO döviz kodu */
  paraBirimi?: string;
  /** Dövizli faturada kur ve kaynağı (KurServisi.islemKuru) */
  kur?: { kur: string; kaynak?: string };
  kalemler: FaturaKalemi[];
  not?: string;
  /** Faturanın başlık ve ayrıntı bilgileri (Logo düzenindeki form): belge no, sipariş/irsaliye no, özel kod, satış elemanı, şube... */
  ekBilgi?: Partial<Record<EkBilgiAlani, string>>;
}
export const EK_BILGI_ALANLARI = ['saat', 'belgeNo', 'ozelKod', 'yetkiKodu', 'ticariIslemGrubu', 'satisElemani', 'isyeri', 'ambar', 'siparisNo', 'siparisTarihi', 'irsaliyeNo', 'irsaliyeTarihi',
  'sevkAdresi', 'tasiyici', 'odemeSekli', 'projeKodu', 'kaynak'] as const;
export type EkBilgiAlani = typeof EK_BILGI_ALANLARI[number];
/** Ek bilgiyi süzer: bilinen alanlar, metin, en çok 200 karakter. */
export function ekBilgiSuz(v: unknown): FaturaGirdisi['ekBilgi'] | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const o: Partial<Record<EkBilgiAlani, string>> = {};
  for (const a of EK_BILGI_ALANLARI) { const x = (v as Record<string, unknown>)[a]; if (typeof x === 'string' && x.trim()) o[a] = x.trim().slice(0, 200); }
  return Object.keys(o).length ? o : undefined;
}

export interface SatisFaturasiGirdisi extends FaturaGirdisi {
  seri?: string;
  /** Elle verilen fatura numarası (GİB biçimi: 3 harf seri + yıl + 9 hane). Yoksa seriden sıradaki numara verilir. */
  no?: string;
  /** Stok irsaliyeyle (sevk gününde) düşürüldü; fatura stok hareketi yazmaz. Yalnız siparis.ts belgedenFatura verir. */
  stokIrsaliyedeDustu?: boolean;
}
export interface AlisFaturasiGirdisi extends FaturaGirdisi { /** Tedarikçinin fatura numarası */ no: string }

export interface HesaplanmisKalem extends FaturaKalemi {
  matrah: Kurus;
  kdv: Kurus;
  tevkifat: Kurus;
  /** TL karşılıkları (TRY faturada aynı) */
  matrahTL: Kurus;
  kdvTL: Kurus;
  tevkifatTL: Kurus;
}

export interface Fatura {
  no: string;
  tur: FaturaTuru;
  belgeTuru?: EBelgeTuru;
  /** e-Fatura senaryosu (carinin varsayılanından); yoksa ticari */
  senaryo?: 'TICARIFATURA' | 'TEMELFATURA';
  cariKodu: string;
  cariUnvan: string;
  cariVergiNo?: string;
  tarih: string;
  teslimTarihi?: string;
  vadeTarihi?: string;
  paraBirimi: string;
  kur?: { kur: string; kaynak?: string };
  kalemler: HesaplanmisKalem[];
  toplam: { matrah: Kurus; kdv: Kurus; tevkifat: Kurus; odenecek: Kurus; matrahTL: Kurus; kdvTL: Kurus; tevkifatTL: Kurus; odenecekTL: Kurus };
  yevmiyeNo: number;
  kaydeden: string;
  not?: string;
  ekBilgi?: FaturaGirdisi['ekBilgi'];
  /** Faturanın yazdığı stok hareketlerinin numaraları (iptalde tersine çevrilir) */
  stokHareketleri?: number[];
}

/** Kullanıcının bu faturada yaptığı seçim carinin varsayılanı olsun mu? Ekran sorar, evet derse cariGuncelle ile yazılır. */
export interface VarsayilanOnerisi { alan: 'tevkifatIsTuru' | 'istisnaKodu' | 'paraBirimi'; deger: string; metin: string }
export interface FaturaSonucu { fatura: Fatura; fis: Fis; uyarilar: string[]; oneriler?: VarsayilanOnerisi[] }

/**
 * Cari ve stok kartındaki varsayılanlar (hizmet: cari.varsayilanlar). Kalemde verilmeyen istisna kodu cariden gelir;
 * stok kartındaki KDV oranından farklı oran ve carinin olağan para biriminden farklı para birimi uyarılır. Faturada yapılan
 * ve caride henüz olmayan seçim varsayılan olarak önerilir.
 */
function varsayilanlariUygula(depo: TamDepo, g: FaturaGirdisi, cari: Cari, uyarilar: string[]): { g: FaturaGirdisi; oneriler: VarsayilanOnerisi[] } {
  const oneriler: VarsayilanOnerisi[] = [];
  const kalemler = g.kalemler.map(k => {
    if (k.kdvOrani === 0n && k.istisnaKodu === undefined && cari.istisnaKodu) {
      uyarilar.push(`Carinin varsayılan istisna kodu uygulandı (${cari.istisnaKodu}): ${k.aciklama}`);
      return { ...k, istisnaKodu: cari.istisnaKodu };
    }
    return k;
  });
  for (const k of kalemler) {
    const st = k.stokKodu ? stokOku(depo, k.stokKodu) : undefined;
    if (st && k.kdvOrani !== st.kdvOrani && !k.istisnaKodu) uyarilar.push(`${st.ad} stok kartında %${st.kdvOrani} KDV'li; faturada %${k.kdvOrani} yazıldı, kontrol edin`);
  }
  const pb = g.paraBirimi ?? 'TRY';
  if (cari.paraBirimi && cari.paraBirimi !== pb) uyarilar.push(`${cari.unvan} ile genellikle ${cari.paraBirimi} çalışılıyor; bu fatura ${pb}`);
  if (!cari.paraBirimi && pb !== 'TRY') oneriler.push({ alan: 'paraBirimi', deger: pb, metin: `${cari.unvan} için ${pb} varsayılan para birimi olsun mu?` });
  const istisnalar = [...new Set(kalemler.filter(k => k.kdvOrani === 0n && k.istisnaKodu).map(k => k.istisnaKodu!))];
  if (!cari.istisnaKodu && istisnalar.length === 1) oneriler.push({ alan: 'istisnaKodu', deger: istisnalar[0]!, metin: `${cari.unvan} için ${istisnalar[0]} istisna kodu varsayılan olsun mu?` });
  const tevkifatlar = [...new Set(kalemler.filter(k => k.tevkifatIsTuru).map(k => k.tevkifatIsTuru!))];
  if (!cari.tevkifatIsTuru && tevkifatlar.length === 1) oneriler.push({ alan: 'tevkifatIsTuru', deger: tevkifatlar[0]!, metin: `${cari.unvan} için "${tevkifatlar[0]}" tevkifatı varsayılan olsun mu?` });
  return { g: { ...g, kalemler }, oneriler };
}

// ───────────────────────── Stok bağlantısı ─────────────────────────

interface StokPlani { stokKodu: string; miktar: bigint; tutar: Kurus; depoKodu?: string; lotlar?: LotPayi[] }

/**
 * Stoklu kalemleri stok bazında toplar ve kontrol eder (işlem dışında, hiçbir şey yazmadan):
 * kart var ve aktif, fatura birimi stok birimiyle aynı, satışta elde yeterli mal var.
 * Alışta giriş maliyeti kalemin TL matrahıdır (iskonto düşülmüş, KDV hariç).
 */
function stokPlani(depo: TamDepo, kalemler: readonly HesaplanmisKalem[], tur: FaturaTuru, tarih: string, belge: string): StokPlani[] {
  const m = new Map<string, StokPlani>();
  for (const k of kalemler) {
    if (!k.stokKodu) continue;
    const kart = stokOku(depo, k.stokKodu);
    if (!kart) throw new DefterHatasi('BULUNAMADI', `Stok yok: ${k.stokKodu}`);
    if (kart.birim !== k.birim) throw new DefterHatasi('BIRIM', `${kart.ad} stokta ${kart.birim} biriminde; faturada ${k.birim} kullanılamaz`);
    if (tur === 'alis' && k.hesap?.slice(0, 3) !== kart.stokHesabi.slice(0, 3)) throw new DefterHatasi('HESAP', `${kart.ad} stoklu kalemdir; ${kart.stokHesabi} hesabına alınmalı`);
    if (tur === 'satis' && !['600', '601', '602'].includes(k.hesap!.slice(0, 3))) throw new DefterHatasi('HESAP', `${kart.ad} satışı 60x gelir hesabına yazılmalı`);
    const anahtar = `${kart.kod}|${k.depoKodu ?? ''}`;
    const p = m.get(anahtar) ?? { stokKodu: kart.kod, miktar: 0n, tutar: 0n, ...(k.depoKodu ? { depoKodu: k.depoKodu } : {}) };
    p.miktar += miktarOku(k.miktar); p.tutar += k.matrahTL;
    if (k.lotlar?.length) p.lotlar = [...(p.lotlar ?? []), ...k.lotlar.map(l => ({ no: l.no, miktar: miktarOku(l.miktar), ...(l.skt ? { skt: l.skt } : {}) }))];
    m.set(anahtar, p);
  }
  const plan = [...m.values()];
  for (const p of plan) stokHareketiKontrol(depo, { stokKodu: p.stokKodu, tarih, tur: tur === 'satis' ? 'cikis' : 'giris', miktar: p.miktar, belge, ...(tur === 'alis' ? { tutar: p.tutar } : {}), ...(p.depoKodu ? { depoKodu: p.depoKodu } : {}), ...(p.lotlar ? { lotlar: p.lotlar } : {}) });
  return plan;
}

/** Planı işlem içinde yazar; sürekli envanterde satış maliyeti fişi stok modülünce yazılır. */
function stokYaz(depo: TamDepo, defter: Defter, plan: StokPlani[], tur: FaturaTuru, tarih: string, belge: string, kim: Kullanici, uyarilar: string[]): number[] {
  return plan.map(p => {
    const r = stokHareketiYaz(depo, {
      stokKodu: p.stokKodu, tarih, tur: tur === 'satis' ? 'cikis' : 'giris', miktar: p.miktar, belge,
      aciklama: tur === 'satis' ? `Satış ${belge}` : `Alış ${belge}`, ...(tur === 'alis' ? { tutar: p.tutar } : {}),
      ...(p.depoKodu ? { depoKodu: p.depoKodu } : {}), ...(p.lotlar ? { lotlar: p.lotlar } : {}),
    }, kim, defter);
    if (r.uyari) uyarilar.push(r.uyari);
    return r.hareket.no;
  });
}

/** Alışta stoklu kalemin hesabı verilmemişse stok kartındaki hesap kullanılır. */
function stokHesaplariniDoldur(depo: TamDepo, g: FaturaGirdisi, tur: 'alis' | 'satis' = 'alis'): FaturaGirdisi {
  return { ...g, kalemler: g.kalemler.map(k => { if (!k.stokKodu || k.hesap) return k; const s = stokOku(depo, k.stokKodu); const h = tur === 'alis' ? s?.stokHesabi : s?.satisHesabi; return h ? { ...k, hesap: h } : k; }) };
}

const KART = 'fatura', IPTAL = 'fatura-iptal', AYAR = 'fatura-ayar';
const YAZABILIR = new Set(['sahip', 'calisan', 'mali-musavir', 'sistem']);
const IPTAL_EDEBILIR = new Set(['sahip', 'mali-musavir']);

export interface FaturaAyari { eFaturaSeri: string; eArsivSeri: string }
export const VARSAYILAN_AYAR: FaturaAyari = { eFaturaSeri: 'DNF', eArsivSeri: 'DNA' };
export const faturaAyari = (depo: TamDepo) => depo.kart<FaturaAyari>(AYAR, AYAR) ?? VARSAYILAN_AYAR;
export function faturaAyariYaz(depo: TamDepo, a: FaturaAyari) {
  for (const s of [a.eFaturaSeri, a.eArsivSeri]) if (!/^[A-Z0-9]{3}$/.test(s)) throw new DefterHatasi('SERI', `Seri 3 büyük harf ya da rakam olmalı: ${s}`);
  if (a.eFaturaSeri === a.eArsivSeri) throw new DefterHatasi('SERI', 'e-Fatura ve e-Arşiv serileri ayrı olmalı');
  depo.kartYaz(AYAR, AYAR, a);
}

export const faturaOku = (depo: TamDepo, no: string) => depo.kart<Fatura>(KART, no);
export const faturalar = (depo: TamDepo, tur?: FaturaTuru) => depo.kartlar<Fatura>(KART).filter(f => !tur || f.tur === tur);
export const faturaIptali = (depo: TamDepo, no: string) => depo.kart<{ no: string; tarih: string; gerekce: string; yevmiyeNo: number }>(IPTAL, no);

// ───────────────────────── Hesaplama ─────────────────────────

/** "2.5" → [25n, 10n] */
function ondalik(metin: string, enFazla: number, ad: string): [bigint, bigint] {
  if (!new RegExp(`^\\d{1,9}(\\.\\d{1,${enFazla}})?$`).test(metin)) throw new DefterHatasi('KALEM', `${ad} biçimi hatalı: ${metin}`);
  const [t, k = ''] = metin.split('.');
  return [BigInt(t! + k), 10n ** BigInt(k.length)];
}

const gunFarki = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/** Kalemleri hesaplar. Döviz varsa TL karşılıkları kurla, satır satır. */
export function kalemleriHesapla(g: FaturaGirdisi, tur: FaturaTuru): { kalemler: HesaplanmisKalem[]; uyarilar: string[] } {
  if (!g.kalemler.length) throw new DefterHatasi('KALEM', 'Faturada en az bir kalem olmalı');
  const doviz = (g.paraBirimi ?? 'TRY') !== 'TRY';
  if (doviz && !g.kur) throw new DefterHatasi('DOVIZ', 'Dövizli faturada kur zorunlu');
  if (!doviz && g.kur) throw new DefterHatasi('DOVIZ', 'TL faturada kur verilmez');
  const tl = (t: Kurus) => (doviz ? dovizTL({ birim: g.paraBirimi!, tutar: t, kur: g.kur!.kur }) : t);
  const uyarilar: string[] = [];
  const tevkifatTablosu = TEVKIFAT_ORANLARI.gecerli(g.tarih).deger;
  const kalemler = g.kalemler.map(k => {
    if (!k.aciklama.trim()) throw new DefterHatasi('KALEM', 'Kalem açıklaması boş olamaz');
    if (!/^[A-Z0-9]{2,3}$/.test(k.birim)) throw new DefterHatasi('KALEM', `Birim kodu hatalı: ${k.birim}`);
    if (k.birimFiyat <= 0n) throw new DefterHatasi('KALEM', `Birim fiyat pozitif olmalı: ${k.aciklama}`);
    const [mp, mq] = ondalik(k.miktar, 4, 'Miktar');
    if (mp === 0n) throw new DefterHatasi('KALEM', `Miktar sıfır olamaz: ${k.aciklama}`);
    const brut = oranla(k.birimFiyat, mp, mq);
    let matrah = brut;
    if (k.iskonto !== undefined) {
      const [ip, iq] = ondalik(k.iskonto, 2, 'İskonto');
      if (ip >= 100n * iq) throw new DefterHatasi('KALEM', `İskonto %100 ve üstü olamaz: ${k.aciklama}`);
      matrah = brut - oranla(brut, ip, 100n * iq);
    }
    if (!kdvOraniGecerliMi(g.tarih, k.kdvOrani)) throw new DefterHatasi('KDV_ORANI', `%${k.kdvOrani} KDV oranı ${g.tarih} tarihinde geçerli değil`);
    if (k.kdvOrani === 0n && !/^\d{3}$/.test(k.istisnaKodu ?? '')) throw new DefterHatasi('ISTISNA', `%0 KDV'li kalemde istisna kodu zorunlu: ${k.aciklama}`);
    if (k.kdvOrani !== 0n && k.istisnaKodu) throw new DefterHatasi('ISTISNA', `KDV'li kalemde istisna kodu olmaz: ${k.aciklama}`);
    const kdv = oranla(matrah, k.kdvOrani, 100n);
    let tevkifat = 0n;
    if (k.tevkifatIsTuru) {
      const pay = tevkifatTablosu.get(k.tevkifatIsTuru);
      if (pay === undefined) throw new DefterHatasi('TEVKIFAT', `Tevkifat tablosunda yok: ${k.tevkifatIsTuru}`);
      if (kdv === 0n) throw new DefterHatasi('TEVKIFAT', `KDV'siz kalemde tevkifat olmaz: ${k.aciklama}`);
      tevkifat = oranla(kdv, BigInt(pay), 10n);
    }
    const hesap = k.hesap ?? (tur === 'satis' ? '600' : undefined);
    if (!hesap) throw new DefterHatasi('HESAP', `Alış kaleminde gider ya da stok hesabı zorunlu: ${k.aciklama}`);
    if (!anaHesap(hesap)) throw new DefterHatasi('HESAP', `Hesap planında yok: ${hesap}`);
    return { ...k, hesap, matrah, kdv, tevkifat, matrahTL: tl(matrah), kdvTL: tl(kdv), tevkifatTL: tl(tevkifat) };
  });

  // Kısmi tevkifat, KDV dahil toplam fatura sınırını aşmıyorsa uygulanmaz (KDV GUT I/C-2.1.3.1).
  const tevkifatli = kalemler.some(k => k.tevkifat > 0n);
  if (tevkifatli) {
    const sinir = VUK_TUTARLARI.gecerli(g.tarih).deger.faturaSiniri;
    const dahilTL = kalemler.reduce((a, k) => a + k.matrahTL + k.kdvTL, 0n);
    if (dahilTL <= sinir) {
      for (const k of kalemler) { k.tevkifat = 0n; k.tevkifatTL = 0n; }
      uyarilar.push(`KDV dahil tutar ${tlYaz(dahilTL)} TL, ${tlYaz(sinir)} TL sınırını aşmadığı için tevkifat uygulanmadı`);
    }
  }
  // Dövizde toplamın TL'si toplam × kur olmalı; kalem yuvarlama farkı en büyük kalemin matrahına.
  if (doviz) {
    const odenecek = kalemler.reduce((a, k) => a + k.matrah + k.kdv - k.tevkifat, 0n);
    const odenecekTL = kalemler.reduce((a, k) => a + k.matrahTL + k.kdvTL - k.tevkifatTL, 0n);
    const fark = tl(odenecek) - odenecekTL;
    if (fark !== 0n) kalemler.reduce((b, k) => (k.matrahTL > b.matrahTL ? k : b)).matrahTL += fark;
  }
  return { kalemler, uyarilar };
}

function toplamlar(kalemler: HesaplanmisKalem[]): Fatura['toplam'] {
  const t = { matrah: 0n, kdv: 0n, tevkifat: 0n, matrahTL: 0n, kdvTL: 0n, tevkifatTL: 0n };
  for (const k of kalemler) { t.matrah += k.matrah; t.kdv += k.kdv; t.tevkifat += k.tevkifat; t.matrahTL += k.matrahTL; t.kdvTL += k.kdvTL; t.tevkifatTL += k.tevkifatTL; }
  return { ...t, odenecek: t.matrah + t.kdv - t.tevkifat, odenecekTL: t.matrahTL + t.kdvTL - t.tevkifatTL };
}

/** KDV alt hesabı: %20 → 391.20 / 191.20 */
const kdvHesabi = (ana: '191' | '391', oran: bigint) => `${ana}.${oran.toString().padStart(2, '0')}`;

/** Satış: 120 (B) / 600 (A) + 391 (A). Tevkifatta 120 ve 391 tevkifat kadar az. */
function satisFisSatirlari(f: Fatura, cari: Cari): FisSatiri[] {
  const d = (tutar: Kurus, tl: Kurus): Partial<FisSatiri> => (f.kur && tutar > 0n && tl > 0n ? { doviz: { birim: f.paraBirimi, tutar, kur: f.kur.kur, ...(f.kur.kaynak ? { kaynak: f.kur.kaynak } : {}) } } : {});
  const satirlar: FisSatiri[] = [{ hesap: cari.alacakHesabi!, borc: f.toplam.odenecekTL, alacak: 0n, aciklama: f.no, ...d(f.toplam.odenecek, f.toplam.odenecekTL) }];
  const gelir = new Map<string, Kurus>(), kdv = new Map<bigint, Kurus>(), mat = new Map<bigint, Kurus>();
  for (const k of f.kalemler) {
    gelir.set(k.hesap!, (gelir.get(k.hesap!) ?? 0n) + k.matrahTL);
    kdv.set(k.kdvOrani, (kdv.get(k.kdvOrani) ?? 0n) + k.kdvTL - k.tevkifatTL);
    mat.set(k.kdvOrani, (mat.get(k.kdvOrani) ?? 0n) + k.matrahTL);
  }
  for (const [h, t] of gelir) satirlar.push({ hesap: h, borc: 0n, alacak: t, aciklama: f.no });
  for (const [o, t] of kdv) if (t > 0n) satirlar.push({ hesap: kdvHesabi('391', o), borc: 0n, alacak: t, aciklama: `%${o} KDV`, kdvMatrahi: mat.get(o)! });
  return satirlar;
}

/** Alış: gider/stok (B) + 191 (B) / 320 (A). Tevkifatta tevkif edilen KDV 360'a (A), 320 o kadar az. */
function alisFisSatirlari(f: Fatura, cari: Cari): FisSatiri[] {
  const gider = new Map<string, Kurus>(), kdv = new Map<bigint, Kurus>(), mat = new Map<bigint, Kurus>();
  for (const k of f.kalemler) {
    gider.set(k.hesap!, (gider.get(k.hesap!) ?? 0n) + k.matrahTL);
    kdv.set(k.kdvOrani, (kdv.get(k.kdvOrani) ?? 0n) + k.kdvTL);
    mat.set(k.kdvOrani, (mat.get(k.kdvOrani) ?? 0n) + k.matrahTL);
  }
  const satirlar: FisSatiri[] = [];
  for (const [h, t] of gider) satirlar.push({ hesap: h, borc: t, alacak: 0n, aciklama: f.no });
  for (const [o, t] of kdv) if (t > 0n) satirlar.push({ hesap: kdvHesabi('191', o), borc: t, alacak: 0n, aciklama: `%${o} KDV`, kdvMatrahi: mat.get(o)! });
  satirlar.push({
    hesap: cari.borcHesabi!, borc: 0n, alacak: f.toplam.odenecekTL, aciklama: f.no,
    ...(f.kur ? { doviz: { birim: f.paraBirimi, tutar: f.toplam.odenecek, kur: f.kur.kur, ...(f.kur.kaynak ? { kaynak: f.kur.kaynak } : {}) } } : {}),
  });
  if (f.toplam.tevkifatTL > 0n) satirlar.push({ hesap: '360', borc: 0n, alacak: f.toplam.tevkifatTL, aciklama: `${f.no} tevkif edilen KDV (2 No.lu KDV)` });
  return satirlar;
}

function ortakKontrol(depo: TamDepo, g: FaturaGirdisi, kim: Kullanici, simdi: Date): { cari: Cari; uyarilar: string[] } {
  if (!YAZABILIR.has(kim.rol)) throw new DefterHatasi('YETKI', `${kim.rol} rolü fatura kaydedemez`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(g.tarih)) throw new DefterHatasi('TARIH', `Geçersiz tarih: ${g.tarih}`);
  if (g.tarih > turkiyeGunu(simdi)) throw new DefterHatasi('TARIH', 'İleri tarihli fatura kaydedilemez');
  if (g.vadeTarihi && g.vadeTarihi < g.tarih) throw new DefterHatasi('TARIH', 'Vade fatura tarihinden önce olamaz');
  const paraBirimi = g.paraBirimi ?? 'TRY';
  if (!/^[A-Z]{3}$/.test(paraBirimi)) throw new DefterHatasi('DOVIZ', `Para birimi hatalı: ${paraBirimi}`);
  const cari = cariOku(depo, g.cariKodu);
  if (!cari) throw new DefterHatasi('BULUNAMADI', `Cari yok: ${g.cariKodu}`);
  if (cari.pasif) throw new DefterHatasi('PASIF', `${cari.kod} pasif cariye fatura kesilemez`);
  return { cari, uyarilar: [] };
}

// ───────────────────────── Satış ─────────────────────────

const GIB_NO = /^[A-Z0-9]{3}\d{4}\d{9}$/;

/**
 * Satış faturası numarası önerisi ve elle girilen numaranın denetimi (hizmet: fatura.numara). Numara ekranda görünür,
 * otomatik dolu gelir, kişi düzeltebilir. Elle numarada: biçim (3 harf/rakam seri + fatura yılı + 9 hane), aynı numara
 * var mı, sıra ileri atlıyor mu (arada boş numara kalır) ya da geri gidiyor mu denetlenir. Hata engeller, uyarı gösterilir.
 */
export function faturaNoDenetle(depo: TamDepo, g: { cariKodu?: string; tarih: string; no?: string; seri?: string }): { no: string; seri: string; belgeTuru: EBelgeTuru; siradaki: string; hata?: string; uyarilar: string[] } {
  const cari = g.cariKodu ? cariOku(depo, g.cariKodu) : undefined;
  const belgeTuru: EBelgeTuru = cari?.eFatura ? 'e-fatura' : 'e-arsiv';
  const ayar = faturaAyari(depo);
  const bulut = (depo as { bulutSerileri?: { eFatura: string; eArsiv: string } }).bulutSerileri;
  const varsayilanSeri = bulut ? (belgeTuru === 'e-fatura' ? bulut.eFatura : bulut.eArsiv) : g.seri ?? (belgeTuru === 'e-fatura' ? ayar.eFaturaSeri : ayar.eArsivSeri);
  const yil = (g.tarih || '').slice(0, 4);
  const siradakiOf = (seri: string) => `${seri}${yil}${String(depo.seriSon(`fatura-${seri}-${yil}`) + 1).padStart(9, '0')}`;
  const siradaki = siradakiOf(varsayilanSeri);
  const uyarilar: string[] = [];
  if (!g.no || g.no.trim().toUpperCase() === siradaki) return { no: siradaki, seri: varsayilanSeri, belgeTuru, siradaki, uyarilar };
  const no = g.no.trim().toUpperCase().replace(/\s/g, '');
  const sonuc = (hata?: string) => ({ no, seri: no.slice(0, 3), belgeTuru, siradaki, ...(hata ? { hata } : {}), uyarilar });
  if (!GIB_NO.test(no)) return sonuc(`Fatura numarası 16 karakter olmalı: 3 harf ya da rakam seri, 4 hane yıl, 9 hane sıra (örnek ${siradaki})`);
  if (no.slice(3, 7) !== yil) return sonuc(`Numaradaki yıl (${no.slice(3, 7)}) fatura tarihinin yılı (${yil}) olmalı`);
  if (faturaOku(depo, no)) return sonuc(`${no} numaralı fatura zaten kesilmiş`);
  const seri = no.slice(0, 3), sira = Number(no.slice(7));
  if (sira < 1) return sonuc('Sıra numarası 000000001\'den başlar');
  const son = depo.seriSon(`fatura-${seri}-${yil}`);
  if (seri !== varsayilanSeri) uyarilar.push(`Bu müşteri için kullanılan seri ${varsayilanSeri}; ${seri} serisiyle kesilecek`);
  // Kullanılmış seride numara atlayamaz ve geri gidemez (VUK 230, GİB kesintisiz sıra; depo tetikleyicisi de engeller).
  if (son > 0) return sonuc(`${seri} serisinde sıradaki numara ${siradakiOf(seri)}. Kesilmiş faturası olan seride numara atlanamaz ve geri gidilemez; başka bir numara dizisi için seri harflerini değiştirin`);
  if (sira > 1) uyarilar.push(`${seri} serisi ${yil} yılında ilk kez kullanılıyor ve ${sira} numarasından başlayacak. Bu, önceki programınızdaki son numaranın devamı olmalı; sonradan geri alınamaz`);
  return sonuc();
}

/** Satış faturası keser: numara alır, kalemleri hesaplar, fişi yazar; hepsi tek işlemde. */
export function satisFaturasiKes(depo: TamDepo, defter: Defter, g: SatisFaturasiGirdisi, kim: Kullanici, simdi = new Date()): FaturaSonucu {
  const { cari, uyarilar } = ortakKontrol(depo, g, kim, simdi);
  if (!cari.alacakHesabi) throw new DefterHatasi('CARI_TUR', `${cari.kod} müşteri değil; satış faturası için müşteri olarak tanımlanmalı`);
  const belgeTuru: EBelgeTuru = cari.eFatura ? 'e-fatura' : 'e-arsiv';
  if (belgeTuru === 'e-fatura' && !cari.vergiNo) throw new DefterHatasi('CARI', 'e-Fatura alıcısının vergi numarası zorunlu');
  if (!cari.vergiNo) uyarilar.push('Alıcının vergi ya da T.C. kimlik numarası yok; e-Arşivde nihai tüketici olarak gönderilecek');
  const ayar = faturaAyari(depo);
  // Bulut çalışanı (bilgisayar kapalıyken planlı fatura) her zaman kendi serisini kullanır: bilgisayar internetsizken aynı
  // seriden fatura keserse aynı numara iki faturaya verilmesin (src/bulut/calisan.ts).
  const bulut = (depo as { bulutSerileri?: { eFatura: string; eArsiv: string } }).bulutSerileri;
  const elle = g.no ? faturaNoDenetle(depo, { cariKodu: g.cariKodu, tarih: g.tarih, no: g.no, ...(g.seri ? { seri: g.seri } : {}) }) : undefined;
  if (elle?.hata) throw new DefterHatasi('NO', elle.hata);
  const elleNo = elle && elle.no !== elle.siradaki ? elle.no : undefined;
  if (elle) uyarilar.push(...elle.uyarilar);
  const seri = elleNo ? elleNo.slice(0, 3) : bulut ? (belgeTuru === 'e-fatura' ? bulut.eFatura : bulut.eArsiv) : g.seri ?? (belgeTuru === 'e-fatura' ? ayar.eFaturaSeri : ayar.eArsivSeri);
  if (!/^[A-Z0-9]{3}$/.test(seri)) throw new DefterHatasi('SERI', `Seri 3 büyük harf ya da rakam olmalı: ${seri}`);
  const yil = g.tarih.slice(0, 4);

  // Tarih sırası: aynı serinin son faturasından önce tarihli fatura kesilemez.
  const son = faturalar(depo, 'satis').filter(f => f.no.startsWith(seri + yil)).sort((a, b) => a.no.localeCompare(b.no)).at(-1);
  if (son && g.tarih < son.tarih) throw new DefterHatasi('TARIH_SIRASI', `${seri} serisinin son faturası ${son.no} ${son.tarih} tarihli; daha önceki tarihe fatura kesilemez`);

  // 7 gün kuralı
  if (g.teslimTarihi) {
    if (g.teslimTarihi > g.tarih) uyarilar.push('Teslim tarihi fatura tarihinden sonra; teslim öncesi fatura düzenlenebilir ama 7 gün sayımı fatura tarihinden yapılmaz');
    const sure = FATURA_SURESI.gecerli(g.tarih).deger.gun;
    const gecen = gunFarki(g.teslimTarihi, g.tarih);
    if (gecen > sure) uyarilar.push(`Teslimden ${gecen} gün sonra kesiliyor; ${sure} günlük süre geçti (VUK 231/5). Mali müşavirinize danışın.`);
  }
  // Kâğıt fatura istisnası bitince bile kesim e-belgedir; eşik yalnız bilgi amaçlı denetlenir.
  EBELGE_ESIKLERI.gecerli(g.tarih);

  // Carinin varsayılan tevkifatı: kalemde iş türü verilmemişse (undefined) gelir; boş metin "tevkifat yok" demektir.
  g = { ...g, kalemler: g.kalemler.map(k => {
    if (k.tevkifatIsTuru === undefined && cari.tevkifatIsTuru && k.kdvOrani > 0n) return { ...k, tevkifatIsTuru: cari.tevkifatIsTuru };
    if (k.tevkifatIsTuru === '') { const { tevkifatIsTuru: _, ...x } = k; return x; }
    return k;
  }) };
  if (g.kalemler.some(k => k.tevkifatIsTuru)) {
    if (!cari.vergiNo) uyarilar.push('Kısmi tevkifat KDV mükellefi ya da belirlenmiş alıcıya yapılan işte uygulanır; alıcının vergi numarası yok, kontrol edin');
    if (g.kalemler.some(k => k.tevkifatIsTuru === 'yapim') && !cari.belirlenmisAlici) uyarilar.push('Yapım işinde belirlenmiş alıcı dışındaki alıcılar için tevkifat yalnız KDV dahil 5 milyon TL ve üzeri sözleşmelerde uygulanır; sözleşme tutarını kontrol edin');
    if (g.kalemler.some(k => k.tevkifatIsTuru && k.tevkifatIsTuru === cari.tevkifatIsTuru)) uyarilar.push(`Carinin varsayılan tevkifatı uygulandı (${cari.tevkifatIsTuru})`);
  }
  const v = varsayilanlariUygula(depo, g, cari, uyarilar);
  g = v.g;
  const h = kalemleriHesapla(stokHesaplariniDoldur(depo, g, 'satis'), 'satis');
  uyarilar.push(...h.uyarilar);
  const firma = firmaOku(depo);
  if (firma) uyarilar.push(...naceKdvUyarilari(firma, g.kalemler, g.tarih));
  const toplam = toplamlar(h.kalemler);
  if (toplam.odenecekTL <= 0n) throw new DefterHatasi('TUTAR', 'Fatura toplamı pozitif olmalı');
  const tevsik = faturaTevsikUyarisi(g.tarih, toplam.odenecekTL, 'satis');
  if (tevsik) uyarilar.push(tevsik);
  const plan = g.stokIrsaliyedeDustu ? [] : stokPlani(depo, h.kalemler, 'satis', g.tarih, 'kontrol');

  return depo.islemde(() => {
    let no: string;
    if (elleNo) {
      if (faturaOku(depo, elleNo)) throw new DefterHatasi('MUKERRER', `${elleNo} numaralı fatura zaten kesilmiş`);
      // Yeni seri elle verilen numaradan başlar; aynı işlemde o numara alınır (kesim hata verirse seri de açılmaz).
      depo.seriBaslat(`fatura-${seri}-${yil}`, Number(elleNo.slice(7)) - 1);
      if (depo.seriSonraki(`fatura-${seri}-${yil}`) !== Number(elleNo.slice(7))) throw new DefterHatasi('SERI', 'Numara serisi beklenmedik biçimde ilerlemiş');
      no = elleNo;
    } else {
      const sira = depo.seriSonraki(`fatura-${seri}-${yil}`);
      if (sira > 999_999_999) throw new DefterHatasi('SERI', `${seri} serisi ${yil} için doldu`);
      no = `${seri}${yil}${String(sira).padStart(9, '0')}`;
    }
    const taslak: Omit<Fatura, 'yevmiyeNo'> = {
      no, tur: 'satis', belgeTuru, ...(belgeTuru === 'e-fatura' && cari.eFaturaSenaryosu ? { senaryo: cari.eFaturaSenaryosu } : {}), cariKodu: cari.kod, cariUnvan: cari.unvan, ...(cari.vergiNo ? { cariVergiNo: cari.vergiNo } : {}),
      tarih: g.tarih, ...(g.teslimTarihi ? { teslimTarihi: g.teslimTarihi } : {}), ...(g.vadeTarihi ? { vadeTarihi: g.vadeTarihi } : {}),
      paraBirimi: g.paraBirimi ?? 'TRY', ...(g.kur ? { kur: g.kur } : {}), kalemler: h.kalemler, toplam, kaydeden: kim.id, ...(g.not ? { not: g.not } : {}), ...(g.ekBilgi ? { ekBilgi: g.ekBilgi } : {}),
    };
    const fis = defter.kaydet({ tarih: g.tarih, aciklama: `Satış faturası ${no} · ${cari.unvan}`, kaynakBelge: no, satirlar: satisFisSatirlari({ ...taslak, yevmiyeNo: 0 }, cari) }, kim);
    const sh = stokYaz(depo, defter, plan, 'satis', g.tarih, no, kim, uyarilar);
    const fatura: Fatura = { ...taslak, yevmiyeNo: fis.yevmiyeNo, ...(sh.length ? { stokHareketleri: sh } : {}) };
    depo.kartYaz(KART, no, fatura);
    return { fatura, fis, uyarilar, ...(v.oneriler.length ? { oneriler: v.oneriler } : {}) };
  });
}

// ───────────────────────── Alış ─────────────────────────

/** Alış ya da gider faturası kaydeder. Aynı tedarikçinin aynı numaralı faturası ikinci kez girilemez. */
export function alisFaturasiKaydet(depo: TamDepo, defter: Defter, g: AlisFaturasiGirdisi, kim: Kullanici, simdi = new Date()): FaturaSonucu {
  const { cari, uyarilar } = ortakKontrol(depo, g, kim, simdi);
  if (!cari.borcHesabi) throw new DefterHatasi('CARI_TUR', `${cari.kod} tedarikçi değil; alış faturası için tedarikçi olarak tanımlanmalı`);
  // Numara büyük harfe çevrilir: aynı fatura "abc…" ve "ABC…" yazımıyla iki kez kaydedilmesin (GİB numaraları büyük harflidir).
  const no = g.no.trim().toUpperCase();
  if (!/^[A-Z0-9\-/]{1,30}$/.test(no)) throw new DefterHatasi('NO', `Fatura numarası hatalı: ${g.no}`);
  const anahtar = `alis:${cari.vergiNo ?? cari.kod}:${no}`;
  // Eski sürümde küçük harfle kaydedilmiş faturalar anahtarla bulunamaz; aynı carinin listesi de taranır.
  const kayitli = faturaOku(depo, anahtar) ?? faturalar(depo, 'alis').find(f => (f.cariVergiNo ?? f.cariKodu) === (cari.vergiNo ?? cari.kod) && f.no.toUpperCase() === no);
  if (kayitli) throw new DefterHatasi('MUKERRER', `${cari.unvan} firmasının ${no} numaralı faturası zaten kayıtlı`);

  // KDV indirim süresi (KDVK 29/3)
  const izleyen = KDV_INDIRIM_SURESI.gecerli(g.tarih).deger.izleyenYil;
  const sonYil = Number(g.tarih.slice(0, 4)) + izleyen;
  if (Number(simdi.toISOString().slice(0, 4)) > sonYil && g.kalemler.some(k => k.kdvOrani > 0n)) {
    throw new DefterHatasi('KDV_SURESI', `${g.tarih} tarihli faturanın KDV indirim hakkı ${sonYil} sonunda bitti; KDV'nin gider olarak kaydı için mali müşavirinize danışın`);
  }

  // Para ve vergi cezası, gecikme zammı gibi gider yazılamayan kalemler 689'a (KKEG) gider (hizmet: vergi.kkeg).
  g = { ...g, kalemler: g.kalemler.map(k => {
    const kk = kkegKalemi(g.tarih, k.aciklama, k.hesap);
    if (!kk) return k;
    uyarilar.push(`${k.aciklama}: ${kk.ad} vergiden düşülemez; 689 KKEG hesabına yazıldı (${kk.dayanak})`);
    return { ...k, hesap: '689' };
  }) };
  if (cari.stopajTuru) { const t = stopajTuru(cari.stopajTuru), oran = stopajOrani(cari.stopajTuru, g.tarih); uyarilar.push(cari.stopajTuru === 'kira-isyeri' ? `Kira ödemesinde %${oran} stopaj kesilir ve ödeme tutarı ne olursa olsun banka ya da PTT ile yapılır` : cari.stopajTuru === 'serbest-meslek' ? `Serbest meslek ödemesinde %${oran} stopaj kesilir; makbuz kaydını serbest meslek şablonuyla yapın` : `${t.ad}: %${oran} stopaj kesilir (${t.dayanak}); muhtasarda ${t.muhtasarKodu} koduyla beyan edilir`); }
  const h = kalemleriHesapla(stokHesaplariniDoldur(depo, g), 'alis');
  uyarilar.push(...h.uyarilar);
  const toplam = toplamlar(h.kalemler);
  const tevsik = faturaTevsikUyarisi(g.tarih, toplam.odenecekTL, 'alis');
  if (tevsik) uyarilar.push(tevsik);
  const plan = stokPlani(depo, h.kalemler, 'alis', g.tarih, no);

  return depo.islemde(() => {
    const taslak: Omit<Fatura, 'yevmiyeNo'> = {
      no, tur: 'alis', cariKodu: cari.kod, cariUnvan: cari.unvan, ...(cari.vergiNo ? { cariVergiNo: cari.vergiNo } : {}),
      tarih: g.tarih, ...(g.vadeTarihi ? { vadeTarihi: g.vadeTarihi } : {}),
      paraBirimi: g.paraBirimi ?? 'TRY', ...(g.kur ? { kur: g.kur } : {}), kalemler: h.kalemler, toplam, kaydeden: kim.id, ...(g.not ? { not: g.not } : {}), ...(g.ekBilgi ? { ekBilgi: g.ekBilgi } : {}),
    };
    const fis = defter.kaydet({ tarih: g.tarih, aciklama: `Alış faturası ${no} · ${cari.unvan}`, kaynakBelge: no, satirlar: alisFisSatirlari({ ...taslak, yevmiyeNo: 0 }, cari) }, kim);
    const sh = stokYaz(depo, defter, plan, 'alis', g.tarih, no, kim, uyarilar);
    const fatura: Fatura = { ...taslak, yevmiyeNo: fis.yevmiyeNo, ...(sh.length ? { stokHareketleri: sh } : {}) };
    depo.kartYaz(KART, anahtar, fatura);
    return { fatura, fis, uyarilar };
  });
}

// ───────────────────────── İptal ─────────────────────────

/**
 * Faturayı iptal eder: fişini ters kayıtla kapatır, iptal kaydı ekler. Fatura ve numarası silinmez, yeniden kullanılmaz.
 * e-Fatura ve e-Arşiv iptalinin GİB tarafındaki süre ve yöntemi araştırma kuyruğu madde 3'tedir.
 * @param anahtar satışta fatura no, alışta faturalar() listesindeki kayıt anahtarı (alis:VKN:no)
 */
export function faturaIptalEt(depo: TamDepo, defter: Defter, anahtar: string, tarih: string, gerekce: string, kim: Kullanici, simdi = new Date()) {
  if (!IPTAL_EDEBILIR.has(kim.rol)) throw new DefterHatasi('YETKI', 'Faturayı yalnız işletme sahibi veya mali müşavir iptal eder');
  const f = faturaOku(depo, anahtar);
  if (!f) throw new DefterHatasi('BULUNAMADI', `Fatura yok: ${anahtar}`);
  if (faturaIptali(depo, anahtar)) throw new DefterHatasi('ZATEN_IPTAL', `${f.no} zaten iptal edildi`);
  // İptal ters kaydı faturadan önceki bir döneme ya da ileri tarihe düşmesin.
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tarih)) throw new DefterHatasi('TARIH', `Geçersiz tarih: ${tarih}`);
  if (tarih < f.tarih) throw new DefterHatasi('TARIH', `İptal tarihi fatura tarihinden (${f.tarih}) önce olamaz`);
  if (tarih > turkiyeGunu(simdi)) throw new DefterHatasi('TARIH', 'İleri tarihli iptal kaydedilemez');
  // Stok hareketleri aynı maliyetle tersine çevrilir; alış iptalinde mal elde değilse iptal reddedilir.
  const stokTersi = (f.stokHareketleri ?? []).map(n => stokHareketiOku(depo, n)!);
  // İptal, hareketi aynı depo ve aynı lot/seri numaralarıyla geri alır.
  const yer = (sh: (typeof stokTersi)[number]) => ({ ...(sh.depoKodu ? { depoKodu: sh.depoKodu } : {}), ...(sh.lotlar ? { lotlar: sh.lotlar } : {}) });
  for (const sh of stokTersi) stokHareketiKontrol(depo, { stokKodu: sh.stokKodu, tarih, tur: sh.tur === 'giris' ? 'cikis' : 'giris', miktar: sh.miktar, tutar: sh.tutar, belge: f.no, ...yer(sh) });
  return depo.islemde(() => {
    const ters = defter.tersKayit(f.yevmiyeNo, tarih, `Fatura iptali ${f.no}: ${gerekce}`, kim);
    for (const sh of stokTersi) {
      stokHareketiYaz(depo, { stokKodu: sh.stokKodu, tarih, tur: sh.tur === 'giris' ? 'cikis' : 'giris', miktar: sh.miktar, tutar: sh.tutar, belge: `İptal ${f.no}`, aciklama: gerekce, ...yer(sh) }, kim);
      if (sh.yevmiyeNo) defter.tersKayit(sh.yevmiyeNo, tarih, `Fatura iptali ${f.no}: satılan mal maliyeti`, kim);
    }
    const kayit = { no: f.no, tarih, gerekce, yevmiyeNo: ters.yevmiyeNo };
    depo.kartYaz(IPTAL, anahtar, kayit);
    return kayit;
  });
}

/** Alış faturasının kayıt anahtarı. */
export const alisAnahtari = (f: Pick<Fatura, 'no' | 'cariKodu' | 'cariVergiNo'>) => `alis:${f.cariVergiNo ?? f.cariKodu}:${f.no}`;

/** Dövizli faturada kalem satırına yazılacak döviz bilgisi (rapor ve e-belge için). */
export const kalemDovizi = (f: Fatura, tutar: Kurus): DovizBilgisi | undefined =>
  f.kur ? { birim: f.paraBirimi, tutar, kur: f.kur.kur, ...(f.kur.kaynak ? { kaynak: f.kur.kaynak } : {}) } : undefined;
