import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { SqliteDepo } from '../src/depo/sqlite.ts';
import { denemeVerisiKur } from '../src/genel/deneme.ts';
import { BellekBulut } from '../src/bulut/depo.ts';
import { bulutServisi } from '../src/bulut/servis.ts';
import { BulutYoneticisi, type SirKasasi } from '../src/bulut/yonetici.ts';
import { BulutCalisani, DosyaKasasi, calisanServisi, CALISAN_SIR_AMACI, type CalisanSirri } from '../src/bulut/calisan.ts';
import { BulutCalisaniBaglantisi } from '../src/bulut/calisanBaglanti.ts';
import { CIHAZDA_KALANLAR, GOREVLER, BULUTA_TASINACAK, zamaniGeldi, GorevPlanlayici } from '../src/bulut/gorevler.ts';
import { anahtarCiftiUret, sirSarAcik } from '../src/bulut/sifre.ts';
import { baglantiKaydet } from '../src/genel/baglanti.ts';
import { TestEntegratoru, ebelgeHazirla } from '../src/ebelge/entegrator.ts';
import { geceDurumu } from '../src/ebelge/gece.ts';
import { kuyruk } from '../src/belge/kuyruk.ts';
import { bildirimler } from '../src/genel/bildirim.ts';
import { satisFaturasiKes } from '../src/belge/fatura.ts';
import { cariAc } from '../src/kartlar/cari.ts';
import { ortam, mert, simdi as sabitAn } from './yardim/ortam.ts';
import { hizmet } from '../src/bilgi/index.ts';
import { Defter, BULUT_BOLGESI } from '../src/cekirdek/defter.ts';
import { cariler } from '../src/kartlar/cari.ts';
import { faturalar } from '../src/belge/fatura.ts';
import { planliFaturaEkle, planliFatura, planliFaturalariKes, sonrakiGun } from '../src/belge/planli.ts';

// Kullanıcı kararı (2026-12-10): bilgisayar kapalıyken de olabildiğince çok iş yapılsın. Bulut çalışanı firmaya davetle
// katılan bir cihazdır; işletme sahibinin bilgisayarı kapalıyken gece e-Fatura çekimi, kur ve hatırlatmaları yapar.

const kasa = (): SirKasasi & { m: Map<string, string> } => {
  const m = new Map<string, string>();
  return { m, async oku(ad) { return m.get(ad) || undefined; }, async yaz(ad, d) { m.set(ad, d); return true; } };
};
const sahip = { id: 's', ad: 'Sahip', rol: 'sahip' as const };
const dinle = async (s: Server) => { await new Promise<void>(r => s.listen(0, '127.0.0.1', r)); return `http://127.0.0.1:${(s.address() as AddressInfo).port}`; };
const TCMB = readFileSync(new URL('./veri/tcmb-2026-11-30.xml', import.meta.url), 'utf8');

function gelenFatura() {
  const satici = ortam({ vergiNo: '9876543217', unvan: 'Toptancı A.Ş.' } as any);
  const alici = cariAc(satici.depo, { tur: 'musteri', unvan: 'Lezzet Durağı', vergiNo: '1234567890', eFatura: true }, mert, sabitAn);
  const f = satisFaturasiKes(satici.depo, satici.defter, { cariKodu: alici.kod, tarih: '2026-11-02', kalemler: [{ aciklama: 'Kahve', miktar: '3', birim: 'KGM', birimFiyat: 50_000n, kdvOrani: 10n }] }, mert, sabitAn).fatura;
  return ebelgeHazirla(satici.depo, f.no, mert, sabitAn).xml;
}

test('görev listesi: her iş bir hizmete bağlı; cihazda kalanların nedeni yazılı', () => {
  for (const g of [...GOREVLER, ...CIHAZDA_KALANLAR, ...BULUTA_TASINACAK]) assert.ok(hizmet(g.hizmet), `${g.hizmet} katalogda yok`);
  assert.ok(CIHAZDA_KALANLAR.some(c => /mali mühür/i.test(c.ad)), 'mali mühürle imza cihazda kalır');
  for (const c of CIHAZDA_KALANLAR) assert.ok(c.neden.length > 20);
});

