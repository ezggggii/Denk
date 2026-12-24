import { DefterHatasi, type Defter, type Fis, type Kullanici } from '../cekirdek/defter.ts';
import { oranla, tlYaz, type Kurus } from '../cekirdek/para.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { cariAc, cariBul, cariOku, type Cari } from '../kartlar/cari.ts';
import { vergiKimligi } from '../kartlar/kimlik.ts';
import { satisFaturasiKes, type FaturaGirdisi, type FaturaKalemi } from '../belge/fatura.ts';
import { stoklar } from '../stok/stok.ts';
import { turkiyeGunu } from '../genel/tarih.ts';
import { DIGER_FINANS_TURLERI, SETTLEMENT_TURLERI, TrendyolIstemci as TrendyolIstemciSinifi, kurusa, type TrendyolFinans, type TrendyolIstemci, type TrendyolPaketi } from './trendyol.ts';
import { baglantilar } from '../genel/baglanti.ts';

/**
 * Pazaryeri siparişlerinin deftere alınması (hizmet: satis.pazaryeri, R17). Trendyol, Hepsiburada, n11 ve Amazon.
 * Her pazaryeri istemcisi siparişlerini ortak paket biçimine (Trendyol alan adları ve durumları) çevirir; çekim, faturalama,
 * iptal/iade takibi hepsinde aynıdır. Hakediş (cari hesap ekstresi) şimdilik yalnız Trendyol.
 *
 * Akış (kararlar, SMMM'ye sorulacaklar listesinde "pazaryeri-*"):
 *  1. Çekim: paketler `pazaryeri-paket` kartına yazılır (paket numarası anahtar; aynı paket ikinci kez gelirse durum güncellenir).
 *  2. Faturalama: kullanıcı onayıyla (ya da sahip açtıysa çekimden sonra kendiliğinden) satış faturası kesilir.
 *     - Alıcı: kurumsal siparişte vergi numarasıyla, bireyselde T.C. kimlik no varsa onunla, yoksa Trendyol müşteri numarasıyla
 *       eşleşen cari (yoksa açılır). Böylece e-Arşiv faturada alıcı adı ve adresi doğru yazılır.
 *     - Tutar: satır brüt tutarından (KDV dahil) yalnız SATICI indirimi düşülür; Trendyol'un karşıladığı indirim fatura
 *       tutarından düşülmez (bedeli Trendyol öder). Matrah KDV dahil tutardan geri hesaplanır.
 *     - Ürün: barkod ya da stok koduyla stok kartı bulunursa stoktan düşer; bulunamazsa kalem stoksuz yazılır, uyarı verilir.
 *     - Alacak hemen alıcıdan Trendyol carisine aktarılır (müşteri parayı Trendyol'a öder): 120.Trendyol / 120.alıcı.
 *  3. İptal/iade: Trendyol'da iptal edilen ya da iade gelen faturalı paket "dikkat" listesine düşer; fatura iptali ya da
 *     iade kaydı kullanıcı onayıyla yapılır (kendiliğinden ters kayıt yazılmaz).
 *  4. Hakediş: cari hesap ekstresi çekilir; her ödeme talimatı (paymentOrderId) için brüt satış, komisyon, kesinti ve net
 *     ödeme hesaplanır. Ödeme kaydı: banka (net) + 320.Trendyol (komisyon ve kesinti faturaları; bunlar gelen e-Fatura
 *     olarak kuyruğa düşüp 320.Trendyol'a yazılır) / 120.Trendyol (brüt).
 */

const PAKET = 'pazaryeri-paket', FINANS = 'pazaryeri-finans', AYAR = 'pazaryeri-ayar', MUSTERI = 'pazaryeri-musteri';
const YAZABILIR = new Set(['sahip', 'calisan', 'mali-musavir', 'sistem']);
const yetki = (kim: Kullanici) => { if (!YAZABILIR.has(kim.rol)) throw new DefterHatasi('YETKI', `${kim.rol} pazaryeri işlemi yapamaz`); };
/** Faturası kesilmemesi gereken durumlar */
const KESILMEZ = new Set(['Cancelled', 'UnSupplied', 'Returned', 'UnDelivered']);

export type PaketDurumu = 'bekliyor' | 'faturalandi' | 'iptal' | 'dikkat';
export type Pazaryeri = 'trendyol' | 'hepsiburada' | 'n11' | 'amazon';
export const PAZARYERI_ADI: Record<Pazaryeri, string> = { trendyol: 'Trendyol', hepsiburada: 'Hepsiburada', n11: 'n11', amazon: 'Amazon' };
/** Ortak paket biçimi: Trendyol alanları; diğer pazaryerlerinde paket numarası metin olabilir. Durumlar Trendyol sözlüğüyle
 * (Created, Picking, Shipped, Delivered, Cancelled, Returned, UnSupplied, UnDelivered). */
