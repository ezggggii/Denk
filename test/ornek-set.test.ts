import { test } from 'node:test';
import { ornek } from './yardim/ornek.ts';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { ornekSetiCalistir, yayinSarti, type OrnekSet } from '../src/dogrulama/ornekSet.ts';

const setler = readdirSync('ornek-set').filter(d => d.endsWith('.json')).sort()
  .map(d => [d, JSON.parse(readFileSync(`ornek-set/${d}`, 'utf8')) as OrnekSet] as const);

for (const [dosya, set] of setler) {
  test(`örnek işlem seti ${dosya} kuruşu kuruşuna geçer`, () => {
    const s = ornekSetiCalistir(set);
    assert.deepEqual(s.hatalar, []);
    assert.deepEqual(s.farklar, []);
    assert.ok(s.kontrolSayisi > 0);
  });
}

ornek(['kayit-dogrulama'], 'tek kuruş fark ve hatalı işlem yakalanır; onaysız set yayın şartını karşılamaz', () => {
  const set = structuredClone(setler[0]![1]);
  set.beklenen.kdv![0]!.odenecek = '118,01';
  set.beklenen.bakiyeler!.hesaplar['600'] = '1.180,00 B';
  set.islemler.push({ tur: 'satis-faturasi', cari: 'YOK', tarih: '2026-11-25', kalemler: [] });
  const s = ornekSetiCalistir(set);
  assert.equal(s.gecti, false);
  assert.deepEqual(s.farklar.map(f => f.alan), ['Bakiye 600', 'KDV 2026-11 ödenecek']);
  assert.equal(s.farklar[1]!.bulunan, '118,00');
  assert.match(s.hatalar[0]!, /İşlem 5 .*YOK/);
  assert.equal(yayinSarti([s]).hazir, false);
  const iyi = ornekSetiCalistir(setler[0]![1]);
  assert.match(yayinSarti([iyi]).neden, /onaylı örnek işlem seti henüz yok/);
  assert.equal(yayinSarti([{ ...iyi, onayli: true }]).hazir, true);
});
