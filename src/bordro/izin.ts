import { DefterHatasi, type Kullanici } from '../cekirdek/defter.ts';
import { YILLIK_IZIN } from '../cekirdek/kurallar.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { RESMI_TATILLER } from '../vergi/takvim.ts';
import type { Personel } from './bordro.ts';

/**
 * İzin takibi ve bordroya işlenmesi (hizmet: bordro.izin-avans; 4857 s.K. md. 53-59, ek md. 2; 5510 md. 86; MUHSGK eksik gün listesi).
 *
 *  - Yıllık ücretli izin: hak kıdeme ve yaşa göre (YILLIK_IZIN tablosu), her tamamlanan hizmet yılında doğar. Kullanılan gün iş
 *    günüyle sayılır: hafta tatili (pazar) ile ulusal bayram ve genel tatiller izinden sayılmaz (md. 56). Cumartesi hafta tatili
 *    değildir, izinden düşer (Yargıtay görüşü; işyeri sözleşmesi aksini söyleyebilir, SMMM listesinde). Ücretli izin bordroda
 *    gün düşürmez; kalan izin çıkışta ücret olarak ödenir (md. 59).
 *  - Mazeret izinleri (evlilik, ölüm, babalık vb., ek md. 2) ücretlidir, gün düşürmez.
 *  - Ücretsiz izin, istirahat (rapor), ücretsiz doğum ve yol izni, devamsızlık: o aya düşen takvim günleri SGK prim gününden
 *    düşer ve muhtasar ve prim hizmet beyannamesinde eksik gün nedeniyle bildirilir (kodlar GİB MUHSGK_22_Kodlar eksikGunNedeni:
 *    1 istirahat, 15 devamsızlık, 19 ücretsiz doğum izni, 20 ücretsiz yol izni, 21 diğer ücretsiz izin, 12 birden fazla).
 *    Rapor günlerinin ilk iki günü için işverenin ücret ödeyip ödemediği sözleşmeye bağlı; program rapor günlerini eksik gün sayar.
 */
export type IzinTuru = 'yillik' | 'mazeret' | 'ucretsiz' | 'rapor' | 'dogum-ucretsiz' | 'yol-ucretsiz' | 'devamsizlik';

/** Gün düşüren türlerin SGK eksik gün nedeni kodu. */
export const EKSIK_GUN_KODU: Readonly<Partial<Record<IzinTuru, string>>> = {
  rapor: '1', devamsizlik: '15', 'dogum-ucretsiz': '19', 'yol-ucretsiz': '20', ucretsiz: '21',
};
const BIRDEN_FAZLA = '12';

export interface Izin {
  no: number; personel: string; tur: IzinTuru; baslangic: string; bitis: string;
  /** Takvim günü (başlangıç ve bitiş dahil). */
  takvimGunu: number;
  /** Yıllık izinde düşülen iş günü (pazar ve resmî tatiller hariç). */
  isGunu: number;
  aciklama?: string; kaydeden: string;
}

const KART = 'izin';
const gun = (t: string) => Date.parse(`${t}T00:00:00Z`);
const tarihEkle = (t: string, n: number) => new Date(gun(t) + n * 86_400_000).toISOString().slice(0, 10);
const TARIH = /^\d{4}-\d{2}-\d{2}$/;

export const izinler = (depo: TamDepo, personel?: string) =>
  depo.kartlar<Izin>(KART).filter(i => !personel || i.personel === personel).sort((a, b) => a.baslangic.localeCompare(b.baslangic));

/** İki tarih arası (dahil) iş günü: pazar ve resmî tatiller hariç. Tatil tablosu olmayan yıl için uyarı verir. */
export function izinIsGunu(bas: string, bit: string, uyarilar?: string[]): number {
  let n = 0;
  const eksikYil = new Set<string>();
  for (let t = bas; t <= bit; t = tarihEkle(t, 1)) {
    if (new Date(`${t}T00:00:00Z`).getUTCDay() === 0) continue;
    let tatiller: readonly string[] = [];
    try { tatiller = RESMI_TATILLER.gecerli(t).deger; } catch { eksikYil.add(t.slice(0, 4)); }
    if (!tatiller.includes(t)) n++;
  }
  if (eksikYil.size) uyarilar?.push(`${[...eksikYil].join(', ')} yılı resmî tatil tablosu yok; o yıldaki bayramlar izin gününden düşülmedi.`);
  return n;
}

