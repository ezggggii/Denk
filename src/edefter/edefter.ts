import { URUN } from '../urun.ts';
import { createHash } from 'node:crypto';
import { DefterHatasi, type Fis, type Kullanici } from '../cekirdek/defter.ts';
import { mizanCikar } from '../cekirdek/mizan.ts';
import { anaHesap } from '../cekirdek/hesapPlani.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { firmaOku, type Firma } from '../kartlar/firma.ts';
import { e as eleman, t as metinEl } from '../ebelge/xml.ts';

/** Kısa yazım: metin verilirse kaçışlı metin düğümü, dizi verilirse alt düğümler. */
const e = (ad: string, icerik: string | string[], nitelik?: Record<string, string>) => typeof icerik === 'string' ? metinEl(ad, icerik, nitelik) : eleman(ad, nitelik ?? null, ...icerik);
import { vergiTakvimi } from '../vergi/takvim.ts';
import { faturaOku } from '../belge/fatura.ts';

/**
 * e-Defter (hizmet: vergi.edefter; VUK 242 no.lu Genel Tebliğ, e-Defter Uygulama Kılavuzu, XBRL GL).
 *
 * Akış: dönem kapanır (kilit) → ön kontroller → yevmiye ve büyük defter XBRL GL belgeleri üretilir → mali mühürle imzalanır →
 * GİB'e yüklenip berat alınır → GİB'in imzaladığı berat saklanır. İmzalama ve yükleme dışarıdaki bağlayıcıdadır
 * (MaliMuhur, EDefterGonderici arayüzleri); burada belge ve kontrol üretilir.
 *
 * XBRL GL şeması basitleştirilmiş biçimdedir: alan adları gl-cor/gl-bus taksonomisinden, paket yapısı ve zorunlu alanlar
 * GİB e-Defter Paket Kılavuzu ile karşılaştırılacak (araştırma 9). Bu yüzden "gibOnayli" false döner; gerçek yükleme öncesi
 * kılavuzdaki şema doğrulayıcısından geçmesi zorunludur.
 *
 * Kurallar: yevmiye madde numaraları ardışık ve boşluksuz; her satırda belge türü, numarası ve tarihi (fatura, çek, makbuz,
 * diğer + açıklama); dönem mizanı dengede; dönem kilitli. Berat yükleme süresi vergi takviminden (e-Defter berat yükleme).
 */
export type BelgeTuru = 'invoice' | 'check' | 'voucher' | 'receipt' | 'other';
export interface EDefterSatiri { yevmiyeNo: number; tarih: string; aciklama: string; belgeTuru: BelgeTuru; belgeNo: string; belgeTarihi: string; belgeAciklama?: string; hesap: string; hesapAdi: string; borc: bigint; alacak: bigint }

export interface OnKontrol { gecti: boolean; hatalar: string[]; uyarilar: string[] }

const donemAraligi = (donem: string) => {
  if (!/^\d{4}-\d{2}$/.test(donem)) throw new DefterHatasi('DONEM', `Dönem YYYY-AA olmalı: ${donem}`);
  const [y, a] = donem.split('-').map(Number);
  return { bas: `${donem}-01`, bit: `${donem}-${String(new Date(Date.UTC(y!, a!, 0)).getUTCDate()).padStart(2, '0')}` };
};

/** Fişin kaynak belgesinden e-Defter belge türünü çıkarır. */
export function belgeTuru(depo: TamDepo, f: Fis): { tur: BelgeTuru; no: string; tarih: string; aciklama?: string } {
  const kb = f.kaynakBelge ?? '';
  if (kb && faturaOku(depo, kb)) return { tur: 'invoice', no: kb, tarih: faturaOku(depo, kb)!.tarih };
  if (/^alis:/.test(kb)) return { tur: 'invoice', no: kb.split(':').at(-1)!, tarih: f.tarih };
  if (/^(CEK|ÇEK)/i.test(kb)) return { tur: 'check', no: kb, tarih: f.tarih };
  if (/^NZS/.test(kb)) return { tur: 'receipt', no: kb, tarih: f.tarih, aciklama: 'Serbest meslek makbuzu' };
  return { tur: 'other', no: kb || `FIS-${f.yevmiyeNo}`, tarih: f.tarih, aciklama: kb ? 'Diğer belge' : 'Mahsup fişi' };
}