test('zamanı geldi mi: kur hafta içi 15:35 sonrası ve bülten yoksa; hatırlatma günde bir, 06:00 sonrası', () => {
  const { depo } = ortam();
  const pzt1500 = new Date('2026-11-30T12:00:00Z'), pzt1600 = new Date('2026-11-30T13:00:00Z'), cmt = new Date('2026-11-28T13:00:00Z');
  assert.equal(zamaniGeldi('kur', depo, {}, pzt1500), false);
  assert.equal(zamaniGeldi('kur', depo, {}, pzt1600), true);
  assert.equal(zamaniGeldi('kur', depo, {}, cmt), false, 'hafta sonu bülten yok');
  assert.equal(zamaniGeldi('kur', depo, { sonDeneme: '2026-11-30T12:50:00Z' }, pzt1600), false, 'yarım saat dolmadan tekrar denenmez');
  depo.kartYaz('kur-bulteni', '2026-11-30', { tarih: '2026-11-30' });
  assert.equal(zamaniGeldi('kur', depo, {}, pzt1600), false, 'bülten alınmış');
  assert.equal(zamaniGeldi('uyarilar', depo, {}, new Date('2026-11-30T02:00:00Z')), false, '05:00 TR');
  assert.equal(zamaniGeldi('uyarilar', depo, {}, new Date('2026-11-30T04:00:00Z')), true);
  assert.equal(zamaniGeldi('uyarilar', depo, { sonBasari: '2026-11-30T04:00:00Z' }, new Date('2026-11-30T18:00:00Z')), false, 'bugün yapıldı');
  assert.equal(zamaniGeldi('uyarilar', depo, { sonBasari: '2026-11-30T04:00:00Z' }, new Date('2026-12-01T03:30:00Z')), true, 'ertesi sabah 06:30 TR');
  assert.equal(zamaniGeldi('uyarilar', depo, { sonBasari: '2026-11-30T04:00:00Z' }, new Date('2026-11-30T21:30:00Z')), false, 'gece yarısından sonra ama 06:00 olmadan');
  assert.equal(zamaniGeldi('ebelge-yeniden', depo, {}, pzt1600), false, 'bekleyen belge yok');
});

test('masaüstü planlayıcı: iş bulutta yapılıyorsa atlar, bulut çalışanına ulaşılamıyorsa kendisi yapar', async () => {
  const { depo } = ortam();
  let bulutta = true;
  const p = new GorevPlanlayici({
    depo: () => depo, gorevler: () => ['uyarilar'], yer: 'cihaz', kim: mert, entegrator: async () => undefined,
    atla: async () => bulutta, saat: () => new Date('2026-11-30T09:00:00Z'),
  });
  assert.deepEqual(await p.tur(), []);
  bulutta = false;
  assert.deepEqual(await p.tur(), ['uyarilar']);
  assert.equal(p.durum().uyarilar!.yer, 'cihaz');
  assert.deepEqual(await p.tur(), [], 'aynı gün ikinci kez yapılmaz');
});

