import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { SqliteDepo } from '../src/depo/sqlite.ts';
import { denemeVerisiKur } from '../src/genel/deneme.ts';
import { motorBaslat } from '../src/arayuz/motor.ts';

const depo = new SqliteDepo(':memory:');
denemeVerisiKur(depo);
const m = await motorBaslat(depo, { kullanici: { id: 's', ad: 'Sahip', rol: 'sahip' }, bugun: () => '2026-11-30', belirtec: 'gizli-belirtec' });
after(() => { m.sunucu.close(); depo.kapat(); });

function iste(yol: string, g: { yontem?: string; baslik?: Record<string, string>; govde?: string } = {}): Promise<{ kod: number; v: any; basliklar: Record<string, unknown> }> {
  return new Promise((ok, red) => {
    const r = request({ host: '127.0.0.1', port: m.port, path: yol, method: g.yontem ?? 'GET', headers: g.baslik ?? {} }, res => {
      let s = ''; res.on('data', c => (s += c)); res.on('end', () => ok({ kod: res.statusCode ?? 0, v: s ? JSON.parse(s) : null, basliklar: res.headers }));
    });
    r.on('error', red); if (g.govde) r.write(g.govde); r.end();
  });
}
const B = { 'x-denk-belirtec': 'gizli-belirtec' };

test('motor: belirteçsiz ve yanlış belirteçli istek reddedilir', async () => {
  assert.equal((await iste('/api/ana-sayfa')).kod, 401);
  assert.equal((await iste('/api/ana-sayfa', { baslik: { 'x-denk-belirtec': 'yanlis' } })).kod, 401);
});

test('motor: yerel olmayan Host başlığı reddedilir (DNS rebinding)', async () => {
  assert.equal((await iste('/api/ana-sayfa', { baslik: { ...B, host: 'saldirgan.example' } })).kod, 403);
});

test('motor: yalnız Tauri kökenine CORS izni verilir', async () => {
  const t = await iste('/api/cariler', { baslik: { ...B, origin: 'tauri://localhost' } });
  assert.equal(t.basliklar['access-control-allow-origin'], 'tauri://localhost');
  const y = await iste('/api/cariler', { baslik: { ...B, origin: 'https://baska.site' } });
  assert.equal(y.basliklar['access-control-allow-origin'], undefined);
});

test('motor: ana sayfa özeti deneme verisiyle tutarlı', async () => {
  const { kod, v } = await iste('/api/ana-sayfa', { baslik: B });
  assert.equal(kod, 200);
  assert.match(v.firma.unvan, /DENEME/);
  assert.equal(v.nakitToplam, String(v.nakit.reduce((a: bigint, h: any) => a + BigInt(h.bakiye), 0n)));
  assert.equal(v.kdv.donem, '2026-11');
  assert.ok(v.takvim.every((t: any) => t.sonGun >= '2026-11-30'));
  assert.equal(v.bekleyenBelge, 2);
});

test('motor: cari listesinde kişisel verinin kimlik numarası gönderilmez', async () => {
  const { v } = await iste('/api/cariler', { baslik: B });
  const kisi = v.find((c: any) => c.kisiselVeri);
  assert.ok(kisi); assert.equal(kisi.vergiNo, undefined);
  assert.ok(v.some((c: any) => !c.kisiselVeri && c.vergiNo));
});

test('motor: hesap bakiyeleri dengede, asistan yerel cevap verir', async () => {
  const mz = await iste('/api/hesap-bakiyeleri', { baslik: B });
  assert.equal(mz.v.dengede, true);
  assert.equal(mz.v.toplam.borc, mz.v.toplam.alacak);
  const a = await iste('/api/asistan', { yontem: 'POST', baslik: { ...B, 'content-type': 'application/json' }, govde: JSON.stringify({ soru: 'Bu ay KDV ne kadar?' }) });
  assert.equal(a.kod, 200); assert.equal(a.v.kaynak, 'yerel'); assert.match(a.v.cevap, /KDV/);
  assert.equal((await iste('/api/asistan', { yontem: 'POST', baslik: B, govde: '{bozuk' })).kod, 400);
});

