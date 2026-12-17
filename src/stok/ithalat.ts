import { DefterHatasi, dovizTL, type Defter, type Fis, type FisSatiri, type Kullanici } from '../cekirdek/defter.ts';
import { hesapBakiyesi } from '../cekirdek/ekstre.ts';
import { oranla, tlYaz, type Kurus } from '../cekirdek/para.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { stokHareketiYaz, stokOku } from './stok.ts';

/**
 * İthalat dosyası ve maliyet dağıtımı (hizmet: stok.ithalat; VUK 262 maliyet bedeli, VUK 274; Logo/Mikro "ithalat" modülü).
 * Mal bedeli (döviz × gümrük beyannamesindeki kur), navlun, sigorta, gümrük müşaviri, liman ve ardiye gibi masraflar ve
 * gümrük vergisi malın maliyetine girer; gümrükte ödenen KDV indirilecek KDV'dir (191), maliyete girmez.
 * Dosya açıkken ödemeler 159 Verilen Sipariş Avansları'nda (ya da seçilen hesapta) birikir; mal gelince dosya kapatılır:
 * her kaleme payı dağıtılır, stok girişleri bu maliyetle yazılır, 153 (B) / 159 (A) fişi atılır.
 * Dağıtım anahtarı masraf başına seçilir: değer (mal bedeline oranla, varsayılan) ya da miktar. Kuruş farkı son kaleme.
 */
export interface IthalatKalemi { stokKodu: string; miktar: bigint; /** Döviz tutarı (sent) */ dovizTutar: bigint; /** Bu kaleme özgü gümrük vergisi (TL) */ gumrukVergisi?: Kurus }
export interface IthalatMasrafi { ad: string; tutar: Kurus; anahtar?: 'deger' | 'miktar' }
export interface IthalatGirdisi { dosyaNo: string; tarih: string; doviz: string; kur: string; kalemler: IthalatKalemi[]; masraflar: IthalatMasrafi[]; birikimHesabi?: string; depoKodu?: string }
export interface IthalatSonucu { kalemler: { stokKodu: string; ad: string; malBedeli: Kurus; masrafPayi: Kurus; gumrukVergisi: Kurus; maliyet: Kurus; birimMaliyet: Kurus }[]; toplam: Kurus }

/** Tutarı ağırlıklara göre böler, kalan kuruş son paya. */
export function oranlaDagit(tutar: Kurus, agirliklar: readonly bigint[]): Kurus[] {
  const top = agirliklar.reduce((a, x) => a + x, 0n);
  if (top <= 0n) throw new DefterHatasi('DAGITIM', 'Dağıtım anahtarı toplamı sıfır');
  const p = agirliklar.map((w, i) => (i === agirliklar.length - 1 ? 0n : oranla(tutar, w, top)));
  p[p.length - 1] = tutar - p.slice(0, -1).reduce((a, x) => a + x, 0n);
  return p;
}

export function ithalatMaliyeti(depo: TamDepo, g: IthalatGirdisi): IthalatSonucu {
  if (!g.kalemler.length) throw new DefterHatasi('KALEM', 'İthalat dosyasında en az bir kalem olmalı');
  const bedeller = g.kalemler.map(k => {
    if (!stokOku(depo, k.stokKodu)) throw new DefterHatasi('BULUNAMADI', `Stok yok: ${k.stokKodu}`);
    if (k.miktar <= 0n || k.dovizTutar <= 0n) throw new DefterHatasi('TUTAR', `${k.stokKodu}: miktar ve tutar pozitif olmalı`);
    return dovizTL({ birim: g.doviz, tutar: k.dovizTutar, kur: g.kur });
  });
  const paylar = g.kalemler.map(() => 0n);
  for (const m of g.masraflar) {
    if (m.tutar < 0n) throw new DefterHatasi('TUTAR', `${m.ad}: eksi olamaz`);
    const d = oranlaDagit(m.tutar, m.anahtar === 'miktar' ? g.kalemler.map(k => k.miktar) : bedeller);
    d.forEach((x, i) => { paylar[i]! += x; });
  }
  const kalemler = g.kalemler.map((k, i) => {
    const gv = k.gumrukVergisi ?? 0n;
    const maliyet = bedeller[i]! + paylar[i]! + gv;
    return { stokKodu: k.stokKodu, ad: stokOku(depo, k.stokKodu)!.ad, malBedeli: bedeller[i]!, masrafPayi: paylar[i]!, gumrukVergisi: gv, maliyet, birimMaliyet: oranla(maliyet, 10_000n, k.miktar) };
  });
  return { kalemler, toplam: kalemler.reduce((a, k) => a + k.maliyet, 0n) };
}

/** Dosyayı kapatır: stok girişleri ve 15x (B) / birikim hesabı (A) fişi. Birikim hesabında yeterli tutar yoksa uyarır. */
export function ithalatKapat(depo: TamDepo, defter: Defter, g: IthalatGirdisi, kim: Kullanici): { sonuc: IthalatSonucu; fis: Fis; uyarilar: string[] } {
  if (kim.rol !== 'sahip' && kim.rol !== 'mali-musavir' && kim.rol !== 'calisan') throw new DefterHatasi('YETKI', `${kim.rol} ithalat dosyası kapatamaz`);
  if (depo.kart('ithalat', g.dosyaNo)) throw new DefterHatasi('TEKRAR', `${g.dosyaNo} dosyası zaten kapatıldı`);
  const s = ithalatMaliyeti(depo, g);
  const birikim = g.birikimHesabi ?? '159';
  const uyarilar: string[] = [];
  const bakiye = hesapBakiyesi(depo.fisler(), birikim, g.tarih);
  if (bakiye < s.toplam) uyarilar.push(`${birikim} bakiyesi (${tlYaz(bakiye)} TL) dosya maliyetinden (${tlYaz(s.toplam)} TL) az: ödemelerin ya da masraf faturalarının tamamı ${birikim}'a yazılmamış olabilir`);
  return depo.islemde(() => {
    for (const k of s.kalemler) {
      const ik = g.kalemler.find(x => x.stokKodu === k.stokKodu)!;
      stokHareketiYaz(depo, { stokKodu: k.stokKodu, tarih: g.tarih, tur: 'giris', miktar: ik.miktar, tutar: k.maliyet, belge: g.dosyaNo, aciklama: `İthalat ${g.dosyaNo}`, ...(g.depoKodu ? { depoKodu: g.depoKodu } : {}) }, kim);
    }
    const hesaplar = new Map<string, Kurus>();
    for (const k of s.kalemler) { const h = stokOku(depo, k.stokKodu)!.stokHesabi; hesaplar.set(h, (hesaplar.get(h) ?? 0n) + k.maliyet); }
    const satirlar: FisSatiri[] = [...hesaplar].map(([hesap, t]) => ({ hesap, borc: t, alacak: 0n, aciklama: `İthalat ${g.dosyaNo}` }));
    satirlar.push({ hesap: birikim, borc: 0n, alacak: s.toplam, aciklama: `İthalat ${g.dosyaNo} kapanışı` });
    const fis = defter.kaydet({ tarih: g.tarih, aciklama: `İthalat dosyası ${g.dosyaNo} kapanışı (${g.doviz} kur ${g.kur})`, kaynakBelge: g.dosyaNo, satirlar }, kim);
    depo.kartYaz('ithalat', g.dosyaNo, { ...g, sonuc: s, yevmiyeNo: fis.yevmiyeNo, kapatan: kim.ad });
    return { sonuc: s, fis, uyarilar };
  });
}
