import { KuralTablosu, VERGI_TAKVIMI_KURALLARI, type TakvimKurali } from '../cekirdek/kurallar.ts';
import type { Firma } from '../kartlar/firma.ts';

/**
 * Vergi takvimi (hizmet: vergi.takvim). Firmanın türüne göre beyan ve ödeme günlerini üretir. Son gün hafta sonu ya da
 * resmî tatile denk gelirse izleyen ilk iş gününe kayar (VUK 18). Resmî tatiller ve dini bayramlar yıllık tablodan
 * (dini bayram tarihleri Diyanet takviminden doğrulanacak). Süre uzatma sirkülerleri (VUK sirkülerleri) ayrıca işlenir.
 */
export const RESMI_TATILLER = new KuralTablosu<readonly string[]>('Resmî tatiller', [
  { baslangic: '2026-01-01', bitis: '2026-12-31', deger: [
    '2026-01-01', '2026-03-20', '2026-03-21', '2026-03-22', '2026-04-23', '2026-05-01', '2026-05-19',
    '2026-05-27', '2026-05-28', '2026-05-29', '2026-05-30', '2026-07-15', '2026-08-30', '2026-10-29',
  ], kaynak: '2429 sayılı Kanun; dini bayramlar Diyanet 2026 takvimi (arife yarım günler hariç, doğrulanacak)', mevzuat: 'VERGI-TAKVIMI', dogrulandi: false,
    resmiMetin: { kaynak: 'mevzuat.gov.tr güncel metin 2429 s.K. md. 2: 1 Ocak, 23 Nisan, 1 Mayıs, 19 Mayıs, 15 Temmuz, 30 Ağustos, 29 Ekim (28 Ekim 13.00\'ten) ve dini bayramlar (Ramazan arife 13.00\'ten 3,5 gün, Kurban 4,5 gün) tuttu. 2026 dini bayramları Diyanet vakithesaplama.diyanet.gov.tr/dinigunler.php?yil=2026 ile tuttu: Ramazan arife 19 Mart, bayram 20-22 Mart; Kurban arife 26 Mayıs, bayram 27-30 Mayıs', okundu: '2026-12-10' } },
  { baslangic: '2027-01-01', bitis: '2027-12-31', deger: [
    '2027-01-01', '2027-03-09', '2027-03-10', '2027-03-11', '2027-04-23', '2027-05-01', '2027-05-16', '2027-05-17', '2027-05-18', '2027-05-19',
    '2027-07-15', '2027-08-30', '2027-10-29',
  ], kaynak: '2429 sayılı Kanun; Diyanet 2027 takvimi (Evrensel 24.08.2026: Ramazan 9-11 Mart; Milli Gazete 22.08.2026: Kurban 16-19 Mayıs, 19 Mayıs ile çakışıyor). 2026-12-09 düzeltme: 20 Mayıs 2027 yanlışlıkla tatil sayılmıştı', mevzuat: 'VERGI-TAKVIMI', dogrulandi: false,
    resmiMetin: { kaynak: 'mevzuat.gov.tr güncel metin 2429 s.K. md. 2: 1 Ocak, 23 Nisan, 1 Mayıs, 19 Mayıs, 15 Temmuz, 30 Ağustos, 29 Ekim (28 Ekim 13.00\'ten) ve dini bayramlar (Ramazan arife 13.00\'ten 3,5 gün, Kurban 4,5 gün) tuttu. Diyanet 2027 dini günler listesini henüz yayımlamadı (dinigunler.php 2026\'ya kadar); 2027 bayramları ikincil kaynaktan', okundu: '2026-12-10' } },
]);

/** Süre uzatmaları: ad + dönem → yeni son gün (GİB sirküleri). */
export interface SureUzatma { ad: string; donem: string; yeniSonGun: string; sirkuler: string }

const tarih = (y: number, a: number, g: number) => new Date(Date.UTC(y, a - 1, g)).toISOString().slice(0, 10);
const ayinSonGunu = (y: number, a: number) => new Date(Date.UTC(y, a, 0)).getUTCDate();