export function edefterSatirlari(depo: TamDepo, donem: string): EDefterSatiri[] {
  const { bas, bit } = donemAraligi(donem);
  return depo.fisler().filter(f => f.tarih >= bas && f.tarih <= bit).flatMap(f => {
    const b = belgeTuru(depo, f);
    return f.satirlar.map(s => ({ yevmiyeNo: f.yevmiyeNo, tarih: f.tarih, aciklama: f.aciklama, belgeTuru: b.tur, belgeNo: b.no, belgeTarihi: b.tarih, ...(b.aciklama ? { belgeAciklama: b.aciklama } : {}), hesap: s.hesap, hesapAdi: anaHesap(s.hesap)?.ad ?? s.hesap, borc: s.borc, alacak: s.alacak }));
  });
}

export function onKontrol(depo: TamDepo, donem: string): OnKontrol {
  const { bas, bit } = donemAraligi(donem);
  const hatalar: string[] = [], uyarilar: string[] = [];
  const f = firmaOku(depo);
  if (!f) hatalar.push('Firma kartı yok');
  else if (!f.eDefter) hatalar.push('Firma e-Defter kullanıcısı olarak işaretli değil');
  if (!depo.kilitliDonemler().has(donem)) hatalar.push(`${donem} dönemi kilitlenmeden e-Defter oluşturulmaz`);
  const fisler = depo.fisler();
  const donemFis = fisler.filter(x => x.tarih >= bas && x.tarih <= bit);
  if (!donemFis.length) uyarilar.push('Dönemde kayıt yok; boş defter oluşturulacak');
  if (!mizanCikar(fisler, bas, bit).dengede) hatalar.push('Dönem mizanı dengede değil');
  // Tarih sırası: yevmiye numarası büyüdükçe tarih geri gitmemeli (VUK 215, 219)
  const sirali = [...fisler].sort((a, b) => a.yevmiyeNo - b.yevmiyeNo);
  for (let i = 1; i < sirali.length; i++) if (sirali[i]!.tarih < sirali[i - 1]!.tarih && sirali[i]!.tarih >= bas && sirali[i]!.tarih <= bit) uyarilar.push(`#${sirali[i]!.yevmiyeNo} tarihi önceki kayıttan geride; e-Defter madde sırası tarih sırasına göre yeniden numaralanır`);
  for (const x of donemFis) if (!x.kaynakBelge) uyarilar.push(`#${x.yevmiyeNo} kaynak belgesi yok; "diğer" belge türüyle yazılacak`);
  for (const x of edefterSatirlari(depo, donem)) if (!anaHesap(x.hesap)) hatalar.push(`#${x.yevmiyeNo}: ${x.hesap} hesap planında yok`);
  return { gecti: hatalar.length === 0, hatalar, uyarilar: [...new Set(uyarilar)] };
}

const tutar = (k: bigint) => `${k / 100n}.${String(k % 100n).padStart(2, '0')}`;

/**
 * Yevmiye (kebir: 'K') XBRL GL belgesi. e-Defter madde numaraları dönem içinde tarih sırasıyla yeniden verilir
 * (programın yevmiye numarası belge referansı olarak korunur).
 */
