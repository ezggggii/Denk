import assert from 'node:assert/strict';
import { ornek } from './yardim/ornek.ts';
import { ortam, mert, mm } from './yardim/ortam.ts';
import { bordroHesapla, bordroKaydet, bordroOnizle, personelCikis, personelEkle, personelGuncelle, type Personel } from '../src/bordro/bordro.ts';
import { asgariUcretDestegi, tesvikRaporu, tesvikSorulari } from '../src/bordro/tesvik.ts';
import { ayEkle, uygunluk6111, uygunlukEngelli, yas } from '../src/bordro/tesvikKurallari.ts';

// 2026: asgari brüt 33.030; işveren SGK %21,75 (MYÖ 12 + kısa vade 2,25 + GSS 7,5); işsizlik işveren %2; hazine 2 puan (imalat 5).

ornek(['SGK_TESVIK_6111', 'ISKUR-4447-G10', 'bordro.tesvik'], '6111 asgari ücrette: işveren SGK hissesinin tamamı karşılanır, maliyet brüt + işsizlik işveren payı', () => {
  const s = bordroHesapla({ brut: 3_303_000n, tarih: '2026-03-31', tesvik: '06111' });
  // İşveren SGK 33.030 × %21,75 = 7.184,03 (SGK rehberindeki örnekle aynı); 81/ı hazine 2 puan = 660,60 önce
  // Kalan 7.184,03 − 660,60 = 6.523,43 Fondan
  assert.equal(s.sgkIsveren, 718_403n);
  assert.equal(s.hazineIndirimi, 66_060n);
  assert.equal(s.tesvikIndirimi, 652_343n);
  assert.equal(s.tesvikKanun, '06111');
  // Maliyet 33.030 + 7.184,03 + 660,60 − 660,60 − 6.523,43 = 33.690,60 (= brüt + %2 işsizlik)
  assert.equal(s.isverenMaliyeti, 3_369_060n);
  // Çalışanın neti değişmez
  assert.equal(s.net, bordroHesapla({ brut: 3_303_000n, tarih: '2026-03-31' }).net);
});

ornek(['SGK_TESVIK_ENGELLI', 'IS-4857-30', 'bordro.tesvik'], '14857 engelli, imalat, 50.000 TL brüt: önce 5 puan, sonra alt sınır üzerinden kalan %16,75', () => {
  const s = bordroHesapla({ brut: 5_000_000n, tarih: '2026-03-31', imalat: true, tesvik: '14857' });
  // İşveren SGK 50.000 × %21,75 = 10.875; hazine 5 puan 50.000 × %5 = 2.500
  assert.equal(s.sgkIsveren, 1_087_500n);
  assert.equal(s.hazineIndirimi, 250_000n);
  // Alt sınır 33.030 × (21,75 − 5 = %16,75) = 5.532,525 → 5.532,53
  assert.equal(s.tesvikIndirimi, 553_253n);
  // Maliyet 50.000 + 10.875 + 1.000 − 2.500 − 5.532,53 = 53.842,47
  assert.equal(s.isverenMaliyeti, 5_384_247n);
  // Eksik günde alt sınır da gün oranında: 15 gün → 16.515 × %16,75 = 2.766,2625 → 2.766,26
  assert.equal(bordroHesapla({ brut: 5_000_000n, tarih: '2026-03-31', imalat: true, tesvik: '14857', gun: 15 }).tesvikIndirimi, 276_626n);
});

const kisi = (x: Partial<Personel>): Personel => ({ kod: 'P0001', ad: 'Deneme', tckn: '10000000146', giris: '2026-02-10', brut: 3_303_000n, ...x });