/** 2429 sayılı Kanun md. 2'deki her yıl aynı günlü tatiller (ay-gün). Tablosu olmayan yılda en azından bunlar sayılır. */
export const SABIT_TATILLER = ['01-01', '04-23', '05-01', '05-19', '07-15', '08-30', '10-29'] as const;

/** Tatil tablosu var mı? Yoksa dini bayramlar bilinmiyor demektir; takvim uyarı göstermeli. */
export function tatilTablosuVar(t: string): boolean {
  try { RESMI_TATILLER.gecerli(t); return true; } catch { return false; }
}

export function isGunu(t: string): boolean {
  const g = new Date(`${t}T00:00:00Z`).getUTCDay();
  if (g === 0 || g === 6) return false;
  if (tatilTablosuVar(t)) return !RESMI_TATILLER.gecerli(t).deger.includes(t);
  // Tablo yoksa sessizce "her gün iş günü" sayılmaz: sabit tatiller yine düşülür, dini bayramlar için takvim uyarır.
  return !(SABIT_TATILLER as readonly string[]).includes(t.slice(5));
}
export function ilkIsGunu(t: string): string {
  let x = t;
  for (let i = 0; i < 15 && !isGunu(x); i++) x = new Date(Date.parse(x) + 86_400_000).toISOString().slice(0, 10);
  return x;
}

export interface TakvimSatiri { ad: string; donem: string; sonGun: string; asilSonGun: string; mevzuat: string; uzatildi?: string }

// Kollektif şirket kurumlar vergisi mükellefi değil; kazanç ortaklar adına gelir vergisine tabi (GVK 37, KVK 2)
const GERCEK_KISI = ['sahis', 'serbest-meslek', 'adi-ortaklik', 'kollektif'];

/**
 * e-Defter ve berat dosyalarının yükleme son günü (e-Defter Genel Tebliği Sıra No: 1, 4.3.4; Sıra No: 5 ile değişik,
 * 01.01.2025'ten itibaren). Kaynak: edefter.gov.tr duyuruları 20.01.2026 ve 11.05.2026 (VUK Sirküleri 198), alomaliye
 * Tebliğ 5 metni, muhasebenews 2026 tablosu; dördü birbiriyle tutarlı.
 * - Gün: gelir vergisi mükellefinde 10, diğerlerinde (kurumlar) 14.
 * - Aylık tercih: ilgili ayı izleyen dördüncü ay (Ocak → Mayıs).
 * - Geçici vergi dönemi tercihi: dönemin son ayını izleyen üçüncü ay (Ocak-Mart → Haziran).
 * - Hesap döneminin son ayı (Aralık; geçici tercihinde Ekim-Aralık): yıllık beyannamenin verildiği ayı izleyen ay
 *   (gelir vergisi Mart → Nisan 10, kurumlar Nisan → Mayıs 14).
 * Hafta sonu ve resmî tatilde izleyen iş günü; sirkülerle uzatmalar ayrıca verilir. Özel hesap dönemi desteklenmez.
 */
export function eDefterBeratSonGunu(f: Pick<Firma, 'hukukiYapi' | 'eDefterYukleme'>, donem: string, uzatmalar: SureUzatma[] = []): { sonGun: string; asilSonGun: string; uzatildi?: string } {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(donem)) throw new Error(`Dönem YYYY-AA olmalı: ${donem}`);
  const yil = Number(donem.slice(0, 4)), ay = Number(donem.slice(5));
  const gercek = GERCEK_KISI.includes(f.hukukiYapi);
  const gun = gercek ? 10 : 14;
  const gecici = f.eDefterYukleme === 'gecici-vergi';
  const sonAy = gecici ? Math.ceil(ay / 3) * 3 : ay;
  let y = yil, a: number;
  if (sonAy === 12) { y = yil + 1; a = (gercek ? 3 : 4) + 1; }
  else a = sonAy + (gecici ? 3 : 4);
  while (a > 12) { a -= 12; y++; }
  const asil = tarih(y, a, gun);
  const u = uzatmalar.find(x => x.ad === 'e-Defter berat yükleme' && x.donem === donem);
  return { sonGun: ilkIsGunu(u?.yeniSonGun ?? asil), asilSonGun: asil, ...(u ? { uzatildi: u.sirkuler } : {}) };
}