export function xbrlGlUret(depo: TamDepo, donem: string, tur: 'Y' | 'K', zaman = new Date()): { xml: string; ozet: string; maddeSayisi: number; gibOnayli: false } {
  const k = onKontrol(depo, donem);
  if (!k.gecti) throw new DefterHatasi('EDEFTER', k.hatalar.join('; '));
  const f = firmaOku(depo)!;
  const { bas, bit } = donemAraligi(donem);
  const satirlar = edefterSatirlari(depo, donem);
  const fisNo = [...new Set(satirlar.map(s => s.yevmiyeNo))].sort((a, b) => {
    const ta = satirlar.find(s => s.yevmiyeNo === a)!.tarih, tb = satirlar.find(s => s.yevmiyeNo === b)!.tarih;
    return ta.localeCompare(tb) || a - b;
  });
  const madde = new Map(fisNo.map((n, i) => [n, i + 1]));
  const sirali = tur === 'Y' ? [...satirlar].sort((a, b) => madde.get(a.yevmiyeNo)! - madde.get(b.yevmiyeNo)!)
    : [...satirlar].sort((a, b) => a.hesap.localeCompare(b.hesap) || madde.get(a.yevmiyeNo)! - madde.get(b.yevmiyeNo)!);
  const gruplar = tur === 'Y' ? fisNo.map(n => sirali.filter(s => s.yevmiyeNo === n)) : [...new Set(sirali.map(s => s.hesap.slice(0, 3)))].map(h => sirali.filter(s => s.hesap.startsWith(h)));
  const detay = (s: EDefterSatiri, i: number) => e('gl-cor:entryDetail', [
    e('gl-cor:lineNumber', String(i + 1)),
    e('gl-cor:account', [e('gl-cor:accountMainID', s.hesap.slice(0, 3)), e('gl-cor:accountMainDescription', anaHesap(s.hesap.slice(0, 3))?.ad ?? s.hesap), ...(s.hesap.length > 3 ? [e('gl-cor:accountSub', [e('gl-cor:accountSubID', s.hesap), e('gl-cor:accountSubDescription', s.hesapAdi)])] : [])]),
    e('gl-cor:amount', tutar(s.borc || s.alacak)),
    e('gl-cor:debitCreditCode', s.borc ? 'D' : 'C'),
    e('gl-cor:postingDate', s.tarih),
    e('gl-cor:documentType', s.belgeTuru),
    ...(s.belgeAciklama ? [e('gl-cor:documentTypeDescription', s.belgeAciklama)] : []),
    e('gl-cor:documentNumber', s.belgeNo),
    e('gl-cor:documentDate', s.belgeTarihi),
    e('gl-cor:detailComment', s.aciklama),
  ]);
  const basliklar = gruplar.map(g => e('gl-cor:entryHeader', [
    e('gl-cor:enteredBy', URUN.ad),
    e('gl-cor:enteredDate', g[0]!.tarih),
    e('gl-cor:entryNumberCounter', String(tur === 'Y' ? madde.get(g[0]!.yevmiyeNo)! : gruplar.indexOf(g) + 1)),
    e('gl-cor:entryComment', tur === 'Y' ? g[0]!.aciklama : `${g[0]!.hesap.slice(0, 3)} ${anaHesap(g[0]!.hesap.slice(0, 3))?.ad ?? ''}`),
    e('gl-bus:totalDebit', tutar(g.reduce((a, s) => a + s.borc, 0n))),
    e('gl-bus:totalCredit', tutar(g.reduce((a, s) => a + s.alacak, 0n))),
    ...g.map(detay),
  ]));
  const xml = '<?xml version="1.0" encoding="UTF-8"?>\n' + e('edefter:defter', [
    e('xbrli:xbrl', [
      e('gl-cor:accountingEntries', [
        e('gl-cor:documentInfo', [
          e('gl-cor:entriesType', tur === 'Y' ? 'journal' : 'ledger'),
          e('gl-cor:uniqueID', `${f.vergiNo}-${donem}-${tur}`),
          e('gl-cor:language', 'iso639:tr'),
          e('gl-cor:creationDate', zaman.toISOString().slice(0, 10)),
          e('gl-bus:periodCoveredStart', bas),
          e('gl-bus:periodCoveredEnd', bit),
        ]),
        e('gl-cor:entityInformation', [
          e('gl-bus:organizationIdentifiers', [e('gl-bus:organizationIdentifier', f.vergiNo), e('gl-bus:organizationDescription', f.unvan)]),
          e('gl-bus:organizationAddress', [e('gl-bus:organizationBuildingNumber', ''), e('gl-bus:organizationAddressStreet', f.adres ?? ''), e('gl-bus:organizationAddressCity', f.il ?? '')]),
        ]),
        ...basliklar,
      ]),
    ], { 'xmlns:xbrli': 'http://www.xbrl.org/2003/instance', 'xmlns:gl-cor': 'http://www.xbrl.org/int/gl/cor/2006-10-25', 'xmlns:gl-bus': 'http://www.xbrl.org/int/gl/bus/2006-10-25' }),
  ], { 'xmlns:edefter': 'http://www.edefter.gov.tr' });
  return { xml, ozet: createHash('sha256').update(xml).digest('hex'), maddeSayisi: fisNo.length, gibOnayli: false };
}

