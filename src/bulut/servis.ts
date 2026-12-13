import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { BulutDeposu, CihazBilgisi, Kimlik } from './depo.ts';
import { belgeMesajlari, gelenMuhurle, imzaDogru, medyaIndir, numaraOzeti, webhookDogrula } from '../belge/whatsapp.ts';

/**
 * Denk bulut servisi (hizmet: ayar.bulut). Masaüstü programı veritabanına doğrudan bağlanmaz; bu web servisiyle konuşur.
 * Servis Huawei Cloud Türkiye'de bir sunucuda (ECS) çalışır, önünde TLS sonlandıran yük dengeleyici durur; veritabanı
 * şifresi yalnız serviste bulunur, müşterinin bilgisayarına hiç gitmez.
 *
 * Yetki: her cihaz kendi erişim jetonuyla gelir (Authorization: Bearer). İşletme sahibi cihazı davet açar, cihaz kaldırır,
 * anahtar bırakır ve anlık görüntü yazar; müşavir ve diğer cihazlar değişiklik gönderir ve alır.
 * Kimliksiz uçlar (firma açma, davet kullanma, kurtarma) IP başına dakikada sınırlıdır; firma açma üretimde lisans anahtarı ister.
 */
export interface ServisAyarlari {
  /** Verilirse yeni firma açmak için X-Denk-Lisans başlığında bu değerlerden biri istenir */
  lisansAnahtarlari?: ReadonlySet<string>;
  /** Kimliksiz uçlarda IP başına dakikada en çok istek (varsayılan 20) */
  dakikadaSinir?: number;
  /** En büyük istek gövdesi (bayt, varsayılan 64 MB; anlık görüntü için) */
  enBuyukGovde?: number;
  saat?: () => Date;
  /**
   * Servis TLS sonlandıran yük dengeleyicinin arkasındaysa true: istek sınırı X-Forwarded-For'daki istemci adresine
   * göre tutulur (yoksa bütün istemciler dengeleyicinin tek adresinden gelir). Verilmezse DENK_BULUT_VEKIL=1 ile açılır.
   * Servis doğrudan internete açıksa açılmamalı: başlığı istemci uydurabilir.
   */
  guvenilirVekil?: boolean;
  /**
   * WhatsApp'tan belge alma (Meta WhatsApp Cloud API). Verilmezse uçlar kapalı. Sırlar sunucu ortamından okunur
   * (DENK_WA_DOGRULAMA, DENK_WA_SIR, DENK_WA_JETON, DENK_WA_BIBER); koda ve depoya yazılmaz.
   */
  whatsapp?: { dogrulamaJetonu: string; uygulamaSirri: string; erisimJetonu: string; biber: string; fetch?: typeof fetch };
}

/** Düz metin yanıt (Meta webhook doğrulaması hub.challenge'ı aynen bekler). */
class MetinYanit { readonly metin: string; constructor(m: string) { this.metin = m; } }

class IstekHatasi extends Error {
  readonly durum: number;
  constructor(durum: number, mesaj: string) { super(mesaj); this.durum = durum; }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const b64 = (s: unknown, alan: string) => {
  if (typeof s !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(s)) throw new IstekHatasi(400, `${alan} geçersiz`);
  return Buffer.from(s, 'base64');
};
const tamsayi = (s: unknown, alan: string, enAz = 0, enCok = Number.MAX_SAFE_INTEGER) => {
  const n = typeof s === 'string' ? Number(s) : s;
  if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < enAz || n > enCok) throw new IstekHatasi(400, `${alan} geçersiz`);
  return n;
};
// anahtar_no PostgreSQL'de integer (CHECK >= 1): aralık dışı değer veritabanına varıp 500 vermesin.
const anahtarNo = (s: unknown) => tamsayi(s, 'anahtar no', 1, 2147483647);
const metin = (s: unknown, alan: string, en = 200) => {
  if (typeof s !== 'string' || !s.trim() || s.length > en) throw new IstekHatasi(400, `${alan} geçersiz`);
  return s.trim();
};
const cihazBilgisi = (c: unknown): CihazBilgisi => {
  const o = (c ?? {}) as Record<string, unknown>;
  return { ad: metin(o.ad, 'cihaz adı'), acikAnahtar: metin(o.acikAnahtar, 'cihaz anahtarı', 200) };
};

