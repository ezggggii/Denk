import { DefterHatasi, type Defter, type Fis, type Kullanici } from '../cekirdek/defter.ts';
import { turkiyeGunu } from '../genel/tarih.ts';
import { anaHesap } from '../cekirdek/hesapPlani.ts';
import { kdvOraniGecerliMi } from '../cekirdek/kurallar.ts';
import { oranla, type Kurus } from '../cekirdek/para.ts';
import type { TamDepo } from '../depo/sqlite.ts';

/**
 * Stok takibi (hizmet: stok.kart).
 *
 * - Miktarlar 4 ondalık haneyle tam sayı olarak tutulur (1 = 10.000); kayan nokta yok.
 * - Maliyet: hareketli ağırlıklı ortalama (VUK 274'te sayılan yöntemlerden biri; FIFO ve yöntem seçimi araştırma 16).
 * - Eksi stok yok: elde olmayan mal satılamaz (vergi incelemesinde kayıt dışı alış şüphesi doğurur).
 * - Her stok hareketi bir belgeye bağlıdır (fatura no, sayım tutanağı...). Hareket silinmez.
 * - Envanter yöntemi: "aralıklı"da satışta maliyet fişi yazılmaz, dönem sonunda hesaplanır;
 *   "sürekli"de her satışta 621 Satılan Ticari Mallar Maliyeti (B) / 153 Ticari Mallar (A) fişi yazılır (mamulde 620, diğerinde 623).
 */
export const MIKTAR_OLCEGI = 10_000n;

export interface StokKarti {
  kod: string;
  ad: string;
  /** UN/ECE birim kodu: C62 adet, KGM kg, LTR litre... */
  birim: string;
  kdvOrani: bigint;
  /** 153 Ticari Mallar, 150 İlk Madde ve Malzeme, 152 Mamuller... */
  stokHesabi: string;
  barkod?: string;
  /** Gümrük tarife (GTİP) numarası: indirimli KDV listelerinde sırayı kesin bulmak için (vergi/kdvListeleri.ts) */
  gtip?: string;
  /** Kritik seviye, ölçekli miktar */
  kritikSeviye?: bigint;
  satisFiyati?: Kurus;
  /** Seri numarası (her birim tek numara: cihaz, telefon) ya da lot/parti (son kullanma tarihli gıda, ilaç) takibi */
  takip?: 'seri' | 'lot';
  pasif: boolean;
  /** Ek barkodlar (aynı ürünün koli, farklı tedarikçi barkodu); ana barkod `barkod` alanında */
  barkodlar?: string[];
  /** Tedarikçi faturasında ürünün yazılan adları: belge okunurken ya da faturadan eklenirken bu karta eşleşir */
  faturaAdlari?: { ad: string; cariKodu?: string }[];
  /** Satışta gelir hesabı (yoksa 600) ve satılan malın maliyeti hesabı (yoksa stok hesabına göre 620/621/623) */
  satisHesabi?: string;
  maliyetHesabi?: string;
  /** Son alış fiyatı (KDV hariç, kuruş); faturadan karta eklenince gelir */
  alisFiyati?: Kurus;
}