export type OrtakPaket = Omit<TrendyolPaketi, 'shipmentPackageId'> & { shipmentPackageId: number | string };
export interface PaketKaynagi { pazaryeri: Pazaryeri; paketler(bas: Date, bit: Date): Promise<OrtakPaket[]> }
/** Kayıt anahtarı: Trendyol'da paket numarası (eski kayıtlarla uyum), diğerlerinde "hepsiburada-123" gibi. */
export const paketAnahtari = (pz: Pazaryeri, id: number | string) => (pz === 'trendyol' ? String(id) : `${pz}-${id}`);
export interface PazaryeriPaketi {
  pazaryeri: Pazaryeri;
  paketId: string;
  siparisNo: string;
  /** Türkiye günü */
  tarih: string;
  trendyolDurumu: string;
  durum: PaketDurumu;
  /** KDV dahil fatura tutarı (satıcı indirimi düşülmüş) */
  tutar: Kurus;
  ham: OrtakPaket;
  faturaNo?: string;
  cariKodu?: string;
  dikkat?: string;
  /** Fatura bağlantısı Trendyol'a bildirildi */
  linkBildirildi?: boolean;
  cekildi: string;
}
export interface PazaryeriAyari {
  /** Trendyol carisinin kodu (alacak ve komisyon borcu burada toplanır) */
  trendyolCari?: string;
  /** Çekimden sonra faturayı kendiliğinden kes (yalnız sahip açar) */
  otomatikFatura: boolean;
  /** Faturalanacak paketin en erken Trendyol durumu: varsayılan hazırlanmaya başlanan (Picking) */
  sonCekim?: string;
  sonFinansCekim?: string;
  /** Trendyol dışı pazaryerinin carisi */
  cari?: string;
}

export const pazaryeriAyari = (depo: TamDepo): PazaryeriAyari => depo.kart<PazaryeriAyari>(AYAR, 'trendyol') ?? { otomatikFatura: false };
export const pazaryeriPaketleri = (depo: TamDepo, durum?: PaketDurumu) =>
  depo.kartlar<PazaryeriPaketi>(PAKET).filter(p => !durum || p.durum === durum).sort((a, b) => b.tarih.localeCompare(a.tarih) || b.paketId.localeCompare(a.paketId));
export const pazaryeriPaketi = (depo: TamDepo, paketId: string) => depo.kart<PazaryeriPaketi>(PAKET, paketId);

export function pazaryeriAyarla(depo: TamDepo, g: { otomatikFatura: boolean; trendyolVkn?: string }, kim: Kullanici, zaman = new Date()): PazaryeriAyari {
  if (kim.rol !== 'sahip' && (g.otomatikFatura || kim.rol !== 'mali-musavir')) throw new DefterHatasi('YETKI', 'Otomatik faturayı yalnız işletme sahibi açar');
  const a = { ...pazaryeriAyari(depo), otomatikFatura: g.otomatikFatura };
  const cari = trendyolCarisi(depo, kim, zaman, g.trendyolVkn);
  a.trendyolCari = cari.kod;
  depo.kartYaz(AYAR, 'trendyol', a);
  depo.denetimEkle({ zaman: zaman.toISOString(), kim: `${kim.ad} (${kim.rol})`, islem: 'pazaryeri ayarı', ayrinti: `Trendyol otomatik fatura ${g.otomatikFatura ? 'açık' : 'kapalı'}` });
  return a;
}

/** Trendyol carisi: hem alacak (120, müşterinin ödediği) hem borç (320, komisyon faturaları) tarafı olan tek cari. */
function trendyolCarisi(depo: TamDepo, kim: Kullanici, zaman: Date, vkn?: string): Cari {
  const a = pazaryeriAyari(depo);
  const var_ = a.trendyolCari ? cariOku(depo, a.trendyolCari) : vkn ? cariBul(depo, vkn) : undefined;
  if (var_) {
    if (!var_.alacakHesabi || !var_.borcHesabi) throw new DefterHatasi('CARI', `${var_.kod} Trendyol carisi hem müşteri hem tedarikçi olmalı`);
    return var_;
  }
  const c = cariAc(depo, { tur: 'musteri-tedarikci', unvan: 'Trendyol (pazaryeri)', ...(vkn ? { vergiNo: vkn } : {}) }, kim, zaman);
  depo.kartYaz(AYAR, 'trendyol', { ...a, trendyolCari: c.kod });
  return c;
}

const tarihTR = (ms: number) => turkiyeGunu(new Date(ms));

