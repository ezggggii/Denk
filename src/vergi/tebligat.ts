import { DefterHatasi, type Kullanici } from '../cekirdek/defter.ts';
import { TEBLIGAT_SURELERI } from '../cekirdek/kurallar.ts';
import { tlYaz, type Kurus } from '../cekirdek/para.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { bildir } from '../genel/bildirim.ts';
import { gunAyYil } from '../genel/tarih.ts';
import { ilkIsGunu } from './takvim.ts';

/**
 * Tebligat ve itiraz süresi takvimi (hizmet: vergi.tebligat; VUK 107/A, İYUK 7, VUK 376, VUK ek md. 1, 6183 md. 58, 5510 md. 102).
 *
 * e-Tebligat kutuya düştüğü günü izleyen 5. günün sonunda tebliğ edilmiş sayılır; açılmasa da süre işler. Program kaydedilen
 * her tebligat için tebliğ gününü ve şu son günleri çıkarır:
 * - vergi/ceza ihbarnamesi: dava 30 gün, uzlaşma başvurusu 30 gün, ceza indirimi (VUK 376) başvurusu 30 gün;
 * - ödeme emri (6183 md. 58): ödeme ya da dava 15 gün;
 * - SGK idari para cezası (5510 md. 102): itiraz 15 gün, 15 gün içinde ödenirse dörtte bir indirim;
 * - inceleme/bilgi isteme yazısı: yazıda yazan süre (girilirse).
 * Son gün tatile denk gelirse izleyen ilk iş günü (VUK 18). Süre kaçarsa itiraz ve indirim hakkı kaybolur; bu yüzden program
 * bunları bildirim kutusuna kritik olarak yazar ve mali müşavir panelinde de görünür.
 */
export type TebligatTuru = 'ihbarname' | 'odeme-emri' | 'sgk-ceza' | 'yazi';
export interface Tebligat {
  no: string;
  tur: TebligatTuru;
  /** e-Tebligat kutusuna düştüğü gün (elden/postada tebliğde tebliğ günü; o zaman elden: true) */
  kutuTarihi: string;
  elden?: boolean;
  kurum: string;
  konu: string;
  tutar?: Kurus;
  /** Yazıda verilen süre (gün), tur 'yazi' için */
  yaziSuresi?: number;
  durum: 'acik' | 'kapandi';
  sonuc?: string;
  kaydeden: string;
}
export interface TebligatSuresi { ad: string; sonGun: string; aciklama: string }

