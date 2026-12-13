import { DefterHatasi, type Defter, type Kullanici } from '../cekirdek/defter.ts';
import { EBELGE_ESIKLERI, FATURA_SURESI } from '../cekirdek/kurallar.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { cariOku } from '../kartlar/cari.ts';
import { firmaOku } from '../kartlar/firma.ts';
import { satisFaturasiKes, kalemleriHesapla, type FaturaKalemi, type FaturaSonucu } from '../belge/fatura.ts';
import { envanterYontemi, irsaliyeStokGunu, miktarOku, stokHareketiKontrol, stokHareketiOku, stokHareketiYaz, stokOku, type LotPayi } from '../stok/stok.ts';

/**
 * Teklif, sipariş ve irsaliye (hizmet: satis.siparis-irsaliye).
 * Akış: teklif → (kabul) sipariş → (sevk) irsaliye → fatura. Her adım öncekinin kalemlerini taşır, kısmi sevk ve kısmi
 * faturalama desteklenir. Teklif ve sipariş muhasebe kaydı doğurmaz; fatura doğurur.
 * - İrsaliyesi kesilip 7 gün içinde faturalanmayan sevkiyat uyarılır (VUK 231/5).
 * - e-İrsaliye zorunluluğu (hasılat eşiği, 01.07.2026) firmanın beyan ettiği önceki yıl hasılatına göre kontrol edilir.
 * - Stok çıkış günü ayardan (stok.ts irsaliyeStokGunu): 'fatura' ise stok faturayla, 'irsaliye' ise sevk gününde irsaliyeyle
 *   düşer; irsaliyenin düşürdüğü kalemleri fatura tekrar düşürmez (çift düşüş olmaz). İrsaliye kendi düşüşünü kaydeder, ayar
 *   sonradan değişse de faturası buna göre davranır. Sürekli envanterde satılan malın maliyeti fişi sevk gününde yazılır.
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
  /** Kalemlerin kaynak belgedeki sıra numaraları (iptalde kaynağın açık miktarını geri açmak için) */
  kaynakKalemleri?: number[];
  /** İrsaliye stoğu sevk gününde düşürdüyse yazdığı stok hareketleri (iptalde geri alınır) */
  stokHareketleri?: number[];
}

const KART = 'satis-belgesi';
const OLCEK = 10_000n;
const miktar = (s: string) => { const [t, k = ''] = s.split('.'); return BigInt(t!) * OLCEK + BigInt((k + '0000').slice(0, 4)); };
const metin = (m: bigint) => { const t = m / OLCEK, k = (m % OLCEK).toString().padStart(4, '0').replace(/0+$/, ''); return k ? `${t}.${k}` : `${t}`; };
const ON: Record<SatisBelgesiTuru, string> = { teklif: 'TKL', siparis: 'SIP', irsaliye: 'IRS' };

export const satisBelgesi = (depo: TamDepo, no: string) => depo.kart<SatisBelgesi>(KART, no);
export const satisBelgeleri = (depo: TamDepo, tur?: SatisBelgesiTuru) => depo.kartlar<SatisBelgesi>(KART).filter(b => !tur || b.tur === tur);