/** Pazaryerinin carisi; Trendyol'da eski ayar alanı korunur. */
function pazaryeriCarisi(depo: TamDepo, pz: Pazaryeri, kim: Kullanici, zaman: Date): Cari {
  if (pz === 'trendyol') return trendyolCarisi(depo, kim, zaman);
  const a = depo.kart<PazaryeriAyari>(AYAR, pz) ?? { otomatikFatura: false };
  const var_ = a.cari ? cariOku(depo, a.cari) : undefined;
  if (var_) return var_;
  const c = cariAc(depo, { tur: 'musteri-tedarikci', unvan: `${PAZARYERI_ADI[pz]} (pazaryeri)` }, kim, zaman);
  depo.kartYaz(AYAR, pz, { ...a, cari: c.kod });
  return c;
}

/** Satırın KDV dahil fatura tutarı: brüt − satıcı indirimi. */
function satirTutari(s: TrendyolPaketi['lines'][number]): Kurus {
  const brut = s.lineGrossAmount !== undefined ? kurusa(s.lineGrossAmount) : kurusa(s.lineUnitPrice) * BigInt(s.quantity);
  return brut - kurusa(s.lineSellerDiscount);
}
const paketTutari = (p: OrtakPaket) => p.lines.reduce((a, s) => a + satirTutari(s), 0n);

/** Trendyol paketlerini çeker ve kaydeder. */
export function trendyolCek(depo: TamDepo, istemci: TrendyolIstemci, bas: Date, bit: Date, simdi = new Date()) {
  return pazaryeriCek(depo, { pazaryeri: 'trendyol', paketler: (b, e) => istemci.paketler(b, e) }, bas, bit, simdi);
}

/** Paketleri çeker ve kaydeder. Faturalı paket pazaryerinde iptal/iade olduysa "dikkat"e alınır. */
export async function pazaryeriCek(depo: TamDepo, kaynak: PaketKaynagi, bas: Date, bit: Date, simdi = new Date()): Promise<{ yeni: number; guncellenen: number; dikkat: number }> {
  const pz = kaynak.pazaryeri, ad = PAZARYERI_ADI[pz];
  const paketler = await kaynak.paketler(bas, bit);
  let yeni = 0, guncellenen = 0, dikkat = 0;
  depo.islemde(() => {
    for (const p of paketler) {
      const id = paketAnahtari(pz, p.shipmentPackageId);
      const eski = pazaryeriPaketi(depo, id);
      if (eski && eski.ham.lastModifiedDate !== undefined && p.lastModifiedDate !== undefined && p.lastModifiedDate < eski.ham.lastModifiedDate) continue;
      const kesilmez = KESILMEZ.has(p.status);
      let durum: PaketDurumu = eski?.durum ?? 'bekliyor';
      let not: string | undefined = eski?.dikkat;
      if (kesilmez && eski?.faturaNo && durum !== 'dikkat') {
        durum = 'dikkat'; dikkat++;
        not = p.status === 'Returned' ? `İade geldi; ${eski.faturaNo} için iade kaydı yapılmalı` : `${ad}'da ${p.status}; ${eski.faturaNo} faturası iptal edilmeli`;
      } else if (kesilmez && !eski?.faturaNo) durum = 'iptal';
      else if (!kesilmez && durum === 'iptal') durum = 'bekliyor';
      const k: PazaryeriPaketi = {
        pazaryeri: pz, paketId: id, siparisNo: p.orderNumber, tarih: tarihTR(p.orderDate), trendyolDurumu: p.status, durum,
        tutar: paketTutari(p), ham: p, cekildi: eski?.cekildi ?? simdi.toISOString(),
        ...(eski?.faturaNo ? { faturaNo: eski.faturaNo } : {}), ...(eski?.cariKodu ? { cariKodu: eski.cariKodu } : {}),
        ...(eski?.linkBildirildi ? { linkBildirildi: true } : {}), ...(not ? { dikkat: not } : {}),
      };
      depo.kartYaz(PAKET, id, k);
      if (eski) guncellenen++; else yeni++;
    }
    depo.kartYaz(AYAR, pz, { ...(depo.kart<PazaryeriAyari>(AYAR, pz) ?? { otomatikFatura: false }), sonCekim: bit.toISOString() });
  });
  depo.denetimEkle({ zaman: simdi.toISOString(), kim: 'Pazaryeri', islem: `${ad} sipariş çekimi`, ayrinti: `${yeni} yeni, ${guncellenen} güncellenen, ${dikkat} dikkat` });
  return { yeni, guncellenen, dikkat };
}

