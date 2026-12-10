import type { Kurus } from '../cekirdek/para.ts';
import { BA_BS_SINIRI } from '../cekirdek/kurallar.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { faturalar, faturaIptali, alisAnahtari } from '../belge/fatura.ts';

/**
 * Ba-Bs formları (hizmet: vergi.babs; VUK GT 396). Bir kişi/kurumdan bir ayda KDV hariç sınır (5.000 TL) ve üstü
 * mal/hizmet alışı Form Ba'ya, satışı Form Bs'ye yazılır; belge sayısı ve KDV hariç toplamla.
 * e-Fatura ve e-Arşiv belgelerinin bildirime dahil olup olmadığı kural tablosundadır (eBelgelerDahil); bilinmiyorsa (null)
 * hepsi dahil edilir ve uyarı verilir. İptal edilen fatura dahil edilmez. Bilanço esasındaki mükellefler verir.
 * VUK GT 565 ile Eylül 2024 ve sonraki dönemler için Ba-Bs kaldırıldı: bu dönemlerde liste boş döner ve uyarı verilir.
 * Geçmiş dönemler (Ağustos 2024 ve öncesi) için düzeltme ve inceleme amacıyla çıkarılabilir.
 */
export interface BabsSatiri { form: 'Ba' | 'Bs'; vergiNo: string; unvan: string; belgeSayisi: number; tutar: Kurus }

export function babs(depo: TamDepo, donem: string, kural = BA_BS_SINIRI.gecerli(`${donem}-01`).deger): { ba: BabsSatiri[]; bs: BabsSatiri[]; sinir: Kurus; kaldirildi: boolean; uyarilar: string[] } {
  const k = kural;
  const uyarilar: string[] = [];
  if (k.kaldirildi) {
    uyarilar.push(`${donem} dönemi için Ba-Bs formu verilmez: Eylül 2024 ve sonraki dönemlerde kaldırıldı (VUK GT 565, RG 25.09.2024). Bilgiler e-Belgelerden alınıyor.`);
    return { ba: [], bs: [], sinir: 0n, kaldirildi: true, uyarilar };
  }
  if (k.eBelgelerDahil === null) uyarilar.push('e-Fatura ve e-Arşiv belgelerinin Ba-Bs\'ye dahil olup olmadığı doğrulanmadı; hepsi dahil edildi');
  const topla = (tur: 'alis' | 'satis') => {
    const m = new Map<string, BabsSatiri>();
    for (const f of faturalar(depo, tur)) {
      if (!f.tarih.startsWith(donem)) continue;
      if (faturaIptali(depo, tur === 'alis' ? alisAnahtari(f) : f.no)) continue;
      if (k.eBelgelerDahil === false && tur === 'satis') continue;
      const anahtar = f.cariVergiNo ?? `?${f.cariKodu}`;
      const x = m.get(anahtar) ?? { form: tur === 'alis' ? 'Ba' as const : 'Bs' as const, vergiNo: f.cariVergiNo ?? '', unvan: f.cariUnvan, belgeSayisi: 0, tutar: 0n };
      x.belgeSayisi++; x.tutar += f.toplam.matrahTL; m.set(anahtar, x);
    }
    const l = [...m.values()].filter(x => x.tutar >= k.sinir).sort((a, b) => Number(b.tutar - a.tutar));
    for (const x of l) if (!x.vergiNo) uyarilar.push(`${x.unvan}: vergi numarası yok, Ba-Bs'ye yazılamaz; cari kartı tamamlanmalı`);
    return l;
  };
  return { ba: topla('alis'), bs: topla('satis'), sinir: k.sinir, kaldirildi: false, uyarilar };
}
