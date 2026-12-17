import { DefterHatasi, type Defter, type Fis, type FisSatiri, type Kullanici } from '../cekirdek/defter.ts';
import { oranla, type Kurus } from '../cekirdek/para.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { MIKTAR_OLCEGI, miktarYaz, stokDurumu, stokHareketiYaz, stokOku, type StokKarti } from './stok.ts';

/**
 * Üretim: reçete (ürün ağacı) ve üretim fişi (hizmet: stok.uretim; Logo GO 3 / Mikro "üretim" modülünün karşılığı; VUK 274-275
 * emtianın maliyet bedeli, MSUGT 150-152, 7/A 710-731).
 * - Reçete: 1 birim mamul için hangi hammaddeden ne kadar (fire dahil); isteğe bağlı birim başı işçilik ve genel üretim gideri.
 * - Üretim fişi: hammaddeler ortalama maliyetle stoktan çıkar, mamul (152 ya da yarı mamul 151) toplam maliyetle girer.
 *   Muhasebe: 152 (B) / 150 (A) hammaddeler, 721 (A) işçilik, 731 (A) genel üretim gideri. İşçilik ve GÜG daha önce 720/730'a
 *   yazılmıştır; yansıtma hesabıyla mamule yüklenir, yıl sonunda yüklenmeyen kısım 151'e yansıtılır (src/defter/kapanis.ts).
 * - Stok yetmezse üretim yazılmaz; hammaddelerden biri yazılamazsa hiçbir şey yazılmaz (tek işlem).
 */
export interface ReceteKalemi { stokKodu: string; /** 1 birim mamul için ölçekli miktar (MIKTAR_OLCEGI) */ miktar: bigint }
export interface Recete { mamulKodu: string; kalemler: ReceteKalemi[]; iscilikBirim?: Kurus; gugBirim?: Kurus; aciklama?: string; guncelleyen: string }

const KART = 'recete';
export const receteOku = (depo: TamDepo, mamulKodu: string) => depo.kart<Recete>(KART, mamulKodu);
export const receteler = (depo: TamDepo) => depo.kartlar<Recete>(KART);

export function receteYaz(depo: TamDepo, g: Omit<Recete, 'guncelleyen'>, kim: Kullanici): Recete {
  if (kim.rol !== 'sahip' && kim.rol !== 'mali-musavir' && kim.rol !== 'calisan') throw new DefterHatasi('YETKI', `${kim.rol} reçete yazamaz`);
  const m = stokOku(depo, g.mamulKodu);
  if (!m) throw new DefterHatasi('BULUNAMADI', `Mamul stok kartı yok: ${g.mamulKodu}`);
  if (!/^15[12]/.test(m.stokHesabi)) throw new DefterHatasi('HESAP', `${m.ad}: mamul kartı 151 ya da 152 hesabında olmalı`);
  if (!g.kalemler.length) throw new DefterHatasi('RECETE', 'Reçetede en az bir hammadde olmalı');
  const gorulen = new Set<string>();
  for (const k of g.kalemler) {
    const h = stokOku(depo, k.stokKodu);
    if (!h) throw new DefterHatasi('BULUNAMADI', `Hammadde stok kartı yok: ${k.stokKodu}`);
    if (k.stokKodu === g.mamulKodu) throw new DefterHatasi('RECETE', 'Mamul kendi reçetesinde olamaz');
    if (k.miktar <= 0n) throw new DefterHatasi('MIKTAR', `${h.ad}: miktar pozitif olmalı`);
    if (gorulen.has(k.stokKodu)) throw new DefterHatasi('RECETE', `${h.ad} reçetede iki kez`);
    gorulen.add(k.stokKodu);
  }
  if ((g.iscilikBirim ?? 0n) < 0n || (g.gugBirim ?? 0n) < 0n) throw new DefterHatasi('TUTAR', 'İşçilik ve genel üretim gideri eksi olamaz');
  const r: Recete = { ...g, guncelleyen: kim.ad };
  depo.kartYaz(KART, g.mamulKodu, r);
  return r;
}

export interface UretimMaliyeti {
  mamul: StokKarti; miktar: bigint;
  kalemler: { stokKodu: string; ad: string; stokHesabi: string; miktar: bigint; tutar: Kurus; eldeki: bigint }[];
  hammadde: Kurus; iscilik: Kurus; gug: Kurus; toplam: Kurus; birimMaliyet: Kurus; eksikler: string[];
}

