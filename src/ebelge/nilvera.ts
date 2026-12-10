import type { Entegrator, EBelgeDurumu, GelenBelge } from './entegrator.ts';
import type { EkBelgeEntegratoru, EkBelgeTuru, EkGonderimSonucu } from './ekbelge.ts';
import { ublCoz } from './ubl.ts';
import { RestIstemci, xmlEkle, type RestAyarlari } from './rest.ts';

/**
 * Nilvera özel entegratör bağlayıcısı (hizmet: ebelge.gonder-al, araştırma 7). Kullanıcı 2026-12-06'da birincil
 * entegratör olarak seçti; yedeği NES (nes.ts).
 * Kaynak: https://developer.nilvera.com (REST, OpenAPI, Bearer API anahtarı; okundu 2026-12-06).
 *
 * Uç noktalar:
 * - Mükellef sorgusu: GET  /general/GlobalCompany/Check/TaxNumber/{vkn}?globalUserType=Invoice  (404 = kayıtlı değil)
 * - e-Fatura gönder:  POST /einvoice/Send/Xml?Alias=<alıcı posta kutusu>   (multipart, alan `file`)
 * - e-Arşiv gönder:   POST /earchive/Send/Xml                              (multipart, alan `file`)
 * - e-Fatura durum:   GET  /einvoice/Sale/{UUID}/Status
 * - e-Arşiv durum:    GET  /earchive/Invoices/{UUID}/Status
 * - Gelen liste:      GET  /einvoice/Purchase?StartDate&EndDate&DateFilterType&Page&PageSize
 * - Gelen XML:        GET  /einvoice/Purchase/{UUID}/xml
 * - Kabul/red:        POST /einvoice/Purchase/SendAnswer {UUID, AnswerCode: approved|rejected, RejectNote}
 *
 * Doğrulanmamış (test hesabıyla denenecek): durum kodlarının anlamı, gelen XML'in ham metin dönmesi,
 * mükellef sorgusundaki `Name` alanının posta kutusu etiketi olduğu.
 */
export interface NilveraAyarlari extends RestAyarlari {
  /** Gelen faturalar için `sonra` verilmezse kaç gün geriye bakılır */
  gelenGeriGun?: number;
}

export const NILVERA_ADRES = { test: 'https://apitest.nilvera.com', canli: 'https://api.nilvera.com' } as const;

interface Mukellef { TaxNumber?: string | null; Title?: string | null; Name?: string | null; Type?: string | null; DocumentType?: string | null }
interface Sayfa<T> { Page: number; PageSize: number; TotalCount: number; TotalPages: number; Content: T[] }
interface GelenOzet { UUID: string; CreatedDate?: string; EnvelopeDate?: string; IssueDate?: string }
interface EFaturaDurumu { InvoiceStatus?: { Code?: string; Description?: string | null }; Answer?: { AnswerCode?: string } }
interface EArsivDurumu { StatusCode?: string; StatusDetail?: string | null; CancelStatus?: boolean }

/** Nilvera e-Fatura durumunu Denk durumuna çevirir. */
export function nilveraEFaturaDurumu(d: EFaturaDurumu): EBelgeDurumu {
  const kod = d.InvoiceStatus?.Code, cevap = d.Answer?.AnswerCode;
  if (kod === 'error') return 'hata';
  if (cevap === 'approved' || cevap === 'documentAnsweredAutomatically') return 'kabul';
  if (cevap === 'rejected') return 'red';
  if (kod === 'succeed') return 'teslim';
  return 'gonderildi';
}

/** Nilvera e-Arşiv durumunu Denk durumuna çevirir. */
export function nilveraEArsivDurumu(d: EArsivDurumu): EBelgeDurumu {
  if (d.CancelStatus) return 'iptal';
  if (d.StatusCode === 'error') return 'hata';
  if (d.StatusCode === 'succeed') return 'teslim';
  return 'gonderildi';
}

/** Nilvera giden e-İrsaliye durumu (GET /edespatch/Sale/{UUID}/Status): DespatchStatus.Code ve alıcı yanıtı. */
export function nilveraIrsaliyeDurumu(d: { DespatchStatus?: { Code?: string }; Answer?: { AnswerCode?: string } }): EBelgeDurumu {
  const kod = d.DespatchStatus?.Code, cevap = d.Answer?.AnswerCode;
  if (kod === 'error') return 'hata';
  if (cevap && !['unknown', 'waiting', 'none'].includes(cevap.toLowerCase())) return 'kabul';
  if (kod === 'succeed') return 'teslim';
  return 'gonderildi';
}