// ── İmza, yükleme, berat ──
export interface MaliMuhur { readonly sahibi: string; imzala(xml: string): Promise<string> }
export interface EDefterGonderici { yukle(paket: { donem: string; yevmiye: string; kebir: string }): Promise<{ beratYevmiye: string; beratKebir: string; zaman: string }> }

export type EDefterDurumu = 'olusturuldu' | 'imzalandi' | 'berat-alindi';
export interface EDefterKaydi { donem: string; durum: EDefterDurumu; yevmiyeOzet: string; kebirOzet: string; olusturan: string; zaman: string; sonGun: string; berat?: { zaman: string; yevmiyeOzet: string; kebirOzet: string } }
const KART = 'edefter';
export const edefterKaydi = (depo: TamDepo, donem: string) => depo.kart<EDefterKaydi>(KART, donem);

/** Berat yükleme son günü: vergi takviminden. */
export function beratSonGunu(f: Pick<Firma, 'defterTuru' | 'hukukiYapi' | 'eDefter'>, donem: string): string {
  const t = vergiTakvimi({ ...f, eDefter: true }, Number(donem.slice(0, 4))).find(x => x.ad === 'e-Defter berat yükleme' && x.donem === donem);
  if (!t) throw new DefterHatasi('TAKVIM', 'e-Defter berat süresi takvimde yok');
  return t.sonGun;
}

/** Dönemi oluşturur, mühürle imzalar ve gönderir. Mali müşavir ya da işletme sahibi yapar; aynı dönem iki kez gönderilmez. */
export async function edefterGonder(depo: TamDepo, donem: string, muhur: MaliMuhur, gonderici: EDefterGonderici, kim: Kullanici, zaman = new Date()): Promise<EDefterKaydi> {
  if (kim.rol !== 'mali-musavir' && kim.rol !== 'sahip') throw new DefterHatasi('YETKI', 'e-Defteri mali müşavir ya da işletme sahibi gönderir');
  if (edefterKaydi(depo, donem)?.durum === 'berat-alindi') throw new DefterHatasi('TEKRAR', `${donem} beratı zaten alındı`);
  const f = firmaOku(depo);
  if (!f) throw new DefterHatasi('FIRMA', 'Firma kartı yok');
  const y = xbrlGlUret(depo, donem, 'Y', zaman), k = xbrlGlUret(depo, donem, 'K', zaman);
  const kayit: EDefterKaydi = { donem, durum: 'olusturuldu', yevmiyeOzet: y.ozet, kebirOzet: k.ozet, olusturan: `${kim.ad} (${kim.rol})`, zaman: zaman.toISOString(), sonGun: beratSonGunu(f, donem) };
  depo.kartYaz(KART, donem, kayit);
  const [iy, ik] = [await muhur.imzala(y.xml), await muhur.imzala(k.xml)];
  depo.kartYaz(KART, donem, { ...kayit, durum: 'imzalandi' });
  const b = await gonderici.yukle({ donem, yevmiye: iy, kebir: ik });
  const son: EDefterKaydi = { ...kayit, durum: 'berat-alindi', berat: { zaman: b.zaman, yevmiyeOzet: createHash('sha256').update(b.beratYevmiye).digest('hex'), kebirOzet: createHash('sha256').update(b.beratKebir).digest('hex') } };
  depo.islemde(() => {
    depo.kartYaz(KART, donem, son);
    depo.denetimEkle({ zaman: zaman.toISOString(), kim: son.olusturan, islem: 'e-Defter berat', ayrinti: `${donem} yevmiye ${y.maddeSayisi} madde` });
  });
  return son;
}
