import { DefterHatasi, dovizTL, type Defter, type Kullanici } from '../cekirdek/defter.ts';
import { oranla, tlYaz, type Kurus } from '../cekirdek/para.ts';
import { hesabaDahil } from '../cekirdek/ekstre.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { bildir } from '../genel/bildirim.ts';
import { cariler, cariOku } from '../kartlar/cari.ts';
import { faturaIptali, faturaOku, faturalar, alisAnahtari, satisFaturasiKes, type Fatura, type FaturaKalemi, type FaturaSonucu } from './fatura.ts';

/**
 * Kur farkı faturası (hizmet: fatura.kur-farki; KDVK 24/c, KDV GUT).
 * Dövizli kesilen faturanın bedeli farklı kurdan tahsil (ya da ödenmiş) olunca TL'de fark doğar. Fark KDV matrahına girer;
 * lehine fark kalan taraf, tahsilatın yapıldığı dönemde, asıl faturadaki KDV oranıyla kur farkı faturası keser. Fark KDV dahil
 * kabul edilir, matrah ve KDV içinden ayrılır. Çekte paranın fiilen geçtiği gün esas alınır. Dönem sonu değerlemesi için kur
 * farkı faturası kesilmez. Kesilmezse fatura başına özel usulsüzlük cezası doğar.
 *
 * Hesap: kapanan döviz × (tahsilat kuru − fatura kuru). Satışta pozitifse satıcı (biz), negatifse alıcı keser; alışta tersi.
 * Faturada birden çok KDV oranı varsa fark kalemlerin TL matrahı oranında oranlara bölünür.
 */
export interface KurFarkiGirdisi {
  /** Satış faturası no ya da alış faturası anahtarı (alis:VKN:no) */
  fatura: string;
  /** Tahsilat ya da ödemenin fiilen yapıldığı gün */
  tarih: string;
  /** Bu tahsilatın kapattığı döviz tutarı (fatura para biriminin kuruşu) */
  dovizTutar: Kurus;
  /** Tahsilat günü kuru ("32.1050") ya da doğrudan TL tutar */
  kur?: string;
  tlTutar?: Kurus;
}
export interface KurFarki {
  faturaNo: string; tur: 'satis' | 'alis'; paraBirimi: string; faturaKuru: string; dovizTutar: Kurus;
  /** Faturadaki kur ile bu dövizin TL'si ve fiilen alınan/ödenen TL */
  faturaTL: Kurus; odenenTL: Kurus;
  /** KDV dahil fark, işaretsiz */
  fark: Kurus;
  /** Kur farkı faturasını kim keser */
  kesen: 'biz' | 'karsi' | 'yok';
  oranlar: { kdvOrani: bigint; matrah: Kurus; kdv: Kurus }[];
  aciklama: string;
}

/** Fark KDV dahil kabul edilir: matrah = fark × 100 / (100 + oran). */
function icindenAyir(dahil: Kurus, oran: bigint): { matrah: Kurus; kdv: Kurus } {
  const matrah = oranla(dahil, 100n, 100n + oran);
  return { matrah, kdv: dahil - matrah };
}

export function kurFarkiHesapla(depo: TamDepo, g: KurFarkiGirdisi): KurFarki {
  const f = faturaOku(depo, g.fatura);
  if (!f) throw new DefterHatasi('BULUNAMADI', `Fatura yok: ${g.fatura}`);
  if (!f.kur || f.paraBirimi === 'TRY') throw new DefterHatasi('DOVIZ', `${f.no} TL faturası; kur farkı doğmaz`);
  if (faturaIptali(depo, g.fatura)) throw new DefterHatasi('IPTAL', `${f.no} iptal edilmiş`);
  if (g.tarih < f.tarih) throw new DefterHatasi('TARIH', 'Tahsilat fatura tarihinden önce olamaz');
  if (g.dovizTutar <= 0n || g.dovizTutar > f.toplam.odenecek) throw new DefterHatasi('TUTAR', `Kapanan döviz 0 ile fatura toplamı (${tlYaz(f.toplam.odenecek)} ${f.paraBirimi}) arasında olmalı`);
  if ((g.kur === undefined) === (g.tlTutar === undefined)) throw new DefterHatasi('KUR', 'Tahsilat kuru ya da TL tutarından biri verilmeli');
  const faturaTL = dovizTL({ birim: f.paraBirimi, tutar: g.dovizTutar, kur: f.kur.kur });
  const odenenTL = g.tlTutar ?? dovizTL({ birim: f.paraBirimi, tutar: g.dovizTutar, kur: g.kur! });
  const fark = odenenTL - faturaTL;
  const mutlak = fark < 0n ? -fark : fark;
  // Satışta fazla TL tahsil edildiyse satıcı (biz) keser; alışta fazla TL ödendiyse satıcı (karşı taraf) keser.
  const kesen = fark === 0n ? 'yok' : (f.tur === 'satis') === (fark > 0n) ? 'biz' : 'karsi';
  // Oranlara bölüş: kalemlerin TL matrahı oranında; son orana kalan kuruş.
  const gruplar = new Map<bigint, Kurus>();
  for (const k of f.kalemler) gruplar.set(k.kdvOrani, (gruplar.get(k.kdvOrani) ?? 0n) + k.matrahTL);
  const toplamMatrah = [...gruplar.values()].reduce((a, b) => a + b, 0n);
  const sirali = [...gruplar.entries()].sort((a, b) => Number(b[0] - a[0]));
  let kalan = mutlak;
  const oranlar = sirali.map(([oran, m], i) => {
    const pay = i === sirali.length - 1 ? kalan : oranla(mutlak, m, toplamMatrah);
    kalan -= pay;
    return { kdvOrani: oran, ...icindenAyir(pay, oran) };
  }).filter(o => o.matrah + o.kdv > 0n);
  const kim = kesen === 'biz' ? 'siz keseceksiniz' : kesen === 'karsi' ? `${f.cariUnvan} kesecek` : 'fark yok';
  const aciklama = fark === 0n ? 'Kur farkı yok' : `${f.no}: ${tlYaz(g.dovizTutar)} ${f.paraBirimi} için faturada ${tlYaz(faturaTL)} TL, ${f.tur === 'satis' ? 'tahsil edilen' : 'ödenen'} ${tlYaz(odenenTL)} TL; ${tlYaz(mutlak)} TL (KDV dahil) kur farkı faturasını ${kim}`;
  return { faturaNo: f.no, tur: f.tur, paraBirimi: f.paraBirimi, faturaKuru: f.kur.kur, dovizTutar: g.dovizTutar, faturaTL, odenenTL, fark: mutlak, kesen, oranlar, aciklama };
}

