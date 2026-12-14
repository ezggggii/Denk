import { DefterHatasi } from '../cekirdek/defter.ts';
import { oranla, type Kurus } from '../cekirdek/para.ts';
import { STOPAJ_ORANLARI } from '../cekirdek/kurallar.ts';

/**
 * Stopaj (vergi kesintisi) türleri (hizmet: vergi.muhtasar; GVK 94, 2009/14592 sayılı BKK, KVK 15).
 * Her tür: kararın hangi bendine dayandığı, muhtasar ve prim hizmet beyannamesindeki ödeme tür kodu (GİB MUHSGK_22_Kodlar.xml
 * odemeturkodlari, e-Beyanname kılavuzundan 2026-12-14'te okundu) ve ödeme belgesi türü. Oran koda yazılmaz; STOPAJ_ORANLARI
 * tablosundan tarihle okunur. Ücret (tarifeyle) ve müstahsil (ürün türüne göre) kendi modüllerinde hesaplanır.
 *
 * Kimler keser (GVK 94/1): kurumlar, ticaret şirketleri, bilanço ya da işletme esasına göre defter tutan ticaret erbabı, serbest
 * meslek erbabı, bilanço/zirai işletme hesabına göre defter tutan çiftçiler. Basit usuldeki mükellef stopaj sorumlusu değildir.
 * Kurumlara (şirketlere) yapılan kira ve serbest meslek ödemelerinde gelir vergisi stopajı yoktur (KVK 15 bunları saymaz);
 * yıllara yaygın inşaatta kurumlara da kesilir (KVK 15/1-a, kod 038).
 */
export type StopajTuru =
  | 'serbest-meslek' | 'telif' | 'kira-isyeri' | 'vakif-dernek-kira' | 'yillara-yaygin-insaat' | 'dar-mukellef-telif' | 'kar-payi'
  | 'bilet-komisyonu' | 'kapi-kapi-satis' | 'ptt-acente' | 'zirai-urun'
  | 'esnaf-muafiyeti' | 'esnaf-hurda' | 'esnaf-mal' | 'esnaf-hizmet' | 'e-ticaret';

export interface StopajTuruTanimi {
  tur: StopajTuru;
  ad: string;
  /** 2009/14592 sayılı BKK eki Karar md. 1 bent numarası ya da kanun maddesi. */
  dayanak: string;
  /** Gerçek kişiye ödemede muhtasar ödeme tür kodu; kuruma ödemede kesinti varsa kurumKodu. */
  muhtasarKodu: string;
  kurumKodu?: string;
  /** Ödeme belgesi türü (0 yok, 1 serbest meslek makbuzu, 2 müstahsil makbuzu, 3 gider pusulası, 4 fatura, 5 diğer). */
  belge: string;
  /** Alıcı kurum (şirket) ise kesinti yapılır mı. */
  kurumaKesilir: boolean;
  aciklama: string;
}

