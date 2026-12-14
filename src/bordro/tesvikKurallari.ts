import { SGK_TESVIK_6111, SGK_TESVIK_ENGELLI } from '../cekirdek/kurallar.ts';
import type { Personel } from './bordro.ts';

/**
 * SGK teşvik uygunluğunun saf kuralları (hizmet: bordro.tesvik). Depoya dokunmaz; bordro.ts ve tesvik.ts kullanır.
 * Program SGK'ya sormaz: kişinin işsizlik, İŞKUR ve belge durumunu kullanıcı işaretler; işaret eksikse sonuç "belirsiz" olur ve
 * teşvik bordroya kendiliğinden uygulanmaz.
 */
export type TesvikDurumu = 'uygun' | 'uygun-degil' | 'belirsiz';
export interface TesvikUygunlugu { durum: TesvikDurumu; gerekce: string[]; eksik: string[]; sureAy?: number; bitis?: string }

/** Tam yıl olarak yaş (doğum gününde bir artar). */
export function yas(dogum: string, tarih: string): number {
  const [dy, da, dg] = dogum.split('-').map(Number), [ty, ta, tg] = tarih.split('-').map(Number);
  return ty! - dy! - (ta! < da! || (ta === da && tg! < dg!) ? 1 : 0);
}

/** Tarihe ay ekler, ayın son gününü aşarsa son güne çeker; sonucun bir gün öncesi destek bitişidir. */
export function ayEkle(tarih: string, ay: number): string {
  const [y, a, g] = tarih.split('-').map(Number);
  const hedef = new Date(Date.UTC(y!, a! - 1 + ay, 1));
  const son = new Date(Date.UTC(hedef.getUTCFullYear(), hedef.getUTCMonth() + 1, 0)).getUTCDate();
  hedef.setUTCDate(Math.min(g!, son));
  return hedef.toISOString().slice(0, 10);
}
const gunOnce = (t: string) => new Date(Date.parse(t) - 86_400_000).toISOString().slice(0, 10);

/**
 * 6111 (4447 geç. 10) süresi ve kişi şartları. İlave istihdam şartı ayrıca (ilave parametresi) verilir:
 * true sağlandı, false sağlanmadı, undefined bilinmiyor.
 */
export function uygunluk6111(p: Personel, donemSonu: string, ilave: boolean | undefined): TesvikUygunlugu {
  const gerekce: string[] = [], eksik: string[] = [];
  const kural = SGK_TESVIK_6111.tumu().find(k => k.baslangic <= p.giris && (!k.bitis || p.giris <= k.bitis));
  if (!kural) return { durum: 'uygun-degil', gerekce: [`İşe giriş ${p.giris}: 6111 teşviki bu tarihte işe alınanlara uygulanmıyor`], eksik };
  const k = kural.deger;
  if (p.tesvik6111Kullanildi) return { durum: 'uygun-degil', gerekce: ['Bu kişi için 6111 desteğinden daha önce yararlanılmış (aynı kişi için bir kez)'], eksik };
  if (p.issizAltiAy === false) return { durum: 'uygun-degil', gerekce: ['İşe alınmadan önceki 6 ayda sigortalı olarak bildirilmiş'], eksik };
  if (p.issizAltiAy === undefined) eksik.push('İşe alınmadan önceki 6 ayda sigortalı olarak bildirilmemiş mi? (SGK hizmet dökümünden)');
  if (!p.dogumTarihi) eksik.push('Doğum tarihi');
  if (!p.cinsiyet) eksik.push('Cinsiyet');
  if (p.iskurKayitli === undefined) eksik.push('İŞKUR kayıtlı işsizler arasından mı işe alındı?');
  if (!p.dogumTarihi || !p.cinsiyet) return { durum: 'belirsiz', gerekce, eksik };
  const y = yas(p.dogumTarihi, p.giris);
  if (y < k.altYas) return { durum: 'uygun-degil', gerekce: [`İşe girişte ${y} yaşında; 18 yaşından büyük olmalı`], eksik: [] };
  let ay = 0;
  const grupA = p.cinsiyet === 'K' || y < k.kadinVeGencErkekYasUst;
  if (grupA) {
    ay = p.meslekiBelge === 'yeterlik' ? k.sure.yeterlik : p.meslekiBelge === 'teknik' ? k.sure.teknik : k.sure.belgesiz;
    gerekce.push(`${p.cinsiyet === 'K' ? '18 yaşından büyük kadın' : '18-29 yaş arası erkek'}${p.meslekiBelge ? `, ${p.meslekiBelge === 'yeterlik' ? 'mesleki yeterlik belgeli' : 'mesleki-teknik eğitim / kurs belgeli'}` : ''}: ${ay} ay`);
  } else if (p.meslekiBelge) {
    ay = k.sure.yasliErkekBelgeli;
    gerekce.push(`29 yaşından büyük erkek, mesleki belgeli: ${ay} ay`);
  }
  if (p.iskurKayitli) {
    if (ay) { ay += k.sure.iskurEk; gerekce.push(`İŞKUR kayıtlı işsiz: +${k.sure.iskurEk} ay`); }
    else { ay = k.sure.yalnizIskur; gerekce.push(`İŞKUR kayıtlı işsiz: ${ay} ay`); }
  }
  if (!ay) return { durum: p.iskurKayitli === undefined ? 'belirsiz' : 'uygun-degil', gerekce: ['29 yaşından büyük erkek: yalnız mesleki belge ya da İŞKUR kaydıyla destek var'], eksik };
  if (p.meslekiBelge) gerekce.push('Belgedeki meslekte işe alınmış ve çalışıyor olmalı');
  const bitis = gunOnce(ayEkle(p.giris, ay));
  if (donemSonu.slice(0, 7) > bitis.slice(0, 7)) return { durum: 'uygun-degil', gerekce: [...gerekce, `Destek süresi ${bitis} günü bitti`], eksik: [], sureAy: ay, bitis };
  if (ilave === false) return { durum: 'uygun-degil', gerekce: [...gerekce, 'Sigortalı sayısı işe girişten önceki 6 ayın ortalamasının üstünde değil (ilave istihdam şartı)'], eksik: [], sureAy: ay, bitis };
  if (ilave === undefined) eksik.push('İlave istihdam: işe girişten önceki 6 ayın sigortalı sayısı Denk\'te yok; ortalamanın üstünde olduğunu onaylayın');
  return { durum: eksik.length ? 'belirsiz' : 'uygun', gerekce, eksik, sureAy: ay, bitis };
}

/** 14857 engelli: özel sektör, engelli işaretli sigortalı. Engellilik oranı ve raporu kullanıcı sorumluluğunda. */
export function uygunlukEngelli(p: Personel, donemSonu: string): TesvikUygunlugu {
  const kural = SGK_TESVIK_ENGELLI.tumu().find(k => k.baslangic <= donemSonu && (!k.bitis || donemSonu <= k.bitis));
  if (!kural) return { durum: 'uygun-degil', gerekce: ['Bu dönemde engelli teşviki tablosunda kural yok'], eksik: [] };
  if (!p.engelli) return { durum: 'uygun-degil', gerekce: ['Personel engelli olarak işaretli değil'], eksik: [] };
  return { durum: 'uygun', gerekce: ['Engelli sigortalı: alt sınır üzerinden kalan işveren hissesi Hazineden (engellilik raporu dosyada olmalı)'], eksik: [] };
}
