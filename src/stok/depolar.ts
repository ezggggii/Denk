import { DefterHatasi, type Kullanici } from '../cekirdek/defter.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { miktarYaz, stokDurumu, stokHareketiKontrol, stokHareketiYaz, stokHareketleri, stokOku, stoklar, VARSAYILAN_DEPO, type LotPayi, type StokHareketi } from './stok.ts';

/**
 * Çoklu depo (hizmet: stok.depo; rakip karşılığı R11: Logo GO 3, Mikro, Paraşüt).
 *
 * - Her işletmede "MERKEZ" deposu kendiliğinden vardır; tek depolu işletme depo seçmez.
 * - Maliyet depo başına değil işletme geneline tek ortalamadır (VUK 274: emtia maliyet bedeliyle değerlenir; aynı malın
 *   iki depoda iki ayrı maliyeti olmaz). Transfer maliyet ve muhasebe kaydı doğurmaz, yalnız yeri değiştirir.
 * - Transfer iki hareket yazar (kaynaktan çıkış, hedefe giriş), ikisi aynı transfer numarasını taşır; raporlarda alış/satış
 *   sayılmaz. Seri/lot takipli malın seri/lotları da taşınır.
 * - Depo silinmez, kapatılır; içinde mal olan depo kapatılamaz.
 */
export interface DepoKarti { kod: string; ad: string; adres?: string; sorumlu?: string; pasif: boolean }

const KART = 'stok-depo';
const YAZABILIR = new Set(['sahip', 'calisan', 'mali-musavir', 'sistem']);
const yetki = (kim: Kullanici) => { if (!YAZABILIR.has(kim.rol)) throw new DefterHatasi('YETKI', `${kim.rol} rolü depo işlemi yapamaz`); };

const MERKEZ: DepoKarti = { kod: VARSAYILAN_DEPO, ad: 'Merkez depo', pasif: false };
export const depoOku = (depo: TamDepo, kod: string): DepoKarti | undefined => (kod === VARSAYILAN_DEPO ? depo.kart<DepoKarti>(KART, kod) ?? MERKEZ : depo.kart<DepoKarti>(KART, kod));
export const depolar = (depo: TamDepo, pasifDahil = false): DepoKarti[] => {
  const l = depo.kartlar<DepoKarti>(KART);
  return [...(l.some(d => d.kod === VARSAYILAN_DEPO) ? [] : [MERKEZ]), ...l].filter(d => pasifDahil || !d.pasif).sort((a, b) => (a.kod === VARSAYILAN_DEPO ? -1 : b.kod === VARSAYILAN_DEPO ? 1 : a.kod.localeCompare(b.kod)));
};

export function depoAc(depo: TamDepo, g: { kod: string; ad: string; adres?: string; sorumlu?: string }, kim: Kullanici): DepoKarti {
  yetki(kim);
  if (!/^[A-Z0-9-]{2,12}$/.test(g.kod)) throw new DefterHatasi('DEPO', 'Depo kodu 2-12 büyük harf, rakam ya da tire olmalı');
  if (!g.ad.trim()) throw new DefterHatasi('DEPO', 'Depo adı boş olamaz');
  if (g.kod === VARSAYILAN_DEPO || depo.kart(KART, g.kod)) throw new DefterHatasi('TEKRAR', `${g.kod} deposu zaten var`);
  const d: DepoKarti = { kod: g.kod, ad: g.ad.trim(), ...(g.adres ? { adres: g.adres } : {}), ...(g.sorumlu ? { sorumlu: g.sorumlu } : {}), pasif: false };
  depo.kartYaz(KART, d.kod, d);
  return d;
}

export function depoKapat(depo: TamDepo, kod: string, kim: Kullanici): DepoKarti {
  yetki(kim);
  if (kod === VARSAYILAN_DEPO) throw new DefterHatasi('DEPO', 'Merkez depo kapatılamaz');
  const d = depo.kart<DepoKarti>(KART, kod);
  if (!d) throw new DefterHatasi('BULUNAMADI', `Depo yok: ${kod}`);
  const dolu = stoklar(depo).find(s => stokDurumu(depo, s.kod, undefined, kod).miktar !== 0n);
  if (dolu) throw new DefterHatasi('DEPO', `${kod} deposunda ${dolu.ad} var; önce başka depoya aktarın`);
  const y = { ...d, pasif: true };
  depo.kartYaz(KART, kod, y);
  return y;
}

