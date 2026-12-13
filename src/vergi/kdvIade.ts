import { KDV_IADE } from '../cekirdek/kurallar.ts';
import { oranla, tlYaz, type Kurus } from '../cekirdek/para.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { faturalar, faturaIptali } from '../belge/fatura.ts';
import { csvYaz } from '../genel/excel.ts';
import { kdvBeyani, kdvListesi } from './kdv.ts';

/**
 * KDV iade hazırlığı (hizmet: vergi.kdv-iade; KDVK 29/2 ve 32, KDV GUT IV).
 * Program iki iade hakkını tanır: kısmi tevkifatlı satışta alıcının kestiği KDV ve ihracat (301 mal, 302 hizmet ihracatı).
 * İade edilebilir tutar:
 *  - tevkifatta tevkif edilen KDV,
 *  - ihracatta istisna bedeli × genel oran (yüklenilen KDV bu sınırı aşamaz),
 *  - ikisinin toplamı dönemin sonraki döneme devreden KDV'sini aşamaz.
 * Yüklenilen KDV'nin işlemlere dağıtımı (doğrudan/genel gider) ve YMM/teminat sınırları programda yok: uyarıda yazılır,
 * mali müşavir tamamlar. Listeler GİB İnternet Vergi Dairesi'ne yüklenecek biçime yakın CSV'dir; sütunlar GİB'in güncel
 * şablonuyla karşılaştırılacak (dogrulandi: false).
 */
export interface KdvIadeDurumu {
  donem: string;
  tevkifat: Kurus;
  ihracatBedeli: Kurus;
  ihracatSiniri: Kurus;
  devreden: Kurus;
  /** Talep edilebilecek tutar */
  talep: Kurus;
  /** Talebin son günü */
  sonGun: string;
  uyarilar: string[];
}

export function kdvIadeDurumu(depo: TamDepo, donem: string): KdvIadeDurumu {
  const b = kdvBeyani(depo, donem);
  const t = KDV_IADE.gecerli(`${donem}-01`).deger;
  const tevkifat = b.tevkifatli.reduce((a, x) => a + x.tevkifat, 0n);
  let ihracatBedeli = 0n;
  for (const f of faturalar(depo, 'satis').filter(x => x.tarih.startsWith(donem) && !faturaIptali(depo, x.no)))
    for (const k of f.kalemler) if (k.kdvOrani === 0n && k.istisnaKodu && t.iadeKodlari.includes(k.istisnaKodu)) ihracatBedeli += k.matrahTL;
  const ihracatSiniri = oranla(ihracatBedeli, t.genelOran, 100n);
  const hak = tevkifat + ihracatSiniri;
  const talep = hak < b.sonrakiDevreden ? hak : b.sonrakiDevreden;
  const yil = Number(donem.slice(0, 4));
  const uyarilar: string[] = [];
  if (hak > 0n && b.sonrakiDevreden === 0n) uyarilar.push('Bu dönem devreden KDV yok; iade edilecek tutar çıkmadı (KDV ödenecek ya da sıfır).');
  if (hak > b.sonrakiDevreden && b.sonrakiDevreden > 0n) uyarilar.push(`İade hakkı ${tlYaz(hak)} TL, ama devreden KDV ${tlYaz(b.sonrakiDevreden)} TL; talep devredenle sınırlı.`);
  if (ihracatBedeli > 0n) uyarilar.push('İhracatta yüklenilen KDV listesi ve gümrük beyannameleri (GÇB) gerekir; yüklenilen KDV dağıtımını mali müşavir kontrol etsin.');
  if (talep > 0n) uyarilar.push('Mahsuben iade (vergi ve SGK borçlarına) çoğu zaman en hızlısıdır; nakden iadede tutara göre YMM raporu, vergi inceleme raporu ya da teminat istenebilir.');
  return { donem, tevkifat, ihracatBedeli, ihracatSiniri, devreden: b.sonrakiDevreden, talep, sonGun: `${yil + t.talepSuresiYil}-12-31`, uyarilar };
}

const tl = (k: Kurus) => tlYaz(k);

/** İndirilecek KDV listesi (alış faturaları). */
export function indirilecekKdvListesiCsv(depo: TamDepo, donem: string): string {
  return csvYaz([['Sıra', 'Fatura tarihi', 'Seri/sıra no', 'Satıcı unvanı', 'Satıcı VKN/TCKN', 'Matrah', 'KDV'],
    ...kdvListesi(depo, donem, 'alis').map((f, i) => [i + 1, f.tarih, f.no, f.unvan, f.vergiNo, tl(f.matrah), tl(f.kdv)])]);
}

/** Satış faturaları listesi (tevkifat ve istisna bilgisiyle). */
export function satisFaturalariListesiCsv(depo: TamDepo, donem: string): string {
  const t = KDV_IADE.gecerli(`${donem}-01`).deger;
  const satirlar = faturalar(depo, 'satis').filter(x => x.tarih.startsWith(donem) && !faturaIptali(depo, x.no)).sort((a, b) => a.tarih.localeCompare(b.tarih) || a.no.localeCompare(b.no));
  return csvYaz([['Sıra', 'Fatura tarihi', 'Seri/sıra no', 'Alıcı unvanı', 'Alıcı VKN/TCKN', 'Matrah', 'KDV', 'Tevkif edilen KDV', 'İade hakkı doğuran istisna bedeli'],
    ...satirlar.map((f, i) => [i + 1, f.tarih, f.no, f.cariUnvan, f.cariVergiNo ?? '', tl(f.toplam.matrahTL), tl(f.toplam.kdvTL), tl(f.toplam.tevkifatTL),
      tl(f.kalemler.filter(k => k.kdvOrani === 0n && k.istisnaKodu && t.iadeKodlari.includes(k.istisnaKodu)).reduce((a, k) => a + k.matrahTL, 0n))])]);
}