/** EAN-8 / EAN-13 / UPC-A kontrol hanesi doğru mu? (sayısal ve 8, 12, 13 haneli kodlar için; diğerleri serbest iç kod) */
export function barkodGecerliMi(b: string): boolean {
  if (!/^\d+$/.test(b) || ![8, 12, 13].includes(b.length)) return true;
  const r = [...b.slice(0, -1)].reverse().reduce((t, c, i) => t + Number(c) * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (r % 10)) % 10 === Number(b.at(-1));
}
/** Barkodu olmayan ürüne iç barkod: 20 ile başlayan (mağaza içi aralık) EAN-13, kontrol haneli. */
export function icBarkodUret(depo: TamDepo): string {
  for (;;) {
    const govde = `20${String(depo.seriSonraki('ic-barkod')).padStart(10, '0')}`;
    const r = [...govde].reverse().reduce((t, c, i) => t + Number(c) * (i % 2 === 0 ? 3 : 1), 0);
    const b = govde + String((10 - (r % 10)) % 10);
    if (!barkodSahibi(depo, b)) return b;
  }
}
/** Barkodun (ana ya da ek) ait olduğu stok kartı */
export function barkodSahibi(depo: TamDepo, b: string): StokKarti | undefined {
  return depo.kartlar<StokKarti>(KART).find(s => s.barkod === b || s.barkodlar?.includes(b));
}
/** Faturadaki ürün adından (ve satıcıdan) stok kartını bulur: önce aynı satıcının eşleşmesi, sonra herhangi biri. */
export function faturaAdindanBul(depo: TamDepo, ad: string, cariKodu?: string): StokKarti | undefined {
  const k = ad.trim().toLocaleLowerCase('tr');
  const l = depo.kartlar<StokKarti>(KART).filter(s => !s.pasif);
  return l.find(s => s.faturaAdlari?.some(f => f.ad.toLocaleLowerCase('tr') === k && f.cariKodu === cariKodu))
    ?? l.find(s => s.faturaAdlari?.some(f => f.ad.toLocaleLowerCase('tr') === k)) ?? l.find(s => s.ad.toLocaleLowerCase('tr') === k);
}
function stokAlanKontrol(depo: TamDepo, g: Partial<StokKarti>, kod?: string) {
  for (const b of [g.barkod, ...(g.barkodlar ?? [])].filter((x): x is string => !!x)) {
    if (!/^[A-Za-z0-9\-]{3,40}$/.test(b)) throw new DefterHatasi('BARKOD', `Barkod hatalı: ${b}`);
    // Kontrol hanesi tutmayan sayısal barkod engellenmez (pazaryeri/tedarikçi kendi kodunu EAN biçiminde verebiliyor); ekran uyarır (barkodGecerliMi).
    const sahip = barkodSahibi(depo, b);
    if (sahip && sahip.kod !== kod) throw new DefterHatasi('TEKRAR', `${b} barkodu ${sahip.kod} ${sahip.ad} kartında kayıtlı`);
  }
  const bl = [g.barkod, ...(g.barkodlar ?? [])].filter(Boolean);
  if (new Set(bl).size !== bl.length) throw new DefterHatasi('TEKRAR', 'Aynı barkod kartta iki kez yazılmış');
  if (g.satisHesabi && (!['600', '601', '602'].includes(g.satisHesabi.slice(0, 3)) || !anaHesap(g.satisHesabi))) throw new DefterHatasi('HESAP', `Satış hesabı 60x grubundan olmalı: ${g.satisHesabi}`);
  if (g.maliyetHesabi && (!['620', '621', '622', '623'].includes(g.maliyetHesabi.slice(0, 3)) || !anaHesap(g.maliyetHesabi))) throw new DefterHatasi('HESAP', `Maliyet hesabı 62x grubundan olmalı: ${g.maliyetHesabi}`);
  for (const f of g.faturaAdlari ?? []) if (!f.ad.trim() || f.ad.length > 200) throw new DefterHatasi('STOK', 'Faturadaki ad boş ya da çok uzun');
}

/** Stok kartını günceller (hareketi olan kartta birim ve takip türü değişmez). */
export function stokKartiGuncelle(depo: TamDepo, kod: string, d: Partial<Omit<StokKarti, 'kod'>>, kim: Kullanici): StokKarti {
  if (!YAZABILIR.has(kim.rol)) throw new DefterHatasi('YETKI', `${kim.rol} rolü stok kartı değiştiremez`);
  const k = stokOku(depo, kod); if (!k) throw new DefterHatasi('BULUNAMADI', `Stok kartı yok: ${kod}`);
  const hareketli = stokHareketleri(depo, kod).length > 0;
  if (hareketli && d.birim && d.birim !== k.birim) throw new DefterHatasi('STOK', 'Hareketi olan kartın birimi değiştirilemez');
  if (hareketli && 'takip' in d && d.takip !== k.takip) throw new DefterHatasi('STOK', 'Hareketi olan kartın seri/lot takibi değiştirilemez');
  if (d.stokHesabi && (!['150', '151', '152', '153', '157'].includes(d.stokHesabi.slice(0, 3)) || !anaHesap(d.stokHesabi))) throw new DefterHatasi('HESAP', `Stok hesabı 15x grubundan olmalı: ${d.stokHesabi}`);
  if (hareketli && d.stokHesabi && d.stokHesabi.slice(0, 3) !== k.stokHesabi.slice(0, 3)) throw new DefterHatasi('HESAP', 'Hareketi olan kartın stok ana hesabı değiştirilemez; alt hesap değişebilir');
  if (d.ad !== undefined && !d.ad.trim()) throw new DefterHatasi('STOK', 'Stok adı boş olamaz');
  if (d.kdvOrani !== undefined && !kdvOraniGecerliMi(turkiyeGunu(new Date()), d.kdvOrani)) throw new DefterHatasi('KDV_ORANI', `%${d.kdvOrani} geçerli KDV oranı değil`);
  const yeni: StokKarti = { ...k, ...d, kod };
  stokAlanKontrol(depo, yeni, kod);
  depo.kartYaz(KART, kod, yeni);
  return yeni;
}
/** Faturadaki adı karta ekler (aynı satıcıyla aynı ad varsa bir şey yapmaz). */
export function faturaAdiEkle(depo: TamDepo, kod: string, ad: string, cariKodu: string | undefined, kim: Kullanici): StokKarti {
  const k = stokOku(depo, kod); if (!k) throw new DefterHatasi('BULUNAMADI', `Stok kartı yok: ${kod}`);
  const l = k.faturaAdlari ?? [];
  if (l.some(f => f.ad.toLocaleLowerCase('tr') === ad.trim().toLocaleLowerCase('tr') && f.cariKodu === cariKodu)) return k;
  return stokKartiGuncelle(depo, kod, { faturaAdlari: [...l, { ad: ad.trim(), ...(cariKodu ? { cariKodu } : {}) }] }, kim);
}