test('bulut çalışanı: açma, entegratör anahtarı mühürlü gider, bilgisayar kapalıyken gece çekimi + kur + hatırlatma, sonuç sahibe döner, kapatma', async () => {
  const servis = bulutServisi(new BellekBulut()).sunucu();
  const bulutAdresi = await dinle(servis);

  // İşletme sahibi: bulutu açar, entegratörü (NES test) bağlar; API anahtarı yalnız kendi kasasında.
  const depo = new SqliteDepo(':memory:'); denemeVerisiKur(depo);
  const ks = kasa();
  const yonetici = new BulutYoneticisi(() => depo, ks, { gecikmeMs: 10, aralikMs: 60_000 });
  await yonetici.ac(bulutAdresi, 'Dükkân', sahip);
  await ks.yaz('entegrator-nes-test', 'gizli-api-anahtari');
  baglantiKaydet(depo, { kod: 'entegrator', tur: 'entegrator', ad: 'NES Bilişim', acik: true, ayarlar: { saglayici: 'nes', ortam: 'test' }, gizliAnahtar: 'entegrator-nes-test' }, sahip);
  // Her ay kesilen kira faturası; ilk gün bugün.
  const ayse = cariler(depo).find(c => c.unvan === 'Ayşe Demir')!;
  const plan = planliFaturaEkle(depo, { ad: 'Depo kirası', tekrar: 'aylik', gonder: true, ilkTarih: '2026-11-30', girdi: { cariKodu: ayse.kod, kalemler: [{ aciklama: 'Kira', miktar: '1', birim: 'C62', birimFiyat: 1_000_000n, kdvOrani: 20n }] } }, sahip, '2026-11-30');

  // Bulut çalışanı (ayrı sunucu). Saat: Pazartesi 16:00 TR.
  const klasor = mkdtempSync(join(tmpdir(), 'denk-calisan-'));
  const an = new Date('2026-11-30T13:00:00Z');
  const ent = new TestEntegratoru();
  ent.gelen.push({ ettn: 'g1', xml: gelenFatura(), geldi: '2026-11-30T10:00:00Z' });
  const gelenSir: CalisanSirri[] = [];
  const calisan = new BulutCalisani({
    klasor, kasa: new DosyaKasasi(join(klasor, 'kasa.bin'), randomBytes(32)), bulutAdresleri: [bulutAdresi], saat: () => an,
    getir: async adres => (adres.endsWith('today.xml') ? { durum: 200, metin: TCMB } : { durum: 404, metin: '' }),
    entegratorUret: s => { gelenSir.push(s); return ent; }, gorevAraligiMs: 3_600_000, esitlemeAraligiMs: 3_600_000,
  });
  const calisanSunucu = calisanServisi(calisan).sunucu();
  const calisanAdresi = await dinle(calisanSunucu);
  const baglanti = new BulutCalisaniBaglantisi({ depo: () => depo, bulut: yonetici, kasa: ks, adres: calisanAdresi });
  try {
    // Yetki: yalnız işletme sahibi açar; bilinmeyen eşitleme adresine çalışan gitmez.
    await assert.rejects(baglanti.ac({ ...sahip, rol: 'mali-musavir' }), /işletme sahibi/);
    await assert.rejects(calisan.katil('https://kotu.example', 'KOD'), /tanımlı değil/);

    const ayar = await baglanti.ac(sahip);
    assert.equal(ayar.etkin, true);
    assert.deepEqual(ayar.gorevler, ['ebelge-gece', 'ebelge-yeniden', 'kur', 'planli-fatura', 'uyarilar']);
    assert.deepEqual(ayar.seriler, { eFatura: 'BLF', eArsiv: 'BLA' });
    const cihaz = (await yonetici.cihazlar()).find(c => c.id === ayar.cihazId)!;
    assert.equal(cihaz.rol, 'calisan'); assert.ok(cihaz.onayli, 'parmak izi iki kanaldan karşılaştırılıp onaylandı');
    assert.ok(depo.denetimKayitlari().some((d: { islem: string }) => d.islem === 'bulut çalışanı açıldı'));
    // Sır çalışanın kasasında yalnız şifreli; düz metin dosyada yok.
    assert.ok(!readFileSync(join(klasor, 'kasa.bin')).includes(Buffer.from('gizli-api-anahtari')));

    // Sahibin bilgisayarı "kapanır": artık hiçbir şey yapmıyor. Çalışan eşitleyip işleri yapar.
    yonetici.durdur();
    await yonetici.esitle(); // sahibin son değişiklikleri (ayar kartı) buluta gitsin
    // Sahip internetsizken bir fiş daha yazar (henüz eşitlenmedi); bulut da aynı anda fatura kesecek: numaralar çakışmamalı.
    const defter = new Defter(depo);
    const yerelFis = defter.kaydet({ tarih: '2026-11-30', aciklama: 'Kasadan bankaya', satirlar: [{ hesap: '102', borc: 5000n, alacak: 0n }, { hesap: '100', borc: 0n, alacak: 5000n }] }, sahip);
    const [yer] = JSON.parse((await (calisan as any).s.kasa.oku('firmalar'))).map((k: { yer: string }) => k.yer);
    await calisan.esitle(yer);
    const yapilan = await calisan.tur(yer);
    assert.deepEqual([...yapilan].sort(), ['ebelge-gece', 'kur', 'planli-fatura', 'uyarilar']);
    assert.equal(gelenSir[0]!.anahtar, 'gizli-api-anahtari', 'entegratör anahtarı çalışana mühürlü ulaştı');
    assert.equal(gelenSir[0]!.baglanti!.ayarlar.saglayici, 'nes');
    const d = await calisan.durumSirli(yer);
    assert.equal(d.sirVar, true); assert.equal(d.bulut.durum, 'hazir');
    assert.equal(d.gorevler.kur!.hata, undefined); assert.equal(d.gorevler['ebelge-gece']!.yer, 'bulut');

    // Sahip bilgisayarını açınca sonuçlar gelmiş olur.
    await yonetici.esitle();
    assert.equal(kuyruk(depo).filter(b => b.kanal === 'e-fatura').length, 1, 'gelen e-Fatura onay kuyruğunda');
    assert.equal(geceDurumu(depo).sonBasari, an.toISOString(), 'gece çekimi bulutta yapıldı; bilgisayar tekrar yapmaz');
    assert.ok(depo.kart('kur-bulteni', '2026-11-30'), 'günün TCMB bülteni hazır');
    assert.ok(bildirimler(depo).length > 0, 'hatırlatmalar bildirim kutusunda');
    assert.equal(await baglanti.bulutta('ebelge-gece'), true, 'masaüstü gece işini atlar');
    assert.equal(await baglanti.bulutta('kur'), true);
    assert.equal(await baglanti.bulutta('planli-fatura'), true);
    // Planlı fatura bulutta, bulutun serisiyle kesildi; fişi bulut bölgesinde; bilgisayarın internetsiz fişiyle çakışmadı.
    const kesilen = faturalar(depo, 'satis').find(f => f.no.startsWith('BLA2026'))!;
    assert.ok(kesilen, 'bulut serisiyle e-Arşiv faturası');
    assert.equal(kesilen.no, 'BLA2026000000001');
    const p = planliFatura(depo, plan.id)!;
    assert.equal(p.sonraki, '2026-12-30'); assert.equal(p.gecmis.at(-1)!.faturaNo, kesilen.no);
    assert.ok(depo.fisler().some(f => f.yevmiyeNo > BULUT_BOLGESI), 'bulut fişi kendi bölgesinde');
    assert.ok(depo.fisler().some(f => f.yevmiyeNo === yerelFis.yevmiyeNo && f.aciklama === 'Kasadan bankaya'));
    assert.equal(yonetici.durum().durum, 'hazir', 'çakışma yok');
    assert.equal(defter.dogrula(), null, 'iki bölgenin özet zinciri de sağlam');
    // Bilgisayar sonra fiş yazınca kendi bölgesinde devam eder.
    assert.equal(defter.kaydet({ tarih: '2026-11-30', aciklama: 'x', satirlar: [{ hesap: '102', borc: 1n, alacak: 0n }, { hesap: '100', borc: 0n, alacak: 1n }] }, sahip).yevmiyeNo, yerelFis.yevmiyeNo + 1);

    // Tur tekrarlanınca aynı işler yeniden yapılmaz.
    assert.deepEqual(await calisan.tur(yer), []);

    // Başka anahtarla mühürlenmiş sır reddedilir.
    const yabanci = sirSarAcik(Buffer.from('{}'), anahtarCiftiUret().acik, CALISAN_SIR_AMACI).toString('base64');
    await assert.rejects(calisan.sirYaz(yer, yabanci), /mühürlenmemiş/);

    // Kapatma: çalışan kopyası silinir, erişim kaldırılır, masaüstü işleri yeniden kendisi yapar.
    await baglanti.kapat(sahip);
    assert.equal(baglanti.ayar()!.etkin, false);
    assert.ok((await yonetici.cihazlar()).find(c => c.id === ayar.cihazId)!.iptal);
    assert.deepEqual(readdirSync(klasor).filter(f => f.endsWith('.denk')), [], 'firma kopyası silindi');
    assert.equal(await baglanti.bulutta('kur'), false);
    assert.equal(await calisan.yer('olmayan-jeton-olmayan-jeton'), undefined);
  } finally {
    calisan.kapat(); yonetici.durdur();
    await new Promise(r => calisanSunucu.close(r)); await new Promise(r => servis.close(r));
  }
});

