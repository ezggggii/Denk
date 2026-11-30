import { DefterHatasi, dovizTL, type Defter, type Fis, type FisSatiri, type Kullanici } from '../cekirdek/defter.ts';
import { hesapBakiyesi } from '../cekirdek/ekstre.ts';
import type { Kurus } from '../cekirdek/para.ts';

/**
 * Dönem sonu döviz değerlemesi (hizmet: fatura.dovizli; VUK 280).
 * Döviz bakiyesi olan her alt hesap (102 döviz hesapları, 120/320 dövizli cariler, 100 döviz kasası) değerleme günündeki
 * kurla TL'ye çevrilir; defterdeki TL bakiyesiyle farkı kur farkıdır: aktifte artış/pasifte azalış 646 Kambiyo Kârları,
 * tersi 656 Kambiyo Zararları. Hangi kurun (döviz alış / efektif alış) kullanılacağı araştırma 15; kur dışarıdan verilir.
 * Değerleme fişi bir öneridir: kayıt mali müşavir onayıyla yapılır.
 */
export interface DegerlemeSatiri { hesap: string; birim: string; dovizBakiye: bigint; defterTL: Kurus; degerTL: Kurus; fark: Kurus; kur: string }

/** Hesap bazında döviz bakiyesi (aynı hesapta birden fazla döviz varsa ayrı satır). */
function dovizBakiyeleri(fisler: readonly Fis[], tarih: string) {
  const m = new Map<string, Map<string, bigint>>();
  for (const f of fisler) {
    if (f.tarih > tarih) continue;
    for (const s of f.satirlar) {
      if (!s.doviz) continue;
      const h = m.get(s.hesap) ?? new Map<string, bigint>();
      h.set(s.doviz.birim, (h.get(s.doviz.birim) ?? 0n) + (s.borc > 0n ? s.doviz.tutar : -s.doviz.tutar));
      m.set(s.hesap, h);
    }
  }
  return m;
}

export function degerlemeHesapla(fisler: readonly Fis[], tarih: string, kurlar: ReadonlyMap<string, { kur: string; kaynak?: string }>): DegerlemeSatiri[] {
  const sonuc: DegerlemeSatiri[] = [];
  for (const [hesap, birimler] of dovizBakiyeleri(fisler, tarih)) {
    if (birimler.size > 1) throw new DefterHatasi('DOVIZ', `${hesap} hesabında birden fazla döviz var; her döviz ayrı alt hesapta tutulmalı`);
    const [birim, dovizBakiye] = [...birimler][0]!;
    const defterTL = hesapBakiyesi(fisler, hesap, tarih);
    if (dovizBakiye === 0n) { if (defterTL !== 0n) sonuc.push({ hesap, birim, dovizBakiye, defterTL, degerTL: 0n, fark: -defterTL, kur: '0' }); continue; }
    const k = kurlar.get(birim);
    if (!k) throw new DefterHatasi('KUR', `${tarih} için ${birim} kuru verilmedi`);
    const mutlak = dovizBakiye < 0n ? -dovizBakiye : dovizBakiye;
    const degerTL = (dovizBakiye < 0n ? -1n : 1n) * dovizTL({ birim, tutar: mutlak, kur: k.kur });
    if (degerTL !== defterTL) sonuc.push({ hesap, birim, dovizBakiye, defterTL, degerTL, fark: degerTL - defterTL, kur: k.kur });
  }
  return sonuc.sort((a, b) => a.hesap.localeCompare(b.hesap));
}

/** Değerleme fişi. Yalnız mali müşavir kaydeder. */
export function degerlemeKaydet(defter: Defter, tarih: string, satirlar: DegerlemeSatiri[], kim: Kullanici): Fis | undefined {
  if (kim.rol !== 'mali-musavir') throw new DefterHatasi('YETKI', 'Değerleme fişini mali müşavir kaydeder');
  if (!satirlar.length) return undefined;
  const fs: FisSatiri[] = [];
  let net = 0n;
  for (const s of satirlar) {
    fs.push({ hesap: s.hesap, borc: s.fark > 0n ? s.fark : 0n, alacak: s.fark < 0n ? -s.fark : 0n, aciklama: `${s.birim} değerleme, kur ${s.kur}` });
    net += s.fark;
  }
  const kar = satirlar.filter(s => s.fark > 0n).reduce((a, s) => a + s.fark, 0n);
  const zarar = -satirlar.filter(s => s.fark < 0n).reduce((a, s) => a + s.fark, 0n);
  if (kar) fs.push({ hesap: '646', borc: 0n, alacak: kar, aciklama: 'Kur farkı kârı' });
  if (zarar) fs.push({ hesap: '656', borc: zarar, alacak: 0n, aciklama: 'Kur farkı zararı' });
  void net;
  return defter.kaydet({ tarih, aciklama: `Dönem sonu döviz değerlemesi ${tarih}`, kaynakBelge: `DEGERLEME-${tarih}`, satirlar: fs }, kim);
}
