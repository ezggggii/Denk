import { randomUUID } from 'node:crypto';
import { DefterHatasi, type Kullanici } from '../cekirdek/defter.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { firmaOku } from '../kartlar/firma.ts';
import { cariOku } from '../kartlar/cari.ts';
import { satisBelgesi } from '../satis/siparis.ts';
import { smmOku } from '../belge/smm.ts';
import { mustahsilOku } from '../belge/mustahsil.ts';
import { turkiyeSaati, YENIDEN_DENEME_DAKIKA, type EBelgeDurumu } from './entegrator.ts';
import { eIrsaliyeUret, type SevkBilgisi } from './irsaliye.ts';
import { eSmmUret, eMmUret, type SmsDogrulama } from './makbuz.ts';

/**
 * e-İrsaliye, e-SMM ve e-Müstahsil makbuzunun entegratöre gönderimi (hizmet: ebelge.gonder-al).
 * e-Fatura ile aynı kurallar (entegrator.ts): ETTN bir kez verilir ve değişmez; gönderim öncesi kilit; bağlantı koparsa
 * belge "belirsiz" olur ve yeniden göndermeden önce entegratöre ETTN ile sorulur; mükerrer cevabı gönderilmiş sayılır.
 *
 * - e-İrsaliye yalnız alıcı da e-İrsaliye kayıtlı kullanıcısıysa gönderilir; değilse kâğıt irsaliye düzenlenir
 *   (VUK GT 509 V.4). Gönderen firma e-İrsaliye kullanıcısı olarak tanımlı olmalı.
 * - e-SMM ve e-MM alıcıya posta kutusuyla gitmez; entegratör GİB'e raporlar ve alıcıya e-posta / SMS ile iletir.
 */
export type EkBelgeTuru = 'e-irsaliye' | 'e-smm' | 'e-mm';
export interface EkGonderimSonucu { basarili: boolean; mesaj?: string; gecici?: boolean; mukerrer?: boolean }

/** Entegratör bağlayıcılarının bu belgeler için sağladığı uçlar. */
export interface EkBelgeEntegratoru {
  readonly ad: string;
  /** VKN/TCKN GİB e-İrsaliye kayıtlı kullanıcısı mı (posta kutusu etiketiyle) */
  irsaliyeKayitli(vkn: string): Promise<{ kayitli: boolean; etiket?: string }>;
  /** Bağlantı hatasında istisna fırlatır (belge belirsiz olur). */
  ekBelgeGonder(tur: EkBelgeTuru, xml: string, ettn: string, aliciEtiketi?: string): Promise<EkGonderimSonucu>;
  /** ETTN entegratörde yoksa undefined */
  ekBelgeDurumu(tur: EkBelgeTuru, ettn: string): Promise<EBelgeDurumu | undefined>;
}

export interface EkBelgeKaydi {
  belgeNo: string; tur: EkBelgeTuru; ettn: string; durum: EBelgeDurumu; xml: string;
  gecmis: { zaman: string; durum: EBelgeDurumu; aciklama?: string }[];
  deneme?: number; sonrakiDeneme?: string; geciciHata?: boolean;
  /** e-İrsaliyede alıcının posta kutusu etiketi */
  aliciEtiketi?: string;
}

const KART = 'ebelge-ek';
const anahtar = (tur: EkBelgeTuru, no: string) => `${tur}:${no}`;
export const ekBelgeOku = (depo: TamDepo, tur: EkBelgeTuru, no: string) => depo.kart<EkBelgeKaydi>(KART, anahtar(tur, no));
export const ekBelgeler = (depo: TamDepo, tur?: EkBelgeTuru, durum?: EBelgeDurumu) =>
  depo.kartlar<EkBelgeKaydi>(KART).filter(b => (!tur || b.tur === tur) && (!durum || b.durum === durum));

function kaydet(depo: TamDepo, tur: EkBelgeTuru, no: string, xmlUret: (ettn: string, saat: string) => string, kim: Kullanici, zaman: Date): EkBelgeKaydi {
  const var_ = ekBelgeOku(depo, tur, no);
  if (var_) return var_;
  if (kim.rol === 'asistan' || kim.rol === 'salt-okunur') throw new DefterHatasi('YETKI', `${kim.rol} e-belge hazırlayamaz`);
  const ettn = randomUUID();
  const k: EkBelgeKaydi = { belgeNo: no, tur, ettn, durum: 'hazir', xml: xmlUret(ettn, turkiyeSaati(zaman)), gecmis: [{ zaman: zaman.toISOString(), durum: 'hazir' }] };
  depo.kartYaz(KART, anahtar(tur, no), k);
  depo.denetimEkle({ zaman: zaman.toISOString(), kim: `${kim.ad} (${kim.rol})`, islem: `${tur} hazırlandı`, ayrinti: `${no} · ETTN ${ettn}` });
  return k;
}