test('çalışan kasası: dosya şifreli, yeniden açılır; yanlış anahtarla açılmaz', async () => {
  const klasor = mkdtempSync(join(tmpdir(), 'denk-kasa-'));
  const a = randomBytes(32), dosya = join(klasor, 'k.bin');
  const k = new DosyaKasasi(dosya, a);
  await k.yaz('yer:1:db', 'abc'); await k.yaz('yer:2:db', 'def');
  assert.equal(await new DosyaKasasi(dosya, a).oku('yer:1:db'), 'abc');
  await k.sil('yer:1:');
  assert.equal(await new DosyaKasasi(dosya, a).oku('yer:1:db'), undefined);
  assert.equal(await new DosyaKasasi(dosya, a).oku('yer:2:db'), 'def');
  assert.throws(() => new DosyaKasasi(dosya, randomBytes(32)));
});

test('planlı fatura: ay sonu kayması, gecikmeli kesim bugünün tarihiyle, hata sonrası bekleme, geçmiş tarih reddi', async () => {
  assert.equal(sonrakiGun('2026-01-31', 'aylik', 31), '2026-02-28');
  assert.equal(sonrakiGun('2026-02-28', 'aylik', 31), '2026-03-31');
  assert.equal(sonrakiGun('2026-11-30', 'uc-aylik', 30), '2027-02-28');
  assert.equal(sonrakiGun('2026-12-28', 'haftalik', 28), '2027-01-04');
  assert.equal(sonrakiGun('2026-12-28', 'yok', 28), undefined);
  const { depo, defter } = ortam();
  const c = cariAc(depo, { tur: 'musteri', unvan: 'Kiracı', vergiNo: '10000000146' }, mert, sabitAn);
  const girdi = { cariKodu: c.kod, kalemler: [{ aciklama: 'Aidat', miktar: '1', birim: 'C62', birimFiyat: 10_000n, kdvOrani: 20n }] };
  assert.throws(() => planliFaturaEkle(depo, { ad: 'Eski', tekrar: 'aylik', gonder: false, ilkTarih: '2026-11-01', girdi }, mert, '2026-11-15'), /bugünden önce/);
  const p = planliFaturaEkle(depo, { ad: 'Aidat', tekrar: 'aylik', gonder: false, ilkTarih: '2026-11-15', girdi, bitis: '2027-01-31' }, mert, '2026-11-15');
  // 15 Kasım ve 15 Aralık kaçırıldı; 20 Aralık'ta tek fatura bugünün tarihiyle kesilir, sıradaki 15 Ocak.
  const r = await planliFaturalariKes(depo, defter, mert, '2026-12-20', undefined, undefined, new Date('2026-12-20T09:00:00Z'));
  assert.equal(r.kesilen, 1);
  const f = faturalar(depo, 'satis').at(-1)!;
  assert.equal(f.tarih, '2026-12-20'); assert.match(f.not ?? '', /gecikmeli/);
  assert.equal(planliFatura(depo, p.id)!.sonraki, '2027-01-15');
  // Son kesimden sonra bitiş geçilir: plan biter.
  await planliFaturalariKes(depo, defter, mert, '2027-01-15', undefined, undefined, new Date('2027-01-15T09:00:00Z'));
  assert.equal(planliFatura(depo, p.id)!.durum, 'bitti');
  // Pasif cari: kesilmez, bekleme süresi konur.
  const p2 = planliFaturaEkle(depo, { ad: 'Pasif', tekrar: 'yok', gonder: false, ilkTarih: '2027-01-15', girdi }, mert, '2027-01-15');
  depo.kartYaz('cari', c.kod, { ...depo.kart<any>('cari', c.kod), pasif: true });
  const r2 = await planliFaturalariKes(depo, defter, mert, '2027-01-15', undefined, undefined, new Date('2027-01-15T10:00:00Z'));
  assert.equal(r2.hatali, 1);
  const x = planliFatura(depo, p2.id)!;
  assert.equal(x.bekle, '2027-01-15T11:00:00.000Z'); assert.match(x.gecmis.at(-1)!.hata!, /pasif/);
  assert.equal((await planliFaturalariKes(depo, defter, mert, '2027-01-15', undefined, undefined, new Date('2027-01-15T10:30:00Z'))).hatali, 0, 'bekleme dolmadan denenmez');
});
