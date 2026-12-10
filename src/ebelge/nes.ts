import type { Entegrator, EBelgeDurumu, GelenBelge } from './entegrator.ts';
import type { EkBelgeEntegratoru, EkBelgeTuru, EkGonderimSonucu } from './ekbelge.ts';
import { ublCoz } from './ubl.ts';
import { URUN } from '../urun.ts';
import { RestIstemci, xmlEkle, etiketSec, type RestAyarlari, type EtiketAdayi } from './rest.ts';

/**
 * NES Bilişim özel entegratör bağlayıcısı (hizmet: ebelge.gonder-al, araştırma 7). Kullanıcı 2026-12-06'da yedek
 * entegratör olarak seçti (birincil: Nilvera). Müşterinin zaten NES hesabı varsa bu bağlayıcı kullanılır.
 * Kaynak: NES geliştirici portalı (developertest.nes.com.tr) OpenAPI tanımları; okundu 2026-12-06.
 *
 * Uç noktalar (kök: https://apitest.nes.com.tr | https://api.nes.com.tr):
 * - Mükellef sorgusu: GET  /einvoice/v1/users/{vkn}/Pk                 (404 = kayıtlı değil; aliases[].alias)
 * - Kendi etiketimiz: GET  /general/v1/einvoice/aliases/Gb             (isDefault olan gönderici etiketi)
 * - Gönder:           POST /einvoice/v1/uploads/document | /earchive/v1/uploads/document
 *                     multipart: File, SenderAlias, ReceiverAlias, IsDirectSend=true, PreviewType=None, SourceApp, AutoSaveCompany
 * - e-Fatura durum:   GET  /einvoice/v1/outgoing/invoices/{uuid}       (outgoingStatus, documentAnswer)
 * - e-Arşiv durum:    GET  /earchive/v1/invoices/{uuid}                (archiveDocumentStatus, isCanceled)
 * - Gelen liste:      GET  /einvoice/v1/incoming/invoices?sort&page&pageSize&startCreateDate&endCreateDate
 * - Gelen XML:        GET  /einvoice/v1/incoming/invoices/{uuid}/xml
 * - Kabul/red:        POST /einvoice/v1/incoming/invoices/{uuid}/documentAnswer {incomingInvoiceAnswerParameter: KABUL|RED, answerNote}
 *
 * Gerçek NES test ortamında 2026-12-09 denendi: mükellef sorgusu, e-Fatura ve e-Arşiv yükleme, durum, gelen liste.
 * Öğrenilenler: mükerrer gönderim 409 değil 422 + hata kodu "422-15 RECORD_EXISTS" (ayrıntı: "belge no | ETTN") döner;
 * aynı belge numarası farklı ETTN ile de bu kodu alır. e-Arşiv UBL'inde SEND_TYPE yoksa şematron hatası (1150) döner.
 */
export interface NesAyarlari extends RestAyarlari {
  /** Firmanın gönderici birim etiketi (urn:mail:defaultgb@...). Verilmezse NES'ten varsayılanı alınır. */
  gondericiEtiketi?: string;
  /** NES'e bildirilen kaynak uygulama adı */
  kaynakUygulama?: string;
  gelenGeriGun?: number;
}

export const NES_ADRES = { test: 'https://apitest.nes.com.tr', canli: 'https://api.nes.com.tr' } as const;

interface KullaniciBilgisi { identifier?: string; title?: string; aliases?: { alias: string; type?: string; creationTime?: string }[] }
interface HesapEtiketi { id: string; alias: string; isDefault: boolean }
interface GidenDetay { outgoingStatus?: string; documentAnswer?: string }
interface ArsivDetay { archiveDocumentStatus?: string; isCanceled?: boolean; errorDescription?: string }
interface GelenOzet { id: string; createdAt?: string; issueDate?: string }
interface Sayfa<T> { page: number; pageSize: number; totalCount: number; data: T[] }

const NES_HATA = new Set(['ErrorHasBeenDetectedInEnvelopeByGib', 'EnvelopeCouldNotTransferredToReceiverByGib', 'ErrorHasBeenDetectedInEnvelopeByReceiver', 'FileNotFound', 'XmlParseError']);

/** NES giden e-Fatura durumunu Denk durumuna çevirir. */
export function nesEFaturaDurumu(d: GidenDetay): EBelgeDurumu {
  if (d.outgoingStatus && NES_HATA.has(d.outgoingStatus)) return 'hata';
  if (d.documentAnswer === 'Accepted') return 'kabul';
  if (d.documentAnswer === 'Rejected') return 'red';
  if (d.outgoingStatus === 'EnvelopeHasBeenTransferredToReceiverSuccessfully') return 'teslim';
  return 'gonderildi';
}

