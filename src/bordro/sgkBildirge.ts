import { DefterHatasi } from '../cekirdek/defter.ts';
import type { Kurus } from '../cekirdek/para.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { firmaOku } from '../kartlar/firma.ts';
import { adSoyad, sgkSicilParcala } from '../vergi/muhsgk.ts';
import { bordroOku, bordroOnizle, personeller, MESLEK_KODU, type Personel } from './bordro.ts';

/**
 * SGK sigortalı işe giriş ve işten ayrılış bildirgesi dosyası (hizmet: genel.bordro; 5510 s.K. 8, 9).
 * İşe giriş en geç çalışmaya başlamadan bir gün önce, işten ayrılış 10 gün içinde SGK'ya bildirilir. Program dosyayı
 * hazırlar; işveren ya da mali müşavir uyg.sgk.gov.tr/SgkTescil4a "Toplu işe giriş / ayrılış" ekranına yükler.
 *
 * Kaynak: SGK "4A Sigortalı İşe Giriş ve İşten Ayrılış Sistemi İçin XML Hazırlama" kılavuzu (toplu-isci-giris-cikis-kilavuz,
 * 2016; kullanıcının tarayıcısıyla okundu 2026-12-12). Öğe ve nitelik adları kılavuzdaki örnekten; SGK dosyayı yüklerken
 * isegiris.xsd / istencikis.xsd ile doğrular (şemalar kılavuzda yok). Kod listeleri (belge türü, eksik gün, ayrılış nedeni)
 * GİB MUHSGK_22_Kodlar.xml'deki güncel SGK listeleridir. Kuşkular SORULACAKLAR sgk-bildirge-*.
 */

const ozel: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&apos;', '"': '&quot;' };
const nit = (ad: string, deger: string | number) => ` ${ad}="${String(deger).replace(/[&<>'"]/g, c => ozel[c]!)}"`;
const tl = (k: Kurus) => `${k / 100n}.${String(k % 100n).padStart(2, '0')}`;

export interface SgkDosyasi { dosyaAdi: string; xml: string; uyarilar: string[] }

function isyeri(depo: TamDepo) {
  const f = firmaOku(depo);
  if (!f) throw new DefterHatasi('FIRMA', 'Firma kartı yok');
  if (!f.sgkSicil) throw new DefterHatasi('ALAN', 'Firma kartında SGK işyeri sicil numarası (26 hane) yok');
  const s = sgkSicilParcala(f.sgkSicil);
  const adres = [f.adres, f.ilce, f.il].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
  if (!adres) throw new DefterHatasi('ALAN', 'Firma adresi yok; SGK bildirgesinde işyeri adresi zorunlu');
  return { f, xml: `<ISYERI${nit('ISYERISICIL', s.sicil21)}${nit('ISYERIARACINO', s.araci)}${nit('ISYERIUNVAN', f.unvan.slice(0, 250))}${nit('ISYERIADRES', adres.slice(0, 200))}/>` };
}

function kisiBul(depo: TamDepo, kodlar: string[]): Personel[] {
  const hepsi = new Map(personeller(depo).map(p => [p.kod, p]));
  if (!kodlar.length) throw new DefterHatasi('PERSONEL', 'Bildirilecek personel seçilmedi');
  return kodlar.map(k => { const p = hepsi.get(k); if (!p) throw new DefterHatasi('PERSONEL', `Personel yok: ${k}`); return p; });
}

function meslek(p: Personel): string {
  if (!p.meslekKodu || !MESLEK_KODU.test(p.meslekKodu)) throw new DefterHatasi('ALAN', `${p.ad}: meslek kodu ("9999.99", İŞKUR listesi) girilmemiş; SGK bildirgesinde zorunlu`);
  return p.meslekKodu;
}

/** Seçilen personelin toplu işe giriş bildirgesi XML'i. */
export function iseGirisXml(depo: TamDepo, kodlar: string[]): SgkDosyasi {
  const { f, xml: isy } = isyeri(depo);
  const uyarilar: string[] = [];
  const kisiler = kisiBul(depo, kodlar).map(p => {
    const { ad, soyad } = adSoyad(p, uyarilar);
    return `<SIGORTALI${nit('TCKNO', p.tckn)}${nit('AD', ad.slice(0, 50))}${nit('SOYAD', soyad.slice(0, 50))}${nit('ISEGIRISTARIHI', p.giris)}`
      + `${nit('SIGORTAKOLU', p.sigortaKolu ?? 0)}${nit('OZURLUKODU', p.engelli ? 'E' : 'H')}${nit('ESKIHUKUMLU', p.eskiHukumlu ? 'E' : 'H')}`
      + `${nit('OGRENIMKODU', p.ogrenim ?? 0)}${nit('MEZUNIYETYILI', p.mezuniyetYili ?? 0)}${nit('MEZUNIYETBOLUMU', (p.mezuniyetBolumu ?? '').slice(0, 100))}`
      + `${nit('CSGBISKOLU', p.csgbIskolu ?? 0)}${nit('MESLEKKODU', meslek(p))}${nit('GOREVKODU', p.gorev ?? 2)}/>`;
  });
  const tarih = kisiBul(depo, kodlar).map(p => p.giris).sort()[0]!;
  return { dosyaAdi: `SGK_ISEGIRIS_${f.vergiNo}_${tarih.replace(/-/g, '')}.xml`, xml: `<?xml version="1.0" encoding="UTF-8"?>\n<SGK4AISEGIRIS>${isy}<SIGORTALILAR>${kisiler.join('')}</SIGORTALILAR></SGK4AISEGIRIS>\n`, uyarilar };
}