/** Alıcı carisi: VKN → TCKN → Trendyol müşteri numarası; yoksa açılır. */
function aliciCarisi(depo: TamDepo, pz: Pazaryeri, p: OrtakPaket, kim: Kullanici, zaman: Date): Cari {
  const adr = p.invoiceAddress ?? {};
  const vkn = (adr.taxNumber ?? p.taxNumber ?? '').replace(/\s/g, '');
  const tckn = (p.identityNumber ?? '').replace(/\s/g, '');
  // 11111111111: Trendyol'un ve GİB'in kimliği bilinmeyen nihai tüketici numarası; cari anahtarı yapılmaz.
  const kimlik = vkn && vergiKimligi(vkn) ? vkn : tckn && tckn !== '11111111111' && vergiKimligi(tckn) ? tckn : undefined;
  if (kimlik) { const c = cariBul(depo, kimlik); if (c) return c; }
  const musteriAnahtari = p.customerId !== undefined ? `${pz}:${p.customerId}` : undefined;
  if (!kimlik && musteriAnahtari) {
    const kod = depo.kart<{ cari: string }>(MUSTERI, musteriAnahtari)?.cari;
    const c = kod ? cariOku(depo, kod) : undefined;
    if (c) return c;
  }
  const ad = (adr.company?.trim() && kimlik === vkn ? adr.company : undefined) ?? adr.fullName ?? [adr.firstName ?? p.customerFirstName, adr.lastName ?? p.customerLastName].filter(Boolean).join(' ');
  const c = cariAc(depo, {
    tur: 'musteri', unvan: ad?.trim() || `${PAZARYERI_ADI[pz]} müşterisi ${p.customerId ?? p.orderNumber}`,
    ...(kimlik ? { vergiNo: kimlik } : {}), ...(adr.taxOffice ? { vergiDairesi: adr.taxOffice } : {}),
    ...(adr.fullAddress ?? adr.address1 ? { adres: adr.fullAddress ?? adr.address1 } : {}), ...(adr.city ? { il: adr.city } : {}), ...(adr.district ? { ilce: adr.district } : {}),
    ulke: adr.countryCode === 'TR' || !adr.countryCode ? 'Türkiye' : adr.countryCode,
  }, kim, zaman);
  if (!kimlik && musteriAnahtari) depo.kartYaz(MUSTERI, musteriAnahtari, { cari: c.kod });
  return c;
}

/** Stok kartı: önce barkod, sonra stok kodu. */
function stokKarti(depo: TamDepo, s: TrendyolPaketi['lines'][number]) {
  const kartlar = stoklar(depo);
  return (s.barcode ? kartlar.find(k => k.barkod === s.barcode) : undefined) ?? (s.stockCode ? kartlar.find(k => k.kod === s.stockCode || k.barkod === s.stockCode) : undefined);
}

export interface FaturalamaSonucu { faturaNo: string; fis: Fis; aktarimFisi: Fis; uyarilar: string[] }

