import { randomUUID } from 'node:crypto';
import { DefterHatasi, type Kullanici } from '../cekirdek/defter.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { faturaOku, faturaIptali } from '../belge/fatura.ts';
import { firmaOku } from '../kartlar/firma.ts';
import { cariOku } from '../kartlar/cari.ts';
import { ublUret, ublCoz, type OkunanFatura } from './ubl.ts';

/**
 * e-Belge gönderme ve alma (hizmet: ebelge.gonder-al). GİB'e doğrudan değil, izinli özel entegratör üzerinden
 * (araştırma 7: entegratör seçimi). Program entegratörü bu arayüzle görür; gerçek entegratör bağlantısı sözleşme ve
 * API bilgisi gelince yazılır, o zamana kadar TestEntegratoru kullanılır.
 *
 * Kurallar:
 * - Her faturaya bir kez ETTN (UUID) verilir, değişmez; gönderilmiş belge yeniden gönderilmez.
 * - Ticari faturada alıcı 8 gün içinde kabul/red yanıtı verebilir (VUK GT 509, doğrulanacak); süre dolunca kabul sayılır.
 * - İptal edilmiş fatura gönderilmez; gönderilmiş e-Fatura iptali GİB portalı/itiraz yoluyla (araştırma 3).
 * - Gelen e-Fatura doğrudan deftere yazılmaz; belge kuyruğuna onay bekleyen olarak düşer.
 */
export type EBelgeDurumu = 'hazir' | 'gonderildi' | 'teslim' | 'kabul' | 'red' | 'hata' | 'iptal';

export interface EBelgeKaydi {
  faturaNo: string;
  ettn: string;
  belgeTuru: 'e-fatura' | 'e-arsiv';
  durum: EBelgeDurumu;
  xml: string;
  gecmis: { zaman: string; durum: EBelgeDurumu; aciklama?: string }[];
}

export interface GelenBelge { ettn: string; xml: string; geldi: string }

/** Özel entegratör bağlantı arayüzü. */
export interface Entegrator {
  readonly ad: string;
  /** VKN/TCKN GİB e-Fatura kayıtlı kullanıcısı mı? (posta kutusu etiketiyle) */
  kayitliKullanici(vkn: string): Promise<{ kayitli: boolean; etiket?: string }>;
  gonder(xml: string, ettn: string, tur: 'e-fatura' | 'e-arsiv'): Promise<{ basarili: boolean; mesaj?: string }>;
  durum(ettn: string): Promise<EBelgeDurumu>;
  gelenler(sonra?: string): Promise<GelenBelge[]>;
  yanit(ettn: string, kabul: boolean, gerekce?: string): Promise<void>;
}

/** Test ve geliştirme entegratörü: bellekte çalışır, hiçbir yere göndermez. */
export class TestEntegratoru implements Entegrator {
  readonly ad = 'Test (gönderim yapmaz)';
  readonly giden = new Map<string, { xml: string; durum: EBelgeDurumu }>();
  readonly gelen: GelenBelge[] = [];
  readonly kayitli = new Set<string>();
  async kayitliKullanici(vkn: string) { return this.kayitli.has(vkn) ? { kayitli: true, etiket: `urn:mail:defaultpk@${vkn}` } : { kayitli: false }; }
  async gonder(xml: string, ettn: string) { if (this.giden.has(ettn)) return { basarili: false, mesaj: 'ETTN zaten gönderildi' }; this.giden.set(ettn, { xml, durum: 'teslim' }); return { basarili: true }; }
  async durum(ettn: string) { return this.giden.get(ettn)?.durum ?? 'hata'; }
  async gelenler(sonra?: string) { return this.gelen.filter(g => !sonra || g.geldi > sonra); }
  async yanit() {}
}

const KART = 'ebelge', GELEN = 'ebelge-gelen';
export const ebelgeOku = (depo: TamDepo, faturaNo: string) => depo.kart<EBelgeKaydi>(KART, faturaNo);
export const ebelgeler = (depo: TamDepo, durum?: EBelgeDurumu) => depo.kartlar<EBelgeKaydi>(KART).filter(b => !durum || b.durum === durum);

/** Kesinleşmiş satış faturası için UBL üretir ve ETTN verir (bir kez). */
export function ebelgeHazirla(depo: TamDepo, faturaNo: string, kim: Kullanici, zaman = new Date()): EBelgeKaydi {
  const var_ = ebelgeOku(depo, faturaNo);
  if (var_) return var_;
  const f = faturaOku(depo, faturaNo);
  if (!f || f.tur !== 'satis' || !f.belgeTuru) throw new DefterHatasi('BULUNAMADI', `Satış faturası yok: ${faturaNo}`);
  if (faturaIptali(depo, faturaNo)) throw new DefterHatasi('IPTAL', `${faturaNo} iptal edilmiş; gönderilemez`);
  const firma = firmaOku(depo);
  if (!firma) throw new DefterHatasi('FIRMA', 'Firma bilgileri girilmeden e-belge üretilemez');
  if (f.belgeTuru === 'e-fatura' && !firma.eFatura) throw new DefterHatasi('FIRMA', 'Firma e-Fatura mükellefi olarak tanımlı değil');
  const alici = cariOku(depo, f.cariKodu)!;
  const ettn = randomUUID();
  const kayit: EBelgeKaydi = { faturaNo, ettn, belgeTuru: f.belgeTuru, durum: 'hazir', xml: ublUret(f, firma, alici, { ettn, saat: zaman.toISOString().slice(11, 19) }), gecmis: [{ zaman: zaman.toISOString(), durum: 'hazir' }] };
  depo.kartYaz(KART, faturaNo, kayit);
  depo.denetimEkle({ zaman: zaman.toISOString(), kim: `${kim.ad} (${kim.rol})`, islem: 'e-belge hazırlandı', ayrinti: `${faturaNo} · ETTN ${ettn}` });
  return kayit;
}

