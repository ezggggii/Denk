import { test } from 'node:test';
import { ornek } from './yardim/ornek.ts';
import assert from 'node:assert/strict';
import { ortam, mert, mm, calisan, simdi, hata } from './yardim/ortam.ts';
import { SqliteDepo } from '../src/depo/sqlite.ts';
import { Defter } from '../src/cekirdek/defter.ts';
import { bordroHesapla, nettenBrute, personelEkle, bordroKaydet } from '../src/bordro/bordro.ts';
import { muhtasarListesi } from '../src/vergi/muhtasar.ts';
import { apiBaslat, apiAnahtariOlustur, apiAnahtariIptal } from '../src/genel/api.ts';
import { denemeVerisiKur, denemeBaslat, abonelikDurumu, kullanim, PAKETLER } from '../src/genel/deneme.ts';
import { bakiyeleriCikar } from '../src/cekirdek/bakiyeler.ts';
import { dijitalDenetim } from '../src/rapor/denetim.ts';

test('bordro: 2026 asgari ücret neti 28.075,50 TL, vergi ve damga istisnası, işveren maliyeti', () => {
  const a = bordroHesapla({ brut: 3_303_000n, tarih: '2026-01-31' });
  assert.equal(a.sgkIsci, 462_420n);
  assert.equal(a.issizlikIsci, 33_030n);
  assert.equal(a.gv, 0n);
  assert.equal(a.damga, 0n);
  assert.equal(a.net, 2_807_550n);
  assert.equal(a.isverenMaliyeti, 3_303_000n + 718_403n + 66_060n - 66_060n);
  const b = bordroHesapla({ brut: 5_000_000n, tarih: '2026-01-31' });
  // GV matrahı 42.500; vergi 6.375 − istisna 4.211,33 = 2.163,67; damga 379,50 − 250,70 = 128,80
  assert.equal(b.gvMatrahi, 4_250_000n);
  assert.equal(b.gv, 216_367n);
  assert.equal(b.damga, 12_880n);
  assert.equal(nettenBrute(b.net, { tarih: '2026-01-31' }), 5_000_000n);
  const tavan = bordroHesapla({ brut: 40_000_000n, tarih: '2026-01-31' });
  assert.equal(tavan.sgkMatrahi, 29_727_000n);
  const yari = bordroHesapla({ brut: 3_303_000n, tarih: '2026-01-31', gun: 15 });
  assert.equal(yari.brut, 1_651_500n);
  assert.equal(yari.gv, 0n);
  // kümülatif: yılın sonlarında üst dilime geçen ücrette istisna sonrası vergi artar
  const g = bordroHesapla({ brut: 5_000_000n, tarih: '2026-12-31', kumulatifMatrah: 46_750_000n, kumulatifAsgariMatrah: 30_883_050n });
  assert.ok(g.gv > b.gv);
});

test('bordro kaydı: tahakkuk fişi dengede, muhtasara ücret stopajı, kümülatif ay ay taşınır', () => {
  const { depo, defter } = ortam();
  assert.throws(() => personelEkle(depo, { ad: 'X', tckn: '123', giris: '2026-01-01', brut: 3_303_000n }, mert), hata('VKN'));
  assert.throws(() => personelEkle(depo, { ad: 'X', tckn: '10000000146', giris: '2026-01-01', brut: 100n }, mert), hata('TUTAR'));
  personelEkle(depo, { ad: 'Ali Usta', tckn: '10000000146', giris: '2026-01-01', brut: 5_000_000n }, mert);
  assert.throws(() => bordroKaydet(depo, defter, '2026-01', mert), hata('YETKI'));
  const r = bordroKaydet(depo, defter, '2026-01', mm);
  const t = r.fis.satirlar.reduce((a, s) => a + s.borc - s.alacak, 0n);
  assert.equal(t, 0n);
  assert.equal(r.fis.satirlar.find(s => s.hesap === '360')!.alacak, 216_367n + 12_880n);
  assert.equal(muhtasarListesi(depo, '2026-01').gruplar[0]!.tur, 'ucret');
  assert.throws(() => bordroKaydet(depo, defter, '2026-01', mm), hata('TEKRAR'));
  const s2 = bordroKaydet(depo, defter, '2026-02', mm).bordro.satirlar[0]!.s;
  assert.equal(s2.yeniKumulatifMatrah, 8_500_000n);
});