test('motor: arayüz klasörü verilmezse dosya sunulmaz', async () => {
  assert.equal((await iste('/index.html')).kod, 404);
});

test('motor: fatura listesi ve ayrıntısı; satış faturası kesilip iptal edilince listede iptal görünür', async () => {
  const J = { ...B, 'content-type': 'application/json' };
  const once = (await iste('/api/faturalar?tur=satis', { baslik: B })).v;
  assert.ok(once.length > 0 && once.every((f: any) => f.anahtar && f.odenecek));
  assert.ok(once.every((f: any, i: number) => i === 0 || once[i - 1].tarih >= f.tarih));
  const cari = (await iste('/api/cariler', { baslik: B })).v.find((c: any) => c.tur !== 'tedarikci');
  const k = await iste('/api/fatura/satis', { yontem: 'POST', baslik: { ...J, 'x-denk-istek': 'fatura-ekran-istek-1' }, govde: JSON.stringify({ cariKodu: cari.kod, tarih: '2026-11-30', kalemler: [{ aciklama: 'Danışmanlık', miktar: '2', birim: 'HUR', birimFiyat: '150000', kdvOrani: 20 }] }) });
  assert.equal(k.kod, 200, JSON.stringify(k.v));
  const no = k.v.fatura.no;
  const ay = (await iste(`/api/fatura?anahtar=${encodeURIComponent(no)}`, { baslik: B })).v;
  assert.equal(ay.kalemler.length, 1); assert.equal(ay.toplam.odenecekTL, '360000');
  const ip = await iste('/api/fatura/iptal', { yontem: 'POST', baslik: { ...J, 'x-denk-istek': 'fatura-ekran-istek-2' }, govde: JSON.stringify({ no, tarih: '2026-11-30', gerekce: 'Yanlış müşteri' }) });
  assert.equal(ip.kod, 200, JSON.stringify(ip.v));
  const sonra = (await iste('/api/faturalar?tur=satis', { baslik: B })).v.find((f: any) => f.no === no);
  assert.equal(sonra.iptal.gerekce, 'Yanlış müşteri');
  assert.ok(Array.isArray((await iste('/api/faturalar?tur=alis', { baslik: B })).v));
  assert.equal((await iste('/api/fatura?anahtar=YOK', { baslik: B })).kod >= 400, true);
});

test('motor: stok listesi, kart açma ve hareketler', async () => {
  const J = { ...B, 'content-type': 'application/json' };
  const l = (await iste('/api/stoklar', { baslik: B })).v;
  assert.ok(['aralikli', 'surekli'].includes(l.envanterYontemi));
  const kahve = l.stoklar.find((s: any) => /kahve/i.test(s.ad));
  assert.ok(kahve && kahve.kritikSeviye === '2' && typeof kahve.kritik === 'boolean');
  const y = await iste('/api/stok', { yontem: 'POST', baslik: { ...J, 'x-denk-istek': 'stok-ekran-istek-1' }, govde: JSON.stringify({ ad: 'Çay (kg)', birim: 'KGM', kdvOrani: 1, kritikSeviye: '5', satisFiyati: '25000' }) });
  assert.equal(y.kod, 200, JSON.stringify(y.v));
  const yeni = (await iste('/api/stoklar', { baslik: B })).v.stoklar.find((s: any) => s.kod === y.v.kod);
  assert.deepEqual([yeni.miktar, yeni.kritik, yeni.satisFiyati], ['0', true, '25000']);
  assert.ok(Array.isArray((await iste(`/api/stok/hareketler?kod=${kahve.kod}`, { baslik: B })).v));
  const h = await iste('/api/stok', { yontem: 'POST', baslik: { ...J, 'x-denk-istek': 'stok-ekran-istek-2' }, govde: JSON.stringify({ ad: 'X', birim: 'KGM', kdvOrani: 7 }) });
  assert.equal(h.kod, 400);
});