const firmaZorunlu = (depo: TamDepo) => {
  const f = firmaOku(depo);
  if (!f) throw new DefterHatasi('FIRMA', 'Firma bilgileri girilmeden e-belge üretilemez');
  return f;
};

/** Sevk edilmiş irsaliye için e-İrsaliye hazırlar (bir kez; sonraki çağrılar aynı kaydı döner). */
export function eIrsaliyeHazirla(depo: TamDepo, irsaliyeNo: string, sevk: SevkBilgisi, kim: Kullanici, zaman = new Date()): EkBelgeKaydi {
  const var_ = ekBelgeOku(depo, 'e-irsaliye', irsaliyeNo);
  if (var_) return var_;
  const irs = satisBelgesi(depo, irsaliyeNo);
  if (!irs || irs.tur !== 'irsaliye') throw new DefterHatasi('BULUNAMADI', `İrsaliye yok: ${irsaliyeNo}`);
  const firma = firmaZorunlu(depo);
  if (!firma.eIrsaliye) throw new DefterHatasi('FIRMA', 'Firma e-İrsaliye kullanıcısı olarak tanımlı değil; kâğıt irsaliye düzenlenir');
  const alici = cariOku(depo, irs.cariKodu)!;
  return kaydet(depo, 'e-irsaliye', irsaliyeNo, (ettn, saat) => eIrsaliyeUret(irs, firma, alici, sevk, { ettn, saat }), kim, zaman);
}

export function eSmmHazirla(depo: TamDepo, smmNo: string, kim: Kullanici, zaman = new Date()): EkBelgeKaydi {
  const var_ = ekBelgeOku(depo, 'e-smm', smmNo);
  if (var_) return var_;
  const m = smmOku(depo, smmNo);
  if (!m) throw new DefterHatasi('BULUNAMADI', `Serbest meslek makbuzu yok: ${smmNo}`);
  const firma = firmaZorunlu(depo);
  return kaydet(depo, 'e-smm', smmNo, (ettn, saat) => eSmmUret(m, firma, cariOku(depo, m.cariKodu)!, { ettn, saat }), kim, zaman);
}

export function eMmHazirla(depo: TamDepo, makbuzNo: string, sms: SmsDogrulama | undefined, kim: Kullanici, zaman = new Date()): EkBelgeKaydi {
  const var_ = ekBelgeOku(depo, 'e-mm', makbuzNo);
  if (var_) return var_;
  const m = mustahsilOku(depo, makbuzNo);
  if (!m) throw new DefterHatasi('BULUNAMADI', `Müstahsil makbuzu yok: ${makbuzNo}`);
  const firma = firmaZorunlu(depo);
  return kaydet(depo, 'e-mm', makbuzNo, (ettn, saat) => eMmUret(m, firma, cariOku(depo, m.cariKodu)!, sms, { ettn, saat }), kim, zaman);
}

function durumYaz(depo: TamDepo, k: EkBelgeKaydi, durum: EBelgeDurumu, zaman: Date, aciklama?: string, ek: Partial<EkBelgeKaydi> = {}): EkBelgeKaydi {
  const y: EkBelgeKaydi = { ...k, ...ek, durum, gecmis: [...k.gecmis, { zaman: zaman.toISOString(), durum, ...(aciklama ? { aciklama } : {}) }] };
  // Eski geçici hata işaretleri yalnız 'hata' durumunda anlamlı; kalırlarsa sonradan gelen kalıcı hata her gece yeniden gönderilir.
  if (durum !== 'hata') { delete y.geciciHata; delete y.sonrakiDeneme; }
  depo.kartYaz(KART, anahtar(k.tur, k.belgeNo), y);
  return y;
}

function hataYaz(depo: TamDepo, k: EkBelgeKaydi, zaman: Date, aciklama: string, gecici: boolean): EkBelgeKaydi {
  const bekle = gecici ? YENIDEN_DENEME_DAKIKA[(k.deneme ?? 1) - 1] : undefined;
  const y = durumYaz(depo, k, 'hata', zaman, aciklama, { geciciHata: gecici });
  if (bekle !== undefined) y.sonrakiDeneme = new Date(zaman.getTime() + bekle * 60_000).toISOString(); else delete y.sonrakiDeneme;
  depo.kartYaz(KART, anahtar(k.tur, k.belgeNo), y);
  return y;
}