function yas(dogum: string, t: string): number {
  const [y, a, g] = dogum.split('-').map(Number), [ty, ta, tg] = t.split('-').map(Number);
  return ty! - y! - (ta! < a! || (ta === a && tg! < g!) ? 1 : 0);
}

export interface IzinHakki {
  /** Her tamamlanan hizmet yılında doğan hak. */
  yillar: { yil: number; dogdugu: string; gun: number }[];
  kazanilan: number; kullanilan: number; kalan: number;
  /** Bir sonraki hakkın doğacağı gün. */
  sonrakiHak?: string;
  uyarilar: string[];
}

/** Personelin `tarih` itibarıyla yıllık izin hakkı, kullandığı ve kalan gün. Hizmet aralarını (md. 54/2) kullanıcı ayrıca bildirir. */
export function yillikIzinHakki(depo: TamDepo, p: Personel, tarih: string): IzinHakki {
  const uyarilar: string[] = [];
  const son = p.cikis && p.cikis < tarih ? p.cikis : tarih;
  const yillar: IzinHakki['yillar'] = [];
  if (!p.dogumTarihi) uyarilar.push(`${p.ad}: doğum tarihi yok; 18 yaş altı ve 50 yaş üstündeki 20 günlük alt sınır denetlenemedi.`);
  let n = 1;
  for (;; n++) {
    const [y, a, g] = p.giris.split('-').map(Number);
    const d = new Date(Date.UTC(y! + n, a! - 1, g!)).toISOString().slice(0, 10);
    if (d > son) return sonuc(d);
    const k = YILLIK_IZIN.gecerli(d).deger;
    let hak = n <= 5 ? k.kidemBesYilaKadar : n < 15 ? k.kidemOnbesYilaKadar : k.kidemOnbesVeUstu;
    if (p.dogumTarihi) { const x = yas(p.dogumTarihi, d); if (x <= k.gencYas || x >= k.yasliYas) hak = Math.max(hak, k.gencYasliAsgari); }
    if (p.yeralti) hak += k.yeraltiEk;
    yillar.push({ yil: n, dogdugu: d, gun: hak });
  }
  function sonuc(sonraki: string): IzinHakki {
    const kazanilan = yillar.reduce((t, x) => t + x.gun, 0);
    const kullanilan = izinler(depo, p.kod).filter(i => i.tur === 'yillik' && i.baslangic <= son).reduce((t, i) => t + i.isGunu, 0);
    if (kullanilan > kazanilan) uyarilar.push(`${p.ad}: kullanılan yıllık izin (${kullanilan} gün) kazanılandan (${kazanilan} gün) fazla; fazlası avans izin sayılır.`);
    return { yillar, kazanilan, kullanilan, kalan: kazanilan - kullanilan, ...(p.cikis && p.cikis <= tarih ? {} : { sonrakiHak: sonraki }), uyarilar };
  }
}

