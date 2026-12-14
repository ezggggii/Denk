import assert from 'node:assert/strict';
import { ornek } from './yardim/ornek.ts';
import { ortam, mert, hata } from './yardim/ortam.ts';
import { kdvListesiAra, kdvOraniKontrol, listeOrani } from '../src/vergi/kdvListeleri.ts';
import { stokKartiAc } from '../src/stok/stok.ts';

// 2007/13033 BKK ekli listeler (5359 s. CBK işlenmiş), oranlar CBK 7346: 10.07.2023'ten I → %1, II → %10, genel %20.
// Önceki dönemde (01.04.2022 - 09.07.2023) aynı listeler %1, %8, %18.

ornek(['KDV_LISTELERI', 'kdv-indirimli-listeler', 'vergi.kdv-listeleri', 'KDVK-28'], 'GTİP ve ürün adından indirimli KDV oranı', () => {
  const t = '2026-11-30';
  assert.deepEqual([listeOrani('I', t), listeOrani('II', t), listeOrani('genel', t)], [1n, 10n, 20n]);
  assert.deepEqual([listeOrani('I', '2023-01-15'), listeOrani('II', '2023-01-15'), listeOrani('genel', '2023-01-15')], [1n, 8n, 18n]);
  // Peynir GTİP 0406.90 → 4. fasıl, I/A-2, %1 (kesin)
  const p = kdvOraniKontrol({ ad: 'Beyaz peynir 1 kg', gtip: '0406.90.21.00.00' }, 1n, t);
  assert.deepEqual([p.oneri, p.eslesmeler.map(e => `${e.sira.liste}/${e.sira.sira}/${e.dayanak}`), p.uyarilar], [1n, ['I/A-2/gtip'], []]);
  // Yumurta sarısı 0408.11.20 4. fasıldan hariç: listede yok → genel %20; %1 seçilmişse iki uyarı
  const y = kdvOraniKontrol({ ad: 'Kurutulmuş yumurta sarısı', gtip: '040811200000' }, 1n, t);
  assert.equal(y.oneri, 20n);
  assert.match(y.uyarilar.join(' '), /genel oran %20/);
  assert.match(y.uyarilar.join(' '), /dayanağı bulunamadı/);
  // Süs balığı 0301.10 hariç, diğer balık 0302 dahil
  assert.deepEqual(kdvListesiAra({ ad: 'x', gtip: '030110' }, t), []);
  assert.equal(kdvListesiAra({ ad: 'x', gtip: '0302' }, t)[0]!.sira.sira, 'A-1c');
  // Kırmızı et (02.01) I/B-3, tavuk eti (02.07) I/A-1b: ikisi de %1
  assert.deepEqual(kdvListesiAra({ ad: 'x', gtip: '0201' }, t).map(e => e.sira.sira), ['B-3']);
  assert.deepEqual(kdvListesiAra({ ad: 'x', gtip: '020714' }, t).map(e => e.sira.sira), ['A-1b']);
  // Ayakkabı ada göre II/7 → %10; %20 seçilmişse uyarı, öneri %10 (yalnız kelime)
  const a = kdvOraniKontrol({ ad: 'Erkek deri ayakkabı' }, 20n, t);
  assert.equal(a.oneri, 10n);
  assert.match(a.uyarilar.join(' '), /II sayılı liste 7 .*%10 olmalı/);
  assert.match(a.uyarilar.join(' '), /yalnız ürün adından/);
  // Lokanta hizmeti II/24 %10; aynı tarihte 2023 başında %8
  assert.equal(kdvOraniKontrol({ ad: 'Restoran yemek hizmeti' }, 10n, t).uyarilar.length, 1);
  assert.equal(kdvOraniKontrol({ ad: 'Restoran yemek hizmeti' }, 8n, '2023-01-15').oneri, 8n);
  // Kısa anahtar tam kelime: "su" sucukta eşleşmez; sucuk I/A-12
  assert.deepEqual(kdvListesiAra({ ad: 'Kangal sucuk' }, t).map(e => e.sira.sira), ['A-12']);
  assert.deepEqual(kdvListesiAra({ ad: 'Doğal kaynak su 5 lt' }, t).map(e => e.sira.sira), ['A-18']);
  // Listede olmayan: dizüstü bilgisayar → öneri yok, %20'de uyarı yok; %10 seçilirse dayanaksız uyarısı
  assert.deepEqual(kdvOraniKontrol({ ad: 'Dizüstü bilgisayar' }, 20n, t), { eslesmeler: [], uyarilar: [] });
  assert.match(kdvOraniKontrol({ ad: 'Dizüstü bilgisayar' }, 10n, t).uyarilar.join(' '), /dayanağı bulunamadı/);
  // İki listeye birden uyan ad: "pamuk tohumu" I/A-10 kelimesi yok ama "pamuk" II/1 ve "tohum" I/A-10 → çakışma uyarısı
  assert.match(kdvOraniKontrol({ ad: 'Pamuk tohumu' }, 1n, t).uyarilar.join(' '), /Birden çok sıraya uyuyor/);
  assert.throws(() => kdvListesiAra({ ad: 'x', gtip: '12' }, t), hata('GTIP'));
});

ornek(['vergi.kdv-listeleri', 'stok.kart'], 'stok kartında GTİP saklanır ve oran kontrol edilir', () => {
  const { depo } = ortam();
  const k = stokKartiAc(depo, { ad: 'Domates salçası 830 g', birim: 'C62', kdvOrani: 20n, gtip: '2002.90' }, mert);
  // 20. fasıl → I/A-16, %1 olmalı
  const c = kdvOraniKontrol(k, k.kdvOrani, '2026-11-30');
  assert.deepEqual([c.oneri, c.eslesmeler[0]!.sira.sira], [1n, 'A-16']);
  assert.throws(() => stokKartiAc(depo, { ad: 'x', birim: 'C62', kdvOrani: 20n, gtip: 'abc' }, mert), hata('GTIP'));
});
