import { createServer, type IncomingMessage, type Server } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { DefterHatasi, type Kullanici } from '../cekirdek/defter.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { mizanCikar } from '../cekirdek/mizan.ts';
import { hesapBakiyesi } from '../cekirdek/ekstre.ts';
import { firmaOku } from '../kartlar/firma.ts';
import { cariler, cariBakiyesi } from '../kartlar/cari.ts';
import { nakitHesaplar, nakitBakiyesi } from '../kartlar/nakit.ts';
import { yaslandirma } from '../kartlar/tahsilat.ts';
import { kuyruk } from '../belge/kuyruk.ts';
import { kdvBeyani } from '../vergi/kdv.ts';
import { vergiTakvimi, yaklasanlar } from '../vergi/takvim.ts';
import { stopajKayitlari } from '../vergi/muhtasar.ts';
import { gelirGiderOzeti } from '../rapor/ozet.ts';
import { uyarilariUret } from '../asistan/uyarilar.ts';
import { bildirimler } from '../genel/bildirim.ts';
import { asistanaSor, type YapayZekaIstemcisi } from '../asistan/asistan.ts';
import { URUN } from '../urun.ts';

/**
 * Masaüstü arayüzün motoru. Tauri penceresi (ya da geliştirmede tarayıcı) iş kurallarına yalnız bu yerel sunucu
 * üzerinden ulaşır; hesap, kayıt ve vergi mantığı arayüzde tekrar yazılmaz.
 *
 * Güvenlik:
 *  - Yalnız 127.0.0.1'de dinler. Host başlığı 127.0.0.1/localhost değilse istek reddedilir (DNS rebinding).
 *  - Her açılışta rastgele bir belirteç üretilir; her istek "x-nizam-belirtec" başlığıyla gelmek zorundadır. Belirteç
 *    yalnız Tauri'ye (süreç çıktısı) ya da geliştirme kipinde sunulan sayfaya verilir; başka yerel programlar ve
 *    tarayıcıdaki başka sayfalar onu bilemez.
 *  - Bu ilk sürüm yalnız okur; kayıt yazan uç noktalar (fatura, onay) ekranlarla birlikte, yetki kontrolüyle eklenecek.
 */
export interface MotorAyari {
  port?: number;
  /** Verilmezse üretilir. */
  belirtec?: string;
  /** Oturumdaki kullanıcı. Rol ve yetki kontrolü iş kurallarında yapılır. */
  kullanici: Kullanici;
  /** Bugünün tarihi (YYYY-AA-GG); testte ve deneme verisinde sabitlenir. */
  bugun?: () => string;
  /** Verilirse arayüz dosyaları da bu klasörden sunulur (geliştirme kipi, Tauri'siz). */
  arayuzKlasoru?: string;
  yapayZeka?: YapayZekaIstemcisi;
}
export interface Motor { sunucu: Server; port: number; belirtec: string }

const IZINLI_KOKENLER = new Set(['tauri://localhost', 'http://tauri.localhost', 'https://tauri.localhost']);
const TURLER: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png' };
const json = (v: unknown) => JSON.stringify(v, (_, x) => (typeof x === 'bigint' ? x.toString() : x));
const esit = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

async function govde(r: IncomingMessage, sinir = 100_000): Promise<string> {
  let n = 0; const p: Buffer[] = [];
  for await (const c of r) { n += (c as Buffer).length; if (n > sinir) throw new DefterHatasi('BOYUT', 'İstek çok büyük'); p.push(c as Buffer); }
  return Buffer.concat(p).toString('utf8');
}