/** NES e-Arşiv durumunu Denk durumuna çevirir. */
export function nesEArsivDurumu(d: ArsivDetay): EBelgeDurumu {
  if (d.isCanceled) return 'iptal';
  if (d.archiveDocumentStatus === 'Signed') return 'teslim';
  if (d.archiveDocumentStatus && ['Error', 'XmlFileDoesNotExist', 'XmlParseError'].includes(d.archiveDocumentStatus)) return 'hata';
  return 'gonderildi';
}

/** 422 cevabında "422-15 RECORD_EXISTS" varsa ayrıntısını ("belge no | ETTN") döner. */
async function nesKayitVar(r: Response): Promise<string | undefined> {
  const j = await r.json().catch(() => undefined) as { errors?: { code?: string; description?: string; detail?: string }[] } | undefined;
  const e = j?.errors?.find(x => x.code === '422-15' || x.description === 'RECORD_EXISTS');
  return e ? (e.detail ?? 'RECORD_EXISTS') : undefined;
}

/** NES giden e-İrsaliye durumu: zarf durumu e-Fatura ile aynı; alıcı yanıtı (ReceiptAdvice) verdiyse kabul sayılır. */
export function nesIrsaliyeDurumu(d: { outgoingStatus?: string; despatchAnswer?: string }): EBelgeDurumu {
  if (d.outgoingStatus && NES_HATA.has(d.outgoingStatus)) return 'hata';
  if (d.despatchAnswer === 'Answered') return 'kabul';
  if (d.outgoingStatus === 'EnvelopeHasBeenTransferredToReceiverSuccessfully') return 'teslim';
  return 'gonderildi';
}

const NES_EK_KOK: Record<EkBelgeTuru, string> = { 'e-irsaliye': 'edespatch', 'e-smm': 'esmm', 'e-mm': 'emm' };

export class NesEntegratoru implements Entegrator, EkBelgeEntegratoru {
  readonly ad: string;
  private readonly http: RestIstemci;
  private readonly geriGun: number;
  private readonly kaynak: string;
  private gonderici: string | undefined;
  private irsaliyeGonderici: string | undefined;
  private readonly irsaliyeEtiketleri = new Map<string, string>();
  private readonly etiketler = new Map<string, string>();
  private readonly secici: NesAyarlari['etiketSec'];

  constructor(ayar: NesAyarlari) {
    const ortam = ayar.ortam ?? 'test';
    this.ad = `NES Bilişim (${ortam === 'canli' ? 'canlı' : 'test'})`;
    this.http = new RestIstemci('NES', NES_ADRES[ortam], ayar.anahtar, ayar);
    this.geriGun = ayar.gelenGeriGun ?? 30;
    this.kaynak = ayar.kaynakUygulama ?? URUN.kisaAd;
    this.gonderici = ayar.gondericiEtiketi;
    this.secici = ayar.etiketSec;
  }

  async kayitliKullanici(vkn: string): ReturnType<Entegrator['kayitliKullanici']> {
    const k = await this.http.jsonYoksaBos<KullaniciBilgisi>(`/einvoice/v1/users/${encodeURIComponent(vkn)}/Pk`, 'mükellef sorgusu');
    const adaylar: EtiketAdayi[] = (k?.aliases ?? []).filter(a => a.alias)
      .map(a => (a.creationTime ? { etiket: a.alias, olusturma: a.creationTime } : { etiket: a.alias }));
    if (!k || !adaylar.length) return { kayitli: false };
    const etiket = this.secici?.(vkn, adaylar, 'fatura') ?? etiketSec(adaylar)!;
    this.etiketler.set(vkn, etiket);
    return { kayitli: true, etiket, adaylar: adaylar.map(a => a.etiket), ...(k.title ? { unvan: k.title } : {}) };
  }

  private async gondericiEtiketi(): Promise<string> {
    if (this.gonderici) return this.gonderici;
    const liste = (await this.http.json<HesapEtiketi[]>('/general/v1/einvoice/aliases/Gb', 'hesap etiketleri')) ?? [];
    const sec = liste.find(a => a.isDefault) ?? liste[0];
    if (!sec) throw new Error('NES hesabında gönderici birim etiketi (GB) yok; firma e-Fatura başvurusu tamamlanmamış olabilir');
    return (this.gonderici = sec.alias);
  }

