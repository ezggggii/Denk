import { createServer, type IncomingMessage, type Server } from 'node:http';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { DefterHatasi, type Kullanici } from '../cekirdek/defter.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { bakiyeleriCikar } from '../cekirdek/bakiyeler.ts';
import { belgeEkle, kuyrukOku } from '../belge/kuyruk.ts';
import { cariler } from '../kartlar/cari.ts';
import { HIZMETLER } from '../bilgi/index.ts';
import { URUN } from '../urun.ts';

/**
 * Geliştirici API'si (hizmet: genel.api). Programın kendi servisleri yerel bir HTTP uç noktası olarak açılır:
 * belge gönder (kuyruğa düşer, okunan alanlar JSON döner), hesap bakiyeleri, cariler, hizmet kataloğu.
 *
 * Güvenlik: yalnız 127.0.0.1'de dinler (dışarı açmak ayrı karar); anahtar kullanıcı başınadır ve kapsamlıdır ('oku', 'belge');
 * veritabanında anahtarın kendisi değil SHA-256 özeti tutulur, anahtar yalnız oluşturulduğu anda bir kez gösterilir.
 * Dakikalık istek sınırı; her istek denetim izine değil, ayrı istek günlüğüne yazılır. API'den gelen belge doğrudan kayda
 * dönüşmez, onay kuyruğuna düşer.
 */
export type ApiKapsami = 'oku' | 'belge';
interface ApiAnahtari { id: string; ozet: string; ad: string; kapsam: ApiKapsami[]; olusturan: string; zaman: string; iptal: boolean }
const KART = 'api-anahtar', GUNLUK = 'api-gunluk';
const ozet = (a: string) => createHash('sha256').update(a).digest('hex');

export function apiAnahtariOlustur(depo: TamDepo, ad: string, kapsam: ApiKapsami[], kim: Kullanici, zaman = new Date()): { id: string; anahtar: string } {
  if (kim.rol !== 'sahip' && kim.rol !== 'mali-musavir') throw new DefterHatasi('YETKI', 'API anahtarını işletme sahibi veya mali müşavir oluşturur');
  if (!kapsam.length) throw new DefterHatasi('KAPSAM', 'En az bir yetki seçin');
  const id = `k${String(depo.seriSonraki('api-anahtar')).padStart(4, '0')}`;
  const anahtar = `nzm_${id}_${randomBytes(24).toString('base64url')}`;
  depo.kartYaz<ApiAnahtari>(KART, id, { id, ozet: ozet(anahtar), ad, kapsam, olusturan: `${kim.ad} (${kim.rol})`, zaman: zaman.toISOString(), iptal: false });
  return { id, anahtar };
}
export function apiAnahtariIptal(depo: TamDepo, id: string, kim: Kullanici) {
  if (kim.rol !== 'sahip' && kim.rol !== 'mali-musavir') throw new DefterHatasi('YETKI', 'Anahtarı işletme sahibi veya mali müşavir iptal eder');
  const k = depo.kart<ApiAnahtari>(KART, id);
  if (!k) throw new DefterHatasi('BULUNAMADI', 'Anahtar yok');
  depo.kartYaz(KART, id, { ...k, iptal: true });
}

function dogrula(depo: TamDepo, baslik: string | undefined): ApiAnahtari | undefined {
  const a = /^Bearer (nzm_(k\d{4})_[\w-]+)$/.exec(baslik ?? '');
  if (!a) return undefined;
  const k = depo.kart<ApiAnahtari>(KART, a[2]!);
  if (!k || k.iptal) return undefined;
  const x = Buffer.from(ozet(a[1]!), 'hex'), y = Buffer.from(k.ozet, 'hex');
  return x.length === y.length && timingSafeEqual(x, y) ? k : undefined;
}