/** Bir ayın bordro satırı (kayıtlıysa o, yoksa önizleme); işten ayrılışta dönem bilgisi için. */
function donemSatiri(depo: TamDepo, donem: string, kod: string) {
  const kayitli = bordroOku(depo, donem);
  const satirlar = kayitli ? kayitli.satirlar : (() => { try { return bordroOnizle(depo, donem).satirlar; } catch { return []; } })();
  return satirlar.find(r => r.personel === kod);
}
const oncekiAy = (donem: string) => { const [y, a] = donem.split('-').map(Number); return a === 1 ? `${y! - 1}-12` : `${y}-${String(a! - 1).padStart(2, '0')}`; };

/** Seçilen (çıkışı girilmiş) personelin toplu işten ayrılış bildirgesi XML'i; önceki ve içinde bulunulan dönem ücretleriyle. */
export function istenCikisXml(depo: TamDepo, kodlar: string[]): SgkDosyasi {
  const { f, xml: isy } = isyeri(depo);
  const uyarilar: string[] = [];
  const kisiler = kisiBul(depo, kodlar).map(p => {
    if (!p.cikis || !p.cikisNedeni) throw new DefterHatasi('ALAN', `${p.ad}: çıkış tarihi ve nedeni girilmemiş`);
    const { ad, soyad } = adSoyad(p, uyarilar);
    const donem = p.cikis.slice(0, 7);
    const dilim = (etiket: string, d: string) => {
      const r = donemSatiri(depo, d, p.kod);
      if (!r) return '';
      const gun = r.gun ?? 30;
      const ilk = `${d}-01`, cikisAyi = d === donem;
      const girisAyi = p.giris >= ilk && p.giris.slice(0, 7) === d;
      const eksik = !girisAyi && !cikisAyi && gun < 30 ? 30 - gun : 0;
      if (eksik && !r.eksikGunNedeni) uyarilar.push(`${p.ad} ${d}: ${eksik} eksik gün nedeni yok, "13" yazıldı.`);
      const prim = r.prim && r.prim < r.s.sgkMatrahi ? r.prim : 0n;
      return `<${etiket}${nit('BELGETURU', Number(p.belgeTuru ?? '01'))}${nit('HAKEDILENUCRET', tl(r.s.sgkMatrahi - prim))}${nit('PRIMIKRAMIYE', tl(prim))}`
        + `${nit('EKSIKGUNSAYISI', eksik)}${nit('EKSIKGUNNEDENI', eksik ? Number(r.eksikGunNedeni ?? '13') : 0)}/>`;
    };
    const onceki = p.giris.slice(0, 7) < donem ? dilim('ONCEKIDONEM', oncekiAy(donem)) : '';
    const bu = dilim('BULUNDUGUMUZDONEM', donem);
    if (!bu) uyarilar.push(`${p.ad}: ${donem} ücreti hesaplanamadı; bulunduğumuz dönem bilgisini SGK ekranında girin.`);
    return `<SIGORTALI${nit('TCKNO', p.tckn)}${nit('AD', ad.slice(0, 50))}${nit('SOYAD', soyad.slice(0, 50))}${nit('ISTENCIKISTARIHI', p.cikis)}`
      + `${nit('MESLEKKODU', meslek(p))}${nit('ISTENAYRILISNEDENI', p.cikisNedeni)}${nit('CSGBISKOLU', p.csgbIskolu ?? 0)}${nit('UCRETYUZDEUSULU', 'H')}>${onceki}${bu}</SIGORTALI>`;
  });
  const tarih = kisiBul(depo, kodlar).map(p => p.cikis!).sort()[0]!;
  return { dosyaAdi: `SGK_ISTENCIKIS_${f.vergiNo}_${tarih.replace(/-/g, '')}.xml`, xml: `<?xml version="1.0" encoding="UTF-8"?>\n<SGK4AISTENCIKIS>${isy}<SIGORTALILAR>${kisiler.join('')}</SIGORTALILAR></SGK4AISTENCIKIS>\n`, uyarilar };
}

/** Bildirim süreleri (5510 s.K. 8: işe giriş en geç başlamadan bir gün önce; 9: işten ayrılış 10 gün içinde). */
export function bildirgeSuresi(tur: 'giris' | 'cikis', tarih: string): string {
  const d = new Date(`${tarih}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + (tur === 'giris' ? -1 : 10));
  return d.toISOString().slice(0, 10);
}