export function satisBelgesiOlustur(depo: TamDepo, g: { tur: SatisBelgesiTuru; cariKodu: string; tarih: string; kalemler: FaturaKalemi[]; gecerlilik?: string; sevkTarihi?: string; kaynak?: string; not?: string; /** 3 karakterlik seri (ör. entegratörde IRS otomatik numaralıysa başka seri) */ seri?: string }, kim: Kullanici, defter?: Defter): SatisBelgesi {
  if (g.seri !== undefined && !/^[A-Z0-9]{3}$/.test(g.seri)) throw new DefterHatasi('SERI', 'Seri 3 büyük harf ya da rakam olmalı');
  if (kim.rol === 'asistan' || kim.rol === 'salt-okunur') throw new DefterHatasi('YETKI', `${kim.rol} belge oluşturamaz`);
  const c = cariOku(depo, g.cariKodu);
  if (!c?.alacakHesabi) throw new DefterHatasi('BULUNAMADI', 'Müşteri carisi yok');
  kalemleriHesapla({ cariKodu: g.cariKodu, tarih: g.tarih, kalemler: g.kalemler }, 'satis'); // kalem kontrolleri
  if (g.tur === 'irsaliye' && !g.sevkTarihi) throw new DefterHatasi('IRSALIYE', 'İrsaliyede fiili sevk tarihi zorunlu');
  const stokDus = g.tur === 'irsaliye' && irsaliyeStokGunu(depo) === 'irsaliye';
  const plan = stokDus ? stokPlani(depo, g.kalemler, g.sevkTarihi!) : [];
  if (plan.length && envanterYontemi(depo) === 'surekli' && !defter) throw new DefterHatasi('DEFTER', 'Sürekli envanterde sevk gününde maliyet fişi yazılır; irsaliye defterle kesilmeli');
  return depo.islemde(() => {
    const yil = g.tarih.slice(0, 4);
    const seri = g.seri ?? ON[g.tur];
    const no = `${seri}${yil}${String(depo.seriSonraki(g.seri ? `${g.tur}-${seri}-${yil}` : `${g.tur}-${yil}`)).padStart(9, '0')}`;
    const sh = plan.map(p => stokHareketiYaz(depo, { stokKodu: p.stokKodu, tarih: g.sevkTarihi!, tur: 'cikis', miktar: p.miktar, belge: no, aciklama: `Sevk ${no}`, ...(p.depoKodu ? { depoKodu: p.depoKodu } : {}), ...(p.lotlar ? { lotlar: p.lotlar } : {}) }, kim, defter).hareket.no);
    const b: SatisBelgesi = { no, tur: g.tur, cariKodu: g.cariKodu, tarih: g.tarih, kalemler: g.kalemler, durum: 'acik', aktarilan: g.kalemler.map(() => 0n), faturalar: [],
      ...(g.gecerlilik ? { gecerlilik: g.gecerlilik } : {}), ...(g.sevkTarihi ? { sevkTarihi: g.sevkTarihi } : {}), ...(g.kaynak ? { kaynak: g.kaynak } : {}), ...(g.not ? { not: g.not } : {}), ...(stokDus ? { stokHareketleri: sh } : {}) };
    depo.kartYaz(KART, no, b);
    return b;
  });
}

/** Stoklu kalemleri stok bazında toplar ve çıkış yapılabilir mi diye kontrol eder (hiçbir şey yazmaz). */
function stokPlani(depo: TamDepo, kalemler: readonly FaturaKalemi[], tarih: string) {
  const m = new Map<string, { stokKodu: string; miktar: bigint; depoKodu?: string; lotlar?: LotPayi[] }>();
  for (const k of kalemler) {
    if (!k.stokKodu) continue;
    const kart = stokOku(depo, k.stokKodu);
    if (!kart) throw new DefterHatasi('BULUNAMADI', `Stok yok: ${k.stokKodu}`);
    if (kart.birim !== k.birim) throw new DefterHatasi('BIRIM', `${kart.ad} stokta ${kart.birim} biriminde; irsaliyede ${k.birim} kullanılamaz`);
    const anahtar = `${kart.kod}|${k.depoKodu ?? ''}`;
    const p = m.get(anahtar) ?? { stokKodu: kart.kod, miktar: 0n, ...(k.depoKodu ? { depoKodu: k.depoKodu } : {}) };
    p.miktar += miktarOku(k.miktar);
    if (k.lotlar?.length) p.lotlar = [...(p.lotlar ?? []), ...k.lotlar.map(l => ({ no: l.no, miktar: miktarOku(l.miktar) }))];
    m.set(anahtar, p);
  }
  const plan = [...m.values()];
  for (const p of plan) stokHareketiKontrol(depo, { ...p, tarih, tur: 'cikis', belge: 'kontrol' });
  return plan;
}

