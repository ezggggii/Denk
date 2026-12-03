import { DefterHatasi, type Defter, type Kullanici } from '../cekirdek/defter.ts';
import { EBELGE_ESIKLERI, FATURA_SURESI } from '../cekirdek/kurallar.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { cariOku } from '../kartlar/cari.ts';
import { firmaOku } from '../kartlar/firma.ts';
import { satisFaturasiKes, kalemleriHesapla, type FaturaKalemi, type FaturaSonucu } from '../belge/fatura.ts';

/**
 * Teklif, sipariş ve irsaliye (hizmet: satis.siparis-irsaliye).
 * Akış: teklif → (kabul) sipariş → (sevk) irsaliye → fatura. Her adım öncekinin kalemlerini taşır, kısmi sevk ve kısmi
 * faturalama desteklenir. Teklif ve sipariş muhasebe kaydı doğurmaz; fatura doğurur.
 * - İrsaliyesi kesilip 7 gün içinde faturalanmayan sevkiyat uyarılır (VUK 231/5).
 * - e-İrsaliye zorunluluğu (hasılat eşiği, 01.07.2026) firmanın beyan ettiği önceki yıl hasılatına göre kontrol edilir.
 * - İrsaliyeli faturada stok hareketi faturayla yazılır (irsaliye ayrıca stok düşmez; çift düşüş olmaz).
 */
export type SatisBelgesiTuru = 'teklif' | 'siparis' | 'irsaliye';
export type SatisBelgesiDurumu = 'acik' | 'kabul' | 'red' | 'kismi' | 'tamam' | 'iptal';

export interface SatisBelgesi {
  no: string; tur: SatisBelgesiTuru; cariKodu: string; tarih: string; gecerlilik?: string; sevkTarihi?: string;
  kalemler: FaturaKalemi[]; durum: SatisBelgesiDurumu; kaynak?: string;
  /** Kalem bazında sonraki belgeye aktarılan miktar (ondalık metin değil, 4 haneli ölçek) */
  aktarilan: bigint[];
  faturalar: string[];
  not?: string;
}

const KART = 'satis-belgesi';
const OLCEK = 10_000n;
const miktar = (s: string) => { const [t, k = ''] = s.split('.'); return BigInt(t!) * OLCEK + BigInt((k + '0000').slice(0, 4)); };
const metin = (m: bigint) => { const t = m / OLCEK, k = (m % OLCEK).toString().padStart(4, '0').replace(/0+$/, ''); return k ? `${t}.${k}` : `${t}`; };
const ON: Record<SatisBelgesiTuru, string> = { teklif: 'TKL', siparis: 'SIP', irsaliye: 'IRS' };

export const satisBelgesi = (depo: TamDepo, no: string) => depo.kart<SatisBelgesi>(KART, no);
export const satisBelgeleri = (depo: TamDepo, tur?: SatisBelgesiTuru) => depo.kartlar<SatisBelgesi>(KART).filter(b => !tur || b.tur === tur);

export function satisBelgesiOlustur(depo: TamDepo, g: { tur: SatisBelgesiTuru; cariKodu: string; tarih: string; kalemler: FaturaKalemi[]; gecerlilik?: string; sevkTarihi?: string; kaynak?: string; not?: string }, kim: Kullanici): SatisBelgesi {
  if (kim.rol === 'asistan' || kim.rol === 'salt-okunur') throw new DefterHatasi('YETKI', `${kim.rol} belge oluşturamaz`);
  const c = cariOku(depo, g.cariKodu);
  if (!c?.alacakHesabi) throw new DefterHatasi('BULUNAMADI', 'Müşteri carisi yok');
  kalemleriHesapla({ cariKodu: g.cariKodu, tarih: g.tarih, kalemler: g.kalemler }, 'satis'); // kalem kontrolleri
  if (g.tur === 'irsaliye' && !g.sevkTarihi) throw new DefterHatasi('IRSALIYE', 'İrsaliyede fiili sevk tarihi zorunlu');
  return depo.islemde(() => {
    const yil = g.tarih.slice(0, 4);
    const no = `${ON[g.tur]}${yil}${String(depo.seriSonraki(`${g.tur}-${yil}`)).padStart(9, '0')}`;
    const b: SatisBelgesi = { no, tur: g.tur, cariKodu: g.cariKodu, tarih: g.tarih, kalemler: g.kalemler, durum: 'acik', aktarilan: g.kalemler.map(() => 0n), faturalar: [],
      ...(g.gecerlilik ? { gecerlilik: g.gecerlilik } : {}), ...(g.sevkTarihi ? { sevkTarihi: g.sevkTarihi } : {}), ...(g.kaynak ? { kaynak: g.kaynak } : {}), ...(g.not ? { not: g.not } : {}) };
    depo.kartYaz(KART, no, b);
    return b;
  });
}

export function teklifSonuclandir(depo: TamDepo, no: string, kabul: boolean, kim: Kullanici): SatisBelgesi {
  const b = satisBelgesi(depo, no);
  if (!b || b.tur !== 'teklif' || b.durum !== 'acik') throw new DefterHatasi('DURUM', `${no} açık teklif değil`);
  void kim;
  const y = { ...b, durum: (kabul ? 'kabul' : 'red') as SatisBelgesiDurumu };
  depo.kartYaz(KART, no, y);
  return y;
}