/** Lot (parti) ya da seri numarası payı. Seride miktar her zaman 1 birimdir (MIKTAR_OLCEGI). */
export interface LotPayi { no: string; miktar: bigint; /** Son kullanma tarihi (lot) */ skt?: string }

/** Depo belirtilmeyen hareketler varsayılan depoya yazılır; tek depolu işletme hiçbir şey seçmez. */
export const VARSAYILAN_DEPO = 'MERKEZ';

export interface StokHareketi {
  no: number;
  stokKodu: string;
  tarih: string;
  tur: 'giris' | 'cikis';
  /** Ölçekli miktar (pozitif) */
  miktar: bigint;
  /** Hareketin maliyet tutarı (TL kuruş): girişte alış bedeli, çıkışta ortalama maliyetle */
  tutar: Kurus;
  belge: string;
  aciklama: string;
  yevmiyeNo?: number;
  /** Yoksa VARSAYILAN_DEPO */
  depoKodu?: string;
  /** Seri/lot takipli kartta hangi lotlardan ya da seri numaralarından */
  lotlar?: LotPayi[];
  /** Depolar arası transferin iki bacağı aynı numarayı taşır (raporlarda alış/satış sayılmaz) */
  transferNo?: number;
  /** Çıkış maliyeti dışarıdan verildi (iade, iptal); yoksa ortalama maliyetle yazılmıştır */
  maliyetVerildi?: true;
}

export type EnvanterYontemi = 'aralikli' | 'surekli';

const KART = 'stok', HAREKET = 'stok-hareket', AYAR = 'stok-ayar';
const YAZABILIR = new Set(['sahip', 'calisan', 'mali-musavir', 'sistem']);

export const envanterYontemi = (depo: TamDepo) => depo.kart<{ yontem: EnvanterYontemi }>(AYAR, AYAR)?.yontem ?? 'aralikli';
export function envanterYontemiYaz(depo: TamDepo, yontem: EnvanterYontemi, kim: Kullanici) {
  if (kim.rol !== 'mali-musavir' && kim.rol !== 'sahip') throw new DefterHatasi('YETKI', 'Envanter yöntemini işletme sahibi veya mali müşavir belirler');
  if (depo.kartlar(HAREKET).length && envanterYontemi(depo) !== yontem) throw new DefterHatasi('YONTEM', 'Stok hareketi başladıktan sonra envanter yöntemi yıl içinde değiştirilemez');
  depo.kartYaz(AYAR, AYAR, { yontem });
}

/**
 * İrsaliyeli satışta stok çıkışının günü. 'fatura' (varsayılan, mevcut davranış): stok faturayla düşer. 'irsaliye': stok
 * malın fiilen çıktığı sevk günü (irsaliye) düşer, fatura ayrıca düşürmez. Hangisinin doğru olduğu SMMM son incelemesinde
 * (araştırma 28); onaylanınca varsayılan değiştirilecek. Açık (faturalanmamış) irsaliye varken değiştirilemez.
 */
