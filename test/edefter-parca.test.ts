import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ortam, mert, mm } from './yardim/ortam.ts';
import { edefterDogrula, edefterGonder, edefterParcalari, xbrlGlUret, type EDefterGonderici, type YazilimKimligi } from '../src/edefter/edefter.ts';
import { testMuhru } from './yardim/muhur.ts';

const yaz: YazilimKimligi = { ureticiNo: '1234567890', uretici: 'Denk', uygulama: 'Denk e-Defter', surum: '1.0' };
const FIRMA = { binaNo: '1', postaKodu: '34710', telefon: '02160000000', eposta: 'info@lezzet.test', nace: '56.10.01', musavir: { ad: 'SMMM Deneme', sozlesme: 'SMMM sözleşmesi, 2026-01-01' } };
const kayit = (tarih: string, n = 1) => ({ tarih, aciklama: `Kayıt ${n}`, satirlar: [{ hesap: '102', borc: 100_000n, alacak: 0n }, { hesap: '500', borc: 0n, alacak: 100_000n }] });
const gonderici: EDefterGonderici = { async yukle(p) { return { gibBeratlari: p.beratlar.map(b => ({ dosyaAdi: `GIB-${b.dosyaAdi}`, xml: b.xml })), zaman: '2026-12-15T10:00:00Z' }; } };
const z = new Date('2026-12-10T09:00:00Z');

function hazir() {
  const o = ortam(FIRMA);
  for (const g of ['03', '03', '07', '12', '12', '12', '20', '28']) o.defter.kaydet(kayit(`2026-10-${g}`), mert);
  o.defter.donemKilitle('2026-10', mm, 'Ekim kapandı');
  return o;
}

test('e-Defter parçaları: sınırı aşmayan ay tek dosya (-000000), aşan ay gün sınırında bölünür', () => {
  const { depo } = hazir();
  assert.deepEqual(edefterParcalari(depo, '2026-10', z, yaz), [{ no: 0, bas: '2026-10-01', bit: '2026-10-31' }]);
  const tek = xbrlGlUret(depo, '2026-10', 'Y', z, yaz);
  const tekGun = Buffer.byteLength(xbrlGlUret(depo, '2026-10', 'Y', z, yaz, { no: 1, bas: '2026-10-01', bit: '2026-10-12' }).xml);
  const p = edefterParcalari(depo, '2026-10', z, yaz, tekGun + 10);
  assert.ok(p.length >= 2);
  // Aralıklar boşluksuz ve örtüşmesiz, ayı tam kapsar
  assert.equal(p[0]!.bas, '2026-10-01');
  assert.equal(p.at(-1)!.bit, '2026-10-31');
  for (let i = 1; i < p.length; i++) assert.equal(Date.parse(p[i]!.bas) - Date.parse(p[i - 1]!.bit), 86_400_000);
  assert.deepEqual(p.map(x => x.no), p.map((_, i) => i + 1));
  // Parçaların maddeleri toplamı ayınkine eşit; madde numarası kaldığı yerden sürer, satır numarası her parçada 1'den; her parça GİB kurallarından geçer
  let madde = 0, sonMadde = 0;
  for (const x of p) {
    const y = xbrlGlUret(depo, '2026-10', 'Y', z, yaz, x), k = xbrlGlUret(depo, '2026-10', 'K', z, yaz, x);
    assert.ok(Buffer.byteLength(y.xml) <= tekGun + 10 && Buffer.byteLength(k.xml) <= tekGun + 10);
    assert.match(y.dosyaAdi, new RegExp(`-Y-${String(x.no).padStart(6, '0')}\\.xml$`));
    assert.deepEqual([...edefterDogrula(y.xml, 'Y', y.dosyaAdi), ...edefterDogrula(k.xml, 'K', k.dosyaAdi)], []);
    assert.ok(y.xml.includes(`<gl-cor:periodCoveredStart contextRef="journal_context">${x.bas}<`));
    const maddeler = [...y.xml.matchAll(/<gl-cor:entryNumberCounter [^>]*>(\d+)</g)].map(m => Number(m[1]));
    assert.equal(maddeler[0], sonMadde + 1);
    sonMadde = maddeler.at(-1)!;
    assert.match(y.xml, /<gl-cor:lineNumber contextRef="journal_context">1</);
    madde += y.maddeSayisi;
  }
  assert.equal(madde, tek.maddeSayisi);
  // Tek gün sınırı aşıyorsa açık hata
  assert.throws(() => edefterParcalari(depo, '2026-10', z, yaz, 100), /tek başına parça sınırını aşıyor/);
});

test('bölünmüş e-Defter: her parça imzalanır, her parçanın yevmiye ve büyük defter beratı alınır', async () => {
  const { depo } = hazir();
  const sinir = Buffer.byteLength(xbrlGlUret(depo, '2026-10', 'Y', z, yaz, { no: 1, bas: '2026-10-01', bit: '2026-10-12' }).xml) + 10;
  const r = await edefterGonder(depo, '2026-10', testMuhru(), gonderici, mm, z, { onayli: true, yazilim: yaz, parcaSiniri: sinir });
  assert.equal(r.durum, 'berat-alindi');
  const n = r.parcalar!.length;
  assert.ok(n >= 2);
  assert.ok(r.parcalar!.every(p => p.berat));
  const adlar = r.dosyalar.map(d => d.dosyaAdi);
  for (let i = 1; i <= n; i++) for (const t of ['Y', 'K', 'YB', 'KB', 'GIB-']) assert.ok(adlar.some(a => (t === 'GIB-' ? a.startsWith('GIB-') : true) && a.includes(t === 'GIB-' ? `-${String(i).padStart(6, '0')}` : `-${t}-${String(i).padStart(6, '0')}`)), `${t} parça ${i}`);
  assert.equal(r.dosyalar.length, n * 6);
});
