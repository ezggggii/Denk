import { DefterHatasi } from '../cekirdek/defter.ts';
import type { Kurus } from '../cekirdek/para.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import type { StopajTuru } from './stopaj.ts';

/**
 * Stopaj ve muhtasar listesi (hizmet: vergi.muhtasar; GVK 94, KVK 15, MUHSGK).
 * Stopaj kesen her işlem (kira, serbest meslek alımı, bordro) bir stopaj kaydı yazar; muhtasar ve prim hizmet beyannamesinin
 * vergi bildirimi bu kayıtlardan dönem ve ödeme türü bazında hazırlanır. Ödenecek tutar 360 hesabıyla karşılaştırılır.
 * Beyanname alan kodları araştırma 8'de; burada ödeme türü adıyla gruplanır.
 */
/** Ücret ya da src/vergi/stopaj.ts STOPAJ_TURLERI'ndeki bir tür. */
export type OdemeTuru = 'ucret' | StopajTuru;
export interface StopajKaydi {
  no: number; donem: string; tarih: string; tur: OdemeTuru; aliciAd: string; aliciVkn?: string; brut: Kurus; stopaj: Kurus; damga?: Kurus; yevmiyeNo?: number;
  /** Muhtasar ödeme tür kodu (MUHSGK_22_Kodlar odemeturkodlari, ör. 041 kira, 022 serbest meslek, 094 zirai). Verilmezse türden çıkarılır. */
  muhtasarKodu?: string;
  /** Ödeme belgesi türü (0 yok, 1 serbest meslek makbuzu, 2 müstahsil makbuzu, 3 gider pusulası, 4 fatura, 5 diğer). */
  belgeTuru?: string;
  /** Alıcının adresi (muhtasar ödeme bildiriminde zorunlu); yoksa cari kartından alınır. */
  aliciAdres?: string;
  /** Belgenin seri sıra numarası (muhtasar ödeme bildiriminde). */
  belgeNo?: string;
}

const KART = 'stopaj';
export function stopajKaydet(depo: TamDepo, k: Omit<StopajKaydi, 'no' | 'donem'>): StopajKaydi {
  if (k.brut <= 0n || k.stopaj < 0n || k.stopaj > k.brut) throw new DefterHatasi('STOPAJ', 'Stopaj tutarları hatalı');
  const no = depo.seriSonraki('stopaj');
  const kayit: StopajKaydi = { ...k, no, donem: k.tarih.slice(0, 7) };
  depo.kartYaz(KART, String(no).padStart(9, '0'), kayit);
  return kayit;
}
export const stopajKayitlari = (depo: TamDepo, donem?: string) => depo.kartlar<StopajKaydi>(KART).filter(k => !donem || k.donem === donem);

export function muhtasarListesi(depo: TamDepo, donem: string) {
  const kayitlar = stopajKayitlari(depo, donem);
  const gruplar = new Map<OdemeTuru, { tur: OdemeTuru; adet: number; brut: Kurus; stopaj: Kurus; damga: Kurus }>();
  for (const k of kayitlar) {
    const g = gruplar.get(k.tur) ?? { tur: k.tur, adet: 0, brut: 0n, stopaj: 0n, damga: 0n };
    g.adet++; g.brut += k.brut; g.stopaj += k.stopaj; g.damga += k.damga ?? 0n; gruplar.set(k.tur, g);
  }
  const toplam = [...gruplar.values()].reduce((a, g) => a + g.stopaj + g.damga, 0n);
  return { donem, satirlar: kayitlar, gruplar: [...gruplar.values()], toplam, eksikKimlik: kayitlar.filter(k => !k.aliciVkn).map(k => k.no) };
}