export function depoYenidenAc(depo: TamDepo, kod: string, kim: Kullanici): DepoKarti {
  yetki(kim);
  const d = depo.kart<DepoKarti>(KART, kod);
  if (!d) throw new DefterHatasi('BULUNAMADI', `Depo yok: ${kod}`);
  const y = { ...d, pasif: false };
  depo.kartYaz(KART, kod, y);
  return y;
}

export interface TransferGirdisi { stokKodu: string; tarih: string; kaynak: string; hedef: string; miktar: bigint; belge: string; lotlar?: LotPayi[]; aciklama?: string }

/** Depolar arası aktarım: iki hareket, aynı maliyet, muhasebe fişi yok. */
export function depoTransferi(depo: TamDepo, g: TransferGirdisi, kim: Kullanici): { cikis: StokHareketi; giris: StokHareketi } {
  yetki(kim);
  if (g.kaynak === g.hedef) throw new DefterHatasi('DEPO', 'Kaynak ve hedef depo aynı olamaz');
  const hedef = depoOku(depo, g.hedef);
  if (!hedef) throw new DefterHatasi('BULUNAMADI', `Depo yok: ${g.hedef}`);
  if (hedef.pasif) throw new DefterHatasi('PASIF', `${g.hedef} deposu kapalı`);
  const kart = stokOku(depo, g.stokKodu);
  if (!kart) throw new DefterHatasi('BULUNAMADI', `Stok yok: ${g.stokKodu}`);
  const aciklama = g.aciklama ?? `${g.kaynak} → ${g.hedef} aktarım`;
  // Çıkış kontrolü (miktar, lot) işlem dışında; maliyet ortalamadan.
  const k = stokHareketiKontrol(depo, { stokKodu: g.stokKodu, tarih: g.tarih, tur: 'cikis', miktar: g.miktar, belge: g.belge, depoKodu: g.kaynak, ...(g.lotlar ? { lotlar: g.lotlar } : {}) });
  return depo.islemde(() => {
    const transferNo = depo.seriSonraki('stok-transfer');
    const cikis = stokHareketiYaz(depo, { stokKodu: g.stokKodu, tarih: g.tarih, tur: 'cikis', miktar: g.miktar, tutar: k.tutar, belge: g.belge, aciklama, depoKodu: g.kaynak, transferNo, ...(k.lotlar ? { lotlar: k.lotlar } : {}) }, kim).hareket;
    const giris = stokHareketiYaz(depo, { stokKodu: g.stokKodu, tarih: g.tarih, tur: 'giris', miktar: g.miktar, tutar: k.tutar, belge: g.belge, aciklama, depoKodu: g.hedef, transferNo, ...(k.lotlar ? { lotlar: k.lotlar } : {}) }, kim).hareket;
    depo.denetimEkle({ zaman: new Date().toISOString(), kim: `${kim.ad} (${kim.rol})`, islem: 'depo aktarımı', ayrinti: `${kart.ad} ${miktarYaz(g.miktar)} ${kart.birim}: ${g.kaynak} → ${g.hedef} (${g.belge})` });
    return { cikis, giris };
  });
}

/** Depo bazında stok listesi: her depo için eldeki miktar ve (ortalama maliyetle) tutar. */
export function depoStoklari(depo: TamDepo, tarih = '9999-12-31'): { depoKodu: string; stokKodu: string; miktar: bigint; tutar: bigint }[] {
  const l: { depoKodu: string; stokKodu: string; miktar: bigint; tutar: bigint }[] = [];
  for (const d of depolar(depo, true))
    for (const s of stoklar(depo)) {
      if (!stokHareketleri(depo, s.kod, d.kod).length) continue;
      const x = stokDurumu(depo, s.kod, tarih, d.kod);
      if (x.miktar !== 0n) l.push({ depoKodu: d.kod, stokKodu: s.kod, miktar: x.miktar, tutar: x.tutar });
    }
  return l;
}