export type IrsaliyeStokGunu = 'fatura' | 'irsaliye';
const CIKIS_AYARI = 'stok-cikis-gunu';
export const irsaliyeStokGunu = (depo: TamDepo): IrsaliyeStokGunu => depo.kart<{ gun: IrsaliyeStokGunu }>(AYAR, CIKIS_AYARI)?.gun ?? 'fatura';
export function irsaliyeStokGunuYaz(depo: TamDepo, gun: IrsaliyeStokGunu, kim: Kullanici, acikIrsaliyeVar: boolean) {
  if (kim.rol !== 'mali-musavir' && kim.rol !== 'sahip') throw new DefterHatasi('YETKI', 'Stok çıkış gününü işletme sahibi veya mali müşavir belirler');
  if (acikIrsaliyeVar && irsaliyeStokGunu(depo) !== gun) throw new DefterHatasi('YONTEM', 'Faturalanmamış irsaliye varken stok çıkış günü değiştirilemez');
  depo.kartYaz(AYAR, CIKIS_AYARI, { gun });
}

/** "2.5" → 25000n */
export function miktarOku(s: string): bigint {
  if (!/^\d{1,9}(\.\d{1,4})?$/.test(s)) throw new DefterHatasi('MIKTAR', `Miktar biçimi hatalı: ${s}`);
  const [t, k = ''] = s.split('.');
  return BigInt(t!) * MIKTAR_OLCEGI + BigInt((k + '0000').slice(0, 4));
}
export function miktarYaz(m: bigint): string {
  const t = m / MIKTAR_OLCEGI, k = (m % MIKTAR_OLCEGI).toString().padStart(4, '0').replace(/0+$/, '');
  return k ? `${t}.${k}` : `${t}`;
}

export const stokHareketiOku = (depo: TamDepo, no: number) => depo.kart<StokHareketi>(HAREKET, String(no).padStart(9, '0'));
export const stokOku = (depo: TamDepo, kod: string) => depo.kart<StokKarti>(KART, kod);
export const stoklar = (depo: TamDepo) => depo.kartlar<StokKarti>(KART).filter(s => !s.pasif);
export const stokHareketleri = (depo: TamDepo, kod?: string, depoKodu?: string) =>
  depo.kartlar<StokHareketi>(HAREKET).filter(h => (!kod || h.stokKodu === kod) && (!depoKodu || (h.depoKodu ?? VARSAYILAN_DEPO) === depoKodu))
    .sort((a, b) => a.tarih.localeCompare(b.tarih) || a.no - b.no);

export function stokKartiAc(depo: TamDepo, g: Omit<StokKarti, 'kod' | 'pasif' | 'stokHesabi'> & { kod?: string; stokHesabi?: string }, kim: Kullanici): StokKarti {
  if (!YAZABILIR.has(kim.rol)) throw new DefterHatasi('YETKI', `${kim.rol} rolü stok kartı açamaz`);
  if (!g.ad.trim()) throw new DefterHatasi('STOK', 'Stok adı boş olamaz');
  if (!/^[A-Z0-9]{2,3}$/.test(g.birim)) throw new DefterHatasi('STOK', `Birim kodu hatalı: ${g.birim}`);
  const stokHesabi = g.stokHesabi ?? '153';
  if (!['150', '151', '152', '153', '157'].includes(stokHesabi.slice(0, 3)) || !anaHesap(stokHesabi)) throw new DefterHatasi('HESAP', `Stok hesabı 15x grubundan olmalı: ${stokHesabi}`);
  if (!kdvOraniGecerliMi(turkiyeGunu(new Date()), g.kdvOrani)) throw new DefterHatasi('KDV_ORANI', `%${g.kdvOrani} geçerli KDV oranı değil`);
  if (g.gtip !== undefined && !/^\d{4,12}$/.test(g.gtip.replace(/[.\s]/g, ''))) throw new DefterHatasi('GTIP', `GTİP 4-12 haneli olmalı: ${g.gtip}`);
  stokAlanKontrol(depo, g);
  if (g.takip === 'seri' && g.birim !== 'C62') throw new DefterHatasi('STOK', 'Seri numarası takibi yalnız adet (C62) birimli üründe olur');
  return depo.islemde(() => {
    const kod = g.kod ?? `S${String(depo.seriSonraki('stok')).padStart(5, '0')}`;
    if (!/^[A-Za-z0-9\-_.]{1,30}$/.test(kod)) throw new DefterHatasi('STOK', `Stok kodu hatalı: ${kod}`);
    if (stokOku(depo, kod)) throw new DefterHatasi('TEKRAR', `${kod} kodlu stok zaten var`);
    const kart: StokKarti = { ...g, kod, stokHesabi, pasif: false };
    depo.kartYaz(KART, kod, kart);
    return kart;
  });
}

