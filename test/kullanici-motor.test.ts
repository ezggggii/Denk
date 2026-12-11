import { test, after } from 'node:test';
import { ornek } from './yardim/ornek.ts';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { SqliteDepo } from '../src/depo/sqlite.ts';
import { motorBaslat } from '../src/arayuz/motor.ts';
import { firmaKaydet } from '../src/kartlar/firma.ts';
import { faturalar } from '../src/belge/fatura.ts';
import { girisYap, kullaniciEkle, hesapGuncelle, parolaDegistir, totpKodu, totpDogrula, ikiAdimliBaslat, ikiAdimliAc, hesaplar } from '../src/guvenlik/kullanicilar.ts';
import { hata } from './yardim/ortam.ts';

ornek(['ayar.kullanici'], 'kullanıcı: ilk hesap sahip, parola kuralları, özet saklanır, kilit, son sahip korunur', () => {
  const depo = new SqliteDepo(':memory:');
  const z = new Date('2026-12-06T10:00:00Z');
  assert.throws(() => kullaniciEkle(depo, { ad: 'Ali', rol: 'calisan', parola: 'uzun-bir-parola-1' }, null, z), hata('KURULUM'));
  assert.throws(() => kullaniciEkle(depo, { ad: 'Mert', rol: 'sahip', parola: 'kisa' }, null, z), hata('PAROLA'));
  assert.throws(() => kullaniciEkle(depo, { ad: 'Mert', rol: 'sahip', parola: 'mert12345678' }, null, z), hata('PAROLA'));
  const s = kullaniciEkle(depo, { ad: 'Mert', rol: 'sahip', parola: 'Lezzet-Duragi-2026' }, null, z);
  assert.ok(!JSON.stringify(depo.kart('kullanici', s.id)).includes('Lezzet-Duragi-2026'), 'parola düz metin saklanmaz');
  const sahip = girisYap(depo, 'mert', 'Lezzet-Duragi-2026', z);
  assert.equal(sahip.rol, 'sahip');
  assert.throws(() => kullaniciEkle(depo, { ad: 'Ali', rol: 'calisan', parola: 'kasa-kasa-2026' }, { id: 'x', ad: 'x', rol: 'calisan' }, z), hata('YETKI'));
  const ali = kullaniciEkle(depo, { ad: 'Ali', rol: 'calisan', parola: 'kasa-kasa-2026' }, sahip, z);
  for (let i = 0; i < 4; i++) assert.throws(() => girisYap(depo, 'Ali', 'yanlis-parola', z), hata('GIRIS'));
  assert.throws(() => girisYap(depo, 'Ali', 'yanlis-parola', z), hata('GIRIS'));
  assert.throws(() => girisYap(depo, 'Ali', 'kasa-kasa-2026', z), hata('KILITLI'), 'doğru parola da kilitteyken geçmez');
  assert.equal(girisYap(depo, 'Ali', 'kasa-kasa-2026', new Date(z.getTime() + 16 * 60_000)).id, ali.id);
  assert.throws(() => hesapGuncelle(depo, s.id, { aktif: false }, sahip, z), hata('SON_SAHIP'));
  hesapGuncelle(depo, ali.id, { aktif: false }, sahip, z);
  assert.throws(() => girisYap(depo, 'Ali', 'kasa-kasa-2026', z), hata('GIRIS'));
  parolaDegistir(depo, s.id, 'Lezzet-Duragi-2026', 'Yeni-Parola-2027', z);
  assert.throws(() => girisYap(depo, 'Mert', 'Lezzet-Duragi-2026', z), hata('GIRIS'));
  assert.ok(depo.denetimKayitlari().some(d => d.islem === 'başarısız giriş' && /kilitlendi/.test(d.ayrinti)));
});