export function bulutServisi(depo: BulutDeposu, ayar: ServisAyarlari = {}) {
  const saat = ayar.saat ?? (() => new Date());
  const sinir = ayar.dakikadaSinir ?? 20, enBuyuk = ayar.enBuyukGovde ?? 64 * 1024 * 1024;
  const sayac = new Map<string, { dakika: number; n: number }>();
  const vekil = ayar.guvenilirVekil ?? process.env.DENK_BULUT_VEKIL === '1';
  // Dengeleyici kendi gördüğü adresi başlığın sonuna ekler; öncekiler istemcinin uydurması olabilir, en sondaki esas.
  const istemciAdresi = (r: IncomingMessage) => {
    const soket = r.socket.remoteAddress ?? '?';
    if (!vekil) return soket;
    const b = r.headers['x-forwarded-for'];
    const son = (Array.isArray(b) ? b.join(',') : b ?? '').split(',').map(x => x.trim()).filter(Boolean).at(-1);
    return son ?? soket;
  };

  const sinirla = (ip: string) => {
    const dakika = Math.floor(saat().getTime() / 60000);
    const s = sayac.get(ip);
    if (!s || s.dakika !== dakika) { sayac.set(ip, { dakika, n: 1 }); if (sayac.size > 10000) sayac.clear(); return; }
    if (++s.n > sinir) throw new IstekHatasi(429, 'Çok fazla deneme; bir dakika sonra tekrar deneyin');
  };

  async function hamOku(r: IncomingMessage, sinirBayt = enBuyuk): Promise<Buffer> {
    const parcalar: Buffer[] = [];
    let boy = 0;
    for await (const p of r) {
      boy += (p as Buffer).length;
      if (boy > sinirBayt) throw new IstekHatasi(413, 'İstek çok büyük');
      parcalar.push(p as Buffer);
    }
    return Buffer.concat(parcalar);
  }
  async function govdeOku(r: IncomingMessage): Promise<Record<string, unknown>> {
    const ham = await hamOku(r);
    if (!ham.length) return {};
    try { const v = JSON.parse(ham.toString('utf8')); if (v && typeof v === 'object') return v; } catch { /* aşağıda */ }
    throw new IstekHatasi(400, 'Gövde JSON değil');
  }

  /**
   * Meta'nın bildirdiği belgeleri alır: gönderen numara bir firmaya kayıtlı değilse atlanır; kayıtlıysa medya indirilir,
   * firmanın etkin cihazlarına mühürlenip gelen kutusuna konur. Bir belge indirilemezse 500 döner, Meta yeniden dener
   * (aynı mesaj ikinci kez eklenmez).
   */
  async function whatsappBildirimi(ham: Buffer, imza: string | undefined) {
    const wa = ayar.whatsapp!;
    if (!imzaDogru(ham, imza, wa.uygulamaSirri)) throw new IstekHatasi(401, 'İmza geçersiz');
    let govde: unknown;
    try { govde = JSON.parse(ham.toString('utf8')); } catch { throw new IstekHatasi(400, 'Gövde JSON değil'); }
    const { belgeler } = belgeMesajlari(govde);
    let alinan = 0, bilinmeyen = 0, hata = 0;
    for (const b of belgeler) {
      const firmaId = await depo.waFirma(numaraOzeti(b.gonderen, wa.biber));
      if (!firmaId) { bilinmeyen++; continue; }
      try {
        const cihazlar = (await depo.cihazlar(firmaId)).filter(c => !c.iptal);
        const veri = await medyaIndir(b, wa.erisimJetonu, wa.fetch);
        if (await depo.gelenEkle(firmaId, gelenMuhurle(firmaId, b, veri, cihazlar))) alinan++;
      } catch (e) { hata++; console.error('whatsapp belgesi alınamadı:', (e as Error).message); }
    }
    if (hata) throw new IstekHatasi(500, 'Belge alınamadı; yeniden denenecek');
    return { alinan, bilinmeyen };
  }

  async function kimlikIste(r: IncomingMessage): Promise<Kimlik> {
    const m = /^Bearer ([A-Za-z0-9_-]{20,100})$/.exec(r.headers.authorization ?? '');
    const k = m ? await depo.kimlik(m[1]!) : undefined;
    if (!k) throw new IstekHatasi(401, 'Bu cihazın bulut erişimi yok ya da kaldırılmış');
    return k;
  }
  const sahip = (k: Kimlik) => { if (k.rol !== 'sahip') throw new IstekHatasi(403, 'Bu işlemi yalnız işletme sahibinin cihazı yapar'); };

  async function yonlendir(r: IncomingMessage): Promise<unknown> {
    const url = new URL(r.url ?? '/', 'http://x');
    const yol = url.pathname, y = r.method ?? 'GET';
    const ip = istemciAdresi(r);
    if (y === 'GET' && yol === '/v1/saglik') return { durum: 'calisiyor' };

    // WhatsApp webhook'u (Meta çağırır; kimlik imzayla)
    if (yol === '/v1/whatsapp/webhook') {
      if (!ayar.whatsapp) throw new IstekHatasi(404, 'WhatsApp kanalı kapalı');
      if (y === 'GET') {
        const c = webhookDogrula(url.searchParams, ayar.whatsapp.dogrulamaJetonu);
        if (c === undefined) throw new IstekHatasi(403, 'Doğrulama jetonu tutmuyor');
        return new MetinYanit(c);
      }
      if (y === 'POST') return whatsappBildirimi(await hamOku(r, 1024 * 1024), r.headers['x-hub-signature-256'] as string | undefined);
    }

    // Kimliksiz uçlar
    if (y === 'POST' && yol === '/v1/firma') {
      sinirla(ip);
      if (ayar.lisansAnahtarlari && !ayar.lisansAnahtarlari.has(String(r.headers['x-denk-lisans'] ?? ''))) throw new IstekHatasi(403, 'Lisans anahtarı geçersiz');
      const g = await govdeOku(r);
      return depo.firmaOlustur(cihazBilgisi(g.cihaz), saat());
    }
    if (y === 'POST' && yol === '/v1/davet/kullan') {
      sinirla(ip);
      const g = await govdeOku(r);
      const sonuc = await depo.davetKullan(metin(g.kod, 'davet kodu', 64), cihazBilgisi(g.cihaz), saat());
      if (!sonuc) throw new IstekHatasi(404, 'Davet kodu geçersiz, kullanılmış ya da süresi dolmuş');
      return sonuc;
    }
    if (y === 'POST' && yol === '/v1/kurtarma/ara') {
      sinirla(ip);
      const g = await govdeOku(r);
      const v = metin(g.vknOzeti, 'vkn', 64);
      if (!/^[0-9a-f]{64}$/.test(v)) throw new IstekHatasi(400, 'vkn geçersiz');
      return { kayitlar: await depo.kurtarmaAra(v) };
    }
    if (y === 'POST' && yol === '/v1/kurtarma/giris') {
      sinirla(ip);
      const g = await govdeOku(r);
      const firmaId = metin(g.firmaId, 'firma', 36);
      if (!UUID.test(firmaId)) throw new IstekHatasi(400, 'firma geçersiz');
      const sonuc = await depo.kurtarmaGiris(firmaId, b64(g.girisAnahtari, 'giriş anahtarı'), cihazBilgisi(g.cihaz), saat());
      if (!sonuc) throw new IstekHatasi(403, 'Kurtarma bilgisi uymuyor');
      return sonuc;
    }

    const k = await kimlikIste(r);
    if (y === 'GET' && yol === '/v1/ben') return k;
    if (y === 'POST' && yol === '/v1/davet') {
      sahip(k);
      const g = await govdeOku(r);
      const rol = g.rol === 'musavir' || g.rol === 'cihaz' || g.rol === 'calisan' ? g.rol : undefined;
      if (!rol) throw new IstekHatasi(400, 'rol geçersiz');
      const gun = Math.min(tamsayi(g.gun ?? 7, 'gün') || 7, 30);
      const bitis = new Date(saat().getTime() + gun * 86400000);
      return { kod: await depo.davetOlustur(k.firmaId, rol, bitis), bitis: bitis.toISOString() };
    }
    if (y === 'GET' && yol === '/v1/cihazlar') return { cihazlar: await depo.cihazlar(k.firmaId) };
    const iptal = /^\/v1\/cihazlar\/([0-9a-f-]{36})$/.exec(yol);
    if (y === 'DELETE' && iptal) {
      sahip(k);
      if (iptal[1] === k.cihazId) throw new IstekHatasi(400, 'Cihaz kendi erişimini kaldıramaz');
      if (!(await depo.cihazIptal(k.firmaId, iptal[1]!, saat()))) throw new IstekHatasi(404, 'Cihaz bulunamadı');
      return { tamam: true };
    }
    if (y === 'PUT' && yol === '/v1/anahtar') {
      sahip(k);
      const g = await govdeOku(r);
      const alici = metin(g.alici, 'alıcı', 36);
      if (alici !== 'kurtarma' && !(await depo.cihazlar(k.firmaId)).some(c => c.id === alici && !c.iptal)) throw new IstekHatasi(404, 'Alıcı cihaz bulunamadı');
      await depo.anahtarBirak(k.firmaId, alici, { anahtarNo: anahtarNo(g.anahtarNo), veri: b64(g.veri, 'anahtar') });
      return { tamam: true };
    }
    if (y === 'GET' && yol === '/v1/anahtar') {
      const alici = url.searchParams.get('alici') === 'kurtarma' && k.rol === 'sahip' ? 'kurtarma' : k.cihazId;
      return { anahtarlar: (await depo.anahtarlar(k.firmaId, alici)).map(a => ({ anahtarNo: a.anahtarNo, veri: a.veri.toString('base64') })) };
    }
    if (y === 'POST' && yol === '/v1/paket') {
      const g = await govdeOku(r);
      const p = { ilkSira: tamsayi(g.ilkSira, 'ilk sıra'), sonSira: tamsayi(g.sonSira, 'son sıra'), anahtarNo: anahtarNo(g.anahtarNo), veri: b64(g.veri, 'paket') };
      if (p.ilkSira < 1 || p.sonSira < p.ilkSira) throw new IstekHatasi(400, 'sıra geçersiz');
      return depo.paketEkle(k.firmaId, k.cihazId, tamsayi(g.sonGorulen, 'son görülen'), p, saat());
    }
    if (y === 'GET' && yol === '/v1/paket') {
      const sonra = tamsayi(url.searchParams.get('sonra') ?? '0', 'sonra'), adet = Math.min(tamsayi(url.searchParams.get('sinir') ?? '100', 'sınır') || 100, 500);
      return { paketler: (await depo.paketler(k.firmaId, sonra, adet)).map(p => ({ ...p, veri: p.veri.toString('base64') })) };
    }
    if (y === 'PUT' && yol === '/v1/goruntu') {
      // Bulut çalışanı da bırakır: sahibin bilgisayarı uzun süre kapalıyken yeni cihaz güncel görüntüden başlasın.
      if (k.rol !== 'sahip' && k.rol !== 'calisan') throw new IstekHatasi(403, 'Anlık görüntüyü işletme sahibinin cihazı ya da bulut çalışanı bırakır');
      const g = await govdeOku(r);
      await depo.goruntuYaz(k.firmaId, { sira: tamsayi(g.sira, 'sıra'), anahtarNo: anahtarNo(g.anahtarNo), veri: b64(g.veri, 'görüntü'), zaman: saat().toISOString() });
      return { tamam: true };
    }
    if (y === 'GET' && yol === '/v1/goruntu') {
      const g = await depo.sonGoruntu(k.firmaId);
      return { goruntu: g ? { ...g, veri: g.veri.toString('base64') } : null };
    }
    if (y === 'PUT' && yol === '/v1/kurtarma') {
      sahip(k);
      const g = await govdeOku(r);
      const v = metin(g.vknOzeti, 'vkn', 64);
      if (!/^[0-9a-f]{64}$/.test(v)) throw new IstekHatasi(400, 'vkn geçersiz');
      await depo.kurtarmaYaz(k.firmaId, v, metin(g.anahtarDosyasi, 'anahtar dosyası', 4000), b64(g.girisAnahtari, 'giriş anahtarı'));
      return { tamam: true };
    }
    // WhatsApp: numara kaydı (sahip), cihazın gelen kutusu
    if (yol.startsWith('/v1/whatsapp/')) {
      if (!ayar.whatsapp) throw new IstekHatasi(404, 'WhatsApp kanalı kapalı');
      if (y === 'GET' && yol === '/v1/whatsapp/ayar') return { biber: ayar.whatsapp.biber };
      if (y === 'PUT' && yol === '/v1/whatsapp/numaralar') {
        sahip(k);
        const g = await govdeOku(r);
        if (!Array.isArray(g.ozetler) || g.ozetler.length > 20 || !g.ozetler.every(o => typeof o === 'string' && /^[0-9a-f]{64}$/.test(o))) throw new IstekHatasi(400, 'numaralar geçersiz');
        return depo.waNumaraYaz(k.firmaId, [...new Set(g.ozetler as string[])]);
      }
      if (y === 'GET' && yol === '/v1/whatsapp/gelen') {
        return { gelenler: (await depo.gelenler(k.firmaId, k.cihazId, 20)).map(x => ({ id: x.id, zaman: x.zaman, veri: x.veri.toString('base64'), zarf: x.zarf.toString('base64') })) };
      }
      const sil = /^\/v1\/whatsapp\/gelen\/([0-9a-f-]{36})$/.exec(yol);
      if (y === 'DELETE' && sil) {
        if (!(await depo.gelenSil(k.firmaId, sil[1]!))) throw new IstekHatasi(404, 'Kayıt bulunamadı');
        return { tamam: true };
      }
    }
    throw new IstekHatasi(404, 'Böyle bir uç yok');
  }

  async function isle(r: IncomingMessage, s: ServerResponse) {
    let durum = 200, govde: unknown;
    try { govde = await yonlendir(r); }
    catch (e) {
      if (e instanceof IstekHatasi) { durum = e.durum; govde = { hata: e.message }; }
      else { durum = 500; govde = { hata: 'Sunucu hatası' }; console.error('bulut servisi:', e); }
    }
    const metin = govde instanceof MetinYanit;
    const b = Buffer.from(govde instanceof MetinYanit ? govde.metin : JSON.stringify(govde));
    s.writeHead(durum, { 'content-type': metin ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8', 'content-length': b.length, 'cache-control': 'no-store' });
    s.end(b);
  }

  return { isle, sunucu: (): Server => createServer((r, s) => { void isle(r, s); }) };
}