ornek(['SGK_TESVIK_6111', 'ISKUR-4447-G10', 'bordro.tesvik'], '6111 süreleri kanun metnine göre: 48/36/24, 29 üstü erkek belgeyle 24, İŞKUR +6 ya da yalnız 6', () => {
  assert.equal(yas('2001-02-11', '2026-02-10'), 24);
  assert.equal(yas('2001-02-10', '2026-02-10'), 25);
  assert.equal(ayEkle('2026-01-31', 1), '2026-02-28');
  const temel = { issizAltiAy: true, iskurKayitli: false } as const;
  const sure = (x: Partial<Personel>) => uygunluk6111(kisi({ ...temel, ...x }), '2026-02-28', true);
  // Kadın, 25 yaş, mesleki yeterlik belgeli, İŞKUR kayıtlı: 48 + 6 = 54 ay; 10.02.2026 + 54 ay − 1 gün = 09.08.2030
  const k = sure({ cinsiyet: 'K', dogumTarihi: '2000-05-01', meslekiBelge: 'yeterlik', iskurKayitli: true });
  assert.equal(k.durum, 'uygun'); assert.equal(k.sureAy, 54); assert.equal(k.bitis, '2030-08-09');
  // 45 yaşında kadın, belgesiz: 24 ay (kadında üst yaş yok)
  assert.equal(sure({ cinsiyet: 'K', dogumTarihi: '1980-05-01' }).sureAy, 24);
  // 22 yaş erkek, mesleki-teknik eğitim: 36 ay
  assert.equal(sure({ cinsiyet: 'E', dogumTarihi: '2003-05-01', meslekiBelge: 'teknik' }).sureAy, 36);
  // 28 yaş erkek (29'dan küçük), belgesiz: 24 ay; 29 yaşını doldurmuş erkek belgesiz ve İŞKUR'suz: yok
  assert.equal(sure({ cinsiyet: 'E', dogumTarihi: '1997-03-01' }).sureAy, 24);
  assert.equal(sure({ cinsiyet: 'E', dogumTarihi: '1997-02-10' }).durum, 'uygun-degil');
  // 35 yaş erkek, belgeli: 24; belgeli + İŞKUR: 30; yalnız İŞKUR: 6
  assert.equal(sure({ cinsiyet: 'E', dogumTarihi: '1991-01-01', meslekiBelge: 'teknik' }).sureAy, 24);
  assert.equal(sure({ cinsiyet: 'E', dogumTarihi: '1991-01-01', meslekiBelge: 'teknik', iskurKayitli: true }).sureAy, 30);
  const iskur = uygunluk6111(kisi({ ...temel, cinsiyet: 'E', dogumTarihi: '1991-01-01', iskurKayitli: true, giris: '2026-01-15' }), '2026-07-31', true);
  assert.equal(iskur.sureAy, 6); assert.equal(iskur.bitis, '2026-07-14'); assert.equal(iskur.durum, 'uygun');
  assert.equal(uygunluk6111(kisi({ ...temel, cinsiyet: 'E', dogumTarihi: '1991-01-01', iskurKayitli: true, giris: '2026-01-15' }), '2026-08-31', true).durum, 'uygun-degil');
});

ornek(['SGK_TESVIK_6111', 'bordro.tesvik'], '6111 şartları: 18 yaş, önceki 6 ay, bir kez, ilave istihdam, 2028 sonu; eksik bilgide belirsiz', () => {
  const t = { issizAltiAy: true, iskurKayitli: false, cinsiyet: 'K' as const, dogumTarihi: '2000-01-01' };
  assert.equal(uygunluk6111(kisi({ ...t, dogumTarihi: '2008-06-01' }), '2026-02-28', true).durum, 'uygun-degil');
  assert.equal(uygunluk6111(kisi({ ...t, issizAltiAy: false }), '2026-02-28', true).durum, 'uygun-degil');
  assert.equal(uygunluk6111(kisi({ ...t, tesvik6111Kullanildi: true }), '2026-02-28', true).durum, 'uygun-degil');
  assert.equal(uygunluk6111(kisi(t), '2026-02-28', false).durum, 'uygun-degil');
  assert.equal(uygunluk6111(kisi({ ...t, giris: '2029-01-05' }), '2029-01-31', true).durum, 'uygun-degil');
  const b = uygunluk6111(kisi({ issizAltiAy: true }), '2026-02-28', true);
  assert.equal(b.durum, 'belirsiz');
  assert.ok(b.eksik.includes('Doğum tarihi') && b.eksik.includes('Cinsiyet'));
  const ilaveYok = uygunluk6111(kisi(t), '2026-02-28', undefined);
  assert.equal(ilaveYok.durum, 'belirsiz');
  assert.equal(uygunlukEngelli(kisi({ engelli: true }), '2026-02-28').durum, 'uygun');
  assert.equal(uygunlukEngelli(kisi({}), '2026-02-28').durum, 'uygun-degil');
});

ornek(['bordro.tesvik', 'SGK_TESVIK_6111', 'genel.bordro'], 'bordroda 6111: ilave istihdam önceki 6 ayın bordrosundan; sayı düşünce uygulanmaz ve uyarılır', () => {
  const { depo, defter } = ortam();
  const a = personelEkle(depo, { ad: 'Ali Usta', tckn: '10000000146', giris: '2026-01-01', brut: 3_303_000n }, mert);
  personelEkle(depo, { ad: 'Veli Kalfa', tckn: '10000000078', giris: '2026-01-01', brut: 3_303_000n }, mert);
  for (const ay of ['01', '02', '03', '04', '05', '06']) bordroKaydet(depo, defter, `2026-${ay}`, mm);
  const c = personelEkle(depo, { ad: 'Ayşe Yılmaz', tckn: '10000000528', giris: '2026-07-01', brut: 3_303_000n }, mert);
  personelGuncelle(depo, c.kod, { cinsiyet: 'K', dogumTarihi: '1999-04-04', issizAltiAy: true, iskurKayitli: true, kanun: '06111' }, mert);
  // Önceki 6 ayın ortalaması 2, bu ay 3 kişi: ilave. 24 + 6 = 30 ay
  const t = bordroOnizle(depo, '2026-07');
  const sc = t.satirlar.find(r => r.personel === c.kod)!;
  assert.equal(sc.s.tesvikKanun, '06111');
  assert.equal(sc.s.tesvikIndirimi, 652_343n);
  assert.deepEqual(t.tesvikUyarilari, []);
  const kayit = bordroKaydet(depo, defter, '2026-07', mm);
  // 361 SGK borcu: 3 kişi × (işçi 4.954,50 + işveren 7.184,03 + 660,60 − 660,60) − 6.523,43 = 36.415,59 − 6.523,43 = 29.892,16
  assert.equal(kayit.fis.satirlar.find(x => x.hesap === '361')!.alacak, 2_989_216n);
  // Öneri: Ayşe için 6111 (seçili), Ali için 05510
  const r = tesvikRaporu(depo, '2026-08');
  assert.equal(r.kisiler.find(k => k.personel === c.kod)!.oneri, '06111');
  assert.equal(r.kisiler.find(k => k.personel === a.kod)!.oneri, '05510');
  // Ali ayrılırsa ağustosta 2 kişi kalır, ortalama 2'nin üstünde değil: 6111 uygulanmaz
  personelCikis(depo, a.kod, '2026-07-31', '3', mm);
  const ag = bordroOnizle(depo, '2026-08');
  assert.equal(ag.satirlar.find(r => r.personel === c.kod)!.s.tesvikIndirimi, undefined);
  assert.match(ag.tesvikUyarilari[0]!, /06111 teşviki bu ay uygulanmadı.*ilave istihdam.*05510 ile hesaplandı/);
});