/** Ana sayfa özeti: kutucuklar, aylık gelir-gider, yaklaşan vergi günleri, uyarılar. Tutarlar kuruş (metin). */
export function anaSayfa(depo: TamDepo, bugun: string) {
  uyarilariUret(depo, bugun);
  const fisler = depo.fisler();
  const firma = firmaOku(depo);
  const nakit = nakitHesaplar(depo).map(h => ({ kod: h.kod, ad: h.ad, tur: h.tur, bakiye: nakitBakiyesi(fisler, h, bugun).tl }));
  const y = yaslandirma(depo, bugun);
  const alacak = y.reduce((a, x) => a + x.toplam, 0n);
  const vadesiGecen = y.reduce((a, x) => a + x.g1_30 + x.g31_60 + x.g61_90 + x.g90, 0n);
  const borc = cariler(depo).reduce((a, c) => { const b = cariBakiyesi(fisler, c, bugun).borc; return a + (b > 0n ? b : 0n); }, 0n);
  let kdv: { donem: string; odenecek: bigint; devreden: bigint } | undefined;
  try { const k = kdvBeyani(depo, bugun.slice(0, 7)); kdv = { donem: k.donem, odenecek: k.odenecek, devreden: k.sonrakiDevreden }; } catch { /* firma tanımlı değil */ }
  const yil = Number(bugun.slice(0, 4));
  const takvim = firma ? yaklasanlar([...vergiTakvimi(firma, yil - 1, stopajKayitlari(depo).length > 0), ...vergiTakvimi(firma, yil, stopajKayitlari(depo).length > 0)], bugun, 30) : [];
  return {
    urun: URUN.ad, bugun,
    firma: firma ? { unvan: firma.unvan, vergiNo: firma.vergiNo, defterTuru: firma.defterTuru } : null,
    nakit, nakitToplam: nakit.reduce((a, h) => a + h.bakiye, 0n),
    alacak, vadesiGecen, borc, kdv,
    gelirGider: gelirGiderOzeti(fisler, yil),
    takvim: takvim.map(t => ({ ad: t.ad, donem: t.donem, sonGun: t.sonGun, mevzuat: t.mevzuat })),
    bekleyenBelge: kuyruk(depo, 'okundu').length + kuyruk(depo, 'okunamadi').length,
    uyarilar: bildirimler(depo).slice(0, 8).map(b => ({ baslik: b.baslik, metin: b.metin, onem: b.onem, hizmet: b.hizmet })),
  };
}

export function cariListesi(depo: TamDepo, bugun: string) {
  const fisler = depo.fisler();
  const y = new Map(yaslandirma(depo, bugun).map(x => [x.cariKodu, x]));
  return cariler(depo).map(c => {
    const b = cariBakiyesi(fisler, c, bugun), g = y.get(c.kod);
    return { kod: c.kod, unvan: c.unvan, tur: c.tur, vergiNo: c.kisiselVeri ? undefined : c.vergiNo, kisiselVeri: c.kisiselVeri, eFatura: !!c.eFatura, alacak: b.alacak, borc: b.borc, net: b.net, vadesiGecen: g ? g.g1_30 + g.g31_60 + g.g61_90 + g.g90 : 0n };
  });
}

export function belgeListesi(depo: TamDepo) {
  return kuyruk(depo).filter(b => b.durum !== 'silindi').sort((a, b) => b.geldi.localeCompare(a.geldi)).map(b => ({
    id: b.id, kanal: b.kanal, geldi: b.geldi, dosyaAdi: b.dosyaAdi, durum: b.durum, tur: b.okunan?.tur, unvan: b.okunan?.unvan, tarih: b.okunan?.tarih, toplam: b.okunan?.toplam, guven: b.okunan?.guven, oneri: b.oneri, hata: b.hata, uyarilar: b.uyarilar,
  }));
}

