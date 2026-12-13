import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ortam, mert, mm } from './yardim/ortam.ts';
import { enflasyonDuzeltmesiHesapla, enflasyonDuzeltmesiKaydet } from '../src/defter/enflasyon.ts';
import { bakiyeleriCikar } from '../src/cekirdek/bakiyeler.ts';

const satir = (hesap: string, borc: bigint, alacak: bigint) => ({ hesap, borc, alacak });

test('enflasyon: çıkış kendi ayından endekslenmez; tamamen çıkan hesapta düzeltme yok', () => {
  const { defter } = ortam();
  const endeks = new Map([['2024-01', '100'], ['2024-11', '150'], ['2024-12', '160']]);
  defter.kaydet({ tarih: '2024-01-10', aciklama: 'Demirbaş alış', satirlar: [satir('255', 10_000n, 0n), satir('102', 0n, 10_000n)] }, mert);
  defter.kaydet({ tarih: '2024-11-10', aciklama: 'Demirbaş satış', satirlar: [satir('102', 10_000n, 0n), satir('255', 0n, 10_000n)] }, mert);
  const r = enflasyonDuzeltmesiHesapla(defter.fisler(), '2024-12-31', endeks);
  assert.equal(r.satirlar.find(s => s.hesap === '255'), undefined);
  assert.equal(r.fark698, 0n);
});

test('enflasyon: kısmi çıkış düzeltilmiş bakiyeden orantılı düşer (borç karakterli)', () => {
  const { defter } = ortam();
  const endeks = new Map([['2024-01', '100'], ['2024-11', '150'], ['2024-12', '160']]);
  defter.kaydet({ tarih: '2024-01-10', aciklama: 'Stok alış', satirlar: [satir('153', 10_000n, 0n), satir('102', 0n, 10_000n)] }, mert);
  defter.kaydet({ tarih: '2024-11-10', aciklama: 'Stok çıkışı', satirlar: [satir('621', 4_000n, 0n), satir('153', 0n, 4_000n)] }, mert);
  const d = enflasyonDuzeltmesiHesapla(defter.fisler(), '2024-12-31', endeks).satirlar.find(s => s.hesap === '153')!;
  assert.equal(d.tarihiDeger, 6_000n);
  assert.equal(d.duzeltilmis, 9_600n); // 6.000 × 160/100
});

test('enflasyon: alacak karakterli hesapta (500) giriş ve kısmi çıkış', () => {
  const { defter } = ortam();
  const endeks = new Map([['2024-01', '100'], ['2024-11', '150'], ['2024-12', '160']]);
  defter.kaydet({ tarih: '2024-01-10', aciklama: 'Sermaye', satirlar: [satir('102', 100_000n, 0n), satir('500', 0n, 100_000n)] }, mert);
  defter.kaydet({ tarih: '2024-11-10', aciklama: 'Sermaye azaltımı', satirlar: [satir('500', 40_000n, 0n), satir('102', 0n, 40_000n)] }, mert);
  const d = enflasyonDuzeltmesiHesapla(defter.fisler(), '2024-12-31', endeks).satirlar.find(s => s.hesap === '500')!;
  assert.equal(d.tarihiDeger, -60_000n);
  assert.equal(d.duzeltilmis, -96_000n);
  assert.equal(d.fark, -36_000n);
});

test('enflasyon: ters kayıtla iptal edilen alış düzeltme doğurmaz', () => {
  const { defter } = ortam();
  const endeks = new Map([['2024-01', '100'], ['2024-11', '150'], ['2024-12', '160']]);
  const f = defter.kaydet({ tarih: '2024-01-10', aciklama: 'Demirbaş alış', satirlar: [satir('255', 10_000n, 0n), satir('102', 0n, 10_000n)] }, mert);
  defter.tersKayit(f.yevmiyeNo, '2024-11-10', 'hatalı kayıt', mert);
  assert.equal(enflasyonDuzeltmesiHesapla(defter.fisler(), '2024-12-31', endeks).fark698, 0n);
});

test('enflasyon: önceki düzeltme fişinden sonra satırlar o fişin ayından taşınır (çift sayım yok)', () => {
  const { depo, defter } = ortam();
  const endeks = new Map([['2024-01', '100'], ['2024-12', '160'], ['2025-12', '200']]);
  defter.kaydet({ tarih: '2024-01-10', aciklama: 'Demirbaş alış', satirlar: [satir('255', 10_000n, 0n), satir('102', 0n, 10_000n)] }, mert);
  enflasyonDuzeltmesiKaydet(depo, defter, '2024-12-31', endeks, mm);
  assert.equal(bakiyeleriCikar(defter.fisler(), '2024-01-01', '2024-12-31').dengede, true);
  // Aynı tarihte yeniden hesap: fark kalmamalı
  assert.equal(enflasyonDuzeltmesiHesapla(defter.fisler(), '2024-12-31', endeks).fark698, 0n);
  const d = enflasyonDuzeltmesiHesapla(defter.fisler(), '2025-12-31', endeks).satirlar.find(s => s.hesap === '255')!;
  assert.equal(d.tarihiDeger, 16_000n);
  assert.equal(d.duzeltilmis, 20_000n); // 16.000 × 200/160 (önceden 10.000×2 + 6.000×200/160 = 27.500)
});