/** Paketin satış faturasını keser ve alacağı pazaryeri carisine aktarır (tek işlemde). */
export const trendyolFaturala = (...a: Parameters<typeof pazaryeriFaturala>) => pazaryeriFaturala(...a);
/** Paketin fatura satırları (KDV dahil pazaryeri tutarından KDV hariç birim fiyat) ve stok kartı eşleşmesi. Yan etkisi yok. */
function paketKalemleri(depo: TamDepo, p: Pick<TrendyolPaketi, 'lines'>, uyarilar: string[]): FaturaKalemi[] {
  return p.lines.map(s => {
    if (!Number.isInteger(s.quantity) || s.quantity <= 0) throw new DefterHatasi('ALAN', `${s.productName}: miktar geçersiz`);
    const oran = BigInt(Math.round(s.vatRate));
    const dahil = satirTutari(s);
    if (dahil <= 0n) throw new DefterHatasi('TUTAR', `${s.productName}: satır tutarı sıfır ya da eksi`);
    // KDV dahil tutardan birim matrah: (dahil × 100 / (100 + oran)) / miktar, kuruşa yuvarlanır.
    // Miktar 1'den büyükse kuruş yuvarlaması toplamı kaydırabilir: komşu birim fiyatlardan toplamı en yakın olan seçilir.
    const q = BigInt(s.quantity);
    const tahmin = oranla(dahil * 100n, 1n, (100n + oran) * q);
    const toplamI = (b: bigint) => b * q + oranla(b * q, oran, 100n);
    const birim = [tahmin, tahmin - 1n, tahmin + 1n].filter(b => b > 0n).sort((a, b) => { const fa = toplamI(a) - dahil, fb = toplamI(b) - dahil; return Number((fa < 0n ? -fa : fa) - (fb < 0n ? -fb : fb)); })[0]!;
    const kart = stokKarti(depo, s);
    if (!kart) uyarilar.push(`${s.productName} (${s.barcode ?? s.stockCode ?? 'barkodsuz'}) için stok kartı bulunamadı; stoktan düşülmedi`);
    return {
      aciklama: s.productName.slice(0, 200), miktar: String(s.quantity), birim: kart?.birim ?? 'C62', birimFiyat: birim, kdvOrani: oran,
      ...(oran === 0n ? { istisnaKodu: '350' } : {}), ...(kart ? { stokKodu: kart.kod } : {}),
    };
  });
}
function faturalanabilir(depo: TamDepo, paketId: string) {
  const k = pazaryeriPaketi(depo, paketId);
  if (!k) throw new DefterHatasi('BULUNAMADI', `Paket yok: ${paketId}`);
  if (k.faturaNo) throw new DefterHatasi('MUKERRER', `${paketId} paketi ${k.faturaNo} ile faturalandı`);
  const pz = k.pazaryeri ?? 'trendyol', ad = PAZARYERI_ADI[pz];
  if (KESILMEZ.has(k.trendyolDurumu)) throw new DefterHatasi('DURUM', `${ad} durumu ${k.trendyolDurumu}; fatura kesilmez`);
  const p = k.ham;
  if (p.currencyCode && p.currencyCode !== 'TRY') throw new DefterHatasi('DOVIZ', `${p.currencyCode} cinsinden paket (yurt dışı satış) bu yoldan faturalanmaz`);
  if (!p.lines.length) throw new DefterHatasi('ALAN', 'Pakette satır yok');
  return { k, pz, ad, p };
}
/**
 * "Faturalandır" (kullanıcı 24 Ara): sipariş bilgileriyle dolu fatura kesme ekranı için taslak. Hiçbir şey yazmaz; kişi
 * kontrol edip keser (pazaryeriFaturala, düzeltmeleriyle).
 */
export function pazaryeriTaslak(depo: TamDepo, paketId: string, simdi = new Date()) {
  const { k, ad, p } = faturalanabilir(depo, paketId);
  const uyarilar: string[] = [];
  const kalemler = paketKalemleri(depo, p, uyarilar);
  const bugun = turkiyeGunu(simdi);
  return { paketId, pazaryeri: ad, siparisNo: p.orderNumber, tarih: bugun < k.tarih ? k.tarih : bugun, siparisTarihi: k.tarih, tutar: k.tutar,
    alici: { ad: p.invoiceAddress?.company || [p.customerFirstName, p.customerLastName].filter(Boolean).join(' ') || p.invoiceAddress?.fullName || 'Alıcı', ...((p.invoiceAddress?.taxNumber ?? p.taxNumber) ? { vkn: p.invoiceAddress?.taxNumber ?? p.taxNumber } : {}), ...(p.identityNumber ? { tcknVar: true } : {}) },
    kalemler, not: `${ad} sipariş ${p.orderNumber}, paket ${paketId}`, uyarilar };
}

export interface FaturalamaDuzeni { no?: string; kalemler?: FaturaKalemi[]; not?: string; ekBilgi?: FaturaGirdisi['ekBilgi'] }
export function pazaryeriFaturala(depo: TamDepo, defter: Defter, paketId: string, kim: Kullanici, simdi = new Date(), duzen: FaturalamaDuzeni = {}): FaturalamaSonucu {
  yetki(kim);
  const { k, pz, ad, p } = faturalanabilir(depo, paketId);
  const bugun = turkiyeGunu(simdi);
  // Fatura sipariş gününden önce kesilemez; bugün kesilir (teslim, kargoya verildiği gün; 7 gün denetimi fatura modülünde).
  const tarih = bugun < k.tarih ? k.tarih : bugun;
  return depo.islemde(() => {
    const tc = pazaryeriCarisi(depo, pz, kim, simdi);
    const alici = aliciCarisi(depo, pz, p, kim, simdi);
    const uyarilar: string[] = [];
    const kalemler: FaturaKalemi[] = duzen.kalemler?.length ? duzen.kalemler : paketKalemleri(depo, p, uyarilar);
    const r = satisFaturasiKes(depo, defter, { cariKodu: alici.kod, tarih, teslimTarihi: tarih, kalemler, not: duzen.not?.trim() || `${ad} sipariş ${p.orderNumber}, paket ${paketId}`, ...(duzen.no ? { no: duzen.no } : {}), ekBilgi: { ...(duzen.ekBilgi ?? {}), siparisNo: p.orderNumber, kaynak: `${ad} paket ${paketId}` } }, kim, simdi);
    uyarilar.push(...r.uyarilar);
    const fark = r.fatura.toplam.odenecekTL - k.tutar;
    if (fark !== 0n) uyarilar.push(`Fatura toplamı ${ad} tutarından ${tlYaz(fark < 0n ? -fark : fark)} TL ${fark < 0n ? 'az' : 'fazla'} (birim fiyat yuvarlaması)`);
    const aktarim = defter.kaydet({
      tarih, aciklama: `${ad} ${p.orderNumber}: alacak pazaryerine aktarıldı`, kaynakBelge: r.fatura.no,
      satirlar: [
        { hesap: tc.alacakHesabi!, borc: r.fatura.toplam.odenecekTL, alacak: 0n, aciklama: `${ad} paket ${paketId}` },
        { hesap: alici.alacakHesabi!, borc: 0n, alacak: r.fatura.toplam.odenecekTL, aciklama: r.fatura.no },
      ],
    }, kim);
    depo.kartYaz(PAKET, paketId, { ...k, durum: 'faturalandi', faturaNo: r.fatura.no, cariKodu: alici.kod } satisfies PazaryeriPaketi);
    depo.denetimEkle({ zaman: simdi.toISOString(), kim: `${kim.ad} (${kim.rol})`, islem: 'pazaryeri faturası', ayrinti: `${ad} ${paketId} → ${r.fatura.no}` });
    return { faturaNo: r.fatura.no, fis: r.fis, aktarimFisi: aktarim, uyarilar };
  });
}