  async gonder(xml: string, ettn: string, tur: 'e-fatura' | 'e-arsiv') {
    const form = new FormData();
    xmlEkle(form, 'File', xml, ettn);
    form.append('IsDirectSend', 'true');
    form.append('PreviewType', 'None');
    form.append('SourceApp', this.kaynak);
    form.append('AutoSaveCompany', 'false');
    if (tur === 'e-fatura') {
      form.append('SenderAlias', await this.gondericiEtiketi());
      const vkn = ublCoz(xml).alici.vkn;
      const etiket = this.etiketler.get(vkn) ?? (vkn ? (await this.kayitliKullanici(vkn)).etiket : undefined);
      if (etiket) form.append('ReceiverAlias', etiket);
    }
    const r = await this.http.istek(`/${tur === 'e-arsiv' ? 'earchive' : 'einvoice'}/v1/uploads/document`, { method: 'POST', body: form });
    if (r.status === 422) {
      const kayitVar = await nesKayitVar(r.clone());
      if (kayitVar) {
        if (kayitVar.toLowerCase().includes(ettn.toLowerCase())) return { basarili: false, mukerrer: true, mesaj: `NES bu belgeyi zaten almış (${kayitVar})` };
        return { basarili: false, mesaj: `Bu fatura numarası NES'te başka bir belgede kullanılmış (${kayitVar}); fatura numarası serisi kontrol edilmeli` };
      }
    }
    const j = r.ok ? await r.clone().json().catch(() => ({})) as { uuid?: string; documentNumber?: string } : {};
    return this.http.gonderimSonucu(r, ettn, j.uuid, j.documentNumber);
  }

  async durum(ettn: string): Promise<EBelgeDurumu | undefined> {
    const u = encodeURIComponent(ettn);
    const ef = await this.http.jsonYoksaBos<GidenDetay>(`/einvoice/v1/outgoing/invoices/${u}`, 'durum sorgusu');
    if (ef) return nesEFaturaDurumu(ef);
    const ea = await this.http.jsonYoksaBos<ArsivDetay>(`/earchive/v1/invoices/${u}`, 'e-Arşiv durum sorgusu');
    return ea ? nesEArsivDurumu(ea) : undefined;
  }

  async gelenler(sonra?: string, simdi = new Date()): Promise<GelenBelge[]> {
    const bas = sonra ?? new Date(simdi.getTime() - this.geriGun * 86_400_000).toISOString();
    const sonuc: GelenBelge[] = [];
    const boyut = 100;
    for (let sayfa = 1; ; sayfa++) {
      const q = new URLSearchParams({ sort: 'CreatedAt asc', page: String(sayfa), pageSize: String(boyut), startCreateDate: bas, endCreateDate: simdi.toISOString() });
      const s = await this.http.json<Sayfa<GelenOzet>>(`/einvoice/v1/incoming/invoices?${q}`, 'gelen fatura listesi');
      for (const g of s.data ?? []) {
        const geldi = g.createdAt ?? g.issueDate ?? simdi.toISOString();
        if (sonra && geldi <= sonra) continue;
        const r = await this.http.istek(`/einvoice/v1/incoming/invoices/${encodeURIComponent(g.id)}/xml`, { headers: { Accept: 'application/xml, text/plain' } });
        // Tek belgenin XML'i alınamazsa bütün liste durmaz; o belge hatalı döner ve sonraki çekimde yeniden istenir.
        if (!r.ok) { sonuc.push({ ettn: g.id, xml: '', geldi, hata: (await this.http.hata(r, 'gelen XML')).message }); continue; }
        sonuc.push({ ettn: g.id, xml: await r.text(), geldi });
      }
      if (!s.data?.length || sayfa * boyut >= (s.totalCount ?? 0)) break;
    }
    return sonuc;
  }