export interface StokDurumu { miktar: bigint; tutar: Kurus; ortalamaMaliyet: Kurus }

/**
 * Verilen tarihe kadar (dahil) eldeki miktar ve maliyet. Ortalama maliyet birim (1 adet/kg) başınadır.
 * Maliyet işletme genelinde tek ortalamadır (aynı mal hangi depoda olursa olsun aynı maliyet); depo verilirse
 * o depodaki miktar ve bu ortalamayla tutarı döner.
 */
export function stokDurumu(depo: TamDepo, kod: string, tarih = '9999-12-31', depoKodu?: string): StokDurumu {
  if (depoKodu) {
    const genel = stokDurumu(depo, kod, tarih);
    let miktar = 0n;
    for (const h of stokHareketleri(depo, kod, depoKodu)) { if (h.tarih > tarih) break; miktar += h.tur === 'giris' ? h.miktar : -h.miktar; }
    return { miktar, tutar: miktar === genel.miktar ? genel.tutar : oranla(genel.ortalamaMaliyet, miktar, MIKTAR_OLCEGI), ortalamaMaliyet: genel.ortalamaMaliyet };
  }
  let miktar = 0n, tutar = 0n;
  for (const h of stokHareketleri(depo, kod)) {
    if (h.tarih > tarih) break;
    if (h.tur === 'giris') { miktar += h.miktar; tutar += h.tutar; } else { miktar -= h.miktar; tutar -= h.tutar; }
  }
  return { miktar, tutar, ortalamaMaliyet: miktar > 0n ? oranla(tutar, MIKTAR_OLCEGI, miktar) : 0n };
}

export interface StokHareketGirdisi {
  stokKodu: string;
  tarih: string;
  tur: 'giris' | 'cikis';
  miktar: bigint;
  /** Girişte zorunlu: alış bedeli (KDV hariç, TL). Çıkışta verilirse ortalama yerine bu maliyet kullanılır (iade, iptal). */
  tutar?: Kurus;
  belge: string;
  aciklama?: string;
  depoKodu?: string;
  /** Seri/lot takipli kartta girişte zorunlu; çıkışta lot verilmezse son kullanma tarihi en yakın lottan (FEFO), seri verilmezse hata */
  lotlar?: LotPayi[];
  transferNo?: number;
}

/** Depodaki lot ya da seri numaralarının eldeki miktarları (tarih dahil). */
export function lotDurumu(depo: TamDepo, stokKodu: string, depoKodu?: string, tarih = '9999-12-31'): LotPayi[] {
  const m = new Map<string, LotPayi>();
  for (const h of stokHareketleri(depo, stokKodu, depoKodu)) {
    if (h.tarih > tarih) break;
    for (const l of h.lotlar ?? []) {
      const x = m.get(l.no) ?? { no: l.no, miktar: 0n, ...(l.skt ? { skt: l.skt } : {}) };
      x.miktar += h.tur === 'giris' ? l.miktar : -l.miktar;
      m.set(l.no, x);
    }
  }
  return [...m.values()].filter(l => l.miktar > 0n).sort((a, b) => (a.skt ?? '9999').localeCompare(b.skt ?? '9999') || a.no.localeCompare(b.no));
}

/**
 * Tarihli bir çıkışta her lottan en çok ne kadar çıkılabilir: o günkü miktar ile sonraki her hareketten sonraki miktarın
 * en küçüğü. Geriye tarihli çıkış, sonradan o lottan yapılmış bir çıkışı eksiye düşürmesin. SKT sırasıyla (FEFO).
 */
function lotKullanilabilir(depo: TamDepo, stokKodu: string, depoKodu: string, tarih: string): LotPayi[] {
  const m = new Map<string, LotPayi>(), enAz = new Map<string, bigint>();
  for (const h of stokHareketleri(depo, stokKodu, depoKodu)) {
    const sonra = h.tarih > tarih;
    for (const l of h.lotlar ?? []) {
      const x = m.get(l.no) ?? { no: l.no, miktar: 0n, ...(l.skt ? { skt: l.skt } : {}) };
      x.miktar += h.tur === 'giris' ? l.miktar : -l.miktar;
      m.set(l.no, x);
      if (sonra) { const e = enAz.get(l.no); if (e !== undefined && x.miktar < e) enAz.set(l.no, x.miktar); }
    }
    if (!sonra) for (const [no, x] of m) enAz.set(no, x.miktar);
  }
  return [...m.values()].map(l => ({ ...l, miktar: enAz.get(l.no) ?? 0n })).filter(l => l.miktar > 0n)
    .sort((a, b) => (a.skt ?? '9999').localeCompare(b.skt ?? '9999') || a.no.localeCompare(b.no));
}