/** Otomatik fatura açıksa bekleyen paketleri keser; hata veren paket atlanır ve dikkat'e yazılır. */
export function trendyolOtomatikFaturala(depo: TamDepo, defter: Defter, simdi = new Date()): { kesilen: string[]; atlanan: { paket: string; neden: string }[] } {
  const kesilen: string[] = [], atlanan: { paket: string; neden: string }[] = [];
  if (!pazaryeriAyari(depo).otomatikFatura) return { kesilen, atlanan };
  const sistem: Kullanici = { id: 'sistem', ad: 'Pazaryeri otomatik fatura', rol: 'sistem' };
  for (const p of pazaryeriPaketleri(depo, 'bekliyor')) {
    // Henüz onaylanmamış (Created/Awaiting) paket iptal edilebilir: hazırlanmaya başlanınca kesilir.
    if (['Created', 'Awaiting'].includes(p.trendyolDurumu)) continue;
    try { kesilen.push(pazaryeriFaturala(depo, defter, p.paketId, sistem, simdi).faturaNo); }
    catch (e) { atlanan.push({ paket: p.paketId, neden: (e as Error).message }); }
  }
  return { kesilen, atlanan };
}

/** Kullanıcı faturayı iptal ettikten ya da iade kaydını yaptıktan sonra dikkat işaretini kapatır. */
export function dikkatKapat(depo: TamDepo, paketId: string, not: string, kim: Kullanici, zaman = new Date()) {
  yetki(kim);
  const k = pazaryeriPaketi(depo, paketId);
  if (!k || k.durum !== 'dikkat') throw new DefterHatasi('DURUM', `${paketId} dikkat listesinde değil`);
  const yeni: PazaryeriPaketi = { ...k, durum: 'iptal' };
  delete yeni.dikkat;
  depo.kartYaz(PAKET, paketId, yeni);
  depo.denetimEkle({ zaman: zaman.toISOString(), kim: `${kim.ad} (${kim.rol})`, islem: 'pazaryeri dikkat kapatıldı', ayrinti: `${paketId}: ${not}` });
}

// ───────────────────────── Hakediş ─────────────────────────

export interface FinansKaydi extends TrendyolFinans { kaynak: 'settlements' | 'otherfinancials'; islendi?: number }

export async function trendyolFinansCek(depo: TamDepo, istemci: TrendyolIstemci, bas: Date, bit: Date, simdi = new Date()): Promise<{ yeni: number }> {
  const s = await istemci.finans('settlements', bas, bit, SETTLEMENT_TURLERI);
  const o = await istemci.finans('otherfinancials', bas, bit, DIGER_FINANS_TURLERI);
  let yeni = 0;
  depo.islemde(() => {
    for (const [kaynak, l] of [['settlements', s], ['otherfinancials', o]] as const) for (const x of l) {
      const id = `${kaynak}:${x.id}`;
      const eski = depo.kart<FinansKaydi>(FINANS, id);
      if (!eski) yeni++;
      depo.kartYaz(FINANS, id, { ...x, kaynak, ...(eski?.islendi ? { islendi: eski.islendi } : {}) } satisfies FinansKaydi);
    }
    depo.kartYaz(AYAR, 'trendyol', { ...pazaryeriAyari(depo), sonFinansCekim: bit.toISOString() });
  });
  depo.denetimEkle({ zaman: simdi.toISOString(), kim: 'Pazaryeri', islem: 'Trendyol cari hesap çekimi', ayrinti: `${yeni} yeni hareket` });
  return { yeni };
}