test('motor: vergi özeti KDV, muhtasar, takvim ve çeyrek sonunda geçici vergi taslağı verir', async () => {
  const v = (await iste('/api/vergi?donem=2026-09', { baslik: B })).v;
  assert.equal(v.kdv.donem, '2026-09');
  assert.ok(v.kdv.hesaplanan.length > 0);
  assert.ok(Array.isArray(v.muhtasar.gruplar));
  assert.ok(v.takvim.some((t: any) => /KDV/.test(t.ad)) && !v.takvim.some((t: any) => /Ba-Bs/.test(t.ad)));
  assert.ok(v.gecici);
  assert.equal((await iste('/api/vergi?donem=2026-10', { baslik: B })).v.gecici, undefined);
  assert.equal((await iste('/api/vergi?donem=2026-13', { baslik: B })).kod, 400);
});

test('motor: belge ayrıntısı; okunamamış belge onaylanamaz', async () => {
  const l = (await iste('/api/belgeler', { baslik: B })).v;
  const b = (await iste(`/api/belge?id=${encodeURIComponent(l[0].id)}`, { baslik: B })).v;
  assert.equal(b.id, l[0].id); assert.ok(Array.isArray(b.uyarilar));
  assert.equal((await iste('/api/belge?id=yok', { baslik: B })).kod >= 400, true);
  if (b.durum !== 'okundu') {
    const o = await iste('/api/belge/onayla', { yontem: 'POST', baslik: { ...B, 'content-type': 'application/json', 'x-denk-istek': 'belge-ekran-istek-1' }, govde: JSON.stringify({ id: b.id }) });
    assert.equal(o.kod, 400);
  }
});

test('motor: personel eklenir, kimlik no maskeli döner, bordro önizlenir; kesinleştirmeyi yalnız mali müşavir yapar', async () => {
  const J = { ...B, 'content-type': 'application/json' };
  const p = await iste('/api/personel', { yontem: 'POST', baslik: { ...J, 'x-denk-istek': 'bordro-ekran-istek-1' }, govde: JSON.stringify({ ad: 'Can Yılmaz', tckn: '10000000146', giris: '2026-01-01', brut: '5000000' }) });
  assert.equal(p.kod, 200, JSON.stringify(p.v));
  assert.equal(p.v.tckn, '100******46');
  const b = (await iste('/api/bordro?donem=2026-11', { baslik: B })).v;
  assert.equal(b.kayitli, false); assert.equal(b.kumulatifEksik, true);
  assert.equal(b.personel[0].tckn, '100******46');
  const s = b.satirlar[0];
  assert.equal(s.brut, '5000000');
  assert.equal(BigInt(s.net), BigInt(s.brut) - BigInt(s.sgkIsci) - BigInt(s.issizlikIsci) - BigInt(s.gv) - BigInt(s.damga));
  const k = await iste('/api/bordro', { yontem: 'POST', baslik: { ...J, 'x-denk-istek': 'bordro-ekran-istek-2' }, govde: JSON.stringify({ donem: '2026-11' }) });
  assert.ok(k.kod >= 400 && /mali müşavir/.test(k.v.hata));
  const nb = (await iste(`/api/bordro/netten-brute?net=${s.net}&tarih=2026-11-30`, { baslik: B })).v;
  assert.equal(nb.brut, '5000000');
});

test('motor: teşvik bilgileri kaydedilir, teşvik önerisi eksik bilgiyi sorar, uygun olunca 6111 önerir', async () => {
  const J = { ...B, 'content-type': 'application/json' };
  const p = await iste('/api/personel', { yontem: 'POST', baslik: { ...J, 'x-denk-istek': 'tesvik-ekran-istek-1' }, govde: JSON.stringify({ ad: 'Ayşe Demir', tckn: '20000000282', giris: '2026-10-01', brut: '3303000' }) });
  assert.equal(p.kod, 200, JSON.stringify(p.v));
  const once = (await iste('/api/bordro/tesvik?donem=2026-11', { baslik: B })).v;
  const k0 = once.kisiler.find((k: any) => k.personel === p.v.kod);
  assert.equal(k0.secenekler.find((s: any) => s.kanun === '06111').durum, 'belirsiz');
  assert.ok(once.sorular.length > 0 && once.ortakSartlar.length > 0);
  const g = await iste('/api/personel/guncelle', { yontem: 'POST', baslik: { ...J, 'x-denk-istek': 'tesvik-ekran-istek-2' }, govde: JSON.stringify({ kod: p.v.kod, dogumTarihi: '1990-05-01', cinsiyet: 'K', issizAltiAy: true, iskurKayitli: true, tesvik6111Kullanildi: false, ilaveIstihdam: true }) });
  assert.equal(g.kod, 200, JSON.stringify(g.v));
  const b = (await iste('/api/bordro?donem=2026-11', { baslik: B })).v;
  const kisi = b.personel.find((x: any) => x.kod === p.v.kod);
  assert.equal(kisi.cinsiyet, 'K'); assert.equal(kisi.issizAltiAy, true);
  const sonra = (await iste('/api/bordro/tesvik?donem=2026-11', { baslik: B })).v;
  const k1 = sonra.kisiler.find((k: any) => k.personel === p.v.kod);
  assert.equal(k1.oneri, '06111', JSON.stringify(k1.secenekler));
  assert.ok(BigInt(k1.ekKazanc) > 0n);
});