function firmaKimler(f: Pick<Firma, 'defterTuru' | 'hukukiYapi' | 'eDefter'>, isveren: boolean): Set<TakvimKurali['kimler'][number]> {
  const s = new Set<TakvimKurali['kimler'][number]>(['hepsi']);
  const kurum = !GERCEK_KISI.includes(f.hukukiYapi);
  s.add(kurum ? 'kurum' : 'gercek-kisi');
  if (f.defterTuru === 'bilanco') s.add('bilanco'); else s.add(f.defterTuru === 'serbest-meslek' ? 'serbest-meslek' : 'isletme');
  if (f.eDefter) s.add('e-defter');
  if (isveren) s.add('isveren');
  return s;
}

/** Bir yılın dönemleri için takvim; yıllık beyanlar o yılın hesap dönemi içindir (beyanı izleyen yılda). */
export function vergiTakvimi(f: Pick<Firma, 'defterTuru' | 'hukukiYapi' | 'eDefter' | 'eDefterYukleme'>, yil: number, isveren = false, uzatmalar: SureUzatma[] = []): TakvimSatiri[] {
  const kimler = firmaKimler(f, isveren);
  const kurallar = VERGI_TAKVIMI_KURALLARI.gecerli(`${yil}-01-01`).deger;
  const out: TakvimSatiri[] = [];
  for (const k of kurallar) {
    const uygun = k.kimler.some(x => kimler.has(x));
    if (!uygun) continue;
    const donemler: { donem: string; y: number; a: number }[] = k.donem === 'aylik' ? Array.from({ length: 12 }, (_, i) => ({ donem: `${yil}-${String(i + 1).padStart(2, '0')}`, y: yil, a: i + 1 }))
      : k.donem === 'ceyrek' ? [3, 6, 9].map((a, i) => ({ donem: `${yil}-Ç${i + 1}`, y: yil, a })) // 4. dönem geçici vergi kaldırıldı
      : [{ donem: `${yil}`, y: yil, a: 12 }];
    for (const d of donemler) {
      let a = d.a + k.ayOfset, y = d.y;
      while (a > 12) { a -= 12; y++; }
      const gun = k.gun === 0 ? ayinSonGunu(y, a) : Math.min(k.gun, ayinSonGunu(y, a));
      const asil = tarih(y, a, gun);
      const u = uzatmalar.find(x => x.ad === k.ad && x.donem === d.donem);
      const son = ilkIsGunu(u?.yeniSonGun ?? asil);
      out.push({ ad: k.ad, donem: d.donem, sonGun: son, asilSonGun: asil, mevzuat: k.mevzuat, ...(u ? { uzatildi: u.sirkuler } : {}) });
    }
  }
  if (f.eDefter) for (let ay = 1; ay <= 12; ay++) {
    const donem = `${yil}-${String(ay).padStart(2, '0')}`;
    const b = eDefterBeratSonGunu(f, donem, uzatmalar);
    out.push({ ad: 'e-Defter berat yükleme', donem, sonGun: b.sonGun, asilSonGun: b.asilSonGun, mevzuat: 'E-DEFTER', ...(b.uzatildi ? { uzatildi: b.uzatildi } : {}) });
  }
  return out.sort((a, b) => a.sonGun.localeCompare(b.sonGun) || a.ad.localeCompare(b.ad));
}

/** Bugünden itibaren gün sayısı içindeki yükümlülükler. */
export function yaklasanlar(t: TakvimSatiri[], bugun: string, gun = 10) {
  const sinir = new Date(Date.parse(bugun) + gun * 86_400_000).toISOString().slice(0, 10);
  return t.filter(x => x.sonGun >= bugun && x.sonGun <= sinir);
}