/** Hazırlanmış belgeyi entegratöre gönderir. Gönderilmiş belge tekrar gönderilmez; belirsiz belge önce sorulur. */
export async function ekBelgeGonder(depo: TamDepo, ent: EkBelgeEntegratoru, tur: EkBelgeTuru, no: string, kim: Kullanici, zaman = new Date()): Promise<EkBelgeKaydi> {
  let k = ekBelgeOku(depo, tur, no);
  if (!k) throw new DefterHatasi('BULUNAMADI', `${no} için ${tur} hazırlanmamış`);
  if (kim.rol === 'asistan' || kim.rol === 'salt-okunur') throw new DefterHatasi('YETKI', `${kim.rol} e-belge gönderemez`);
  if (k.durum === 'gonderiliyor') throw new DefterHatasi('GONDERILIYOR', `${no} şu anda gönderiliyor; sonucu bekleyin`);
  if (k.durum !== 'hazir' && k.durum !== 'hata' && k.durum !== 'belirsiz') throw new DefterHatasi('GONDERILDI', `${no} zaten gönderildi (${k.durum})`);
  const oncekiBelirsiz = k.gecmis.some(g => g.durum === 'belirsiz');
  k = durumYaz(depo, k, 'gonderiliyor', zaman, undefined, { deneme: (k.deneme ?? 0) + 1 });
  try {
    if (oncekiBelirsiz) {
      const d = await ent.ekBelgeDurumu(tur, k.ettn);
      if (d) return durumYaz(depo, k, d, zaman, 'Önceki gönderim entegratöre ulaşmış; yeniden gönderilmedi');
    }
    // Hazırlandıktan sonra iptal edilen irsaliye gönderilmez (belirsizse önce yukarıda entegratöre soruldu).
    if (tur === 'e-irsaliye' && satisBelgesi(depo, no)?.durum === 'iptal') {
      durumYaz(depo, k, 'iptal', zaman, 'İrsaliye iptal edildi; e-İrsaliye gönderilmedi');
      throw new DefterHatasi('IPTAL', `${no} iptal edilmiş; e-İrsaliye gönderilemez`);
    }
    let etiket = k.aliciEtiketi;
    if (tur === 'e-irsaliye' && !etiket) {
      const vkn = /<cac:DeliveryCustomerParty>[\s\S]*?<cbc:ID schemeID="(?:VKN|TCKN)">(\d+)<\/cbc:ID>/.exec(k.xml)?.[1] ?? '';
      const ku = await ent.irsaliyeKayitli(vkn);
      if (!ku.kayitli) return hataYaz(depo, k, zaman, 'Alıcı e-İrsaliye kayıtlı kullanıcısı değil; bu sevkiyat için kâğıt irsaliye düzenlenmeli', false);
      etiket = ku.etiket;
      if (etiket) k = { ...k, aliciEtiketi: etiket };
    }
    let r: EkGonderimSonucu;
    try { r = await ent.ekBelgeGonder(tur, k.xml, k.ettn, etiket); }
    catch (x) { return durumYaz(depo, k, 'belirsiz', zaman, `Gönderim sonucu alınamadı (${(x as Error).message}); yeniden denemeden önce entegratöre sorulacak`); }
    if (r.basarili) return durumYaz(depo, k, 'gonderildi', zaman, r.mesaj);
    if (r.mukerrer) return durumYaz(depo, k, (await ent.ekBelgeDurumu(tur, k.ettn)) ?? 'gonderildi', zaman, 'Entegratör bu ETTN\'yi zaten almış');
    return hataYaz(depo, k, zaman, r.mesaj ?? 'Entegratör belgeyi kabul etmedi', !!r.gecici);
  } catch (x) {
    if (ekBelgeOku(depo, tur, no)?.durum === 'gonderiliyor') durumYaz(depo, k, 'belirsiz', zaman, `Bağlantı hatası: ${(x as Error).message}`);
    throw x;
  }
}

/** Gönderilmiş belgelerin durumunu günceller; belirsiz ve zamanı gelmiş geçici hatalı belgeleri yeniden dener. */
export async function ekBelgeleriIsle(depo: TamDepo, ent: EkBelgeEntegratoru, kim: Kullanici, zaman = new Date()): Promise<{ guncellenen: number; denenen: number }> {
  let guncellenen = 0, denenen = 0;
  for (const b of ekBelgeler(depo, undefined, 'gonderiliyor')) durumYaz(depo, b, 'belirsiz', zaman, 'Program gönderim sırasında kapandı');
  for (const b of [...ekBelgeler(depo, undefined, 'belirsiz'), ...ekBelgeler(depo, undefined, 'hata').filter(b => b.geciciHata && b.sonrakiDeneme && b.sonrakiDeneme <= zaman.toISOString())]) {
    denenen++;
    try { await ekBelgeGonder(depo, ent, b.tur, b.belgeNo, kim, zaman); } catch { /* bir sonraki turda */ }
  }
  for (const b of ekBelgeler(depo).filter(b => b.durum === 'gonderildi' || b.durum === 'teslim')) {
    const d = await ent.ekBelgeDurumu(b.tur, b.ettn);
    if (d && d !== b.durum) { durumYaz(depo, b, d, zaman); guncellenen++; }
  }
  return { guncellenen, denenen };
}
