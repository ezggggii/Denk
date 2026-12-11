import { test } from 'node:test';
import { ornek } from './yardim/ornek.ts';
import assert from 'node:assert/strict';
import { Defter, DefterHatasi, type Kullanici } from '../src/cekirdek/defter.ts';
import { SqliteDepo } from '../src/depo/sqlite.ts';
import { cariAc } from '../src/kartlar/cari.ts';
import { satisFaturasiKes, alisFaturasiKaydet, faturaIptalEt } from '../src/belge/fatura.ts';
import { isletmeDefteri, isletmeHesabiOzeti, dbsDokumu, defterBicimi } from '../src/defter/isletme.ts';

const mert: Kullanici = { id: 'u1', ad: 'Mert Aydın', rol: 'sahip' };
const simdi = new Date('2026-11-30T09:00:00Z');
const hata = (kod: string) => (e: unknown) => e instanceof DefterHatasi && e.kod === kod;

ornek(['defter.isletme', 'dbs', 'DBS'], 'işletme defteri: fişlerden gider ve hasılat sayfası, iptal eksi tutarla, yıl sonu kazanç', () => {
  const depo = new SqliteDepo(':memory:');
  const defter = new Defter(depo, () => simdi);
  const m = cariAc(depo, { tur: 'musteri', unvan: 'Ayşe Demir', vergiNo: '10000000146' }, mert, simdi);
  const t = cariAc(depo, { tur: 'tedarikci', unvan: 'Toptancı', vergiNo: '4567890128' }, mert, simdi);
  alisFaturasiKaydet(depo, defter, { cariKodu: t.kod, no: 'A1', tarih: '2026-03-01', kalemler: [{ aciklama: 'Mal', miktar: '1', birim: 'C62', birimFiyat: 100_000n, kdvOrani: 20n, hesap: '153' }] }, mert, simdi);
  alisFaturasiKaydet(depo, defter, { cariKodu: t.kod, no: 'A2', tarih: '2026-03-02', kalemler: [{ aciklama: 'Elektrik', miktar: '1', birim: 'C62', birimFiyat: 10_000n, kdvOrani: 20n, hesap: '770' }] }, mert, simdi);
  const s = satisFaturasiKes(depo, defter, { cariKodu: m.kod, tarih: '2026-03-05', kalemler: [{ aciklama: 'Mal', miktar: '1', birim: 'C62', birimFiyat: 150_000n, kdvOrani: 20n }] }, mert, simdi);
  satisFaturasiKes(depo, defter, { cariKodu: m.kod, tarih: '2026-03-06', kalemler: [{ aciklama: 'Mal', miktar: '1', birim: 'C62', birimFiyat: 50_000n, kdvOrani: 20n }] }, mert, simdi);
  faturaIptalEt(depo, defter, s.fatura.no, '2026-03-07', 'hata', mert);
  const d = isletmeDefteri(defter.fisler(), 2026);
  assert.equal(d.gider.length, 2);
  assert.deepEqual(d.gider.map(x => [x.sira, x.anaTutar, x.digerTutar, x.kdv]), [[1, 100_000n, 0n, 20_000n], [2, 0n, 10_000n, 2_000n]]);
  assert.deepEqual(d.hasilat.map(x => [x.anaTutar, x.iptal]), [[150_000n, true], [50_000n, false], [-150_000n, true]]);
  assert.equal(d.toplam.satisHasilati, 50_000n);
  assert.equal(d.toplam.hesaplananKdv, 10_000n);
  const o = isletmeHesabiOzeti(d, 0n, 70_000n);
  assert.equal(o.satilanMalMaliyeti, 30_000n);
  assert.equal(o.donemKazanci, 50_000n - 30_000n - 10_000n);
  assert.throws(() => isletmeHesabiOzeti(d, 0n, 200_000n), hata('ENVANTER'));
  assert.match(dbsDokumu(d), /^Sayfa;Sıra;Tarih/);
  assert.equal(defterBicimi('ciftci-isletme'), 'isletme');
});

ornek(['GVK-67-68', 'VUK-210'], 'serbest meslek kazanç defteri: tahsil edilmemiş hasılat ve vadeli gider uyarılır', () => {
  const depo = new SqliteDepo(':memory:');
  const defter = new Defter(depo, () => simdi);
  const m = cariAc(depo, { tur: 'musteri', unvan: 'Ayşe Demir', vergiNo: '10000000146' }, mert, simdi);
  satisFaturasiKes(depo, defter, { cariKodu: m.kod, tarih: '2026-03-05', kalemler: [{ aciklama: 'Danışmanlık', miktar: '1', birim: 'C62', birimFiyat: 150_000n, kdvOrani: 20n }] }, mert, simdi);
  const d = isletmeDefteri(defter.fisler(), 2026, 'serbest-meslek');
  assert.match(d.uyarilar[0]!, /tahsil esasına/);
});