test('motor: cari ayrıntısı bakiye verir, kişinin kimlik no maskeli; yeni cari açılır', async () => {
  const l = (await iste('/api/cariler', { baslik: B })).v;
  const kisi = l.find((c: any) => c.kisiselVeri);
  const k = (await iste(`/api/cari?kod=${kisi.kod}`, { baslik: B })).v;
  assert.match(k.vergiNo, /^\d{3}\*{6}\d{2}$/); assert.ok('net' in k.bakiye);
  const vkn = (await iste('/api/vkn-sorgu?no=1234567890', { baslik: B })).v;
  assert.equal(typeof vkn.gecerli, 'boolean');
  const y = await iste('/api/cari', { yontem: 'POST', baslik: { ...B, 'content-type': 'application/json', 'x-denk-istek': 'cari-ekran-istek-1' }, govde: JSON.stringify({ tur: 'tedarikci', unvan: 'Örnek Kırtasiye Ltd.' }) });
  assert.equal(y.kod, 200, JSON.stringify(y.v));
  assert.equal((await iste(`/api/cari?kod=${y.v.kod}`, { baslik: B })).v.unvan, 'Örnek Kırtasiye Ltd.');
  assert.equal((await iste('/api/cari?kod=YOK', { baslik: B })).kod >= 400, true);
});

test('motor: raporlar gelir tablosu, dengede bilanço, yaşlandırma, nakit tahmini ve denetim verir', async () => {
  const r = (await iste('/api/raporlar?bas=2026-01-01&bit=2026-11-30', { baslik: B })).v;
  assert.equal(r.bilanco.dengede, true);
  assert.equal(r.bilanco.donemKari, r.gelirTablosu.donemKari);
  assert.ok(r.yaslandirma.length > 0 && r.yaslandirma.every((y: any) => !('faturalar' in y)));
  assert.ok('bugunkuNakit' in r.nakit && Array.isArray(r.denetim) && Array.isArray(r.merkezler));
  assert.equal((await iste('/api/raporlar?bas=2026-12-01&bit=2026-01-01', { baslik: B })).kod, 400);
});