test('iki adımlı giriş: RFC 6238 test vektörü, açılınca kodsuz giriş olmaz', () => {
  const g = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'; // "12345678901234567890"
  assert.equal(totpKodu(g, new Date(59_000)), '287082');
  assert.equal(totpKodu(g, new Date(1_111_111_109_000)), '081804');
  assert.ok(totpDogrula(g, '287082', new Date(80_000)), 'bir adım saat kayması kabul');
  assert.ok(!totpDogrula(g, '287082', new Date(200_000)));
  const depo = new SqliteDepo(':memory:');
  const z = new Date('2026-12-06T10:00:00Z');
  const s = kullaniciEkle(depo, { ad: 'Mert', rol: 'sahip', parola: 'Lezzet-Duragi-2026' }, null, z);
  const { gizli, adres } = ikiAdimliBaslat('Denk', 'Mert');
  assert.match(adres, /^otpauth:\/\/totp\/Denk%3AMert\?secret=[A-Z2-7]+&issuer=Denk$/);
  assert.throws(() => ikiAdimliAc(depo, s.id, gizli, '000000', z), hata('KOD'));
  ikiAdimliAc(depo, s.id, gizli, totpKodu(gizli, z), z);
  assert.throws(() => girisYap(depo, 'Mert', 'Lezzet-Duragi-2026', z), hata('GIRIS'));
  assert.equal(girisYap(depo, 'Mert', 'Lezzet-Duragi-2026', z, totpKodu(gizli, z)).id, s.id);
});

// ── Motor: kurulum, giriş, kayıt yazma, rol, tekrar koruması ──
const depo = new SqliteDepo(':memory:');
let simdi = new Date('2026-11-30T09:00:00Z');
const m = await motorBaslat(depo, { belirtec: 'b', saat: () => simdi, bugun: () => '2026-11-30' });
after(() => { m.sunucu.close(); depo.kapat(); });
function iste(yol: string, g: { govde?: object; oturum?: string; istek?: string } = {}): Promise<{ kod: number; v: any; tekrar: boolean }> {
  return new Promise((ok, red) => {
    const h: Record<string, string> = { 'x-denk-belirtec': 'b', ...(g.oturum ? { 'x-denk-oturum': g.oturum } : {}), ...(g.istek ? { 'x-denk-istek': g.istek } : {}) };
    const r = request({ host: '127.0.0.1', port: m.port, path: `/api${yol}`, method: g.govde ? 'POST' : 'GET', headers: h }, res => {
      let s = ''; res.on('data', c => (s += c)); res.on('end', () => ok({ kod: res.statusCode ?? 0, v: s ? JSON.parse(s) : null, tekrar: res.headers['x-denk-tekrar'] === '1' }));
    });
    r.on('error', red); if (g.govde) r.write(JSON.stringify(g.govde)); r.end();
  });
}
const id = (n: number) => `istek${String(n).padStart(12, '0')}`;