const NILVERA_EK: Record<EkBelgeTuru, { gonder: string; durum: (u: string) => string }> = {
  'e-irsaliye': { gonder: '/edespatch/Send/Xml', durum: u => `/edespatch/Sale/${u}/Status` },
  'e-smm': { gonder: '/evoucher/Send/Xml', durum: u => `/evoucher/Vouchers/${u}/Status` },
  'e-mm': { gonder: '/eproducer/Send/Xml', durum: u => `/eproducer/Producers/${u}/Status` },
};

export class NilveraEntegratoru implements Entegrator, EkBelgeEntegratoru {
  readonly ad: string;
  private readonly http: RestIstemci;
  private readonly geriGun: number;
  /** VKN → alıcı posta kutusu etiketi */
  private readonly etiketler = new Map<string, string>();
  private readonly secici: NilveraAyarlari['etiketSec'];

  constructor(ayar: NilveraAyarlari) {
    this.secici = ayar.etiketSec;
    const ortam = ayar.ortam ?? 'test';
    this.ad = `Nilvera (${ortam === 'canli' ? 'canlı' : 'test'})`;
    this.http = new RestIstemci('Nilvera', NILVERA_ADRES[ortam], ayar.anahtar, ayar);
    this.geriGun = ayar.gelenGeriGun ?? 30;
  }

  async kayitliKullanici(vkn: string): ReturnType<Entegrator['kayitliKullanici']> {
    const liste = (await this.http.jsonYoksaBos<Mukellef[]>(`/general/GlobalCompany/Check/TaxNumber/${encodeURIComponent(vkn)}?globalUserType=Invoice`, 'mükellef sorgusu')) ?? [];
    if (!liste.length) return { kayitli: false };
    const sec = this.etiketBelirle(vkn, liste);
    const unvan = liste.find(m => m.Title)?.Title ?? undefined;
    if (sec) { this.etiketler.set(vkn, sec); return { kayitli: true, etiket: sec, adaylar: liste.filter(m => m.Name).map(m => m.Name!), ...(unvan ? { unvan } : {}) }; }
    return { kayitli: true, ...(unvan ? { unvan } : {}) };
  }

  /** Birden çok posta kutusu olabilir: kullanıcının seçtiği (secici), yoksa "defaultpk", yoksa PK türü, yoksa ilki. */
  private etiketBelirle(vkn: string, liste: Mukellef[], tur: 'fatura' | 'irsaliye' = 'fatura'): string | undefined {
    const etiketli = liste.filter(m => m.Name);
    const secilen = this.secici?.(vkn, etiketli.map(m => ({ etiket: m.Name! })), tur);
    if (secilen) return secilen;
    return (etiketli.find(m => /defaultpk/i.test(m.Name!)) ?? etiketli.find(m => (m.Type ?? '').toUpperCase() === 'PK') ?? etiketli[0])?.Name ?? undefined;
  }

  async gonder(xml: string, ettn: string, tur: 'e-fatura' | 'e-arsiv') {
    let yol = tur === 'e-arsiv' ? '/earchive/Send/Xml' : '/einvoice/Send/Xml';
    if (tur === 'e-fatura') {
      const vkn = ublCoz(xml).alici.vkn;
      const etiket = this.etiketler.get(vkn) ?? (vkn ? (await this.kayitliKullanici(vkn)).etiket : undefined);
      if (etiket) yol += `?Alias=${encodeURIComponent(etiket)}`;
    }
    const form = new FormData();
    xmlEkle(form, 'file', xml, ettn);
    const r = await this.http.istek(yol, { method: 'POST', body: form });
    const j = r.ok ? await r.clone().json().catch(() => ({})) as { UUID?: string; InvoiceNumber?: string | null } : {};
    return this.http.gonderimSonucu(r, ettn, j.UUID, j.InvoiceNumber ?? undefined);
  }

  async durum(ettn: string): Promise<EBelgeDurumu | undefined> {
    const u = encodeURIComponent(ettn);
    const ef = await this.http.jsonYoksaBos<EFaturaDurumu>(`/einvoice/Sale/${u}/Status`, 'durum sorgusu');
    if (ef) return nilveraEFaturaDurumu(ef);
    const ea = await this.http.jsonYoksaBos<EArsivDurumu>(`/earchive/Invoices/${u}/Status`, 'e-Arşiv durum sorgusu');
    return ea ? nilveraEArsivDurumu(ea) : undefined;
  }