test('motor: mali müşavirim ekranı talepleri, mesajları ve aktarımı yönetir', async () => {
  const P = (yol: string, govde: unknown, istek: string) => iste(yol, { yontem: 'POST', baslik: { ...B, 'content-type': 'application/json', 'x-denk-istek': istek }, govde: JSON.stringify(govde) });
  const o = (await iste('/api/musavir', { baslik: B })).v;
  assert.equal(o.rol, 'sahip');
  const t = o.talepler.find((x: any) => x.tur === 'eksik-belge');
  assert.ok(t && t.durum === 'acik' && o.okunmamis === 1);
  assert.equal((await iste('/api/ana-sayfa', { baslik: B })).v.acikTalep, 1);
  // Talebi yalnız mali müşavir açar ve kapatır; işletme yanıtlar.
  assert.equal((await P('/api/talep', { tur: 'bilgi', baslik: 'x' }, 'musavir-talep-0001')).kod, 403);
  assert.equal((await P('/api/talep/kapat', { no: t.no }, 'musavir-kapat-0001')).kod, 403);
  const y = await P('/api/talep/yanit', { no: t.no, metin: 'Yarın yüklüyorum', belgeler: [] }, 'musavir-yanit-0001');
  assert.equal(y.v.durum, 'yanitlandi');
  assert.equal((await P('/api/mesaj', { metin: 'Teşekkürler' }, 'musavir-mesaj-0001')).kod, 200);
  assert.equal((await P('/api/mesaj/okundu', {}, 'musavir-okundu-0001')).kod, 200);
  assert.equal((await iste('/api/musavir', { baslik: B })).v.okunmamis, 0);
  // Aktarım: dosya hazırlanır, işaretlenen fiş bir daha gelmez.
  const a = (await iste('/api/musavir/aktarim?hedef=luca&bas=2026-01-01&bit=2026-11-30', { baslik: B })).v;
  assert.ok(a.fisler > 0 && a.dosya.split('\n')[0].includes('Fiş No;Fiş Tarihi'), a.dosya.slice(0, 40));
  assert.equal((await P('/api/aktarim/isaretle', { hedef: 'luca', bas: '2026-01-01', bit: '2026-11-30', nolar: a.nolar }, 'musavir-aktar-0001')).v.fisler, a.fisler);
  const b = (await iste('/api/musavir/aktarim?hedef=luca&bas=2026-01-01&bit=2026-11-30', { baslik: B })).v;
  assert.equal(b.fisler, 0); assert.equal(b.atlanan, a.fisler);
  assert.equal((await iste('/api/musavir/aktarim?hedef=yok', { baslik: B })).kod, 400);
});

test('motor: kasa & banka hesap ayrıntısı, hareket girişi, virman ve banka hareketi onayı', async () => {
  const P = (yol: string, govde: unknown, istek: string) => iste(yol, { yontem: 'POST', baslik: { ...B, 'content-type': 'application/json', 'x-denk-istek': istek }, govde: JSON.stringify(govde) });
  const liste = (await iste('/api/kasa-banka', { baslik: B })).v;
  const banka = liste.find((h: any) => h.tur === 'banka'), kasa = liste.find((h: any) => h.tur === 'kasa');
  assert.equal(banka.bekleyen, 2);
  const a = (await iste(`/api/kasa-banka/hesap?kod=${banka.kod}&bas=2026-01-01&bit=2026-11-30`, { baslik: B })).v;
  assert.equal(a.ekstre.bakiye, banka.bakiye);
  const odeme = a.bekleyen.find((x: any) => BigInt(x.tutar) > 0n);
  assert.equal(odeme.oneriler[0].kaynak, 'cari'); assert.equal(odeme.oneriler[0].hesap, '120.0001');
  assert.ok(a.karsiHesaplar.some((k: any) => k.kod === '770'));
  // Önerilen karşı hesapla onay: fiş yazılır, hareket bekleyenden çıkar.
  assert.ok((await P('/api/banka/hareket/onayla', { id: odeme.id, karsiHesap: odeme.oneriler[0].hesap }, 'kasa-onay-000001')).v.yevmiyeNo > 0);
  const masraf = a.bekleyen.find((x: any) => BigInt(x.tutar) < 0n);
  assert.equal((await P('/api/banka/hareket/yok-say', { id: masraf.id, gerekce: '' }, 'kasa-yoksay-00001')).kod, 400);
  assert.ok((await P('/api/banka/hareket/onayla', { id: masraf.id, karsiHesap: '780' }, 'kasa-onay-000002')).v.yevmiyeNo > 0);
  assert.equal((await iste(`/api/kasa-banka/hesap?kod=${banka.kod}`, { baslik: B })).v.bekleyen.length, 0);
  // Kasa: eksiye düşüren çıkış reddedilir; tahsilat ve virman yazılır.
  assert.equal((await P('/api/kasa-banka/hareket', { hesapKodu: kasa.kod, tarih: '2026-11-30', yon: 'cikis', karsiHesap: '770', tutar: '999999999', aciklama: 'x' }, 'kasa-hareket-0001')).kod, 400);
  assert.ok((await P('/api/kasa-banka/hareket', { hesapKodu: kasa.kod, tarih: '2026-11-30', yon: 'giris', karsiHesap: '600', tutar: '50000', aciklama: 'Peşin satış' }, 'kasa-hareket-0002')).v.belge.includes('TAH'));
  assert.ok((await P('/api/kasa-banka/virman', { cikisHesabi: kasa.kod, girisHesabi: banka.kod, tarih: '2026-11-30', tutar: '50000' }, 'kasa-virman-00001')).v.yevmiyeNo > 0);
  assert.equal((await P('/api/kasa-banka/hesap', { tur: 'banka', ad: 'Yeni', iban: 'TR00' }, 'kasa-hesap-000001')).kod, 400);
});