/** Seri/lot paylarını denetler ve gerekirse (lot çıkışı) FEFO ile dağıtır. */
function lotlariBelirle(depo: TamDepo, kart: StokKarti, g: StokHareketGirdisi, depoKodu: string): LotPayi[] | undefined {
  if (!kart.takip) {
    if (g.lotlar?.length) throw new DefterHatasi('LOT', `${kart.ad} seri/lot takipli değil`);
    return undefined;
  }
  const ad = kart.takip === 'seri' ? 'Seri numarası' : 'Lot';
  for (const l of g.lotlar ?? []) {
    if (!/^[A-Za-z0-9\-_./]{1,40}$/.test(l.no)) throw new DefterHatasi('LOT', `${ad} hatalı: ${l.no}`);
    if (l.miktar <= 0n) throw new DefterHatasi('LOT', `${ad} ${l.no}: miktar pozitif olmalı`);
    if (kart.takip === 'seri' && l.miktar !== MIKTAR_OLCEGI) throw new DefterHatasi('LOT', `Seri numarası ${l.no} tek bir birimdir`);
    if (l.skt && !/^\d{4}-\d{2}-\d{2}$/.test(l.skt)) throw new DefterHatasi('LOT', `Son kullanma tarihi hatalı: ${l.skt}`);
  }
  const nolar = (g.lotlar ?? []).map(l => l.no);
  if (new Set(nolar).size !== nolar.length) throw new DefterHatasi('LOT', `Aynı ${ad.toLocaleLowerCase('tr')} iki kez yazılmış`);
  if (g.tur === 'giris') {
    if (!g.lotlar?.length) throw new DefterHatasi('LOT', `${kart.ad} ${kart.takip} takipli: girişte ${ad.toLocaleLowerCase('tr')} yazılmalı`);
    if (kart.takip === 'seri') {
      const eldeki = new Set(lotDurumu(depo, kart.kod).map(l => l.no));
      const cift = nolar.find(n => eldeki.has(n));
      if (cift) throw new DefterHatasi('LOT', `Seri numarası ${cift} zaten stokta`);
    }
  } else if (!g.lotlar?.length) {
    if (kart.takip === 'seri') throw new DefterHatasi('LOT', `${kart.ad} seri takipli: çıkan malın seri numaraları seçilmeli`);
    // Lot verilmemişse son kullanma tarihi en yakın lottan başlanır (FEFO): bozulacak mal önce çıkar.
    let kalan = g.miktar;
    const pay: LotPayi[] = [];
    for (const l of lotKullanilabilir(depo, kart.kod, depoKodu, g.tarih)) {
      if (kalan <= 0n) break;
      const al = l.miktar < kalan ? l.miktar : kalan;
      pay.push({ no: l.no, miktar: al, ...(l.skt ? { skt: l.skt } : {}) }); kalan -= al;
    }
    if (kalan > 0n) throw new DefterHatasi('STOK_EKSI', `${kart.ad}: ${depoKodu} deposundaki lotlarda yeterli mal yok`);
    return pay;
  } else {
    const eldeki = new Map(lotKullanilabilir(depo, kart.kod, depoKodu, g.tarih).map(l => [l.no, l]));
    for (const l of g.lotlar) {
      const e = eldeki.get(l.no);
      if (!e || e.miktar < l.miktar) throw new DefterHatasi('STOK_EKSI', `${ad} ${l.no} ${depoKodu} deposunda ${g.tarih} tarihinde ve sonrasında ${e ? `en çok ${miktarYaz(e.miktar)} çıkabilir` : 'yok'}`);
    }
  }
  const toplam = g.lotlar!.reduce((a, l) => a + l.miktar, 0n);
  if (toplam !== g.miktar) throw new DefterHatasi('LOT', `${ad} miktarları toplamı (${miktarYaz(toplam)}) hareket miktarına (${miktarYaz(g.miktar)}) eşit olmalı`);
  if (g.tur === 'cikis') {
    const skt = new Map(lotDurumu(depo, kart.kod, depoKodu, g.tarih).map(l => [l.no, l.skt]));
    return g.lotlar!.map(l => ({ ...l, ...(skt.get(l.no) ? { skt: skt.get(l.no)! } : {}) }));
  }
  return g.lotlar!.map(l => ({ ...l }));
}