/** Üretimi yazmadan maliyetini ve stok yeterliliğini hesaplar. */
export function uretimMaliyeti(depo: TamDepo, g: { mamulKodu: string; miktar: bigint; tarih: string; iscilik?: Kurus; gug?: Kurus }): UretimMaliyeti {
  const r = receteOku(depo, g.mamulKodu);
  if (!r) throw new DefterHatasi('RECETE', `${g.mamulKodu} için reçete yok`);
  if (g.miktar <= 0n) throw new DefterHatasi('MIKTAR', 'Üretim miktarı pozitif olmalı');
  const mamul = stokOku(depo, g.mamulKodu)!;
  const eksikler: string[] = [];
  const kalemler = r.kalemler.map(k => {
    const h = stokOku(depo, k.stokKodu)!;
    const miktar = oranla(k.miktar * g.miktar, 1n, MIKTAR_OLCEGI);
    const d = stokDurumu(depo, k.stokKodu, g.tarih);
    if (d.miktar < miktar) eksikler.push(`${h.ad}: ${miktarYaz(miktar)} ${h.birim} gerekli, elde ${miktarYaz(d.miktar)}`);
    const tutar = d.miktar >= miktar && d.miktar > 0n ? (miktar === d.miktar ? d.tutar : oranla(d.tutar, miktar, d.miktar)) : 0n;
    return { stokKodu: k.stokKodu, ad: h.ad, stokHesabi: h.stokHesabi, miktar, tutar, eldeki: d.miktar };
  });
  const hammadde = kalemler.reduce((a, k) => a + k.tutar, 0n);
  const iscilik = g.iscilik ?? oranla(r.iscilikBirim ?? 0n, g.miktar, MIKTAR_OLCEGI);
  const gug = g.gug ?? oranla(r.gugBirim ?? 0n, g.miktar, MIKTAR_OLCEGI);
  const toplam = hammadde + iscilik + gug;
  return { mamul, miktar: g.miktar, kalemler, hammadde, iscilik, gug, toplam, birimMaliyet: oranla(toplam, MIKTAR_OLCEGI, g.miktar), eksikler };
}

/** Üretim fişi: hammadde çıkışları, mamul girişi ve muhasebe kaydı tek işlemde. */
export function uretimYap(depo: TamDepo, defter: Defter, g: { mamulKodu: string; miktar: bigint; tarih: string; belge?: string; iscilik?: Kurus; gug?: Kurus; depoKodu?: string }, kim: Kullanici): { maliyet: UretimMaliyeti; fis: Fis; belge: string } {
  const m = uretimMaliyeti(depo, g);
  if (m.eksikler.length) throw new DefterHatasi('STOK_EKSI', `Hammadde yetersiz: ${m.eksikler.join('; ')}`);
  return depo.islemde(() => {
    const belge = g.belge ?? `URT${String(depo.seriSonraki('uretim')).padStart(6, '0')}`;
    const ciktilar: { stokHesabi: string; ad: string; tutar: Kurus }[] = [];
    for (const k of m.kalemler) {
      const { hareket } = stokHareketiYaz(depo, { stokKodu: k.stokKodu, tarih: g.tarih, tur: 'cikis', miktar: k.miktar, belge, aciklama: `Üretime sevk: ${m.mamul.ad}`, ...(g.depoKodu ? { depoKodu: g.depoKodu } : {}) }, kim);
      ciktilar.push({ stokHesabi: k.stokHesabi, ad: k.ad, tutar: hareket.tutar });
    }
    const hammadde = ciktilar.reduce((a, c) => a + c.tutar, 0n), toplam = hammadde + m.iscilik + m.gug;
    stokHareketiYaz(depo, { stokKodu: m.mamul.kod, tarih: g.tarih, tur: 'giris', miktar: g.miktar, tutar: toplam, belge, aciklama: 'Üretimden giriş', ...(g.depoKodu ? { depoKodu: g.depoKodu } : {}) }, kim);
    const satirlar: FisSatiri[] = [
      { hesap: m.mamul.stokHesabi, borc: toplam, alacak: 0n, aciklama: `${m.mamul.ad} ${miktarYaz(g.miktar)} ${m.mamul.birim}` },
      ...ciktilar.filter(c => c.tutar).map(c => ({ hesap: c.stokHesabi, borc: 0n, alacak: c.tutar, aciklama: c.ad })),
      ...(m.iscilik ? [{ hesap: '721', borc: 0n, alacak: m.iscilik, aciklama: 'Direkt işçilik yüklemesi' }] : []),
      ...(m.gug ? [{ hesap: '731', borc: 0n, alacak: m.gug, aciklama: 'Genel üretim gideri yüklemesi' }] : []),
    ];
    const fis = defter.kaydet({ tarih: g.tarih, aciklama: `Üretim: ${m.mamul.ad} ${miktarYaz(g.miktar)} ${m.mamul.birim}`, kaynakBelge: belge, satirlar }, kim);
    return { maliyet: { ...m, hammadde, toplam, birimMaliyet: oranla(toplam, MIKTAR_OLCEGI, g.miktar) }, fis, belge };
  });
}
