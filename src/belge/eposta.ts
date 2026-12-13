import { connect as tlsBaglan } from 'node:tls';
import { connect as netBaglan, type Socket } from 'node:net';
import { DefterHatasi, type Kullanici } from '../cekirdek/defter.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { belgeYukle } from './okuyucu.ts';

/**
 * Belge e-postası (hizmet: belge.kanallar). Firmaya ait posta kutusuna (ör. belge@alanadi) gelen e-postaların ekleri
 * (PDF, JPG, PNG, XML) onay kuyruğuna düşer; hiçbir belge onaysız deftere yazılmaz. Posta kutusu IMAP ile okunur
 * (TLS, 993); şifre bilgisayarın anahtar kasasında durur, veritabanına yazılmaz. Okunan e-posta "okundu" işaretlenir,
 * Message-ID kaydedilir; aynı e-posta ikinci kez kuyruğa girmez.
 *
 * Güvenlik: e-postanın göndereni sahte olabilir; bu yüzden belge yalnız kuyruğa düşer, gönderen adresi belgede görünür.
 * İzinli gönderen listesi verilirse listede olmayanların ekleri alınmaz.
 */

// ───────────────────────── MIME ─────────────────────────

export interface EpostaEki { ad: string; tur: string; veri: Buffer }
export interface CozulmusEposta { mesajId?: string; kimden?: string; konu?: string; ekler: EpostaEki[] }