  async yanit(ettn: string, kabul: boolean, gerekce?: string) {
    await this.http.json<unknown>(`/einvoice/v1/incoming/invoices/${encodeURIComponent(ettn)}/documentAnswer`, 'fatura yanıtı', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ incomingInvoiceAnswerParameter: kabul ? 'KABUL' : 'RED', answerNote: gerekce ?? '' }),
    });
  }

  // --- e-İrsaliye, e-SMM, e-MM (ekbelge.ts). Uçlar NES OpenAPI tanımlarından (edespatch, esmm, emm v1; okundu 2026-12-09).

  /** GET /edespatch/v1/users/{vkn}/Pk: 404 = e-İrsaliye kayıtlı değil */
  async irsaliyeKayitli(vkn: string) {
    const k = await this.http.jsonYoksaBos<KullaniciBilgisi>(`/edespatch/v1/users/${encodeURIComponent(vkn)}/Pk`, 'e-İrsaliye mükellef sorgusu');
    const adaylar: EtiketAdayi[] = (k?.aliases ?? []).filter(a => a.alias).map(a => (a.creationTime ? { etiket: a.alias, olusturma: a.creationTime } : { etiket: a.alias }));
    if (!k || !adaylar.length) return { kayitli: false };
    const etiket = this.secici?.(vkn, adaylar, 'irsaliye') ?? etiketSec(adaylar)!;
    this.irsaliyeEtiketleri.set(vkn, etiket);
    return { kayitli: true, etiket, adaylar: adaylar.map(a => a.etiket), ...(k.title ? { unvan: k.title } : {}) };
  }

  private async irsaliyeGondericiEtiketi(): Promise<string> {
    if (this.irsaliyeGonderici) return this.irsaliyeGonderici;
    const liste = (await this.http.json<HesapEtiketi[]>('/general/v1/edespatch/aliases/Gb', 'e-İrsaliye hesap etiketleri')) ?? [];
    const sec = liste.find(a => a.isDefault) ?? liste[0];
    if (!sec) throw new Error('NES hesabında e-İrsaliye gönderici etiketi (GB) yok; firma e-İrsaliye başvurusu tamamlanmamış olabilir');
    return (this.irsaliyeGonderici = sec.alias);
  }

  /** POST /{edespatch|esmm|emm}/v1/uploads/document (multipart). Mükerrer: 422 + 422-15 RECORD_EXISTS. */
  async ekBelgeGonder(tur: EkBelgeTuru, xml: string, ettn: string, aliciEtiketi?: string): Promise<EkGonderimSonucu> {
    const form = new FormData();
    xmlEkle(form, 'File', xml, ettn);
    form.append('IsDirectSend', 'true');
    form.append('PreviewType', 'None');
    form.append('SourceApp', this.kaynak);
    form.append('AutoSaveCompany', 'false');
    if (tur === 'e-irsaliye') {
      form.append('SenderAlias', await this.irsaliyeGondericiEtiketi());
      if (aliciEtiketi) form.append('ReceiverAlias', aliciEtiketi);
    }
    const r = await this.http.istek(`/${NES_EK_KOK[tur]}/v1/uploads/document`, { method: 'POST', body: form });
    if (r.status === 422) {
      const kayitVar = await nesKayitVar(r.clone());
      if (kayitVar) {
        if (kayitVar.toLowerCase().includes(ettn.toLowerCase())) return { basarili: false, mukerrer: true, mesaj: `NES bu belgeyi zaten almış (${kayitVar})` };
        return { basarili: false, mesaj: `Bu belge numarası NES'te başka bir belgede kullanılmış (${kayitVar}); numara serisi kontrol edilmeli` };
      }
    }
    const j = r.ok ? await r.clone().json().catch(() => ({})) as { uuid?: string; documentNumber?: string } : {};
    return this.http.gonderimSonucu(r, ettn, j.uuid, j.documentNumber);
  }

  /** e-İrsaliye: GET /edespatch/v1/outgoing/despatches/{uuid}; e-MM: GET /emm/v1/vouchers/{uuid}; e-SMM: GET /esmm/v1/vouchers?uuid= */
  async ekBelgeDurumu(tur: EkBelgeTuru, ettn: string): Promise<EBelgeDurumu | undefined> {
    const u = encodeURIComponent(ettn);
    if (tur === 'e-irsaliye') {
      const d = await this.http.jsonYoksaBos<{ outgoingStatus?: string; despatchAnswer?: string }>(`/edespatch/v1/outgoing/despatches/${u}`, 'e-İrsaliye durum sorgusu');
      return d ? nesIrsaliyeDurumu(d) : undefined;
    }
    if (tur === 'e-mm') {
      const d = await this.http.jsonYoksaBos<ArsivDetay>(`/emm/v1/vouchers/${u}`, 'e-MM durum sorgusu');
      return d ? nesEArsivDurumu(d) : undefined;
    }
    const s = await this.http.jsonYoksaBos<Sayfa<ArsivDetay>>(`/esmm/v1/vouchers?uuid=${u}&page=1&pageSize=1`, 'e-SMM durum sorgusu');
    const d = s?.data?.[0];
    return d ? nesEArsivDurumu(d) : undefined;
  }
}