test('motor: firma bilgisi okunur ve güncellenir; vergi no ve defter türü buradan değişmez', async () => {
  const P = (yol: string, govde: unknown, istek: string) => iste(yol, { yontem: 'POST', baslik: { ...B, 'content-type': 'application/json', 'x-denk-istek': istek }, govde: JSON.stringify(govde) });
  const f = (await iste('/api/firma', { baslik: B })).v;
  assert.equal(f.duzenleyebilir, true);
  const y = await P('/api/firma', { unvan: 'Lezzet Durağı Gıda Ltd. Şti. (DENEME)', vergiDairesi: 'Moda', vergiNo: '1111111111', defterTuru: 'isletme', eFatura: true, eArsiv: true, eDefter: true, telefon: '0216 000 00 00', musavirAd: 'Deneme SMMM', musavirSozlesme: 'SMMM sözleşmesi, 2026-01-01' }, 'firma-guncelle-0001');
  assert.equal(y.kod, 200, JSON.stringify(y.v));
  assert.equal(y.v.vergiNo, f.firma.vergiNo); assert.equal(y.v.defterTuru, f.firma.defterTuru);
  assert.equal(y.v.vergiDairesi, 'Moda'); assert.equal(y.v.musavir.ad, 'Deneme SMMM'); assert.equal(y.v.adres, undefined);
  // Kural ihlali (e-Defter e-Fatura olmadan) kaydedilmez.
  assert.equal((await P('/api/firma', { unvan: 'X', vergiDairesi: 'Moda', eFatura: false, eDefter: true }, 'firma-guncelle-0002')).kod, 400);
});

test('motor: hesap bakiyeleri alt hesap adlarıyla ve hesap hareketleri (muavin)', async () => {
  const d = (await iste('/api/hesap-bakiyeleri?bas=2026-01-01&bit=2026-11-30&detay=1', { baslik: B })).v;
  assert.ok(d.dengede);
  assert.ok(d.satirlar.some((s: any) => s.hesap.startsWith('120.') && s.ad === 'Yıldız Yazılım A.Ş.'));
  const e = (await iste('/api/hesap-ekstresi?hesap=120&bas=2026-01-01&bit=2026-11-30', { baslik: B })).v;
  assert.equal(e.ad, 'Alıcılar');
  assert.equal(BigInt(e.bakiye), BigInt(e.devir) + BigInt(e.toplamBorc) - BigInt(e.toplamAlacak));
  assert.equal((await iste('/api/hesap-ekstresi?hesap=../x', { baslik: B })).kod, 400);
});

test('motor: tebligat kaydedilir, otomasyon özeti son günleri ve e-Fatura durumunu verir', async () => {
  const J = { ...B, 'content-type': 'application/json' };
  const t = await iste('/api/tebligat', { yontem: 'POST', baslik: { ...J, 'x-denk-istek': 'tebligat-istek-1' }, govde: JSON.stringify({ tur: 'odeme-emri', kutuTarihi: '2026-11-02', kurum: 'Kadıköy VD', konu: 'Ödeme emri' }) });
  assert.equal(t.kod, 200, JSON.stringify(t.v));
  const o = (await iste('/api/otomasyon', { baslik: B })).v;
  const kayit = o.tebligatlar.find((x: { no: string }) => x.no === t.v.no);
  assert.equal(kayit.tebligGunu, '2026-11-07');
  assert.equal(kayit.sureler[0].sonGun, '2026-11-23');
  assert.ok(Array.isArray(o.tevsik) && Array.isArray(o.sgk) && Array.isArray(o.gelenKontrol) && Array.isArray(o.kkeg));
});