const KART = 'tebligat';
const gunEkle = (t: string, n: number) => new Date(Date.parse(`${t}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Tebliğ edilmiş sayılan gün: e-Tebligatta kutu + 5 gün, elden tebliğde aynı gün. */
export function tebligGunu(t: Pick<Tebligat, 'kutuTarihi' | 'elden'>): string {
  if (t.elden) return t.kutuTarihi;
  return gunEkle(t.kutuTarihi, TEBLIGAT_SURELERI.gecerli(t.kutuTarihi).deger.eTebligatGun);
}

export function tebligatSureleri(t: Tebligat): TebligatSuresi[] {
  const teblig = tebligGunu(t);
  const s = TEBLIGAT_SURELERI.gecerli(teblig).deger;
  const son = (n: number) => ilkIsGunu(gunEkle(teblig, n));
  switch (t.tur) {
    case 'ihbarname': return [
      { ad: 'Ceza indirimi başvurusu (VUK 376)', sonGun: son(s.indirimGun), aciklama: 'Başvurup indirimli tutarı süresinde öderseniz vergi ziyaı cezasında ilk kez %50, usulsüzlükte 1/3 indirim olur; dava hakkı kalkar.' },
      { ad: 'Uzlaşma başvurusu', sonGun: son(s.uzlasmaGun), aciklama: 'Tarhiyat sonrası uzlaşma; başvuru dava süresini durdurur.' },
      { ad: 'Vergi mahkemesinde dava', sonGun: son(s.davaGun), aciklama: 'İYUK 7: tebliğden itibaren 30 gün.' },
    ];
    case 'odeme-emri': return [
      { ad: 'Ödeme ya da dava (6183 md. 58)', sonGun: son(s.odemeEmriGun), aciklama: 'Süresinde ödenmezse haciz yoluna gidilir.' },
    ];
    case 'sgk-ceza': return [
      { ad: 'İtiraz ya da indirimli ödeme (5510 md. 102)', sonGun: son(s.sgkGun), aciklama: '15 gün içinde ödenirse cezanın dörtte biri indirilir; itiraz da bu sürede yapılır.' },
    ];
    case 'yazi': return t.yaziSuresi ? [{ ad: 'Yazıya cevap', sonGun: son(t.yaziSuresi), aciklama: 'Yazıda verilen süre.' }] : [];
  }
}

export const tebligatlar = (depo: TamDepo, acik = false) =>
  depo.kartlar<Tebligat>(KART).filter(t => !acik || t.durum === 'acik').sort((a, b) => a.kutuTarihi.localeCompare(b.kutuTarihi) || a.no.localeCompare(b.no));

export function tebligatKaydet(depo: TamDepo, g: Omit<Tebligat, 'no' | 'durum' | 'kaydeden'> & { no?: string }, kim: Kullanici): Tebligat {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(g.kutuTarihi)) throw new DefterHatasi('TARIH', 'Tebligat tarihi YYYY-AA-GG olmalı');
  if (!g.kurum.trim() || !g.konu.trim()) throw new DefterHatasi('EKSIK', 'Kurum ve konu yazılmalı');
  if (g.tur === 'yazi' && g.yaziSuresi !== undefined && (!Number.isInteger(g.yaziSuresi) || g.yaziSuresi <= 0)) throw new DefterHatasi('SURE', 'Yazı süresi pozitif tam gün olmalı');
  const no = g.no ?? `TB-${String(depo.kartlar(KART).length + 1).padStart(4, '0')}`;
  if (depo.kart(KART, no)) throw new DefterHatasi('VAR', `${no} zaten kayıtlı`);
  const t: Tebligat = { ...g, no, durum: 'acik', kaydeden: kim.ad };
  depo.kartYaz(KART, no, t);
  return t;
}

export function tebligatKapat(depo: TamDepo, no: string, sonuc: string): Tebligat {
  const t = depo.kart<Tebligat>(KART, no);
  if (!t) throw new DefterHatasi('YOK', `${no} bulunamadı`);
  const y: Tebligat = { ...t, durum: 'kapandi', sonuc };
  depo.kartYaz(KART, no, y);
  return y;
}

/** Açık tebligatların son günlerini bildirim kutusuna yazar: 7 gün kala uyarı, 2 gün kala ve geçince kritik. */
export function tebligatUyarilari(depo: TamDepo, bugun: string): number {
  let n = 0;
  for (const t of tebligatlar(depo, true)) for (const s of tebligatSureleri(t)) {
    const kalan = Math.round((Date.parse(s.sonGun) - Date.parse(bugun)) / 86_400_000);
    if (kalan > 7) continue;
    const durum = kalan < 0 ? 'gecti' : kalan <= 2 ? 'son' : 'yaklasti';
    const tutar = t.tutar ? ` (${tlYaz(t.tutar)} TL)` : '';
    if (bildir(depo, {
      anahtar: `tebligat:${t.no}:${s.ad}:${durum}`, tur: 'tebligat', onem: kalan > 2 ? 'uyari' : 'kritik', tarih: bugun, hizmet: 'vergi.tebligat', sonTarih: s.sonGun,
      baslik: `${t.kurum}: ${s.ad}`,
      metin: `${t.konu}${tutar}. Tebliğ ${gunAyYil(tebligGunu(t))}, son gün ${gunAyYil(s.sonGun)}${kalan < 0 ? ', süre geçti' : kalan === 0 ? ', bugün' : `, ${kalan} gün kaldı`}. ${s.aciklama}`,
    })) n++;
  }
  return n;
}