ornek(['genel.api'], 'yerel API: anahtarsız 401, kapsam dışı 403, belge kuyruğa düşer, iptal edilen anahtar çalışmaz, sınır', async () => {
  const { depo } = ortam();
  const oku = apiAnahtariOlustur(depo, 'Rapor', ['oku'], mert, simdi);
  const belge = apiAnahtariOlustur(depo, 'Entegrasyon', ['belge'], mert, simdi);
  assert.throws(() => apiAnahtariOlustur(depo, 'x', ['oku'], calisan), hata('YETKI'));
  assert.ok(!JSON.stringify(depo.kartlar('api-anahtar')).includes(oku.anahtar));
  const s = await apiBaslat(depo, 0, 5);
  try {
    const adr = `http://127.0.0.1:${(s.address() as { port: number }).port}`;
    const iste = (yol: string, anahtar?: string, govde?: unknown) => fetch(adr + yol, { method: govde ? 'POST' : 'GET', headers: { ...(anahtar ? { authorization: `Bearer ${anahtar}` } : {}), 'content-type': 'application/json' }, ...(govde ? { body: JSON.stringify(govde) } : {}) });
    assert.equal((await iste('/saglik')).status, 200);
    assert.equal((await iste('/hesap-bakiyeleri')).status, 401);
    assert.equal((await iste('/hesap-bakiyeleri', oku.anahtar)).status, 200);
    assert.equal((await iste('/belge', oku.anahtar, { dosyaAdi: 'a', icerik: 'b' })).status, 403);
    const r = await iste('/belge', belge.anahtar, { dosyaAdi: 'fis.txt', icerik: 'okunamaz' });
    assert.equal(r.status, 201);
    assert.equal(((await r.json()) as { durum: string }).durum, 'okunamadi');
    apiAnahtariIptal(depo, belge.id, mert);
    assert.equal((await iste('/belge', belge.anahtar, { dosyaAdi: 'x', icerik: 'y' })).status, 401);
    for (let i = 0; i < 3; i++) await iste('/hizmetler', oku.anahtar);
    assert.equal((await iste('/hizmetler', oku.anahtar)).status, 429);
  } finally { s.close(); }
});

ornek(['genel.deneme', 'ayar.abonelik'], 'deneme verisi: dolu ve tutarlı örnek işletme, yalnız boş veritabanına; abonelik iskeleti fiyatsız', () => {
  const depo = new SqliteDepo(':memory:');
  const r = denemeVerisiKur(depo);
  assert.equal(r.faturalar, 9);
  assert.equal(bakiyeleriCikar(depo.fisler(), '2026-01-01', '2026-12-31').dengede, true);
  assert.equal(new Defter(depo).dogrula(), null);
  assert.equal(dijitalDenetim(depo, '2026-11-30').filter(b => b.seviye === 'kritik').length, 0);
  assert.throws(() => denemeVerisiKur(depo), hata('DENEME'));
  assert.ok(PAKETLER.every(p => p.fiyatAylik === null));
  assert.equal(abonelikDurumu(depo, '2026-11-30').durum, 'yok');
  denemeBaslat(depo, '2026-11-30', 14);
  assert.equal(abonelikDurumu(depo, '2026-12-12').durum, 'bitiyor');
  assert.equal(abonelikDurumu(depo, '2026-12-20').yazmaAcik, false);
  assert.equal(kullanim(depo, '2026-11').fatura, 3);
});