export interface OdemeOzeti {
  odemeNo: number;
  odemeGunu?: string;
  /** Müşteriye satılan (satış − iade − satıcı indirimleri), KDV dahil */
  brut: Kurus;
  komisyon: Kurus;
  /** Kesinti faturaları (kargo, hizmet bedeli vb.) */
  kesinti: Kurus;
  /**
   * e-Ticaret stopajı (Trendyol "Stoppage" hareketi; GVK 94/19, KVK 15/1-h, %1, src/vergi/stopaj.ts). Satıcının gelir ya da
   * kurumlar vergisinden mahsup edilecek peşin ödenen vergidir: 193'e yazılır, gider değildir.
   */
  stopaj: Kurus;
  /** Trendyol'un ödeyeceği */
  net: Kurus;
  hareket: number;
  islendi?: number;
}

/** Ödeme talimatı başına özet. Satışta credit, iadede debt; komisyon satışta artı, iadede eksi. */
export function trendyolOdemeleri(depo: TamDepo): OdemeOzeti[] {
  const m = new Map<number, OdemeOzeti>();
  for (const x of depo.kartlar<FinansKaydi>(FINANS)) {
    if (x.paymentOrderId === undefined || x.paymentOrderId === null) continue;
    const o = m.get(x.paymentOrderId) ?? { odemeNo: x.paymentOrderId, brut: 0n, komisyon: 0n, kesinti: 0n, stopaj: 0n, net: 0n, hareket: 0 };
    if (x.paymentDate) o.odemeGunu = tarihTR(x.paymentDate);
    if (x.islendi) o.islendi = x.islendi;
    if (x.kaynak === 'settlements') {
      const tutar = kurusa(x.credit) - kurusa(x.debt);
      o.brut += tutar;
      const kom = kurusa(x.commissionAmount);
      o.komisyon += tutar < 0n ? -(kom < 0n ? -kom : kom) : (kom < 0n ? -kom : kom);
    } else if (x.transactionType === 'Stoppage') {
      o.stopaj += kurusa(x.debt) - kurusa(x.credit);
    } else if (x.transactionType === 'DeductionInvoices' || x.transactionType === 'ReturnInvoice') {
      o.kesinti += kurusa(x.debt) - kurusa(x.credit);
    }
    o.hareket++;
    m.set(x.paymentOrderId, o);
  }
  for (const o of m.values()) o.net = o.brut - o.komisyon - o.kesinti - o.stopaj;
  return [...m.values()].sort((a, b) => (b.odemeGunu ?? '').localeCompare(a.odemeGunu ?? '') || b.odemeNo - a.odemeNo);
}

/**
 * Bankaya gelen Trendyol ödemesini kaydeder: banka borç (net), 320.Trendyol borç (komisyon + kesinti),
 * 193 borç (e-ticaret stopajı), 120.Trendyol alacak (brüt). Banka tutarı özetteki netle tutmazsa kayıt yapılmaz.
 */
export function trendyolOdemeKaydet(depo: TamDepo, defter: Defter, g: { odemeNo: number; bankaHesabi: string; tarih: string; bankayaGelen: Kurus }, kim: Kullanici, simdi = new Date()): Fis {
  yetki(kim);
  const o = trendyolOdemeleri(depo).find(x => x.odemeNo === g.odemeNo);
  if (!o) throw new DefterHatasi('BULUNAMADI', `Ödeme talimatı yok: ${g.odemeNo}`);
  if (o.islendi) throw new DefterHatasi('MUKERRER', `${g.odemeNo} ödemesi #${o.islendi} ile kaydedildi`);
  if (!/^10[0-9](\.|$)/.test(g.bankaHesabi)) throw new DefterHatasi('HESAP', 'Ödeme bir banka hesabına (102) gelir');
  if (g.bankayaGelen !== o.net) throw new DefterHatasi('TUTAR', `Bankaya gelen ${tlYaz(g.bankayaGelen)} TL, Trendyol ekstresindeki net ${tlYaz(o.net)} TL; fark kontrol edilmeli`);
  if (o.brut <= 0n) throw new DefterHatasi('TUTAR', 'Ödemenin brüt satış tutarı sıfır ya da eksi');
  return depo.islemde(() => {
    const tc = trendyolCarisi(depo, kim, simdi);
    const kesinti = o.komisyon + o.kesinti;
    const fis = defter.kaydet({
      tarih: g.tarih, aciklama: `Trendyol ödemesi ${g.odemeNo}`, kaynakBelge: `trendyol-odeme:${g.odemeNo}`,
      satirlar: [
        { hesap: g.bankaHesabi, borc: o.net, alacak: 0n },
        ...(kesinti > 0n ? [{ hesap: tc.borcHesabi!, borc: kesinti, alacak: 0n, aciklama: 'Komisyon ve kesinti faturalarıyla mahsup' }] : []),
        ...(kesinti < 0n ? [{ hesap: tc.borcHesabi!, borc: 0n, alacak: -kesinti, aciklama: 'Komisyon iadesi' }] : []),
        ...(o.stopaj > 0n ? [{ hesap: '193', borc: o.stopaj, alacak: 0n, aciklama: 'e-Ticaret stopajı (GVK 94/19), vergiden mahsup edilir' }] : []),
        ...(o.stopaj < 0n ? [{ hesap: '193', borc: 0n, alacak: -o.stopaj, aciklama: 'e-Ticaret stopajı iadesi' }] : []),
        { hesap: tc.alacakHesabi!, borc: 0n, alacak: o.brut, aciklama: `${o.hareket} hareket` },
      ],
    }, kim);
    for (const x of depo.kartlar<FinansKaydi>(FINANS)) if (x.paymentOrderId === g.odemeNo) depo.kartYaz(FINANS, `${x.kaynak}:${x.id}`, { ...x, islendi: fis.yevmiyeNo });
    return fis;
  });
}