/** İzin kaydı. Aynı personelin çakışan izni olamaz; çalışmadığı tarihe izin girilemez. */
export function izinKaydet(depo: TamDepo, g: { personel: string; tur: IzinTuru; baslangic: string; bitis: string; aciklama?: string }, kim: Kullanici): { izin: Izin; uyarilar: string[] } {
  if (kim.rol !== 'sahip' && kim.rol !== 'mali-musavir') throw new DefterHatasi('YETKI', 'İzni işletme sahibi veya mali müşavir kaydeder');
  if (!TARIH.test(g.baslangic) || !TARIH.test(g.bitis) || g.bitis < g.baslangic) throw new DefterHatasi('TARIH', 'İzin başlangıç ve bitişi geçerli tarih olmalı, bitiş başlangıçtan önce olamaz');
  if (!['yillik', 'mazeret', 'ucretsiz', 'rapor', 'dogum-ucretsiz', 'yol-ucretsiz', 'devamsizlik'].includes(g.tur)) throw new DefterHatasi('ALAN', `Bilinmeyen izin türü: ${g.tur}`);
  const p = depo.kart<Personel>('personel', g.personel);
  if (!p) throw new DefterHatasi('PERSONEL', `Personel yok: ${g.personel}`);
  if (g.baslangic < p.giris || (p.cikis && g.bitis > p.cikis)) throw new DefterHatasi('TARIH', `${p.ad}: izin çalıştığı dönemin dışında`);
  const cakisan = izinler(depo, p.kod).find(i => i.baslangic <= g.bitis && g.baslangic <= i.bitis);
  if (cakisan) throw new DefterHatasi('CAKISMA', `${p.ad}: ${cakisan.baslangic} - ${cakisan.bitis} izniyle çakışıyor`);
  const uyarilar: string[] = [];
  const takvimGunu = Math.round((gun(g.bitis) - gun(g.baslangic)) / 86_400_000) + 1;
  const isGunu = izinIsGunu(g.baslangic, g.bitis, uyarilar);
  if (g.tur === 'yillik') {
    const h = yillikIzinHakki(depo, p, g.baslangic);
    if (!h.yillar.length) uyarilar.push(`${p.ad}: henüz bir yılını doldurmadı; yıllık izin hakkı ${h.sonrakiHak} günü doğar, bu izin avans izin sayılır.`);
    else if (isGunu > h.kalan) uyarilar.push(`${p.ad}: ${isGunu} iş günü izin, kalan haktan (${h.kalan} gün) fazla.`);
  }
  const izin: Izin = { no: depo.seriSonraki('izin'), personel: p.kod, tur: g.tur, baslangic: g.baslangic, bitis: g.bitis, takvimGunu, isGunu, ...(g.aciklama ? { aciklama: g.aciklama } : {}), kaydeden: kim.ad };
  depo.kartYaz(KART, String(izin.no).padStart(9, '0'), izin);
  return { izin, uyarilar };
}

export function izinSil(depo: TamDepo, no: number, kim: Kullanici): void {
  if (kim.rol !== 'sahip' && kim.rol !== 'mali-musavir') throw new DefterHatasi('YETKI', 'İzni işletme sahibi veya mali müşavir siler');
  const anahtar = String(no).padStart(9, '0');
  const i = depo.kart<Izin>(KART, anahtar);
  if (!i) throw new DefterHatasi('BULUNAMADI', `İzin yok: ${no}`);
  if (depo.kart('bordro', i.baslangic.slice(0, 7)) || depo.kart('bordro', i.bitis.slice(0, 7))) throw new DefterHatasi('KAPALI', 'Bordrosu kesinleşmiş aya düşen izin silinemez; SGK düzeltmesi (ek/iptal bildirge) gerekir');
  depo.kartSil(KART, anahtar);
}

export interface AylikIzin { eksikGun: number; eksikGunNedeni?: string; ucretliIzinGunu: number; turler: IzinTuru[] }

/**
 * Bir ayın izinlerinden kişi başı eksik gün. Gün düşüren izinlerin o aya ve çalışılan döneme düşen takvim günleri toplanır;
 * birden fazla neden varsa kod 12. bordroOnizle bu sonucu, ekranda elle gün girilmediyse kullanır.
 */
export function ayinIzinleri(depo: TamDepo, donem: string, p: Personel): AylikIzin {
  const [y, a] = donem.split('-').map(Number);
  const ilk = `${donem}-01`, son = `${donem}-${String(new Date(Date.UTC(y!, a!, 0)).getUTCDate()).padStart(2, '0')}`;
  const bas = p.giris > ilk ? p.giris : ilk, bit = p.cikis && p.cikis < son ? p.cikis : son;
  let eksikGun = 0, ucretliIzinGunu = 0;
  const nedenler = new Set<string>(), turler = new Set<IzinTuru>();
  for (const i of izinler(depo, p.kod)) {
    const b = i.baslangic > bas ? i.baslangic : bas, e = i.bitis < bit ? i.bitis : bit;
    if (b > e) continue;
    const n = Math.round((gun(e) - gun(b)) / 86_400_000) + 1;
    turler.add(i.tur);
    const kod = EKSIK_GUN_KODU[i.tur];
    if (kod) { eksikGun += n; nedenler.add(kod); } else ucretliIzinGunu += n;
  }
  return { eksikGun, ...(nedenler.size ? { eksikGunNedeni: nedenler.size > 1 ? BIRDEN_FAZLA : [...nedenler][0]! } : {}), ucretliIzinGunu, turler: [...turler] };
}