  async gelenler(sonra?: string, simdi = new Date()): Promise<GelenBelge[]> {
    const bas = sonra ?? new Date(simdi.getTime() - this.geriGun * 86_400_000).toISOString();
    const sonuc: GelenBelge[] = [];
    for (let sayfa = 1; ; sayfa++) {
      const q = new URLSearchParams({ StartDate: bas, EndDate: simdi.toISOString(), DateFilterType: 'CreatedDate', Page: String(sayfa), PageSize: '100' });
      const s = await this.http.json<Sayfa<GelenOzet>>(`/einvoice/Purchase?${q}`, 'gelen fatura listesi');
      for (const g of s.Content ?? []) {
        const geldi = g.CreatedDate ?? g.EnvelopeDate ?? g.IssueDate ?? simdi.toISOString();
        if (sonra && geldi <= sonra) continue;
        const r = await this.http.istek(`/einvoice/Purchase/${encodeURIComponent(g.UUID)}/xml`, { headers: { Accept: 'application/xml, text/plain' } });
        // Tek belgenin XML'i alınamazsa bütün liste durmaz; o belge hatalı döner ve sonraki çekimde yeniden istenir.
        if (!r.ok) { sonuc.push({ ettn: g.UUID, xml: '', geldi, hata: (await this.http.hata(r, 'gelen XML')).message }); continue; }
        sonuc.push({ ettn: g.UUID, xml: await r.text(), geldi });
      }
      if (!s.TotalPages || sayfa >= s.TotalPages) break;
    }
    return sonuc;
  }

  async yanit(ettn: string, kabul: boolean, gerekce?: string) {
    await this.http.json<unknown>('/einvoice/Purchase/SendAnswer', 'fatura yanıtı', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ UUID: ettn, AnswerCode: kabul ? 'approved' : 'rejected', RejectNote: kabul ? null : (gerekce ?? null) }),
    });
  }

  // --- e-İrsaliye, e-SMM, e-MM (ekbelge.ts). Kaynak: developer.nilvera.com E-İRSALİYE, E-SMM, E-MM API (okundu 2026-12-09).
  // Mükellef sorgusu globalUserType=DespatchAdvice; gönderim POST .../Send/Xml (multipart `file`, irsaliyede ?Alias=);
  // durum GET .../Status (StatusCode unknown|waiting|succeed|error, CancelStatus). Test hesabıyla henüz denenmedi.

  async irsaliyeKayitli(vkn: string) {
    const liste = (await this.http.jsonYoksaBos<Mukellef[]>(`/general/GlobalCompany/Check/TaxNumber/${encodeURIComponent(vkn)}?globalUserType=DespatchAdvice`, 'e-İrsaliye mükellef sorgusu')) ?? [];
    if (!liste.length) return { kayitli: false };
    const sec = this.etiketBelirle(vkn, liste, 'irsaliye');
    return sec ? { kayitli: true, etiket: sec, adaylar: liste.filter(m => m.Name).map(m => m.Name!) } : { kayitli: true };
  }

  async ekBelgeGonder(tur: EkBelgeTuru, xml: string, ettn: string, aliciEtiketi?: string): Promise<EkGonderimSonucu> {
    let yol = NILVERA_EK[tur].gonder;
    if (tur === 'e-irsaliye' && aliciEtiketi) yol += `?Alias=${encodeURIComponent(aliciEtiketi)}`;
    const form = new FormData();
    xmlEkle(form, 'file', xml, ettn);
    const r = await this.http.istek(yol, { method: 'POST', body: form });
    const j = r.ok ? await r.clone().json().catch(() => ({})) as { UUID?: string; DespatchNumber?: string; VoucherNumber?: string; ProducerNumber?: string } : {};
    return this.http.gonderimSonucu(r, ettn, j.UUID, j.DespatchNumber ?? j.VoucherNumber ?? j.ProducerNumber);
  }

  async ekBelgeDurumu(tur: EkBelgeTuru, ettn: string): Promise<EBelgeDurumu | undefined> {
    const yol = NILVERA_EK[tur].durum(encodeURIComponent(ettn));
    if (tur === 'e-irsaliye') {
      const d = await this.http.jsonYoksaBos<{ DespatchStatus?: { Code?: string }; Answer?: { AnswerCode?: string } }>(yol, 'e-İrsaliye durum sorgusu');
      return d ? nilveraIrsaliyeDurumu(d) : undefined;
    }
    const d = await this.http.jsonYoksaBos<EArsivDurumu>(yol, `${tur} durum sorgusu`);
    return d ? nilveraEArsivDurumu(d) : undefined;
  }
}
