import { createServer, request, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { randomBytes } from 'node:crypto';
import type { TamDepo } from '../depo/sqlite.ts';
import type { Kullanici } from '../cekirdek/defter.ts';
import { firmaOku } from '../kartlar/firma.ts';
import { motorBaslat, type Motor } from '../arayuz/motor.ts';
import type { YapayZekaIstemcisi } from '../asistan/asistan.ts';
import type { WebFirmasi } from '../bulut/calisan.ts';
import { WEB_YURURLUK, YURURLUKTE_DEGIL } from './yururluk.ts';
import { URUN } from '../urun.ts';

/**
 * Web ve mobil kapısı (hizmet: ayar.web-mobil; yol haritası iş 16, R3).
 *
 * MİMARİ KARARI (2026-12-11): web ve mobil uygulama ayrı bir program DEĞİLDİR. Masaüstünde çalışan motorun
 * (src/arayuz/motor.ts) ve arayüzün (masaustu/arayuz) aynısı, bulut çalışanındaki firma kopyası üzerinde çalışır:
 *  - Hesap, vergi ve kayıt kuralları tek yerde (src/); masaüstünde düzeltilen her şey web ve mobilde de aynı anda düzelir.
 *    Kopya iş mantığı yazılmaz; bu dosya yalnız kapı görevi görür (giriş, oturum, hız sınırı, izinli yollar).
 *  - Firma kopyası bulut çalışanında (src/bulut/calisan.ts), Türkiye'de (Huawei Cloud İstanbul). Web ve mobil yalnız
 *    sahibi "bilgisayarım kapalıyken de çalışsın"ı ve ardından web erişimini açtıysa çalışır.
 *  - Webde yazılan fişler bulut bölgesinde numaralanır (BULUT_BOLGESI) ve eşitlemeyle sahibin bilgisayarına gider.
 *  - Mobil uygulama, aynı adreste telefona kurulabilen web uygulamasıdır (PWA: web/manifest.webmanifest, web/sw.js).
 *    Mağaza paketleri (App Store, Google Play, AppGallery) imza sertifikaları ve şirketle birlikte (R19) bu kabuğu sarar.
 *  - Belge fotoğrafı telefondan sunucuya gider ve orada, Türkiye'de, yerel okuyucuyla okunur (yurt dışına çıkmaz).
 *
 * YÜRÜRLÜK: kullanıcı "yürürlüğe geçir" diyene kadar (src/web/yururluk.ts) gerçek firmaya hiçbir istek geçmez; yalnız
 * sağlık ucu ve bellekteki deneme verisiyle önizleme çalışır.
 *
 * Güvenlik:
 *  - Önünde TLS sonlandıran yük dengeleyici vardır; çerez Secure, HttpOnly, SameSite=Strict.
 *  - Motor oturum anahtarı tarayıcıya hiç verilmez; tarayıcı yalnız kapının çerezini taşır, kapı motora başlığı kendisi ekler.
 *  - Her /api ve /web isteğinde "x-denk-web: 1" başlığı zorunlu (başka sitenin formu çerezle istek atamaz; CORS yok).
 *  - Firma kodu ve giriş denemeleri IP başına dakikada sınırlı; hesap kilidi (5 yanlış parola) motorda.
 *  - Masaüstünde kalan işler (WEBDE_KAPALI) webde reddedilir: kurulum, kurtarma anahtarı, bulut ve cihaz yönetimi,
 *    kullanıcı yönetimi, entegratör ve pazaryeri API anahtarları, mali mühür, ofis kipi, MCP.
 *  - İçerik güvenliği politikası satır içi betiğe izin vermez; sayfa çerçeveye alınamaz.
 */

/** Webde kapalı uçlar ve nedenleri (masaüstü programında kalır). */
export const WEBDE_KAPALI: readonly { yol: RegExp; yontem?: 'POST'; neden: string }[] = [
  { yol: /^\/(kurulum|kilit-ac)$/, neden: 'İlk kurulum ve kilit açma bilgisayarda yapılır' },
  { yol: /^\/kurtarma-anahtari(\/.*)?$/, neden: 'Kurtarma anahtarı yalnız sahibin bilgisayarında gösterilir' },
  { yol: /^\/bulut(\/.*)?$/, neden: 'Bulut, cihaz ve web erişimi yönetimi sahibin bilgisayarından yapılır' },
  { yol: /^\/(kullanici|kullanicilar|kullanici\/guncelle)$/, neden: 'Web hesapları sahibin bilgisayarından yönetilir' },
  { yol: /^\/mcp(\/.*)?$/, neden: 'Yapay zekâ uygulaması bağlantısı bilgisayarda açılır' },
  { yol: /^\/ofis(\/.*)?$/, neden: 'Mali müşavir ofis kipi şimdilik yalnız masaüstünde' },
  { yol: /^\/muhur(\/.*)?$/, neden: 'Mali mühür kartı bilgisayara takılıdır' },
  { yol: /^\/ebelge\/gece(\/.*)?$/, neden: 'Gece e-Fatura çekimi bulut çalışanının kendi işidir' },
  { yol: /^\/ebelge\/(baglanti(\/.*)?|vekalet)$/, yontem: 'POST', neden: 'Entegratör API anahtarı ve izinleri bilgisayardan değiştirilir' },
  { yol: /^\/pazaryeri\/(ayar|trendyol\/baglanti)$/, yontem: 'POST', neden: 'Pazaryeri API anahtarı bilgisayardan girilir' },
];
export const webdeKapali = (yontem: string, yol: string) => WEBDE_KAPALI.find(k => k.yol.test(yol) && (!k.yontem || k.yontem === yontem));

export interface WebKapisiSecenegi {
  /** Firma koduyla firma kopyasını bulur (üretimde BulutCalisani.webFirmasi) */
  firma: (kod: string) => Promise<WebFirmasi | undefined>;
  /** Ortak arayüz dosyaları (masaustu/arayuz) */
  arayuzKlasoru: string;
  /** Web ve mobile özel dosyalar (web/: manifest, servis çalışanı, simge) */
  webKlasoru: string;
  /** Varsayılan src/web/yururluk.ts; testler verir */
  yururlukte?: boolean;
  /** Önizleme: bellekteki deneme verisi (gerçek firma değil). Yürürlükte değilken de açılır, girişsiz. */
  onizleme?: { depo: TamDepo; kullanici: Kullanici };
  /** Çerez Secure olsun mu (varsayılan true; yalnız yerel denemede false) */
  guvenliCerez?: boolean;
  /** Önünde yük dengeleyici varsa true: istemci adresi X-Forwarded-For'un son öğesinden (dengeleyicinin eklediği) okunur */
  vekilArkasinda?: boolean;
  /** Kimliksiz istek sınırı: IP başına dakikada (varsayılan 10) */
  dakikadaSinir?: number;
  saat?: () => Date;
  bugun?: () => string;
  yapayZeka?: YapayZekaIstemcisi;
}

interface Oturum { kod?: string; motorOturumu?: string; son: number; bas: number }
const CEREZ = 'denk_web';
const OTURUM_MUTLAK_MS = 12 * 3600_000, OTURUM_BOS_MS = 8 * 3600_000;
const TURLER: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };
const GUVENLIK_BASLIKLARI = {
  'content-security-policy': "default-src 'self'; script-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; manifest-src 'self'; worker-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer',
  'permissions-policy': 'camera=(self), microphone=(), geolocation=()',
};