/** Hareket yazılmadan önceki kontroller; hata yoksa çıkışın maliyetini döndürür. */
export function stokHareketiKontrol(depo: TamDepo, g: StokHareketGirdisi): { kart: StokKarti; tutar: Kurus; depoKodu: string; lotlar?: LotPayi[] } {
  const kart = stokOku(depo, g.stokKodu);
  if (!kart) throw new DefterHatasi('BULUNAMADI', `Stok yok: ${g.stokKodu}`);
  if (kart.pasif) throw new DefterHatasi('PASIF', `${kart.kod} pasif`);
  if (g.miktar <= 0n) throw new DefterHatasi('MIKTAR', 'Miktar pozitif olmalı');
  if (!g.belge.trim()) throw new DefterHatasi('BELGE', 'Stok hareketi bir belgeye bağlı olmalı');
  const depoKodu = g.depoKodu ?? VARSAYILAN_DEPO;
  if (depoKodu !== VARSAYILAN_DEPO) {
    const d = depo.kart<{ pasif: boolean }>('stok-depo', depoKodu);
    if (!d) throw new DefterHatasi('BULUNAMADI', `Depo yok: ${depoKodu}`);
    if (d.pasif && g.tur === 'giris') throw new DefterHatasi('PASIF', `${depoKodu} deposu kapalı`);
  }
  if (g.tur === 'giris') {
    if (g.tutar === undefined || g.tutar < 0n) throw new DefterHatasi('TUTAR', 'Stok girişinde maliyet tutarı zorunlu');
    const lotlar = lotlariBelirle(depo, kart, g, depoKodu);
    return { kart, tutar: g.tutar, depoKodu, ...(lotlar ? { lotlar } : {}) };
  }
  // Depo bazında: o depoda o gün ve sonrasında mal eksiye düşmemeli.
  if (depoKodu !== VARSAYILAN_DEPO || depo.kartlar('stok-depo').length) {
    const dd = stokDurumu(depo, g.stokKodu, g.tarih, depoKodu);
    if (dd.miktar < g.miktar) throw new DefterHatasi('STOK_EKSI', `${kart.ad}: ${g.tarih} tarihinde ${depoKodu} deposunda ${miktarYaz(dd.miktar)} ${kart.birim} var, ${miktarYaz(g.miktar)} çıkamaz`);
    let k = dd.miktar - g.miktar;
    for (const h of stokHareketleri(depo, g.stokKodu, depoKodu).filter(h => h.tarih > g.tarih)) {
      k += h.tur === 'giris' ? h.miktar : -h.miktar;
      if (k < 0n) throw new DefterHatasi('STOK_EKSI', `${kart.ad}: bu çıkış ${depoKodu} deposunda ${h.tarih} tarihli hareketi eksiye düşürür`);
    }
  }
  // Çıkış: tarihteki ve sonraki her günde stok eksiye düşmemeli.
  const d = stokDurumu(depo, g.stokKodu, g.tarih);
  if (d.miktar < g.miktar) throw new DefterHatasi('STOK_EKSI', `${kart.ad}: ${g.tarih} tarihinde elde ${miktarYaz(d.miktar)} ${kart.birim} var, ${miktarYaz(g.miktar)} çıkamaz`);
  let kalan = d.miktar - g.miktar;
  for (const h of stokHareketleri(depo, g.stokKodu).filter(h => h.tarih > g.tarih)) {
    kalan += h.tur === 'giris' ? h.miktar : -h.miktar;
    if (kalan < 0n) throw new DefterHatasi('STOK_EKSI', `${kart.ad}: bu çıkış ${h.tarih} tarihli hareketi eksiye düşürür`);
  }
  // Tutar verilmişse (alış iadesi, fatura iptali) o maliyetle çıkar; yoksa ortalama maliyetle.
  if (g.tutar !== undefined && (g.tutar < 0n || g.tutar > d.tutar)) throw new DefterHatasi('TUTAR', `${kart.ad}: çıkış maliyeti eldeki stok tutarını aşamaz`);
  const tutar = g.tutar ?? (g.miktar === d.miktar ? d.tutar : oranla(d.tutar, g.miktar, d.miktar));
  const lotlar = lotlariBelirle(depo, kart, g, depoKodu);
  return { kart, tutar, depoKodu, ...(lotlar ? { lotlar } : {}) };
}