function durumYaz(depo: TamDepo, k: EBelgeKaydi, durum: EBelgeDurumu, zaman: Date, aciklama?: string) {
  const yeni = { ...k, durum, gecmis: [...k.gecmis, { zaman: zaman.toISOString(), durum, ...(aciklama ? { aciklama } : {}) }] };
  depo.kartYaz(KART, k.faturaNo, yeni);
  return yeni;
}

/** Hazır belgeyi entegratöre gönderir. Gönderilmiş belge tekrar gönderilmez; hata durumundaki yeniden denenebilir. */
export async function ebelgeGonder(depo: TamDepo, ent: Entegrator, faturaNo: string, kim: Kullanici, zaman = new Date()): Promise<EBelgeKaydi> {
  const k = ebelgeHazirla(depo, faturaNo, kim, zaman);
  if (k.durum !== 'hazir' && k.durum !== 'hata') throw new DefterHatasi('GONDERILDI', `${faturaNo} zaten gönderildi (${k.durum})`);
  const f = faturaOku(depo, faturaNo)!;
  if (f.belgeTuru === 'e-fatura' && f.cariVergiNo) {
    const ku = await ent.kayitliKullanici(f.cariVergiNo);
    if (!ku.kayitli) return durumYaz(depo, k, 'hata', zaman, 'Alıcı e-Fatura kayıtlı kullanıcısı değil; cari kartı e-Arşiv olarak düzeltilip yeni fatura kesilmeli');
  }
  const r = await ent.gonder(k.xml, k.ettn, k.belgeTuru);
  return durumYaz(depo, k, r.basarili ? 'gonderildi' : 'hata', zaman, r.mesaj);
}

/** Gönderilmiş belgelerin durumunu entegratörden günceller. */
export async function durumlariGuncelle(depo: TamDepo, ent: Entegrator, zaman = new Date()): Promise<number> {
  let n = 0;
  for (const k of ebelgeler(depo).filter(b => b.durum === 'gonderildi' || b.durum === 'teslim')) {
    const d = await ent.durum(k.ettn);
    if (d !== k.durum) { durumYaz(depo, k, d, zaman); n++; }
  }
  return n;
}

/** Gelen e-Faturaları çeker ve okur; tekrar gelen ETTN atlanır. Kayıt belge kuyruğu modülünce yapılır. */
export async function gelenleriCek(depo: TamDepo, ent: Entegrator): Promise<{ yeni: OkunanFatura[]; hatali: { ettn: string; hata: string }[] }> {
  const yeni: OkunanFatura[] = [], hatali: { ettn: string; hata: string }[] = [];
  for (const g of await ent.gelenler()) {
    if (depo.kart(GELEN, g.ettn)) continue;
    try {
      const o = ublCoz(g.xml);
      depo.kartYaz(GELEN, g.ettn, { ettn: g.ettn, geldi: g.geldi, okunan: o, xml: g.xml });
      yeni.push(o);
    } catch (e) { hatali.push({ ettn: g.ettn, hata: (e as Error).message }); }
  }
  return { yeni, hatali };
}

/** Ticari faturaya kabul/red yanıtı (süre: kural tablosu; varsayılan 8 gün, doğrulanacak). */
export async function ticariYanit(depo: TamDepo, ent: Entegrator, ettn: string, kabul: boolean, gerekce: string | undefined, kim: Kullanici, zaman = new Date(), sureGun = 8) {
  const g = depo.kart<{ ettn: string; geldi: string; okunan: OkunanFatura }>(GELEN, ettn);
  if (!g) throw new DefterHatasi('BULUNAMADI', `Gelen belge yok: ${ettn}`);
  if (g.okunan.senaryo !== 'TICARIFATURA') throw new DefterHatasi('SENARYO', 'Yalnız ticari faturaya kabul/red yanıtı verilir');
  if (!kabul && !gerekce?.trim()) throw new DefterHatasi('GEREKCE', 'Red için gerekçe zorunlu');
  const gecen = (zaman.getTime() - Date.parse(g.geldi)) / 86_400_000;
  if (gecen > sureGun) throw new DefterHatasi('SURE', `${sureGun} günlük yanıt süresi geçti; fatura kabul edilmiş sayılır`);
  await ent.yanit(ettn, kabul, gerekce);
  depo.denetimEkle({ zaman: zaman.toISOString(), kim: `${kim.ad} (${kim.rol})`, islem: kabul ? 'e-fatura kabul' : 'e-fatura red', ayrinti: `${g.okunan.no} · ${gerekce ?? ''}` });
}