/** Ekran için özet: bekleyen ve dikkat isteyen paketler, işlenmemiş ödemeler. */
export function pazaryeriOzeti(depo: TamDepo) {
  const paketler = pazaryeriPaketleri(depo);
  const say = (d: PaketDurumu) => paketler.filter(p => p.durum === d).length;
  return {
    ayar: pazaryeriAyari(depo),
    sayilar: { bekliyor: say('bekliyor'), faturalandi: say('faturalandi'), iptal: say('iptal'), dikkat: say('dikkat') },
    paketler: paketler.slice(0, 200).map(p => ({ pazaryeri: p.pazaryeri ?? 'trendyol', paketId: p.paketId, siparisNo: p.siparisNo, tarih: p.tarih, trendyolDurumu: p.trendyolDurumu, durum: p.durum, tutar: p.tutar, faturaNo: p.faturaNo, dikkat: p.dikkat, alici: [p.ham.customerFirstName, p.ham.customerLastName].filter(Boolean).join(' '), satir: p.ham.lines.length })),
    odemeler: trendyolOdemeleri(depo).slice(0, 50),
  };
}

/** Faturası kesilmiş paketin e-Arşiv bağlantısını Trendyol'a bildirir. */
export async function trendyolLinkBildir(depo: TamDepo, istemci: TrendyolIstemci, paketId: string, link: string, simdi = new Date()) {
  const k = pazaryeriPaketi(depo, paketId);
  if (!k?.faturaNo) throw new DefterHatasi('DURUM', `${paketId} faturalanmadı`);
  const r = await istemci.faturaLinki({ shipmentPackageId: Number(paketId), invoiceLink: link, invoiceNumber: k.faturaNo, invoiceDateTime: simdi.getTime() });
  depo.kartYaz(PAKET, paketId, { ...k, linkBildirildi: true });
  return r;
}

// ───────────────────────── Bağlantı ─────────────────────────

/** Kasadaki gizli bilginin adı (kabuğun kasa adı kuralı: harf, rakam, tire). */
export const trendyolKasaAdi = (saticiId: string, ortam: 'test' | 'canli') => `trendyol-${saticiId}-${ortam}`;

/** Açık Trendyol bağlantısından istemci kurar; bağlantı ya da kasadaki anahtar yoksa undefined. */
export async function acikTrendyol(depo: TamDepo, kasa: { oku(ad: string): Promise<string | undefined> } | undefined, fetchF?: typeof fetch): Promise<TrendyolIstemci | undefined> {
  const b = baglantilar(depo).find(x => x.tur === 'pazaryeri' && x.ayarlar.saglayici === 'trendyol' && x.acik);
  if (!b || !b.gizliAnahtar || !kasa) return undefined;
  const sir = await kasa.oku(b.gizliAnahtar);
  if (!sir) return undefined;
  const { anahtar, gizli } = JSON.parse(sir) as { anahtar: string; gizli: string };
  return new TrendyolIstemciSinifi({ saticiId: b.ayarlar.saticiId!, apiAnahtari: anahtar, apiSirri: gizli, ortam: b.ayarlar.ortam === 'canli' ? 'canli' : 'test', ...(fetchF ? { fetch: fetchF } : {}) });
}
