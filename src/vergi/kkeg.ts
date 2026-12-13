import { KKEG_KALEMLERI } from '../cekirdek/kurallar.ts';
import type { Kurus } from '../cekirdek/para.ts';
import type { TamDepo } from '../depo/sqlite.ts';

/**
 * Vergiden düşülemeyen giderleri kendiliğinden ayırma (hizmet: vergi.kkeg; KVK 11/1-d, GVK 41).
 * Trafik ve idari para cezası, vergi cezası, gecikme zammı ve faizi gibi kalemler gider olarak kaydedilir ama vergi
 * matrahından düşülemez (kanunen kabul edilmeyen gider, KKEG). Program kalemi açıklamasından tanır ve 689 hesabına yazar;
 * geçici ve yıllık beyan taslakları 689'u matraha ekler (src/vergi/beyanname.ts). Tanınan kalemler KKEG_KALEMLERI tablosunda.
 * Binek otomobil kısıtlaması gider şablonunda ayrıca hesaplanır (src/belge/sablon.ts).
 */
export interface KkegEslesmesi { tur: string; ad: string; dayanak: string }

/** Yalnız gider hesabına (6xx, 7xx) ya da hesabı verilmemiş kaleme bakılır; stok, demirbaş ve 689'un kendisi atlanır. */
export function kkegKalemi(tarih: string, aciklama: string, hesap?: string): KkegEslesmesi | undefined {
  if (hesap && (!/^[67]/.test(hesap) || hesap.startsWith('689'))) return undefined;
  const metin = aciklama.toLocaleLowerCase('tr');
  const k = KKEG_KALEMLERI.gecerli(tarih).deger.find(x => new RegExp(x.desen, 'iu').test(metin));
  return k ? { tur: k.tur, ad: k.ad, dayanak: k.mevzuat === 'KVK-11' ? 'KVK 11/1-d, GVK 41' : k.mevzuat } : undefined;
}

/** Dönemin KKEG dökümü: 689'a yazılan her satır, beyan taslağındaki KKEG toplamının ayrıntısı. */
export function kkegDokumu(depo: TamDepo, bas: string, bit: string): { tarih: string; yevmiyeNo: number; aciklama: string; tutar: Kurus }[] {
  return depo.fisler().filter(f => f.tarih >= bas && f.tarih <= bit).flatMap(f => f.satirlar.filter(s => s.hesap.startsWith('689'))
    .map(s => ({ tarih: f.tarih, yevmiyeNo: f.yevmiyeNo, aciklama: s.aciklama ?? f.aciklama, tutar: s.borc - s.alacak })));
}
