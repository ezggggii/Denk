import { TICARI_FATURA_YANIT, kdvOraniGecerliMi } from '../cekirdek/kurallar.ts';
import { oranla, tlYaz, type Kurus } from '../cekirdek/para.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { faturalar } from '../belge/fatura.ts';
import { firmaOku } from '../kartlar/firma.ts';
import type { OkunanFatura } from './ubl.ts';

/**
 * Gelen faturada 8 gün itiraz bekçisi (hizmet: ebelge.gelen-kontrol; TTK 21/2).
 * Ticari e-Fatura 8 gün içinde reddedilmezse kabul edilmiş sayılır; temel faturada ret sistemden yapılamaz, itiraz noter,
 * KEP ya da iadeli taahhütlü mektupla yapılır. Program gece çekilen her faturayı denetler:
 *  - fatura bize mi kesilmiş (alıcı vergi numarası firmanınki mi),
 *  - kalemlerde KDV ve toplamlar tutuyor mu, KDV oranı o tarihte geçerli mi,
 *  - aynı tedarikçinin aynı numaralı faturası zaten kayıtlı mı,
 *  - aynı tedarikçiden aynı kalemin birim fiyatı son alışa göre %10'dan fazla artmış mı.
 * Sorun bulunan fatura için son günü söyler ve bildirim kutusuna yazar; yanıtı (ret) kullanıcı verir, program kendiliğinden
 * reddetmez.
 */
export interface GelenBulgu { kod: 'ALICI' | 'KDV' | 'TOPLAM' | 'ORAN' | 'MUKERRER' | 'FIYAT'; ciddi: boolean; metin: string }
export interface GelenKontrol { ettn: string; no: string; satici: string; geldi: string; senaryo: string; sonGun: string; kalanGun: number; bulgular: GelenBulgu[]; yol: string }

const GELEN = 'ebelge-gelen';
const gun = (t: string) => t.slice(0, 10);
const ekle = (t: string, n: number) => new Date(Date.parse(gun(t)) + n * 86_400_000).toISOString().slice(0, 10);
const norm = (s: string) => s.toLocaleLowerCase('tr').replace(/\s+/g, ' ').trim();