/** Hiç faturalanmamış irsaliyeyi iptal eder; sevk gününde düşülen stok aynı maliyetle geri alınır (maliyet fişi ters kayıtla). */
export function irsaliyeIptal(depo: TamDepo, no: string, tarih: string, gerekce: string, kim: Kullanici, defter?: Defter): SatisBelgesi {
  if (kim.rol !== 'sahip' && kim.rol !== 'mali-musavir') throw new DefterHatasi('YETKI', 'İrsaliyeyi yalnız işletme sahibi veya mali müşavir iptal eder');
  const b = satisBelgesi(depo, no);
  if (!b || b.tur !== 'irsaliye') throw new DefterHatasi('BULUNAMADI', `İrsaliye yok: ${no}`);
  if (b.faturalar.length || b.durum === 'iptal') throw new DefterHatasi('DURUM', 'Faturalanmış ya da iptal edilmiş irsaliye iptal edilemez');
  const hareketler = (b.stokHareketleri ?? []).map(n => stokHareketiOku(depo, n)!);
  if (hareketler.some(h => h.yevmiyeNo) && !defter) throw new DefterHatasi('DEFTER', 'Maliyet fişi olan irsaliye defterle iptal edilir');
  return depo.islemde(() => {
    for (const h of hareketler) {
      stokHareketiYaz(depo, { stokKodu: h.stokKodu, tarih, tur: 'giris', miktar: h.miktar, tutar: h.tutar, belge: `İptal ${no}`, aciklama: gerekce, ...(h.depoKodu ? { depoKodu: h.depoKodu } : {}), ...(h.lotlar ? { lotlar: h.lotlar } : {}) }, kim);
      if (h.yevmiyeNo) defter!.tersKayit(h.yevmiyeNo, tarih, `İrsaliye iptali ${no}: satılan mal maliyeti`, kim);
    }
    // Kaynak siparişin aktarılan miktarı geri açılır.
    if (b.kaynak) {
      const k = satisBelgesi(depo, b.kaynak);
      if (k) {
        const aktarilan = [...k.aktarilan];
        b.kalemler.forEach((y, j) => { const i = b.kaynakKalemleri?.[j]; if (i !== undefined) aktarilan[i] = aktarilan[i]! - miktar(y.miktar); });
        depo.kartYaz(KART, k.no, { ...k, aktarilan, durum: aktarilan.every(a => a === 0n) ? 'acik' : 'kismi' });
      }
    }
    const y: SatisBelgesi = { ...b, durum: 'iptal', not: `${b.not ? b.not + ' · ' : ''}İptal: ${gerekce}` };
    depo.kartYaz(KART, no, y);
    return y;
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
export function sonrakiBelge(depo: TamDepo, kaynakNo: string, tur: 'siparis' | 'irsaliye', tarih: string, kim: Kullanici, miktarlar?: string[], sevkTarihi?: string, defter?: Defter): SatisBelgesi {
  const k = satisBelgesi(depo, kaynakNo);
  if (!k) throw new DefterHatasi('BULUNAMADI', `Belge yok: ${kaynakNo}`);
  // Kısmen siparişe dönüşmüş teklifin kalanı da dönüşebilir.
  if (tur === 'siparis' && !(k.tur === 'teklif' && (k.durum === 'kabul' || k.durum === 'kismi'))) throw new DefterHatasi('DURUM', 'Siparişe yalnız kabul edilmiş teklif dönüşür');
  if (tur === 'irsaliye' && !(k.tur === 'siparis' && (k.durum === 'acik' || k.durum === 'kismi'))) throw new DefterHatasi('DURUM', 'İrsaliye açık siparişten kesilir');
  const { kalemler, aktarilan, indeksler } = aktar(k, miktarlar);
  return depo.islemde(() => {
    const olusan = satisBelgesiOlustur(depo, { tur, cariKodu: k.cariKodu, tarih, kalemler, kaynak: k.no, ...(sevkTarihi ? { sevkTarihi } : {}) }, kim, defter);
    const yeni = { ...olusan, kaynakKalemleri: indeksler };
    depo.kartYaz(KART, yeni.no, yeni);
    depo.kartYaz(KART, k.no, { ...k, aktarilan, durum: aktarilan.every((a, i) => a >= miktar(k.kalemler[i]!.miktar)) ? 'tamam' : 'kismi' });
    return yeni;
  });
}

function aktar(k: SatisBelgesi, miktarlar?: string[]) {
  const aktarilan = [...k.aktarilan];
  const kalemler: FaturaKalemi[] = [];
  const indeksler: number[] = [];
  k.kalemler.forEach((x, i) => {
    const kalan = miktar(x.miktar) - k.aktarilan[i]!;
    const m = miktarlar ? miktar(miktarlar[i] ?? '0') : kalan;
    if (m < 0n || m > kalan) throw new DefterHatasi('MIKTAR', `${x.aciklama}: en fazla ${metin(kalan)} aktarılabilir`);
    if (m > 0n) { kalemler.push({ ...x, miktar: metin(m) }); indeksler.push(i); aktarilan[i] = aktarilan[i]! + m; }
  });
  if (!kalemler.length) throw new DefterHatasi('MIKTAR', 'Aktarılacak kalem yok');
  return { kalemler, aktarilan, indeksler };
}

/** İrsaliyeden (ya da siparişten) satış faturası keser. */
export function belgedenFatura(depo: TamDepo, defter: Defter, kaynakNo: string, tarih: string, kim: Kullanici, simdi = new Date(), miktarlar?: string[]): FaturaSonucu {
  const k = satisBelgesi(depo, kaynakNo);
  if (!k || k.tur === 'teklif') throw new DefterHatasi('DURUM', 'Fatura sipariş ya da irsaliyeden kesilir');
  if (k.durum === 'tamam' || k.durum === 'iptal') throw new DefterHatasi('DURUM', `${kaynakNo} zaten tamamlandı`);
  const { kalemler, aktarilan } = aktar(k, miktarlar);
  return depo.islemde(() => {
    const r = satisFaturasiKes(depo, defter, { cariKodu: k.cariKodu, tarih, kalemler, ...(k.sevkTarihi ? { teslimTarihi: k.sevkTarihi } : {}), not: `${k.no} dayanak`, ...(k.stokHareketleri ? { stokIrsaliyedeDustu: true } : {}) }, kim, simdi);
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

/**
 * e-İrsaliye zorunlu mu? (VUK GT 509 IV.3.5-6) Bir yılın brüt satış hasılatı eşik ve üstüyse izleyen yılın 7. ayı başından
 * zorunlu. Hasılatları firma beyan eder: oncekiYilHasilat tarihten bir önceki yıl, ikiYilOncekiHasilat ondan önceki yıl.
 * Sektörel zorunluluklar (ÖTV, maden, demir-çelik, şeker, gübre, hal, inşaat demiri) ve GİB yazılı bildirimi firma kartındaki
 * e-İrsaliye işaretiyle girilir.
 */
export function eIrsaliyeZorunluMu(depo: TamDepo, tarih: string, oncekiYilHasilat: bigint, ikiYilOncekiHasilat = 0n): { zorunlu: boolean; neden: string; baslangic?: string } {
  const f = firmaOku(depo);
  const e = EBELGE_ESIKLERI.gecerli(tarih).deger;
  if (f?.eIrsaliye) return { zorunlu: true, neden: 'Firma e-İrsaliye kullanıcısı' };
  const yil = Number(tarih.slice(0, 4));
  const ay = String(e.eIrsaliyeGecisAyi).padStart(2, '0');
  if (ikiYilOncekiHasilat >= e.eIrsaliyeHasilat) return { zorunlu: true, neden: `${yil - 2} hasılatı eşiği aştı; ${yil - 1}-${ay}-01'den beri e-İrsaliye zorunlu`, baslangic: `${yil - 1}-${ay}-01` };
  if (oncekiYilHasilat >= e.eIrsaliyeHasilat) {
    const baslangic = `${yil}-${ay}-01`;
    return tarih >= baslangic
      ? { zorunlu: true, neden: `${yil - 1} hasılatı eşiği aştı; ${baslangic}'den itibaren e-İrsaliye zorunlu`, baslangic }
      : { zorunlu: false, neden: `${yil - 1} hasılatı eşiği aştı; ${baslangic}'den itibaren e-İrsaliye zorunlu olacak, hazırlık yapılmalı`, baslangic };
  }
  return { zorunlu: false, neden: 'Eşik altında' };
}
