import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ortam, mert, mm, calisan, simdi, hata } from './yardim/ortam.ts';
import { cariAc } from '../src/kartlar/cari.ts';
import { personelEkle, type Personel } from '../src/bordro/bordro.ts';
import { bildirimler } from '../src/genel/bildirim.ts';
import { uyarilariUret } from '../src/asistan/uyarilar.ts';
import {
  kvkkEnvanteri, kvkkBasvuruKaydet, kvkkBasvuruCevapla, kvkkBasvurulari, personelKvkkBasvurusu, veriIhlaliKaydet, ihlalBildirildi, veriIhlalleri, kvkkUyarilari,
} from '../src/guvenlik/kvkk.ts';

test('KVKK envanteri: gerçek kişi cariler, çalışanlar ve asistan günlüğü ayrı kategori', () => {
  const { depo } = ortam();
  cariAc(depo, { tur: 'musteri', unvan: 'Ayşe Yılmaz', vergiNo: '10000000146', telefon: '05321234567' }, mert, simdi);
  cariAc(depo, { tur: 'musteri', unvan: 'Firma A.Ş.', vergiNo: '9876543217' }, mert, simdi);
  personelEkle(depo, { ad: 'Ali Usta', tckn: '10000000146', giris: '2026-01-01', brut: 5_000_000n }, mert);
  const e = kvkkEnvanteri(depo, '2026-12-06');
  assert.deepEqual(e.map(x => x.kategori), ['musteri-tedarikci', 'calisan', 'asistan-gunlugu']);
  assert.equal(e[0]!.kisiSayisi, 1);
  assert.ok(e[0]!.alanlar.includes('telefon'));
  assert.equal(e[1]!.kisiSayisi, 1);
  assert.match(e[1]!.hukukiSebep, /özel nitelikli/);
  assert.ok(e.every(x => /avukat/.test(x.hukukiSebep)));
});

test('KVKK başvurusu: 30 gün süresi, yaklaşınca ve geçince uyarı, cevaplanınca kapanır', () => {
  const { depo } = ortam();
  assert.throws(() => kvkkBasvuruKaydet(depo, { geldi: '2026-11-01', basvuran: 'Ayşe', kanal: 'e-posta', konu: 'bilgi' }, calisan), hata('YETKI'));
  const b = kvkkBasvuruKaydet(depo, { geldi: '2026-11-01', basvuran: 'Ayşe Yılmaz', kanal: 'e-posta', konu: 'bilgi' }, mert);
  assert.equal(b.no, 'KVKK-0001');
  assert.equal(b.sonGun, '2026-12-01');
  assert.equal(kvkkUyarilari(depo, '2026-11-10'), 0);
  assert.equal(kvkkUyarilari(depo, '2026-11-26'), 1);
  assert.equal(kvkkUyarilari(depo, '2026-11-26'), 0, 'aynı uyarı iki kez üretilmez');
  assert.equal(kvkkUyarilari(depo, '2026-12-03'), 1);
  assert.ok(bildirimler(depo).some(x => /doldu/.test(x.metin)));
  const c = kvkkBasvuruCevapla(depo, b.no, 'Kayıtlı verileriniz ektedir.', '2026-12-03', mm);
  assert.equal(c.durum, 'cevaplandi');
  assert.throws(() => kvkkBasvuruCevapla(depo, b.no, 'x', '2026-12-04', mm), hata('TEKRAR'));
  assert.equal(kvkkBasvurulari(depo, 'acik').length, 0);
  assert.equal(kvkkUyarilari(depo, '2026-12-05'), 0);
  assert.ok(depo.denetimKayitlari().some((d: any) => /SÜRE AŞILDI/.test(d.ayrinti)));
});

test('Çalışanın silme talebi: çalışırken ve saklama süresi dolmadan reddedilir, sonra anonimleşir', () => {
  const { depo } = ortam();
  const p = personelEkle(depo, { ad: 'Ali Usta', tckn: '10000000146', giris: '2026-01-01', brut: 5_000_000n }, mert);
  assert.equal(personelKvkkBasvurusu(depo, p.kod, 'bilgi', mert, '2026-12-06').veri?.ad, 'Ali Usta');
  assert.match(personelKvkkBasvurusu(depo, p.kod, 'silme', mert, '2026-12-06').sonuc, /sürdüğü/);
  depo.kartYaz<Personel>('personel', p.kod, { ...p, cikis: '2026-06-30' });
  const r = personelKvkkBasvurusu(depo, p.kod, 'silme', mert, '2026-12-06');
  assert.match(r.sonuc, /dolmadan/);
  const bitis = r.sonuc.match(/(\d{4}-01-01)/)![1]!;
  assert.equal(personelKvkkBasvurusu(depo, p.kod, 'silme', mert, bitis).sonuc, 'Kişisel veriler anonimleştirildi');
  const son = depo.kart<Personel>('personel', p.kod)!;
  assert.equal(son.tckn, '00000000000');
  assert.notEqual(son.ad, 'Ali Usta');
  assert.equal(son.brut, p.brut, 'muhasebe tutarı korunur');
  assert.throws(() => personelKvkkBasvurusu(depo, p.kod, 'bilgi', calisan, '2026-12-06'), hata('YETKI'));
});

test('Veri ihlali: Kurul bildirimi için 72 saat, bildirilince uyarı kesilir', () => {
  const { depo } = ortam();
  assert.throws(() => veriIhlaliKaydet(depo, { tespit: 'dün', aciklama: 'x' }, mert), hata('TARIH'));
  const v = veriIhlaliKaydet(depo, { tespit: '2026-12-01T10:00:00Z', aciklama: 'Dizüstü bilgisayar çalındı', etkilenenKisi: 40 }, mert);
  assert.equal(v.sonBildirim, '2026-12-04T10:00:00.000Z');
  const ozet = uyarilariUret(depo, '2026-12-02');
  assert.ok(ozet.uretilen >= 1);
  assert.ok(bildirimler(depo).some(x => x.tur === 'kvkk' && x.onem === 'kritik'));
  ihlalBildirildi(depo, v.no, 'kurul', '2026-12-02T09:00:00Z', mert);
  assert.equal(veriIhlalleri(depo)[0]!.kurulaBildirim, '2026-12-02T09:00:00Z');
  assert.equal(kvkkUyarilari(depo, '2026-12-03'), 0);
});