export function gelenFaturaDenetle(depo: TamDepo, kayit: { ettn: string; geldi: string; okunan: OkunanFatura }, bugun: string): GelenKontrol {
  const o = kayit.okunan;
  const b: GelenBulgu[] = [];
  const firma = firmaOku(depo);
  if (firma && o.alici.vkn && o.alici.vkn !== firma.vergiNo) b.push({ kod: 'ALICI', ciddi: true, metin: `Fatura ${o.alici.vkn} numarasına kesilmiş; firmanın numarası ${firma.vergiNo}` });
  let matrahT = 0n, kdvT = 0n;
  for (const k of o.kalemler) {
    matrahT += k.matrah; kdvT += k.kdv;
    const beklenen = oranla(k.matrah, k.kdvOrani, 100n);
    // Satır bazında 1 kuruş yuvarlama payı bırakılır.
    if (k.kdv - beklenen > 1n || beklenen - k.kdv > 1n) b.push({ kod: 'KDV', ciddi: true, metin: `${k.aciklama}: ${tlYaz(k.matrah)} TL × %${k.kdvOrani} = ${tlYaz(beklenen)} TL olmalı, faturada ${tlYaz(k.kdv)} TL` });
    if (o.tarih && !kdvOraniGecerliMi(gun(o.tarih), k.kdvOrani)) b.push({ kod: 'ORAN', ciddi: true, metin: `${k.aciklama}: %${k.kdvOrani} KDV oranı ${gun(o.tarih)} tarihinde geçerli değil` });
  }
  const sapma = (x: Kurus, y: Kurus) => x - y > BigInt(o.kalemler.length) || y - x > BigInt(o.kalemler.length);
  if (sapma(matrahT, o.toplam.matrah) || sapma(kdvT, o.toplam.kdv) || o.toplam.matrah + o.toplam.kdv - o.toplam.tevkifat !== o.toplam.odenecek)
    b.push({ kod: 'TOPLAM', ciddi: true, metin: `Toplamlar tutmuyor: kalemler ${tlYaz(matrahT)} + KDV ${tlYaz(kdvT)} TL, fatura ${tlYaz(o.toplam.matrah)} + ${tlYaz(o.toplam.kdv)} − tevkifat ${tlYaz(o.toplam.tevkifat)} = ödenecek ${tlYaz(o.toplam.odenecek)} TL` });
  const alislar = faturalar(depo, 'alis').filter(f => f.cariVergiNo === o.satici.vkn);
  if (alislar.some(f => f.no.toUpperCase() === o.no.toUpperCase())) b.push({ kod: 'MUKERRER', ciddi: false, metin: `${o.no} numaralı fatura bu tedarikçiden zaten kayıtlı` });
  else {
    for (const k of o.kalemler) {
      const once = alislar.filter(f => f.tarih <= gun(o.tarih)).sort((x, y) => y.tarih.localeCompare(x.tarih)).flatMap(f => f.kalemler).find(x => norm(x.aciklama) === norm(k.aciklama) && x.birim === k.birim);
      if (once && k.birimFiyat * 10n > once.birimFiyat * 11n) b.push({ kod: 'FIYAT', ciddi: false, metin: `${k.aciklama}: birim fiyat ${tlYaz(once.birimFiyat)} TL'den ${tlYaz(k.birimFiyat)} TL'ye çıkmış (son alışa göre %${((k.birimFiyat - once.birimFiyat) * 100n) / once.birimFiyat} fazla)` });
    }
  }
  const sure = TICARI_FATURA_YANIT.gecerli(gun(kayit.geldi)).deger.gun;
  const sonGun = ekle(kayit.geldi, sure);
  const ticari = o.senaryo === 'TICARIFATURA';
  return {
    ettn: kayit.ettn, no: o.no, satici: o.satici.unvan, geldi: kayit.geldi, senaryo: o.senaryo, sonGun,
    kalanGun: Math.round((Date.parse(sonGun) - Date.parse(bugun)) / 86_400_000), bulgular: b,
    yol: ticari ? `Ticari fatura: ${sonGun} gününe kadar programdan reddedebilirsiniz; süre geçerse kabul edilmiş sayılır` : `Temel fatura: sistemden reddedilemez; ${sonGun} gününe kadar noter, KEP ya da iadeli taahhütlü mektupla itiraz edin (TTK 21/2)`,
  };
}

/** Süresi dolmamış, sorunlu gelen faturalar. */
export function gelenFaturaKontrolleri(depo: TamDepo, bugun: string): GelenKontrol[] {
  return depo.kartlar<{ ettn: string; geldi: string; okunan?: OkunanFatura; yanit?: string }>(GELEN)
    .filter(g => g.okunan && !g.yanit)
    .map(g => gelenFaturaDenetle(depo, g as { ettn: string; geldi: string; okunan: OkunanFatura }, bugun))
    .filter(k => k.bulgular.length && k.kalanGun >= 0)
    .sort((a, b) => a.sonGun.localeCompare(b.sonGun));
}

/** Temel faturaya itiraz yazısı taslağı (KEP ya da noterle gönderilir; program göndermez). */
export function itirazTaslagi(depo: TamDepo, k: GelenKontrol, gerekce: string): string {
  const firma = firmaOku(depo);
  return [`Sayın ${k.satici},`, '', `${gun(k.geldi)} tarihinde tarafımıza ulaşan ${k.no} numaralı (ETTN ${k.ettn}) faturanıza, Türk Ticaret Kanunu 21/2 uyarınca süresi içinde itiraz ediyoruz.`, '',
    'İtiraz gerekçesi:', gerekce.trim() || k.bulgular.map(x => `• ${x.metin}`).join('\n'), '', 'Faturanın iptal edilmesini ya da düzeltilmiş faturanın düzenlenmesini rica ederiz.', '', 'Saygılarımızla,', firma?.unvan ?? ''].join('\n');
}