async function govde(r: IncomingMessage, sinir = 5_000_000): Promise<string> {
  let n = 0; const p: Buffer[] = [];
  for await (const c of r) { n += (c as Buffer).length; if (n > sinir) throw new DefterHatasi('BOYUT', 'İstek çok büyük'); p.push(c as Buffer); }
  return Buffer.concat(p).toString('utf8');
}
const json = (v: unknown) => JSON.stringify(v, (_, x) => (typeof x === 'bigint' ? x.toString() : x));

/** Yerel API sunucusu. port 0 verilirse boş bir port seçilir. */
export function apiBaslat(depo: TamDepo, port = 0, dakikalikSinir = 60): Promise<Server> {
  const sayac = new Map<string, { dk: number; n: number }>();
  const s = createServer(async (req, res) => {
    const gonder = (kod: number, v: unknown) => { res.writeHead(kod, { 'content-type': 'application/json; charset=utf-8' }); res.end(json(v)); };
    try {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      if (url.pathname === '/saglik') return gonder(200, { urun: URUN.ad, durum: 'calisiyor' });
      const k = dogrula(depo, req.headers.authorization);
      if (!k) return gonder(401, { hata: 'Geçersiz ya da iptal edilmiş API anahtarı' });
      const dk = Math.floor(Date.now() / 60_000), c = sayac.get(k.id);
      const n = c && c.dk === dk ? c.n + 1 : 1;
      sayac.set(k.id, { dk, n });
      if (n > dakikalikSinir) return gonder(429, { hata: 'Dakikalık istek sınırı aşıldı' });
      depo.kartYaz(GUNLUK, `${new Date().toISOString()}-${depo.seriSonraki('api-gunluk')}`, { anahtar: k.id, yol: url.pathname, yontem: req.method });
      const gerek = (x: ApiKapsami) => { if (!k.kapsam.includes(x)) throw new DefterHatasi('YETKI', `Bu anahtarın "${x}" yetkisi yok`); };
      if (req.method === 'GET' && url.pathname === '/hizmetler') { gerek('oku'); return gonder(200, HIZMETLER.map(h => ({ kod: h.kod, ad: h.ad, amac: h.amac, durum: h.durum }))); }
      if (req.method === 'GET' && url.pathname === '/hesap-bakiyeleri') {
        gerek('oku');
        const bas = url.searchParams.get('bas') ?? '0000-01-01', bit = url.searchParams.get('bit') ?? '9999-12-31';
        return gonder(200, bakiyeleriCikar(depo.fisler(), bas, bit));
      }
      if (req.method === 'GET' && url.pathname === '/cariler') { gerek('oku'); return gonder(200, cariler(depo).map(c => ({ kod: c.kod, unvan: c.unvan, tur: c.tur }))); }
      if (req.method === 'POST' && url.pathname === '/belge') {
        gerek('belge');
        const g = JSON.parse(await govde(req)) as { dosyaAdi?: string; icerik?: string };
        if (!g.dosyaAdi || !g.icerik) throw new DefterHatasi('BELGE', 'dosyaAdi ve icerik zorunlu');
        const b = belgeEkle(depo, { kanal: 'api', dosyaAdi: g.dosyaAdi, icerik: g.icerik, gonderen: k.ad });
        return gonder(201, { id: b.id, durum: b.durum, okunan: b.okunan, oneri: b.oneri, uyarilar: b.uyarilar, hata: b.hata });
      }
      if (req.method === 'GET' && url.pathname.startsWith('/belge/')) { gerek('belge'); const b = kuyrukOku(depo, url.pathname.slice(7)); return b ? gonder(200, b) : gonder(404, { hata: 'Belge yok' }); }
      return gonder(404, { hata: 'Uç nokta yok' });
    } catch (e) {
      if (e instanceof DefterHatasi) return gonder(e.kod === 'YETKI' ? 403 : 400, { hata: e.message, kod: e.kod });
      if (e instanceof SyntaxError) return gonder(400, { hata: 'Geçersiz JSON' });
      return gonder(500, { hata: 'Beklenmeyen hata' });
    }
  });
  return new Promise((ok, red) => { s.once('error', red); s.listen(port, '127.0.0.1', () => ok(s)); });
}