export const STOPAJ_TURLERI: readonly StopajTuruTanimi[] = [
  { tur: 'serbest-meslek', ad: 'Serbest meslek ödemesi', dayanak: 'BKK 2009/14592 md. 1/2-b', muhtasarKodu: '022', belge: '1', kurumaKesilir: false,
    aciklama: 'Avukat, mali müşavir, doktor gibi serbest meslek erbabına ödenen ücret (noter hariç); serbest meslek makbuzu düzenlenir.' },
  { tur: 'telif', ad: 'Telif kazancı (GVK 18)', dayanak: 'BKK 2009/14592 md. 1/2-a', muhtasarKodu: '021', belge: '1', kurumaKesilir: false,
    aciklama: 'Yazar, çevirmen, besteci, ressam gibi GVK 18 kapsamındaki telif ödemeleri.' },
  { tur: 'kira-isyeri', ad: 'Kira (GVK 70 mal ve hakları)', dayanak: 'BKK 2009/14592 md. 1/5-a', muhtasarKodu: '041', belge: '5', kurumaKesilir: false,
    aciklama: 'Gerçek kişiye ödenen iş yeri, depo, araç gibi kiralar; ödeme tutarı ne olursa olsun bankadan yapılır.' },
  { tur: 'vakif-dernek-kira', ad: 'Vakıf ve derneğe kira', dayanak: 'BKK 2009/14592 md. 1/5-b', muhtasarKodu: '044', belge: '5', kurumaKesilir: true,
    aciklama: 'Vakıf (mazbut vakıflar hariç) ve derneklere ait taşınmazların kirası.' },
  { tur: 'yillara-yaygin-insaat', ad: 'Yıllara yaygın inşaat hakedişi', dayanak: 'BKK 2009/14592 md. 1/3 (CBK 3491)', muhtasarKodu: '035', kurumKodu: '038', belge: '4', kurumaKesilir: true,
    aciklama: 'Birden fazla takvim yılına yayılan inşaat ve onarım işlerinde hakediş ödemeleri; kurumlara da kesilir.' },
  { tur: 'dar-mukellef-telif', ad: 'Dar mükellefe telif ve patent', dayanak: 'BKK 2009/14592 md. 1/4', muhtasarKodu: '141', belge: '5', kurumaKesilir: false,
    aciklama: 'Türkiye\'de yerleşik olmayan kişiye telif ve patent hakkı satışı için ödeme (çifte vergilendirme anlaşması oranı düşürebilir).' },
  { tur: 'kar-payi', ad: 'Kâr payı (temettü)', dayanak: 'BKK 2009/14592 md. 1/6 (CBK 9286)', muhtasarKodu: '061', belge: '5', kurumaKesilir: false,
    aciklama: 'Şirketin gerçek kişi ortaklara dağıttığı kâr payı; kârın sermayeye eklenmesi dağıtım sayılmaz.' },
  { tur: 'bilet-komisyonu', ad: 'Piyango bileti satış komisyonu', dayanak: 'BKK 2009/14592 md. 1/10-a', muhtasarKodu: '142', belge: '5', kurumaKesilir: false,
    aciklama: 'Baş bayiler hariç, Milli Piyango ve benzeri bilet satanlara komisyon ve prim.' },
  { tur: 'kapi-kapi-satis', ad: 'Kapı kapı satış komisyonu', dayanak: 'BKK 2009/14592 md. 1/10-b', muhtasarKodu: '143', belge: '5', kurumaKesilir: false,
    aciklama: 'İş akdi olmadan firma adına kapı kapı satış yapanlara komisyon ve prim.' },
  { tur: 'ptt-acente', ad: 'PTT acentesi komisyonu', dayanak: 'BKK 2009/14592 md. 1/12', muhtasarKodu: '144', belge: '5', kurumaKesilir: false,
    aciklama: 'PTT acenteliği yapanlara bu faaliyet için ödenen komisyon.' },
  { tur: 'zirai-urun', ad: 'Zirai ürün alımı', dayanak: 'BKK 2009/14592 md. 1/11', muhtasarKodu: '094', belge: '2', kurumaKesilir: false,
    aciklama: 'Çiftçiden ürün alımı; oran ürün türüne ve borsa tesciline göre değişir, müstahsil makbuzu ekranı kullanılır.' },
  { tur: 'esnaf-muafiyeti', ad: 'Esnaf muaflığı: ev imalatı emtia', dayanak: 'BKK 2009/14592 md. 1/13-a', muhtasarKodu: '156', belge: '3', kurumaKesilir: false,
    aciklama: 'Esnaf muaflığındaki kişinin evinde ürettiği emtia (GVK 9/6) ya da bunun imalinde ödenen hizmet bedeli; gider pusulası düzenlenir.' },
  { tur: 'esnaf-hurda', ad: 'Esnaf muaflığı: hurda alımı', dayanak: 'BKK 2009/14592 md. 1/13-b', muhtasarKodu: '146', belge: '3', kurumaKesilir: false,
    aciklama: 'Esnaf muaflığındaki kişiden hurda mal alımı.' },
  { tur: 'esnaf-mal', ad: 'Esnaf muaflığı: diğer mal alımı', dayanak: 'BKK 2009/14592 md. 1/13-c', muhtasarKodu: '157', belge: '3', kurumaKesilir: false,
    aciklama: 'Esnaf muaflığındaki kişiden diğer mal alımları.' },
  { tur: 'esnaf-hizmet', ad: 'Esnaf muaflığı: hizmet alımı', dayanak: 'BKK 2009/14592 md. 1/13-d', muhtasarKodu: '158', belge: '3', kurumaKesilir: false,
    aciklama: 'Esnaf muaflığındaki kişiden hizmet alımı; mal ve hizmet bedeli ayrılamıyorsa da bu oran uygulanır.' },
  { tur: 'e-ticaret', ad: 'e-Ticaret pazar yeri ödemesi', dayanak: 'GVK 94/19, KVK 15/1-h (CBK 9284)', muhtasarKodu: '153', kurumKodu: '154', belge: '5', kurumaKesilir: true,
    aciklama: 'Pazar yerinin satıcıya ödediği satış bedelinden kesilir; matrah KDV hariç satış bedeli, komisyon ve kargo düşülmez. Satıcı için peşin ödenen vergidir (193).' },
];