export interface WebKapisi { sunucu: () => Server; isle: (r: IncomingMessage, s: ServerResponse) => Promise<void>; kapat: () => void }

export function webKapisi(a: WebKapisiSecenegi): WebKapisi {
  const saat = a.saat ?? (() => new Date());
  const yururlukte = a.yururlukte ?? WEB_YURURLUK.yururlukte;
  const oturumlar = new Map<string, Oturum>();
  const motorlar = new Map<string, { depo: TamDepo; motor: Promise<Motor> }>();
  const sayac = new Map<string, { dakika: number; n: number }>();

  const sinirla = (ip: string) => {
    const dakika = Math.floor(saat().getTime() / 60000), s = sayac.get(ip);
    if (!s || s.dakika !== dakika) { sayac.set(ip, { dakika, n: 1 }); if (sayac.size > 10000) sayac.clear(); return true; }
    return ++s.n <= (a.dakikadaSinir ?? 10);
  };

  /** Firma motoru: masaüstündekiyle aynı motor, yalnız 127.0.0.1'de ve kendi belirteciyle. Kopya yeniden açılırsa yenilenir. */
  function motor(anahtar: string, depo: TamDepo, ek: { kullanici?: Kullanici; f?: WebFirmasi }): Promise<Motor> {
    const v = motorlar.get(anahtar);
    if (v && v.depo === depo) return v.motor;
    if (v) void v.motor.then(m => m.sunucu.close());
    const m = motorBaslat(depo, {
      port: 0, saat, ...(a.bugun ? { bugun: a.bugun } : {}), ...(a.yapayZeka ? { yapayZeka: a.yapayZeka } : {}),
      ...(ek.kullanici ? { kullanici: ek.kullanici } : {}),
      ...(ek.f ? { bulut: ek.f.bulut, entegrator: async () => ek.f!.entegrator() } : {}),
    });
    motorlar.set(anahtar, { depo, motor: m });
    return m;
  }

  function cerezOku(r: IncomingMessage) {
    const m = new RegExp(`(?:^|;\\s*)${CEREZ}=([A-Za-z0-9_-]{20,64})`).exec(r.headers.cookie ?? '');
    const id = m?.[1];
    const o = id ? oturumlar.get(id) : undefined;
    const n = saat().getTime();
    if (!id || !o || n - o.son > OTURUM_BOS_MS || n - o.bas > OTURUM_MUTLAK_MS) { if (id) oturumlar.delete(id); return undefined; }
    o.son = n;
    return { id, o };
  }
  const cerezYaz = (id: string, sil = false) =>
    `${CEREZ}=${sil ? '' : id}; Path=/; HttpOnly; SameSite=Strict${a.guvenliCerez === false ? '' : '; Secure'}${sil ? '; Max-Age=0' : ''}`;

  async function isle(r: IncomingMessage, s: ServerResponse) {
    const gonder = (kod: number, v: unknown, ek: Record<string, string> = {}) => {
      const b = Buffer.from(JSON.stringify(v));
      s.writeHead(kod, { 'content-type': 'application/json; charset=utf-8', 'content-length': b.length, 'cache-control': 'no-store', ...GUVENLIK_BASLIKLARI, ...ek });
      s.end(b);
    };
    try {
      const url = new URL(r.url ?? '/', 'http://kapi');
      const yol = url.pathname, y = r.method ?? 'GET';
      const xff = a.vekilArkasinda ? String(r.headers['x-forwarded-for'] ?? '').split(',').at(-1)?.trim() : undefined;
      const ip = xff || r.socket.remoteAddress || '?';
      if (yol === '/saglik') return gonder(200, { durum: 'calisiyor', yururlukte });
      if (!yol.startsWith('/api/') && !yol.startsWith('/web/')) return await statik(yol, s);
      // CSRF: başka bir sitenin sayfası bu başlığı ekleyemez (CORS izni yok).
      if (r.headers['x-denk-web'] !== '1') return gonder(403, { hata: 'İzin yok' });
      if (!yururlukte && !a.onizleme) return gonder(503, { hata: YURURLUKTE_DEGIL, kod: 'YURURLUK' });
      const c = cerezOku(r);

      // ── Kapının kendi uçları ──
      if (y === 'GET' && yol === '/web/durum') {
        if (!yururlukte) return gonder(200, { yururlukte, onizleme: true, urun: URUN.ad });
        const f = c?.o.kod ? await a.firma(c.o.kod) : undefined;
        return gonder(200, { yururlukte, onizleme: false, urun: URUN.ad, firma: f ? { kod: f.kod, unvan: firmaOku(f.depo)?.unvan ?? '' } : null });
      }
      if (y === 'POST' && yol === '/web/firma') {
        if (!yururlukte) return gonder(503, { hata: YURURLUKTE_DEGIL, kod: 'YURURLUK' });
        if (!sinirla(`firma:${ip}`)) return gonder(429, { hata: 'Çok fazla deneme; bir dakika sonra tekrar deneyin' });
        const g = JSON.parse((await govde(r, 10_000)) || '{}') as { kod?: unknown };
        const f = typeof g.kod === 'string' && g.kod.length <= 20 ? await a.firma(g.kod) : undefined;
        if (!f) return gonder(404, { hata: 'Firma kodu bulunamadı ya da web erişimi kapalı' });
        if (c) oturumlar.delete(c.id);
        const id = randomBytes(24).toString('base64url'), n = saat().getTime();
        oturumlar.set(id, { kod: f.kod, son: n, bas: n });
        return gonder(200, { firma: { kod: f.kod, unvan: firmaOku(f.depo)?.unvan ?? '' } }, { 'set-cookie': cerezYaz(id) });
      }
      if (y === 'POST' && yol === '/web/firma-degistir') {
        if (c) oturumlar.delete(c.id);
        return gonder(200, { tamam: true }, { 'set-cookie': cerezYaz('', true) });
      }
      if (!yol.startsWith('/api/')) return gonder(404, { hata: 'Uç nokta yok' });

      // ── Motora geçen istekler ──
      const motorYolu = yol.slice(4);
      const kapali = webdeKapali(y, motorYolu);
      if (kapali) return gonder(403, { hata: `${kapali.neden}; bu işlem webde ve mobilde yapılamaz`, kod: 'MASAUSTU' });
      let m: Motor;
      if (!yururlukte) {
        m = await motor('onizleme', a.onizleme!.depo, { kullanici: a.onizleme!.kullanici });
      } else {
        const f = c?.o.kod ? await a.firma(c.o.kod) : undefined;
        // Web erişimi kapatıldıysa ya da kopya kaldırıldıysa oturum düşer.
        if (!c || !f) { if (c) oturumlar.delete(c.id); return gonder(401, { hata: 'Firma kodunu girin', kod: 'FIRMA' }); }
        m = await motor(f.yer, f.depo, { f });
      }
      if (motorYolu === '/giris' && !sinirla(`giris:${ip}`)) return gonder(429, { hata: 'Çok fazla deneme; bir dakika sonra tekrar deneyin' });
      const g = y === 'POST' ? await govde(r, motorYolu === '/belge/yukle' || motorYolu === '/banka/ekstre-dosyasi' ? 70_000_000 : 1_000_000) : undefined;
      const basliklar: Record<string, string> = { host: '127.0.0.1', 'x-denk-belirtec': m.belirtec };
      if (g !== undefined) basliklar['content-type'] = 'application/json';
      const istekKimligi = r.headers['x-denk-istek'];
      if (typeof istekKimligi === 'string') basliklar['x-denk-istek'] = istekKimligi;
      if (c?.o.motorOturumu) basliklar['x-denk-oturum'] = c.o.motorOturumu;
      const yanit = await ilet(m.port, y, motorYolu + url.search, basliklar, g);
      let govdeMetni = yanit.govde;
      // Motorun oturum anahtarı tarayıcıya verilmez; kapının çerezindeki oturuma bağlanır.
      if (motorYolu === '/giris' && yanit.durum === 200 && c) {
        const v = JSON.parse(govdeMetni) as { oturum: string };
        c.o.motorOturumu = v.oturum;
        govdeMetni = JSON.stringify({ ...v, oturum: 'web' });
      }
      if (motorYolu === '/cikis' && c) delete c.o.motorOturumu;
      const b = Buffer.from(govdeMetni);
      s.writeHead(yanit.durum, { 'content-type': 'application/json; charset=utf-8', 'content-length': b.length, 'cache-control': 'no-store', ...GUVENLIK_BASLIKLARI });
      s.end(b);
    } catch (e) {
      if (e instanceof IstekHatasi) return gonder(e.durum, { hata: e.message });
      console.error('web kapısı:', e);
      return gonder(500, { hata: 'Sunucu hatası' });
    }
  }

  async function statik(yol: string, s: ServerResponse) {
    // Web ve mobile özel dosyalar önce, sonra masaüstüyle ortak arayüz.
    let cozulmus: string;
    try { cozulmus = decodeURIComponent(yol === '/' ? '/index.html' : yol); } catch { s.writeHead(400).end(); return; }
    for (const kok of [normalize(a.webKlasoru + sep), normalize(a.arayuzKlasoru + sep)]) {
      const dosya = normalize(join(kok, cozulmus));
      if (!dosya.startsWith(kok)) { s.writeHead(403).end(); return; }
      let icerik: Buffer | string;
      try { icerik = await readFile(dosya); } catch { continue; }
      if (dosya.endsWith('index.html')) {
        icerik = icerik.toString('utf8').replace('<!--DENK_OTURUM-->',
          `<meta name="denk-kip" content="web"><link rel="manifest" href="/manifest.webmanifest"><meta name="theme-color" content="#ffffff"><link rel="apple-touch-icon" href="/ikon-192.png">`);
      }
      // Servis çalışanı ve sayfa önbelleğe alınmaz (güncelleme hemen gelsin); veri hiçbir zaman önbelleğe alınmaz.
      s.writeHead(200, { 'content-type': TURLER[extname(dosya)] ?? 'application/octet-stream', 'cache-control': 'no-cache', ...GUVENLIK_BASLIKLARI });
      s.end(icerik);
      return;
    }
    s.writeHead(404, { 'content-type': 'text/plain; charset=utf-8', ...GUVENLIK_BASLIKLARI }).end('Bulunamadı');
  }

  return {
    isle,
    sunucu: () => createServer((r, s) => { void isle(r, s); }),
    kapat: () => { for (const v of motorlar.values()) void v.motor.then(m => m.sunucu.close()); motorlar.clear(); oturumlar.clear(); },
  };
}

class IstekHatasi extends Error { readonly durum: number; constructor(d: number, m: string) { super(m); this.durum = d; } }

async function govde(r: IncomingMessage, sinir: number): Promise<string> {
  const p: Buffer[] = []; let n = 0;
  for await (const x of r) { n += (x as Buffer).length; if (n > sinir) throw new IstekHatasi(413, 'İstek çok büyük'); p.push(x as Buffer); }
  return Buffer.concat(p).toString('utf8');
}

function ilet(port: number, yontem: string, yol: string, basliklar: Record<string, string>, g?: string): Promise<{ durum: number; govde: string }> {
  return new Promise((ok, red) => {
    const q = request({ host: '127.0.0.1', port, method: yontem, path: `/api${yol}`, headers: { ...basliklar, ...(g !== undefined ? { 'content-length': Buffer.byteLength(g) } : {}) } }, y => {
      const p: Buffer[] = [];
      y.on('data', (x: Buffer) => p.push(x));
      y.on('end', () => ok({ durum: y.statusCode ?? 502, govde: Buffer.concat(p).toString('utf8') }));
      y.on('error', red);
    });
    q.on('error', red);
    q.end(g);
  });
}