/** Satışların maliyeti hesabı stok hesabına göre: 153 ticari mal → 621, 152 mamul → 620, diğerleri (150, 151, 157) → 623. */
export function smmHesabi(stokHesabi: string): string {
  const a = stokHesabi.slice(0, 3);
  return a === '153' ? '621' : a === '152' ? '620' : '623';
}

/**
 * Stok hareketini yazar. Sürekli envanterde çıkış için maliyet fişi de yazılır (defter verilmişse).
 * Faturadan gelen hareketlerde fiş fatura modülünce yazılır; burada yalnız miktar ve maliyet tutulur.
 */
export function stokHareketiYaz(depo: TamDepo, g: StokHareketGirdisi, kim: Kullanici, defter?: Defter): { hareket: StokHareketi; fis?: Fis; uyari?: string } {
  if (!YAZABILIR.has(kim.rol)) throw new DefterHatasi('YETKI', `${kim.rol} rolü stok hareketi yazamaz`);
  const { kart, tutar, depoKodu, lotlar } = stokHareketiKontrol(depo, g);
  // Çıkış maliyeti yazıldığı an sabitlenir; ondan önceye tarihli hareket o maliyeti bayatlatır (stok sıfırda eksi değer kalır).
  // Transfer toplam miktar ve maliyeti değiştirmez, engellenmez. Ortalamayla çıkış birim maliyeti değiştirmez; arada giriş
  // yoksa sonraki çıkışı bozmaz. Burada (kontrolde değil) çünkü transferin ön kontrolü transfer numarası olmadan yapılır;
  // faturada hata işlemi bütünüyle geri alır.
  if (!g.transferNo) {
    let araGiris = g.tur === 'giris' || g.tutar !== undefined;
    for (const h of stokHareketleri(depo, g.stokKodu)) {
      if (h.tarih <= g.tarih || h.transferNo) continue;
      if (h.tur === 'giris') { araGiris = true; continue; }
      if (araGiris && !h.maliyetVerildi) throw new DefterHatasi('TARIH', `${kart.ad}: ${h.tarih} tarihli ortalama maliyetle yazılmış çıkış (${h.belge}) var; bu hareket o tarihte veya sonrasında yazılmalı`);
    }
  }
  return depo.islemde(() => {
    let fis: Fis | undefined;
    if (defter && g.tur === 'cikis' && !g.transferNo && envanterYontemi(depo) === 'surekli' && tutar > 0n) {
      fis = defter.kaydet({ tarih: g.tarih, aciklama: `Satılan malın maliyeti · ${kart.ad} · ${g.belge}`, kaynakBelge: g.belge, satirlar: [
        { hesap: kart.maliyetHesabi ?? smmHesabi(kart.stokHesabi), borc: tutar, alacak: 0n }, { hesap: kart.stokHesabi, borc: 0n, alacak: tutar }] }, kim);
    }
    const no = depo.seriSonraki('stok-hareket');
    const hareket: StokHareketi = {
      no, stokKodu: kart.kod, tarih: g.tarih, tur: g.tur, miktar: g.miktar, tutar, belge: g.belge, aciklama: g.aciklama ?? '',
      ...(fis ? { yevmiyeNo: fis.yevmiyeNo } : {}),
      ...(depoKodu !== VARSAYILAN_DEPO ? { depoKodu } : {}), ...(lotlar ? { lotlar } : {}), ...(g.transferNo ? { transferNo: g.transferNo } : {}),
      ...(g.tur === 'cikis' && g.tutar !== undefined ? { maliyetVerildi: true as const } : {}),
    };
    depo.kartYaz(HAREKET, String(no).padStart(9, '0'), hareket);
    const kalan = stokDurumu(depo, kart.kod).miktar;
    const uyari = kart.kritikSeviye !== undefined && kalan <= kart.kritikSeviye ? `${kart.ad} kritik seviyede: ${miktarYaz(kalan)} ${kart.birim} kaldı` : undefined;
    return { hareket, ...(fis ? { fis } : {}), ...(uyari ? { uyari } : {}) };
  });
}