const DIZIN = new Map(STOPAJ_TURLERI.map(t => [t.tur, t]));
export function stopajTuru(tur: string): StopajTuruTanimi {
  const t = DIZIN.get(tur as StopajTuru);
  if (!t) throw new DefterHatasi('STOPAJ', `Bilinmeyen stopaj türü: ${tur}`);
  return t;
}

/** Bir türün o tarihteki oranı (yüzde). */
export function stopajOrani(tur: StopajTuru, tarih: string): number {
  stopajTuru(tur);
  const o = STOPAJ_ORANLARI.gecerli(tarih).deger.get(tur);
  if (o === undefined) throw new DefterHatasi('KURAL', `Stopaj oranları: ${tur} için ${tarih} tarihli oran yok`);
  return o;
}

export interface StopajSonucu { tur: StopajTuru; oran: number; brut: Kurus; stopaj: Kurus; net: Kurus; muhtasarKodu: string; belge: string; uyarilar: string[] }

/**
 * Stopaj hesabı. `yon` brütten nete (sözleşmede brüt yazılıysa) ya da netten brüte (eline geçecek tutar konuşulduysa: GVK 96/2,
 * vergiyi ödeyen üstlenirse matrah net + vergi). `aliciKurum`: alıcı şirket ya da kurum mu; kesinti yoksa stopaj 0 döner.
 */
export function stopajHesapla(tur: StopajTuru, tutar: Kurus, tarih: string, s: { yon?: 'brutten-nete' | 'netten-brute'; aliciKurum?: boolean } = {}): StopajSonucu {
  if (tutar <= 0n) throw new DefterHatasi('TUTAR', 'Tutar pozitif olmalı');
  const t = stopajTuru(tur);
  const uyarilar: string[] = [];
  if (s.aliciKurum && !t.kurumaKesilir) {
    uyarilar.push(`${t.ad}: alıcı şirket olduğu için gelir vergisi stopajı yok; fatura alınır.`);
    return { tur, oran: 0, brut: tutar, stopaj: 0n, net: tutar, muhtasarKodu: t.muhtasarKodu, belge: '4', uyarilar };
  }
  if (tur === 'zirai-urun') uyarilar.push('Zirai ürün oranı ürün türüne ve borsa tesciline göre değişir; müstahsil makbuzu ekranını kullanın.');
  if (tur === 'dar-mukellef-telif') uyarilar.push('Çifte vergilendirmeyi önleme anlaşması daha düşük oran öngörebilir; mukimlik belgesi varsa mali müşavire danışın.');
  const oran = BigInt(stopajOrani(tur, tarih));
  const kod = s.aliciKurum && t.kurumKodu ? t.kurumKodu : t.muhtasarKodu;
  if (s.yon === 'netten-brute') {
    const brut = oranla(tutar, 100n, 100n - oran);
    return { tur, oran: Number(oran), brut, stopaj: brut - tutar, net: tutar, muhtasarKodu: kod, belge: t.belge, uyarilar };
  }
  const stopaj = oranla(tutar, oran, 100n);
  return { tur, oran: Number(oran), brut: tutar, stopaj, net: tutar - stopaj, muhtasarKodu: kod, belge: t.belge, uyarilar };
}

/**
 * Pazar yerinin satıcıya yaptığı ödemeden kesilen e-ticaret stopajı (GVK GT 330 md. 4): matrah KDV (ve konaklama vergisi)
 * hariç satış bedeli; komisyon, kargo ve benzeri kesintiler matrahı azaltmaz. Satıcı bu tutarı 193 hesabına alır.
 */
export function eTicaretStopaji(kdvDahil: Kurus, kdvOrani: bigint, tarih: string): { matrah: Kurus; stopaj: Kurus; oran: number } {
  const matrah = oranla(kdvDahil, 100n, 100n + kdvOrani);
  const oran = stopajOrani('e-ticaret', tarih);
  return { matrah, stopaj: oranla(matrah, BigInt(oran), 100n), oran };
}