export function motorBaslat(depo: TamDepo, a: MotorAyari): Promise<Motor> {
  const belirtec = a.belirtec ?? randomBytes(24).toString('base64url');
  const bugun = a.bugun ?? (() => new Date().toISOString().slice(0, 10));
  const s = createServer(async (req, res) => {
    const koken = req.headers.origin;
    const cors: Record<string, string> = koken && IZINLI_KOKENLER.has(koken) ? { 'access-control-allow-origin': koken, 'access-control-allow-headers': 'x-nizam-belirtec, content-type', 'access-control-allow-methods': 'GET, POST', vary: 'Origin' } : {};
    const gonder = (kod: number, v: unknown) => { res.writeHead(kod, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...cors }); res.end(json(v)); };
    try {
      const host = (req.headers.host ?? '').replace(/:\d+$/, '');
      if (host !== '127.0.0.1' && host !== 'localhost') return gonder(403, { hata: 'Yalnız yerel bağlantı' });
      if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      if (!url.pathname.startsWith('/api/')) return statik(url.pathname);
      if (!esit(String(req.headers['x-nizam-belirtec'] ?? ''), belirtec)) return gonder(401, { hata: 'Geçersiz oturum' });
      const yol = url.pathname.slice(4), g = bugun();
      if (req.method === 'GET' && yol === '/ana-sayfa') return gonder(200, anaSayfa(depo, g));
      if (req.method === 'GET' && yol === '/cariler') return gonder(200, cariListesi(depo, g));
      if (req.method === 'GET' && yol === '/belgeler') return gonder(200, belgeListesi(depo));
      if (req.method === 'GET' && yol === '/mizan') {
        const bas = url.searchParams.get('bas') ?? `${g.slice(0, 4)}-01-01`, bit = url.searchParams.get('bit') ?? g;
        return gonder(200, { bas, bit, ...mizanCikar(depo.fisler(), bas, bit) });
      }
      if (req.method === 'POST' && yol === '/asistan') {
        const { soru } = JSON.parse(await govde(req)) as { soru?: string };
        if (!soru?.trim()) throw new DefterHatasi('SORU', 'Soru boş');
        return gonder(200, await asistanaSor(depo, soru, { kim: a.kullanici, bugun: g, ...(a.yapayZeka ? { istemci: a.yapayZeka } : {}) }));
      }
      if (req.method === 'GET' && yol === '/kasa-banka') {
        const fisler = depo.fisler();
        return gonder(200, nakitHesaplar(depo).map(h => ({ kod: h.kod, ad: h.ad, tur: h.tur, hesap: h.hesap, bakiye: hesapBakiyesi(fisler, h.hesap, g) })));
      }
      return gonder(404, { hata: 'Uç nokta yok' });
    } catch (e) {
      if (e instanceof DefterHatasi) return gonder(e.kod === 'YETKI' ? 403 : 400, { hata: e.message, kod: e.kod });
      if (e instanceof SyntaxError) return gonder(400, { hata: 'Geçersiz JSON' });
      return gonder(500, { hata: 'Beklenmeyen hata' });
    }

    async function statik(yol: string) {
      if (!a.arayuzKlasoru) return gonder(404, { hata: 'Uç nokta yok' });
      const kok = normalize(a.arayuzKlasoru + sep);
      const dosya = normalize(join(kok, yol === '/' ? 'index.html' : decodeURIComponent(yol)));
      if (!dosya.startsWith(kok)) return gonder(403, { hata: 'İzin yok' });
      try {
        let icerik: Buffer | string = await readFile(dosya);
        // Geliştirme kipinde oturum bilgisi sayfaya gömülür; Tauri'de aynı bilgi pencereye komutla verilir.
        if (dosya.endsWith('index.html')) icerik = icerik.toString('utf8').replace('<!--NIZAM_OTURUM-->', `<script>window.__NIZAM__=${JSON.stringify({ adres: '', belirtec })}</script>`);
        res.writeHead(200, { 'content-type': TURLER[extname(dosya)] ?? 'application/octet-stream', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
        res.end(icerik);
      } catch { gonder(404, { hata: 'Dosya yok' }); }
    }
  });
  return new Promise((ok, red) => {
    s.once('error', red);
    s.listen(a.port ?? 0, '127.0.0.1', () => { const ad = s.address(); ok({ sunucu: s, port: typeof ad === 'object' && ad ? ad.port : 0, belirtec }); });
  });
}
