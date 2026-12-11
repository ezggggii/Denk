import { DefterHatasi } from '../cekirdek/defter.ts';
import type { Cihaz, CihazBilgisi, CihazRolu, Giris, GonderimSonucu, Goruntu, Kimlik, Paket, SariliAnahtar, YeniPaket } from './depo.ts';

/**
 * Masaüstü programının bulut servisine bağlanan istemcisi (hizmet: ayar.bulut). Erişim jetonu cihazın güvenli kasasında
 * durur; burada yalnız bellekte tutulur. Bağlantı hataları "gecici" olarak işaretlenir: eşitleme sonra kendiliğinden
 * yeniden dener, kullanıcının işi durmaz (program bulut olmadan da tam çalışır).
 */
export class BulutHatasi extends DefterHatasi {
  readonly durum: number;
  readonly gecici: boolean;
  constructor(durum: number, mesaj: string) {
    super('BULUT', mesaj);
    this.durum = durum;
    this.gecici = durum === 0 || durum === 429 || durum >= 500;
  }
}

export interface IstemciAyarlari { adres: string; jeton?: string; fetch?: typeof fetch; zamanAsimiMs?: number; lisans?: string }

export class BulutIstemci {
  readonly adres: string;
  jeton: string | undefined;
  private readonly f: typeof fetch;
  private readonly zamanAsimi: number;
  private readonly lisans: string | undefined;
  constructor(a: IstemciAyarlari) {
    if (!/^https:\/\//.test(a.adres) && !/^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/.test(a.adres)) throw new DefterHatasi('BULUT', 'Bulut adresi https ile başlamalı');
    this.adres = a.adres.replace(/\/$/, '');
    this.jeton = a.jeton;
    this.f = a.fetch ?? fetch;
    this.zamanAsimi = a.zamanAsimiMs ?? 60000;
    this.lisans = a.lisans;
  }

  private async istek<T>(yontem: string, yol: string, govde?: unknown, kimliksiz = false): Promise<T> {
    const basliklar: Record<string, string> = { accept: 'application/json' };
    if (govde !== undefined) basliklar['content-type'] = 'application/json';
    if (!kimliksiz) { if (!this.jeton) throw new BulutHatasi(401, 'Bu cihaz buluta bağlanmamış'); basliklar.authorization = `Bearer ${this.jeton}`; }
    if (this.lisans) basliklar['x-denk-lisans'] = this.lisans;
    let y: Response;
    try {
      y = await this.f(`${this.adres}${yol}`, { method: yontem, headers: basliklar, ...(govde !== undefined ? { body: JSON.stringify(govde) } : {}), signal: AbortSignal.timeout(this.zamanAsimi) });
    } catch (e) { throw new BulutHatasi(0, `Buluta ulaşılamadı: ${(e as Error).message}`); }
    const metin = await y.text();
    let v: any;
    try { v = metin ? JSON.parse(metin) : {}; } catch { v = { hata: metin.slice(0, 200) }; }
    if (!y.ok) throw new BulutHatasi(y.status, v?.hata ?? `Bulut hatası (${y.status})`);
    return v as T;
  }

  firmaOlustur(c: CihazBilgisi) { return this.istek<Giris>('POST', '/v1/firma', { cihaz: c }, true); }
  davetKullan(kod: string, c: CihazBilgisi) { return this.istek<Giris>('POST', '/v1/davet/kullan', { kod, cihaz: c }, true); }
  kurtarmaAra(vknOzeti: string) { return this.istek<{ kayitlar: { firmaId: string; anahtarDosyasi: string }[] }>('POST', '/v1/kurtarma/ara', { vknOzeti }, true).then(r => r.kayitlar); }
  kurtarmaGiris(firmaId: string, girisAnahtari: Buffer, c: CihazBilgisi) {
    return this.istek<Giris>('POST', '/v1/kurtarma/giris', { firmaId, girisAnahtari: girisAnahtari.toString('base64'), cihaz: c }, true);
  }

  ben() { return this.istek<Kimlik>('GET', '/v1/ben'); }
  davetOlustur(rol: Exclude<CihazRolu, 'sahip'>, gun = 7) { return this.istek<{ kod: string; bitis: string }>('POST', '/v1/davet', { rol, gun }); }
  cihazlar() { return this.istek<{ cihazlar: Cihaz[] }>('GET', '/v1/cihazlar').then(r => r.cihazlar); }
  cihazIptal(id: string) { return this.istek<{ tamam: true }>('DELETE', `/v1/cihazlar/${id}`); }
  anahtarBirak(alici: string, a: SariliAnahtar) { return this.istek<{ tamam: true }>('PUT', '/v1/anahtar', { alici, anahtarNo: a.anahtarNo, veri: a.veri.toString('base64') }); }
  async anahtarlar(kurtarma = false): Promise<SariliAnahtar[]> {
    const r = await this.istek<{ anahtarlar: { anahtarNo: number; veri: string }[] }>('GET', `/v1/anahtar${kurtarma ? '?alici=kurtarma' : ''}`);
    return r.anahtarlar.map(a => ({ anahtarNo: a.anahtarNo, veri: Buffer.from(a.veri, 'base64') }));
  }
  paketGonder(sonGorulen: number, p: YeniPaket) {
    return this.istek<GonderimSonucu>('POST', '/v1/paket', { sonGorulen, ilkSira: p.ilkSira, sonSira: p.sonSira, anahtarNo: p.anahtarNo, veri: p.veri.toString('base64') });
  }
  async paketler(sonra: number, sinir = 100): Promise<Paket[]> {
    const r = await this.istek<{ paketler: (Omit<Paket, 'veri'> & { veri: string })[] }>('GET', `/v1/paket?sonra=${sonra}&sinir=${sinir}`);
    return r.paketler.map(p => ({ ...p, veri: Buffer.from(p.veri, 'base64') }));
  }
  goruntuYaz(g: Omit<Goruntu, 'zaman'>) { return this.istek<{ tamam: true }>('PUT', '/v1/goruntu', { sira: g.sira, anahtarNo: g.anahtarNo, veri: g.veri.toString('base64') }); }
  async sonGoruntu(): Promise<Goruntu | undefined> {
    const r = await this.istek<{ goruntu: (Omit<Goruntu, 'veri'> & { veri: string }) | null }>('GET', '/v1/goruntu');
    return r.goruntu ? { ...r.goruntu, veri: Buffer.from(r.goruntu.veri, 'base64') } : undefined;
  }
  waAyar() { return this.istek<{ biber: string }>('GET', '/v1/whatsapp/ayar'); }
  waNumaraYaz(ozetler: string[]) { return this.istek<{ cakisan: string[] }>('PUT', '/v1/whatsapp/numaralar', { ozetler }); }
  async waGelenler() {
    const r = await this.istek<{ gelenler: { id: string; zaman: string; veri: string; zarf: string }[] }>('GET', '/v1/whatsapp/gelen');
    return r.gelenler.map(g => ({ id: g.id, zaman: g.zaman, veri: Buffer.from(g.veri, 'base64'), zarf: Buffer.from(g.zarf, 'base64') }));
  }
  waGelenSil(id: string) { return this.istek<{ tamam: true }>('DELETE', `/v1/whatsapp/gelen/${id}`); }
  kurtarmaYaz(vknOzeti: string, anahtarDosyasi: string, girisAnahtari: Buffer) {
    return this.istek<{ tamam: true }>('PUT', '/v1/kurtarma', { vknOzeti, anahtarDosyasi, girisAnahtari: girisAnahtari.toString('base64') });
  }
}