test('motor: kurulum yalnız bir kez, girişsiz veri okunmaz, oturumla fatura kesilir, çift istek tek fatura', async () => {
  assert.equal((await iste('/ana-sayfa')).kod, 401);
  assert.equal((await iste('/oturum')).v.kurulumGerekli, true);
  const k = await iste('/kurulum', { govde: { ad: 'Mert', parola: 'Lezzet-Duragi-2026' } });
  assert.equal(k.kod, 200);
  const sahip = k.v.oturum as string;
  assert.equal((await iste('/kurulum', { govde: { ad: 'X', parola: 'baska-parola-123' } })).kod, 409);
  assert.equal((await iste('/ana-sayfa', { oturum: sahip })).kod, 200);
  assert.equal((await iste('/giris', { govde: { ad: 'Mert', parola: 'yanlis-parola' } })).kod, 401);

  firmaKaydet(depo, { vergiNo: '1234567890', unvan: 'Deneme Ltd.', vergiDairesi: 'Kadıköy', hukukiYapi: 'limited', faaliyet: 'alim-satim', defterTuru: 'bilanco', eFatura: true, eArsiv: true, eDefter: true, eIrsaliye: false, subeler: [] } as any, { id: 'K0001', ad: 'Mert', rol: 'sahip' }, simdi);
  assert.equal((await iste('/cari', { govde: { tur: 'musteri', unvan: 'Müşteri A.Ş.', vergiNo: '9876543217' }, oturum: sahip })).v.kod, 'ISTEK', 'istek kimliği zorunlu');
  const c = await iste('/cari', { govde: { tur: 'musteri', unvan: 'Müşteri A.Ş.', vergiNo: '9876543217' }, oturum: sahip, istek: id(1) });
  assert.equal(c.kod, 200);
  const fatura = { cariKodu: c.v.kod, tarih: '2026-11-30', kalemler: [{ aciklama: 'Defter', miktar: '2', birimFiyat: '10000', kdvOrani: 20 }] };
  const [f1, f2] = await Promise.all([iste('/fatura/satis', { govde: fatura, oturum: sahip, istek: id(2) }), iste('/fatura/satis', { govde: fatura, oturum: sahip, istek: id(2) })]);
  assert.equal(f1.kod, 200); assert.equal(f2.kod, 200);
  assert.equal(f1.v.fatura.no, f2.v.fatura.no);
  assert.ok(f1.tekrar !== f2.tekrar, 'biri ilk işlem, biri tekrar');
  assert.equal(faturalar(depo, 'satis').length, 1, 'çift istek tek fatura');
  assert.equal(f1.v.fatura.toplam.odenecek, '24000');
  assert.equal((await iste('/cari', { govde: { tur: 'musteri', unvan: 'Y', vergiNo: '9876543217' }, oturum: sahip, istek: id(2) })).kod, 409, 'kimlik başka işlemde kullanılamaz');
  const bos = await iste('/fatura/satis', { govde: { ...fatura, kalemler: [] }, oturum: sahip, istek: id(3) });
  assert.equal(bos.kod, 400);
});

test('motor: çalışan fatura iptal edemez, salt okunur yazamaz, pasif kullanıcının oturumu düşer, 8 saat hareketsizlik', async () => {
  const sahip = (await iste('/giris', { govde: { ad: 'Mert', parola: 'Lezzet-Duragi-2026' } })).v.oturum;
  assert.equal((await iste('/kullanici', { govde: { ad: 'Ali', rol: 'calisan', parola: 'kasa-kasa-2026' }, oturum: sahip, istek: id(10) })).kod, 200);
  assert.equal((await iste('/kullanici', { govde: { ad: 'Ece', rol: 'salt-okunur', parola: 'yalniz-bakar-26' }, oturum: sahip, istek: id(11) })).kod, 200);
  const ali = (await iste('/giris', { govde: { ad: 'Ali', parola: 'kasa-kasa-2026' } })).v.oturum;
  const ece = (await iste('/giris', { govde: { ad: 'Ece', parola: 'yalniz-bakar-26' } })).v.oturum;
  const no = faturalar(depo, 'satis')[0]!.no;
  assert.equal((await iste('/fatura/iptal', { govde: { no, tarih: '2026-11-30', gerekce: 'yanlış' }, oturum: ali, istek: id(12) })).kod, 403);
  assert.equal((await iste('/cari', { govde: { tur: 'musteri', unvan: 'Z', vergiNo: '1111111114' }, oturum: ece, istek: id(13) })).kod, 403);
  assert.equal((await iste('/kullanicilar', { oturum: ali })).kod, 403);
  const liste = (await iste('/kullanicilar', { oturum: sahip })).v;
  assert.equal(liste.length, 3);
  assert.ok(!JSON.stringify(liste).includes('parolaOzeti'));
  const aliId = hesaplar(depo).find(h => h.ad === 'Ali')!.id;
  assert.equal((await iste('/kullanici/guncelle', { govde: { id: aliId, aktif: false }, oturum: sahip, istek: id(14) })).kod, 200);
  assert.equal((await iste('/ana-sayfa', { oturum: ali })).kod, 401);
  simdi = new Date(simdi.getTime() + 9 * 3_600_000);
  assert.equal((await iste('/ana-sayfa', { oturum: sahip })).kod, 401);
});