/** "=?UTF-8?B?...?=" ve "=?ISO-8859-9?Q?...?=" başlık kodlarını çözer. */
export function baslikCoz(s: string): string {
  return s.replace(/\?=\s+=\?/g, '?==?').replace(/=\?([^?]+)\?([BbQq])\?([^?]*)\?=/g, (_, cs: string, k: string, v: string) => {
    const b = k.toUpperCase() === 'B' ? Buffer.from(v, 'base64') : Buffer.from(v.replace(/_/g, ' ').replace(/=([0-9A-Fa-f]{2})/g, (_x, h: string) => String.fromCharCode(parseInt(h, 16))), 'latin1');
    return metneCevir(b, cs);
  });
}
function metneCevir(b: Buffer, cs = 'utf-8'): string {
  try { return new TextDecoder(cs.toLowerCase() === 'iso-8859-9' ? 'windows-1254' : cs).decode(b); } catch { return b.toString('utf8'); }
}
function basliklariAyir(ham: Buffer): { basliklar: Map<string, string>; govde: Buffer } {
  let i = ham.indexOf('\r\n\r\n'), ayr = 4;
  if (i < 0) { i = ham.indexOf('\n\n'); ayr = 2; }
  const bas = (i < 0 ? ham : ham.subarray(0, i)).toString('latin1');
  const govde = i < 0 ? Buffer.alloc(0) : ham.subarray(i + ayr);
  const basliklar = new Map<string, string>();
  for (const satir of bas.replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/)) {
    const k = satir.indexOf(':');
    if (k > 0) { const ad = satir.slice(0, k).trim().toLowerCase(); if (!basliklar.has(ad)) basliklar.set(ad, satir.slice(k + 1).trim()); }
  }
  return { basliklar, govde };
}
/** Başlık parametresi: name="x", filename*=UTF-8''%C5%9F.pdf, filename*0=... */
function parametre(baslik: string | undefined, ad: string): string | undefined {
  if (!baslik) return undefined;
  const parcalar: string[] = [];
  let kodlu = false;
  for (const m of baslik.matchAll(new RegExp(`;\\s*${ad}(\\*\\d+)?(\\*)?\\s*=\\s*("([^"]*)"|[^;]*)`, 'gi'))) {
    const v = (m[4] ?? m[3] ?? '').trim();
    if (m[2]) kodlu = true;
    parcalar[m[1] ? Number(m[1].slice(1)) : 0] = v;
  }
  if (!parcalar.length) return undefined;
  let v = parcalar.join('');
  if (kodlu) {
    const k = /^([^']*)'[^']*'(.*)$/.exec(v);
    const cs = k?.[1] || 'utf-8';
    v = metneCevir(Buffer.from((k ? k[2]! : v).replace(/%([0-9A-Fa-f]{2})/g, (_x, h: string) => String.fromCharCode(parseInt(h, 16))), 'latin1'), cs);
  }
  return baslikCoz(v);
}
function icerikCoz(govde: Buffer, kodlama: string | undefined): Buffer {
  const k = (kodlama ?? '').toLowerCase();
  if (k === 'base64') return Buffer.from(govde.toString('latin1').replace(/[^A-Za-z0-9+/=]/g, ''), 'base64');
  if (k === 'quoted-printable') return Buffer.from(govde.toString('latin1').replace(/=\r?\n/g, '').replace(/=([0-9A-Fa-f]{2})/g, (_x, h: string) => String.fromCharCode(parseInt(h, 16))), 'latin1');
  return govde;
}
function parcala(ham: Buffer, ekler: EpostaEki[], derinlik = 0) {
  if (derinlik > 8) return;
  const { basliklar, govde } = basliklariAyir(ham);
  const tur = (basliklar.get('content-type') ?? 'text/plain').split(';')[0]!.trim().toLowerCase();
  if (tur.startsWith('multipart/')) {
    const sinir = parametre(basliklar.get('content-type'), 'boundary');
    if (!sinir) return;
    const s = govde.toString('latin1').split(`--${sinir}`);
    for (const p of s.slice(1)) {
      if (p.startsWith('--')) break;
      parcala(Buffer.from(p.replace(/^\r?\n/, ''), 'latin1'), ekler, derinlik + 1);
    }
    return;
  }
  if (tur === 'message/rfc822') { parcala(icerikCoz(govde, basliklar.get('content-transfer-encoding')), ekler, derinlik + 1); return; }
  const ad = parametre(basliklar.get('content-disposition'), 'filename') ?? parametre(basliklar.get('content-type'), 'name');
  if (!ad) return; // metin gövdesi, ek değil
  ekler.push({ ad, tur, veri: icerikCoz(govde, basliklar.get('content-transfer-encoding')) });
}
/** Ham e-postadan (RFC 5322 + MIME) gönderen, konu ve ekleri çıkarır. */
export function epostaCoz(ham: Buffer): CozulmusEposta {
  const { basliklar } = basliklariAyir(ham);
  const ekler: EpostaEki[] = [];
  parcala(ham, ekler);
  const kimden = basliklar.get('from');
  const adres = kimden ? (/<([^>]+)>/.exec(kimden)?.[1] ?? kimden).trim().toLowerCase() : undefined;
  return {
    ...(basliklar.get('message-id') ? { mesajId: basliklar.get('message-id')! } : {}),
    ...(adres ? { kimden: adres } : {}),
    ...(basliklar.get('subject') ? { konu: baslikCoz(basliklar.get('subject')!) } : {}),
    ekler,
  };
}

// ───────────────────────── IMAP (RFC 9051/3501, yalnız gereken komutlar) ─────────────────────────

export interface ImapAyari { sunucu: string; port: number; kullanici: string; sifre: string; tls?: boolean }
export type Baglayici = (a: ImapAyari) => Socket;
const varsayilanBaglayici: Baglayici = a => a.tls === false ? netBaglan(a.port, a.sunucu) : tlsBaglan({ host: a.sunucu, port: a.port, servername: a.sunucu });
const tirnak = (s: string) => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

export class ImapIstemci {
  private tampon = Buffer.alloc(0);
  private bekleyen?: () => void;
  private hata?: Error;
  private n = 0;
  private soket: Socket;
  private constructor(soket: Socket) {
    this.soket = soket;
    soket.on('data', (d: Buffer) => { this.tampon = Buffer.concat([this.tampon, d]); this.bekleyen?.(); });
    soket.on('error', e => { this.hata = e; this.bekleyen?.(); });
    soket.on('close', () => { this.hata ??= new Error('Bağlantı kapandı'); this.bekleyen?.(); });
  }
  static async ac(a: ImapAyari, baglayici: Baglayici = varsayilanBaglayici, zamanAsimi = 30_000): Promise<ImapIstemci> {
    const i = new ImapIstemci(baglayici(a));
    i.soket.setTimeout(zamanAsimi, () => i.soket.destroy(new Error('Posta sunucusu yanıt vermedi')));
    const k = await i.satir();
    if (!/^\* (OK|PREAUTH)/i.test(k)) throw new DefterHatasi('EPOSTA', 'Posta sunucusu bağlantıyı kabul etmedi');
    const g = await i.komut(`LOGIN ${tirnak(a.kullanici)} ${tirnak(a.sifre)}`);
    if (!g.tamam) { i.kapat(); throw new DefterHatasi('EPOSTA', 'Posta kutusuna girilemedi: kullanıcı adı ya da şifre yanlış (Gmail ve Zoho için uygulama şifresi gerekir)'); }
    return i;
  }
  private async bekle() {
    if (this.hata) throw this.hata;
    await new Promise<void>(r => { this.bekleyen = r; });
    this.bekleyen = undefined;
    if (this.hata && !this.tampon.length) throw this.hata;
  }
  private async satir(): Promise<string> {
    for (;;) {
      const i = this.tampon.indexOf('\r\n');
      if (i >= 0) { const s = this.tampon.subarray(0, i).toString('utf8'); this.tampon = this.tampon.subarray(i + 2); return s; }
      await this.bekle();
    }
  }
  private async bayt(n: number): Promise<Buffer> {
    while (this.tampon.length < n) await this.bekle();
    const b = this.tampon.subarray(0, n); this.tampon = this.tampon.subarray(n); return Buffer.from(b);
  }
  /** Komutu gönderir; etiketli yanıta kadar satırları ve {N} değişmezlerini toplar. */
  async komut(k: string): Promise<{ tamam: boolean; satirlar: string[]; degismezler: Buffer[] }> {
    const etiket = `A${String(++this.n).padStart(4, '0')}`;
    this.soket.write(`${etiket} ${k}\r\n`);
    const satirlar: string[] = [], degismezler: Buffer[] = [];
    for (;;) {
      let s = await this.satir();
      for (let m = /\{(\d+)\}$/.exec(s); m; m = /\{(\d+)\}$/.exec(s)) {
        degismezler.push(await this.bayt(Number(m[1])));
        s = s.slice(0, m.index) + '{}' + await this.satir();
      }
      if (s.startsWith(`${etiket} `)) return { tamam: /^\S+ OK/i.test(s), satirlar, degismezler };
      satirlar.push(s);
    }
  }
  async sec(kutu = 'INBOX') { const r = await this.komut(`SELECT ${tirnak(kutu)}`); if (!r.tamam) throw new DefterHatasi('EPOSTA', `${kutu} açılamadı`); }
  async okunmamislar(): Promise<number[]> {
    const r = await this.komut('UID SEARCH UNSEEN');
    const s = r.satirlar.find(x => /^\* SEARCH/i.test(x)) ?? '';
    return s.replace(/^\* SEARCH/i, '').trim().split(/\s+/).filter(Boolean).map(Number).filter(Number.isFinite);
  }
  async getir(uid: number): Promise<Buffer | undefined> {
    const r = await this.komut(`UID FETCH ${uid} BODY.PEEK[]`);
    return r.tamam ? r.degismezler[0] : undefined;
  }
  async okunduIsaretle(uid: number) { await this.komut(`UID STORE ${uid} +FLAGS.SILENT (\\Seen)`); }
  async cikis() { try { await this.komut('LOGOUT'); } catch { /* sunucu bağlantıyı kapatabilir */ } this.kapat(); }
  kapat() { this.soket.destroy(); }
}

// ───────────────────────── Kuyruğa alma ─────────────────────────

const KABUL = /\.(pdf|jpe?g|png|xml)$/i;
const EN_BUYUK = 25 * 1024 * 1024;
const ALINAN = 'eposta-alinan';

export interface EpostaCekmeSonucu { eposta: number; belge: number; atlanan: string[]; hatalar: string[] }

/** Okunmamış e-postaların eklerini kuyruğa alır. İzinli gönderen listesi boşsa herkesten kabul eder. */
export async function epostaBelgeleriniCek(depo: TamDepo, a: ImapAyari & { izinliGonderenler?: string[] }, kim: Kullanici,
  s: { baglayici?: Baglayici; simdi?: Date; enCok?: number } = {}): Promise<EpostaCekmeSonucu> {
  const sonuc: EpostaCekmeSonucu = { eposta: 0, belge: 0, atlanan: [], hatalar: [] };
  const izinli = new Set((a.izinliGonderenler ?? []).map(x => x.trim().toLowerCase()).filter(Boolean));
  const imap = await ImapIstemci.ac(a, s.baglayici);
  try {
    await imap.sec();
    for (const uid of (await imap.okunmamislar()).slice(0, s.enCok ?? 200)) {
      const ham = await imap.getir(uid);
      if (!ham) { sonuc.hatalar.push(`#${uid} okunamadı`); continue; }
      const e = epostaCoz(ham);
      const anahtar = (e.mesajId ?? `uid-${uid}`).replace(/[^\w.@<>-]/g, '').slice(0, 200);
      if (depo.kart(ALINAN, anahtar)) { await imap.okunduIsaretle(uid); continue; }
      sonuc.eposta++;
      if (izinli.size && (!e.kimden || !izinli.has(e.kimden))) {
        sonuc.atlanan.push(`${e.kimden ?? 'gönderen yok'}: izinli gönderenlerde değil`);
      } else {
        for (const ek of e.ekler) {
          if (!KABUL.test(ek.ad)) { sonuc.atlanan.push(`${ek.ad}: belge türü değil`); continue; }
          if (ek.veri.length > EN_BUYUK) { sonuc.atlanan.push(`${ek.ad}: 25 MB'tan büyük`); continue; }
          try {
            await belgeYukle(depo, { dosyaAdi: ek.ad, veri: ek.veri, kanal: 'eposta', ...(e.kimden ? { gonderen: e.kimden } : {}) }, kim, s.simdi);
            sonuc.belge++;
          } catch (h) { sonuc.hatalar.push(`${ek.ad}: ${(h as Error).message}`); }
        }
        if (!e.ekler.length) sonuc.atlanan.push(`${e.konu ?? 'konusuz e-posta'}: ek yok`);
      }
      depo.kartYaz(ALINAN, anahtar, { uid, kimden: e.kimden ?? '', zaman: (s.simdi ?? new Date()).toISOString() });
      await imap.okunduIsaretle(uid);
    }
  } finally { await imap.cikis(); }
  return sonuc;
}

/** Kasadaki şifreyle IMAP ayarı. Şifre kasada `eposta-<kullanıcı adı>` anahtarıyla durur. */
export const epostaKasaAdi = (kullanici: string) => `eposta-${kullanici.toLowerCase().replace(/[^a-z0-9]/g, '-')}`.slice(0, 64);
