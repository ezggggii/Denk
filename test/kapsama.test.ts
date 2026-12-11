import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { HIZMETLER, MEVZUAT, YUKUMLULUKLER } from '../src/bilgi/index.ts';
import { KURAL_TABLOLARI } from '../src/cekirdek/kurallar.ts';

/**
 * Kapsama denetimi: programın uyguladığı her kural en az bir teste bağlı mı?
 * Testler kapsamlarını test/yardim/ornek.ts içindeki ornek([...], ...) ile yazar; burada kaynak koddan okunur.
 * Bu test kırmızıysa: ya yeni bir hizmet/kural/tablo eklendi ve testi yazılmadı, ya da bir testte kod yanlış yazıldı.
 */

/** KURAL_TABLOLARI dışında duran, yine de testle bağlanması gereken tablolar. */
const EK_TABLOLAR = ['RESMI_TATILLER'] as const;

/**
 * Programda henüz hesabı olmayan mevzuat: yalnız beyanname listesinde adı geçer. Hesabı yazıldığında testi de yazılır ve
 * buradan çıkarılır; çıkarılmazsa aşağıdaki denetim "artık gereksiz" diye uyarır. Gerekçe zorunlu.
 */
const KODSUZ_MEVZUAT: Readonly<Record<string, string>> = {
  OTV: 'ÖTV beyannamesi hesabı yok; vergi.beyanname yalnız listeliyor (ÖTV mükellefi müşteri gelince yazılacak)',
  GEKAP: 'Geri kazanım katılım payı hesabı yok; vergi.beyanname yalnız listeliyor',
};

const dizin = import.meta.dirname;
const dosyalar = readdirSync(dizin).filter(d => d.endsWith('.test.ts') && d !== 'kapsama.test.ts');

function kapsamlariOku(): Map<string, string[]> {
  const bulunan = new Map<string, string[]>();
  for (const d of dosyalar) {
    const metin = readFileSync(join(dizin, d), 'utf8');
    for (const m of metin.matchAll(/\bornek\(\s*\[([^\]]*)\]/g)) {
      const kodlar = [...m[1]!.matchAll(/'([^']+)'/g)].map(x => x[1]!);
      // ornek( sonrası kapsam yalnız düz metin olmalı; değişken kullanılırsa denetim göremez
      assert.ok(kodlar.length, `${d}: ornek([...]) kapsamı düz metin dizisi olmalı: ${m[0]}`);
      for (const k of kodlar) bulunan.set(k, [...(bulunan.get(k) ?? []), d]);
    }
  }
  return bulunan;
}

const kapsam = kapsamlariOku();
const hizmetKodlari = new Set(HIZMETLER.map(h => h.kod));
const yukKodlari = new Set(YUKUMLULUKLER.map(y => y.kimlik));
const tabloAdlari = new Set<string>([...Object.keys(KURAL_TABLOLARI), ...EK_TABLOLAR]);
const mevzuatKodlari = new Set(MEVZUAT.keys());

test('kapsama: testlerde yazılan her kod bilinen bir hizmet, yükümlülük, kural tablosu ya da mevzuat', () => {
  const bilinmeyen = [...kapsam.keys()].filter(k => !hizmetKodlari.has(k) && !yukKodlari.has(k) && !tabloAdlari.has(k) && !mevzuatKodlari.has(k));
  assert.deepEqual(bilinmeyen.map(k => `${k} (${kapsam.get(k)!.join(', ')})`), []);
});

test('kapsama: çalışan her hizmetin en az bir testi var', () => {
  const eksik = HIZMETLER.filter(h => h.durum === 'cekirdekte' && !kapsam.has(h.kod)).map(h => `${h.kod} (${h.ad})`);
  assert.deepEqual(eksik, []);
});

test('kapsama: kodda uygulanan her yasal yükümlülüğün en az bir testi var', () => {
  const eksik = YUKUMLULUKLER.filter(y => y.uygulama === 'kodda' && !kapsam.has(y.kimlik)).map(y => y.kimlik);
  assert.deepEqual(eksik, []);
});

test('kapsama: her kural tablosunun en az bir elle hesaplanmış testi var', () => {
  assert.deepEqual([...tabloAdlari].filter(t => !kapsam.has(t)), []);
});

test('kapsama: her mevzuat kaydı doğrudan ya da bağlı olduğu test edilen yükümlülük veya kural tablosu üzerinden teste bağlı', () => {
  const dolayli = new Set<string>();
  for (const y of YUKUMLULUKLER) if (kapsam.has(y.kimlik)) y.mevzuat.forEach(m => dolayli.add(m));
  for (const [ad, t] of Object.entries(KURAL_TABLOLARI)) if (kapsam.has(ad)) t.tumu().forEach(k => k.mevzuat && dolayli.add(k.mevzuat));
  const eksik = [...mevzuatKodlari].filter(m => !kapsam.has(m) && !dolayli.has(m) && !KODSUZ_MEVZUAT[m]);
  assert.deepEqual(eksik, []);
  // İstisna listesi eskimesin: teste bağlanan ya da silinen mevzuat listeden çıkarılmalı
  assert.deepEqual(Object.keys(KODSUZ_MEVZUAT).filter(m => !mevzuatKodlari.has(m) || kapsam.has(m) || dolayli.has(m)), []);
});

test('kapsama: kapsam denetiminin kendisi çalışıyor (en az bir ornek testi bulundu)', () => {
  assert.ok(kapsam.size > 0);
});