/**
 * Kur farkı faturasını keser (satış faturası; gelir 646 Kambiyo Kârları, KDV 391). Yalnız farkı biz kesiyorsak ve fatura
 * satış faturasıysa (alıcı müşteri carisidir). Alışta lehimize fark doğarsa tedarikçinin müşteri olarak tanımlanması gerekir.
 */
export function kurFarkiFaturasiKes(depo: TamDepo, defter: Defter, g: KurFarkiGirdisi, kim: Kullanici, simdi = new Date()): { farki: KurFarki; sonuc: FaturaSonucu } {
  const farki = kurFarkiHesapla(depo, g);
  if (farki.kesen !== 'biz') throw new DefterHatasi('KESEN', farki.kesen === 'yok' ? 'Kur farkı yok' : `Kur farkı faturasını karşı taraf keser: ${farki.aciklama}`);
  const f = faturaOku(depo, g.fatura)!;
  const cari = cariOku(depo, f.cariKodu)!;
  if (!cari.alacakHesabi) throw new DefterHatasi('CARI_TUR', `${cari.unvan} müşteri olarak tanımlı değil; kur farkı faturası için cari türünü "müşteri ve tedarikçi" yapın`);
  const kalemler: FaturaKalemi[] = farki.oranlar.map(o => ({
    aciklama: `Kur farkı (${f.no}, ${tlYaz(farki.dovizTutar)} ${f.paraBirimi}, ${farki.faturaKuru} → tahsilat)`, miktar: '1', birim: 'C62', birimFiyat: o.matrah,
    kdvOrani: o.kdvOrani, hesap: '646', tevkifatIsTuru: '', ...(o.kdvOrani === 0n ? { istisnaKodu: f.kalemler.find(k => k.kdvOrani === 0n)?.istisnaKodu ?? '301' } : {}),
  }));
  const sonuc = satisFaturasiKes(depo, defter, { cariKodu: f.cariKodu, tarih: g.tarih, kalemler, not: farki.aciklama }, kim, simdi);
  return { farki, sonuc };
}

/**
 * Dövizli faturası açık olan cariyle tahsilat ya da ödeme yapılınca hatırlatır: kur farkı hesaplanmalı.
 * Nakit ve banka hareketinden sonra çağrılır; aynı hareket için ikinci kez bildirim üretmez.
 */
export function kurFarkiHatirlat(depo: TamDepo, karsiHesaplar: readonly string[], tarih: string, yevmiyeNo: number): boolean {
  const c = cariler(depo, true).find(x => karsiHesaplar.some(h => (x.alacakHesabi && hesabaDahil(h, x.alacakHesabi)) || (x.borcHesabi && hesabaDahil(h, x.borcHesabi))));
  if (!c) return false;
  const yil = Number(tarih.slice(0, 4));
  const dovizli = faturalar(depo).filter((f: Fatura) => f.cariKodu === c.kod && f.kur && f.paraBirimi !== 'TRY' && f.tarih <= tarih && Number(f.tarih.slice(0, 4)) >= yil - 1
    && !faturaIptali(depo, f.tur === 'satis' ? f.no : alisAnahtari(f)));
  if (!dovizli.length) return false;
  return bildir(depo, {
    anahtar: `kur-farki:${yevmiyeNo}`, tur: 'kur-farki', baslik: `${c.unvan}: dövizli faturaya ${tarih} tahsilat/ödeme`,
    metin: `${dovizli.map(f => `${f.no} (${f.paraBirimi}, kur ${f.kur!.kur})`).join(', ')} dövizli. Kur farkı doğduysa kur farkı faturası bu dönem içinde kesilmeli; Faturalar > Kur farkı ekranından hesaplayın (KDVK 24/c).`,
    onem: 'uyari', tarih, hizmet: 'fatura.kur-farki',
  });
}