/** Kaynak belgeden sonraki belgeyi üretir (teklif→sipariş, sipariş→irsaliye). miktarlar verilmezse kalanın tamamı. */
export function sonrakiBelge(depo: TamDepo, kaynakNo: string, tur: 'siparis' | 'irsaliye', tarih: string, kim: Kullanici, miktarlar?: string[], sevkTarihi?: string): SatisBelgesi {
  const k = satisBelgesi(depo, kaynakNo);
  if (!k) throw new DefterHatasi('BULUNAMADI', `Belge yok: ${kaynakNo}`);
  if (tur === 'siparis' && !(k.tur === 'teklif' && k.durum === 'kabul')) throw new DefterHatasi('DURUM', 'Siparişe yalnız kabul edilmiş teklif dönüşür');
  if (tur === 'irsaliye' && !(k.tur === 'siparis' && (k.durum === 'acik' || k.durum === 'kismi'))) throw new DefterHatasi('DURUM', 'İrsaliye açık siparişten kesilir');
  const { kalemler, aktarilan } = aktar(k, miktarlar);
  return depo.islemde(() => {
    const yeni = satisBelgesiOlustur(depo, { tur, cariKodu: k.cariKodu, tarih, kalemler, kaynak: k.no, ...(sevkTarihi ? { sevkTarihi } : {}) }, kim);
    depo.kartYaz(KART, k.no, { ...k, aktarilan, durum: aktarilan.every((a, i) => a >= miktar(k.kalemler[i]!.miktar)) ? 'tamam' : 'kismi' });
    return yeni;
  });
}

function aktar(k: SatisBelgesi, miktarlar?: string[]) {
  const aktarilan = [...k.aktarilan];
  const kalemler: FaturaKalemi[] = [];
  k.kalemler.forEach((x, i) => {
    const kalan = miktar(x.miktar) - k.aktarilan[i]!;
    const m = miktarlar ? miktar(miktarlar[i] ?? '0') : kalan;
    if (m < 0n || m > kalan) throw new DefterHatasi('MIKTAR', `${x.aciklama}: en fazla ${metin(kalan)} aktarılabilir`);
    if (m > 0n) { kalemler.push({ ...x, miktar: metin(m) }); aktarilan[i] = aktarilan[i]! + m; }
  });
  if (!kalemler.length) throw new DefterHatasi('MIKTAR', 'Aktarılacak kalem yok');
  return { kalemler, aktarilan };
}

/** İrsaliyeden (ya da siparişten) satış faturası keser. */
export function belgedenFatura(depo: TamDepo, defter: Defter, kaynakNo: string, tarih: string, kim: Kullanici, simdi = new Date(), miktarlar?: string[]): FaturaSonucu {
  const k = satisBelgesi(depo, kaynakNo);
  if (!k || k.tur === 'teklif') throw new DefterHatasi('DURUM', 'Fatura sipariş ya da irsaliyeden kesilir');
  if (k.durum === 'tamam' || k.durum === 'iptal') throw new DefterHatasi('DURUM', `${kaynakNo} zaten tamamlandı`);
  const { kalemler, aktarilan } = aktar(k, miktarlar);
  return depo.islemde(() => {
    const r = satisFaturasiKes(depo, defter, { cariKodu: k.cariKodu, tarih, kalemler, ...(k.sevkTarihi ? { teslimTarihi: k.sevkTarihi } : {}), not: `${k.no} dayanak` }, kim, simdi);
    depo.kartYaz(KART, k.no, { ...k, aktarilan, faturalar: [...k.faturalar, r.fatura.no], durum: aktarilan.every((a, i) => a >= miktar(k.kalemler[i]!.miktar)) ? 'tamam' : 'kismi' });
    return r;
  });
}

/** Sevk edilip süresi içinde faturalanmamış irsaliyeler (bugün itibarıyla). */
export function faturalanmamisIrsaliyeler(depo: TamDepo, bugun: string) {
  return satisBelgeleri(depo, 'irsaliye').filter(b => b.durum !== 'tamam' && b.durum !== 'iptal').map(b => {
    const gecen = Math.round((Date.parse(bugun) - Date.parse(b.sevkTarihi!)) / 86_400_000);
    const k = FATURA_SURESI.gecerli(b.sevkTarihi!).deger;
    return { no: b.no, cariKodu: b.cariKodu, sevkTarihi: b.sevkTarihi!, gecenGun: gecen, durum: gecen > k.gun ? 'sure-gecti' as const : gecen >= k.uyariGunu ? 'yaklasti' as const : 'normal' as const };
  }).filter(x => x.durum !== 'normal');
}

/** e-İrsaliye zorunlu mu? Önceki yıl brüt satış hasılatı firma tarafından beyan edilir. */
export function eIrsaliyeZorunluMu(depo: TamDepo, tarih: string, oncekiYilHasilat: bigint): { zorunlu: boolean; neden: string } {
  const f = firmaOku(depo);
  const e = EBELGE_ESIKLERI.gecerli(tarih).deger;
  if (f?.eIrsaliye) return { zorunlu: true, neden: 'Firma e-İrsaliye kullanıcısı' };
  if (tarih >= e.eIrsaliyeBaslangic && oncekiYilHasilat >= e.eIrsaliyeHasilat && f?.eFatura) return { zorunlu: true, neden: 'Hasılat eşiği aşıldı; e-İrsaliyeye geçiş zorunlu' };
  return { zorunlu: false, neden: 'Eşik altında' };
}