ornek(['bordro.tesvik', 'SGK_TESVIK_6111'], 'öneri: uygun ama seçilmemiş 6111 için aylık ek kazanç; eksik bilgi soru olur', () => {
  const { depo } = ortam();
  const p = personelEkle(depo, { ad: 'Zeynep Kaya', tckn: '10000001372', giris: '2026-03-02', brut: 3_303_000n }, mert);
  personelGuncelle(depo, p.kod, { cinsiyet: 'K', dogumTarihi: '1995-01-01', issizAltiAy: true, iskurKayitli: false, ilaveIstihdam: true }, mert);
  const r = tesvikRaporu(depo, '2026-03');
  const k = r.kisiler[0]!;
  assert.equal(k.secili, '05510'); assert.equal(k.oneri, '06111');
  // 6111 etkisi 7.184,03; 05510 etkisi 660,60 → fark 6.523,43
  assert.equal(k.ekKazanc, 652_343n);
  assert.equal(r.ortakSartlar.length, 4);
  const q = personelEkle(depo, { ad: 'Kemal Er', tckn: '10000002126', giris: '2026-03-02', brut: 3_303_000n }, mert);
  assert.ok(tesvikSorulari(tesvikRaporu(depo, '2026-03')).some(x => x.startsWith(`${q.ad}: Doğum tarihi`)));
  // Kanun kodu 06111 seçilmiş ama bilgi eksik: bordroya uygulanmaz
  personelGuncelle(depo, q.kod, { kanun: '06111' }, mert);
  assert.equal(bordroOnizle(depo, '2026-03').satirlar.find(r => r.personel === q.kod)!.s.tesvikIndirimi, undefined);
});

ornek(['ASGARI_UCRET_DESTEGI', 'SGK-5510-G112', 'bordro.tesvik'], 'asgari ücret desteği 2026: önceki yılın aynı ayındaki 1.300 TL altı günlerle sınırlı; yeni işyerinde bütün günler', () => {
  const { depo } = ortam();
  // Hiç bordrosu olmayan (2026'da ilk kez bildiren) işyeri: 2 kişi × 30 gün × 42,33 = 2.539,80
  const yeni = asgariUcretDestegi(depo, '2026-03', [{ gun: 30, brut: 3_303_000n }, { gun: 30, brut: 3_303_000n }], false);
  assert.equal(yeni.uygulanir, true); assert.equal(yeni.gun, 60); assert.equal(yeni.tutar, 253_980n);
  // 2025 Mart: biri günlük 1.000 TL (30.000), biri günlük 2.000 TL (60.000) bildirilmiş
  const satir = (pek: bigint) => ({ personel: 'X', ad: 'X', gun: 30, s: { sgkMatrahi: pek, brut: pek } });
  depo.kartYaz('bordro', '2025-03', { donem: '2025-03', satirlar: [satir(3_000_000n), satir(6_000_000n)], yevmiyeNo: 1 });
  // 2026 Mart: 3 kişi × 30 = 90 gün; sınır altı 30 gün → 30 × 42,33 = 1.269,90
  const buAy = [1, 2, 3].map(() => ({ gun: 30, brut: 3_303_000n }));
  const d = asgariUcretDestegi(depo, '2026-03', buAy, false);
  assert.equal(d.gun, 30); assert.equal(d.tutar, 126_990n);
  // TİS'li işyerinde sınır 2.600 TL: ikisi de altında → 60 gün → 2.539,80
  assert.equal(asgariUcretDestegi(depo, '2026-03', buAy, true).tutar, 253_980n);
  // 2025'in aynı ayı yoksa tutarı SGK hesaplar
  assert.equal(asgariUcretDestegi(depo, '2026-04', buAy, false).uygulanir, false);
  // 2027 için kanun yok
  assert.match(asgariUcretDestegi(depo, '2027-01', buAy, false).gerekce[0]!, /kuralı yok/);
});
