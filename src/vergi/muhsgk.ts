import { DefterHatasi } from '../cekirdek/defter.ts';
import { tlYaz, type Kurus } from '../cekirdek/para.ts';
import { BORDRO } from '../cekirdek/kurallar.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { firmaOku, type Firma } from '../kartlar/firma.ts';
import { cariBul } from '../kartlar/cari.ts';
import { bordroOku, personeller, type Personel, type BordroKisi } from '../bordro/bordro.ts';
import { stopajKayitlari, type StopajKaydi } from './muhtasar.ts';
import { STOPAJ_TURLERI, type StopajTuru } from './stopaj.ts';
import type { SgkDuzeltme } from '../bordro/aphbDuzeltme.ts';
import { e, genelBolum, iso88599, kok, tarihYaz, tutarYaz, type EBeyanname, type MukellefSecenegi } from './ebeyanname.ts';

/**
 * Muhtasar ve Prim Hizmet Beyannamesi dosyası (hizmet: vergi.muhtasar, vergi.beyanname, genel.bordro; GVK 94, 98; 5510 s.K. 86;
 * Muhtasar ve Prim Hizmet Beyannamesi Tebliği). Gelir vergisi kesintileri ile SGK aylık prim ve hizmet bildirimi tek
 * beyannamede, aylık verilir; e-Beyanname sitesine "XML yükle" ile yüklenir, kontrol ve onay mali müşavirde.
 *
 * Kaynak: GİB e-Beyanname Uygulama Hazırlama Kılavuzu, MUHSGK_22.xsd ve MUHSGK_22_Kodlar.xml (indirildi 2026-12-11):
 *  - Matrah ve Vergi Bildirimi: ödeme tür kodu başına gayrisafi ve kesinti (ücret 011 asgari ücretli / 012 diğer).
 *    Damga vergisi 302 kodlu satırda (matrah brüt ücret, vergi kesilen damga); toplamlara girmez, tevkifata ilişkin
 *    damga vergisi satırında toplanır.
 *  - Ücret dışı ödemeler (kira, serbest meslek, zirai, esnaf) alıcı başına "ödemelere ait bildirim" satırı.
 *  - Çalıştırılan işçi sayısı tablosu: 000 asgari ücretli, 001 diğer ücretli (aylık beyanda 1. ay kodları).
 *  - SGK bildirimi: sigortalı başına belge mahiyeti (A asıl), belge türü, kanun no, işyeri sicilinin ünite/sıra/il/aracı
 *    parçaları, gün, hak edilen ücret, giriş/çıkış günleri, eksik gün, meslek kodu ve o kişinin vergi kesintisi.
 * Kuşkulu noktalar docs/SORULACAKLAR.md'de (muhsgk-*). Üç aylık vergi seçeneği (10 ve daha az işçi) burada yok:
 * dosya her ay hem vergi hem SGK bölümüyle hazırlanır.
 */
export const MUHSGK_SURUM = 'MUHSGK_22';

/**
 * Stopaj türünden varsayılan ödeme tür kodu ve belge türü (src/vergi/stopaj.ts STOPAJ_TURLERI); kayıtta muhtasarKodu varsa o geçer.
 * Zirai üründe kod ürün türüne göre değişir (müstahsil makbuzu kendi kodunu yazar); burada yalnız eski kayıtlar için varsayılan.
 */
const VARSAYILAN_KOD: Record<StopajKaydi['tur'], { kod: string; belge: string; uyari?: string }> = {
  ucret: { kod: '012', belge: '0' },
  ...Object.fromEntries(STOPAJ_TURLERI.map(t => [t.tur, { kod: t.muhtasarKodu, belge: t.belge }])) as Record<StopajTuru, { kod: string; belge: string }>,
  'zirai-urun': { kod: '094', belge: '2', uyari: 'zirai ürün alımı tür kodu 094 (tescilsiz bitkisel) varsayıldı' },
};

/** SGK işyeri sicil numarasının (26 hane) parçaları. */
export function sgkSicilParcala(sicil: string) {
  const s = sicil.replace(/\s/g, '');
  if (!/^\d{26}$/.test(s)) throw new DefterHatasi('ALAN', 'SGK işyeri sicil numarası 26 hane olmalı (firma kartı)');
  return {
    mahiyet: s.slice(0, 1), iskolu: s.slice(1, 5), yeniUnite: s.slice(5, 7), eskiUnite: s.slice(7, 9), siraNo: s.slice(9, 16),
    il: s.slice(16, 19), ilce: s.slice(19, 21), kontrol: s.slice(21, 23), araci: s.slice(23, 26),
    /** SGK 4A toplu XML'deki ISYERISICIL: ilk 21 hane (kontrol ve aracı numarası hariç). */
    sicil21: s.slice(0, 21),
  };
}

/** "Ad Soyad" → ad ve soyad; personel kartında soyad ayrıca girilmişse o geçer. */
export function adSoyad(p: Pick<Personel, 'ad' | 'soyad'>, uyarilar?: string[]): { ad: string; soyad: string } {
  const tam = p.ad.replace(/\s+/g, ' ').trim();
  if (p.soyad?.trim()) {
    const soyad = p.soyad.trim();
    const ad = tam.toLocaleUpperCase('tr').endsWith(soyad.toLocaleUpperCase('tr')) ? tam.slice(0, tam.length - soyad.length).trim() : tam;
    return { ad: ad || tam, soyad };
  }
  const parca = tam.split(' ');
  const soyad = parca.length > 1 ? parca.pop()! : tam;
  uyarilar?.push(`${tam}: soyadı "${soyad}" sayıldı; birden çok soyadı varsa personel kartına soyadını ayrıca girin.`);
  return { ad: parca.join(' ') || tam, soyad };
}

export interface MuhsgkSecenegi extends MukellefSecenegi {
  /** Bundan sonraki aylarda da beyan var mı (varsayılan evet). */
  sonrakiAylardaBeyanYok?: boolean;
  /** Süresi geçmemiş ayın ek/iptal SGK satırları (sgkDuzeltmeHazirla): düzeltme beyannamesine asıl satırların ardından eklenir. */
  sgkDuzeltme?: SgkDuzeltme;
}

interface Calisan { p: Personel; r: BordroKisi; asgari: boolean }

/** Bir ayın MUHSGK XML'i: kayıtlı bordro ve o ayın stopaj kayıtlarından. */
export function muhsgkHazirla(depo: TamDepo, donem: string, s: MuhsgkSecenegi = {}): EBeyanname {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(donem)) throw new DefterHatasi('DONEM', `Dönem YYYY-AA olmalı: ${donem}`);
  const f = firmaOku(depo);
  if (!f) throw new DefterHatasi('FIRMA', 'Firma kartı yok');
  const uyarilar: string[] = [];
  const [yil, ay] = donem.split('-') as [string, string];
  const genel = genelBolum(f, [e('tip', 'aylik'), e('yil', yil), e('ay', String(Number(ay)))], s, uyarilar);

  // Ücretliler: kayıtlı bordrodan (önizleme değil: beyan deftere yazılmış rakamlarla aynı olmalı)
  const bordro = bordroOku(depo, donem);
  const personel = new Map(personeller(depo).map(p => [p.kod, p]));
  const sonGun = `${donem}-${String(new Date(Date.UTC(Number(yil), Number(ay), 0)).getUTCDate()).padStart(2, '0')}`;
  const asgariBrut = BORDRO.gecerli(sonGun).deger.asgariBrut;
  const calisanlar: Calisan[] = (bordro?.satirlar ?? []).map(r => {
    const p = personel.get(r.personel);
    if (!p) throw new DefterHatasi('PERSONEL', `Bordrodaki personel kartı yok: ${r.personel}`);
    // Asgari ücretli: brüt, aynı günlere düşen asgari ücreti aşmıyor (011 / 000 satırları)
    const gun = gunSayisi(r);
    return { p, r, asgari: r.s.brut <= (asgariBrut * BigInt(gun)) / 30n };
  });
  const stopajlar = stopajKayitlari(depo, donem);
  const ucretStopaj = stopajlar.filter(k => k.tur === 'ucret');
  if (!bordro && ucretStopaj.length) throw new DefterHatasi('BORDRO', `${donem} için ücret stopajı var ama kayıtlı bordro yok`);
  const digerleri = stopajlar.filter(k => k.tur !== 'ucret');
  if (!calisanlar.length && !digerleri.length) uyarilar.push('Bu ay ne ücret ne de stopajlı ödeme var; "vergi kesintisi yapmayanlar" için de beyanname verilir, rakamlar sıfır.');

  // ── Matrah ve vergi bildirimi
  const matrah = new Map<string, { brut: Kurus; kesinti: Kurus }>();
  const ekle = (kod: string, brut: Kurus, kesinti: Kurus) => {
    const m = matrah.get(kod) ?? { brut: 0n, kesinti: 0n };
    m.brut += brut; m.kesinti += kesinti; matrah.set(kod, m);
  };
  for (const c of calisanlar) if (c.r.s.brut > 0n) ekle(c.asgari ? '011' : '012', c.r.s.brut, c.r.s.gv);
  const odemeler = digerleri.map(k => {
    const v = VARSAYILAN_KOD[k.tur];
    const kod = k.muhtasarKodu ?? v.kod;
    if (!k.muhtasarKodu && v.uyari) uyarilar.push(`Stopaj kaydı ${k.no} (${k.aliciAd}): ${v.uyari}. Doğru değilse kayıtta tür kodunu düzeltin.`);
    if (k.damga) uyarilar.push(`Stopaj kaydı ${k.no}: ücret dışı ödemedeki damga vergisi bu beyannameye otomatik eklenmedi; ayrıca kontrol edin.`);
    ekle(kod, k.brut, k.stopaj);
    return { k, kod, belge: k.belgeTuru ?? v.belge };
  });
  const turSirasi = [...matrah.keys()].sort();
  const toplamBrut = turSirasi.reduce((a, k) => a + matrah.get(k)!.brut, 0n);
  const toplamKesinti = turSirasi.reduce((a, k) => a + matrah.get(k)!.kesinti, 0n);
  const damgaToplam = calisanlar.reduce((a, c) => a + c.r.s.damga, 0n);
  const damgaMatrah = calisanlar.reduce((a, c) => a + c.r.s.brut, 0n);
  const matrahSatirlari = turSirasi.map(k => e('matrahBildirimi', [e('turKodu', k), e('gayrisafiTutar', tutarYaz(matrah.get(k)!.brut)), e('kesintiTutari', tutarYaz(matrah.get(k)!.kesinti))]));
  // Damga vergisi (ücret bordrosu) 302 satırı: toplamlara dahil edilmez
  if (damgaMatrah > 0n) matrahSatirlari.push(e('matrahBildirimi', [e('turKodu', '302'), e('gayrisafiTutar', tutarYaz(damgaMatrah)), e('kesintiTutari', tutarYaz(damgaToplam))]));

  // ── Ödemelere ait bildirim (ücret dışı)
  const odemeSatirlari = odemeler.map(({ k, kod, belge }) => {
    const cari = k.aliciVkn ? cariBul(depo, k.aliciVkn) : undefined;
    const adres = (k.aliciAdres || (cari?.adres ? [cari.adres, cari.ilce, cari.il].filter(Boolean).join(' ') : '')).replace(/\s+/g, ' ').trim();
    if (!adres) throw new DefterHatasi('ALAN', `Muhtasarda ödeme yapılan kişinin adresi zorunlu: ${k.aliciAd} (stopaj kaydı ${k.no}). Kayda ya da cari kartına adres girin${k.aliciVkn ? '' : ', vergi/T.C. kimlik numarasını da ekleyin'}.`);
    const kimlik = k.aliciVkn?.replace(/\s/g, '');
    const gercek = kimlik?.length === 11;
    let soyadi: string, adi: string | undefined;
    if (gercek) { const x = adSoyad({ ad: k.aliciAd }, uyarilar); soyadi = x.soyad; adi = x.ad; }
    else { const u = k.aliciAd.replace(/\s+/g, ' ').trim(); soyadi = u.slice(0, 30); adi = u.length > 30 ? u.slice(30, 60).trim() : undefined; }
    if (soyadi.length < 2) throw new DefterHatasi('ALAN', `Alıcı adı en az 2 karakter olmalı: ${k.aliciAd}`);
    if (!kimlik) uyarilar.push(`Stopaj kaydı ${k.no} (${k.aliciAd}): alıcının vergi/T.C. kimlik numarası yok; GİB kabul etmeyebilir.`);
    return e('odemeBildirimi', [
      e('soyadi', soyadi.slice(0, 30)), adi ? e('adi', adi.slice(0, 30)) : '', e('adres', adres.slice(0, 120)),
      gercek ? e('tcKimlikNo', kimlik!) : '', kimlik && !gercek ? e('vkno', kimlik) : '',
      e('turKodu', kod), e('gayrisafiTutar', tutarYaz(k.brut)), e('odemeTur', belge), e('odemeTarih', tarihYaz(k.tarih)),
      k.belgeNo ? e('odemeSeriSiraNo', k.belgeNo) : '', e('kesintiTutari', tutarYaz(k.stopaj)),
    ]);
  });

  // ── Çalıştırılan işçi sayısı (000 asgari, 001 diğer)
  const isciSatiri = (kod: string, grup: Calisan[]) => {
    const t = (g: (c: Calisan) => Kurus) => grup.reduce((a, c) => a + g(c), 0n);
    return e('calisanBilgileri', [
      e('calisanBilgisi', kod), e('toplamCalisan', String(grup.length)),
      e('gelirVergisiMatrahi', tutarYaz(t(c => c.r.s.gvMatrahi))), e('auIstisnaGV', tutarYaz(t(c => c.r.s.hesaplananGv - c.r.s.gv))),
      e('gelirVergisiKesintisi', tutarYaz(t(c => c.r.s.gv))), e('auIstisnaDV', tutarYaz(t(c => c.r.s.hesaplananDamga - c.r.s.damga))),
      e('damgaVergisiKesintisi', tutarYaz(t(c => c.r.s.damga))),
    ]);
  };
  const asgariler = calisanlar.filter(c => c.asgari), digerUcretli = calisanlar.filter(c => !c.asgari);
  const isciler = [asgariler.length ? isciSatiri('000', asgariler) : '', digerUcretli.length ? isciSatiri('001', digerUcretli) : ''].filter(Boolean);

  // ── SGK bildirimi
  const sgk = calisanlar.length ? sgkSatirlari(f, calisanlar, donem, sonGun, uyarilar) : [];
  if (s.sgkDuzeltme) sgk.push(...duzeltmeSatirlari(f, s.sgkDuzeltme, donem, personel, uyarilar));

  const ozel = e('ozel', [
    e('subeNo', '0'),
    e('beyanimVarYok', s.sonrakiAylardaBeyanYok ? '2' : '1'),
    matrahSatirlari.length ? e('matrahBildirimleri', matrahSatirlari) : '',
    e('toplamGayrisafiTutar', tutarYaz(toplamBrut)), e('toplamKesintiTutari', tutarYaz(toplamKesinti)),
    e('terkinSonrasiTutar', tutarYaz(toplamKesinti)),
    damgaToplam > 0n ? e('damgaVergileri', [e('tevkifatDamgaVergisi', tutarYaz(damgaToplam))]) : '',
    odemeSatirlari.length ? e('odemeBildirimleri', odemeSatirlari) : '',
    isciler.length ? e('calisanIsciler', isciler) : '',
    e('matrah', tutarYaz(toplamBrut)), e('tahakkukEden', tutarYaz(toplamKesinti)), e('mahsup', tutarYaz(0n)),
    e('odenecek', tutarYaz(toplamKesinti)), e('odenecekDamgaVergisi', tutarYaz(damgaToplam)),
    sgk.length ? e('sgkBildirgeleri', [e('sgkCalisanBilgileri', sgk)]) : '',
  ]);
  const xml = kok(MUHSGK_SURUM, genel + ozel);
  const { bayt, eksik } = iso88599(xml);
  if (eksik.length) uyarilar.push(`ISO-8859-9'da karşılığı olmayan karakterler "?" oldu: ${eksik.join(' ')}`);
  // Defterle karşılaştırma: 360'a yazılan ücret ve stopajlar
  const kayitliKesinti = stopajlar.reduce((a, k) => a + k.stopaj, 0n);
  if (kayitliKesinti !== toplamKesinti) uyarilar.push(`Beyandaki kesinti (${tlYaz(toplamKesinti)} TL) stopaj kayıtlarından (${tlYaz(kayitliKesinti)} TL) farklı.`);
  return {
    tur: 'MUHSGK', donem, kodVer: MUHSGK_SURUM, dosyaAdi: `MUHSGK_${f.vergiNo}_${yil}${ay}.xml`, xml, bayt,
    ozet: { gayrisafi: toplamBrut, gelirVergisi: toplamKesinti, damgaVergisi: damgaToplam, odenecek: toplamKesinti + damgaToplam,
      sgkMatrah: calisanlar.reduce((a, c) => a + c.r.s.sgkMatrahi, 0n), sigortali: BigInt(calisanlar.length) },
    uyarilar,
  };
}

/**
 * Ek (E) ve iptal (I) SGK satırları: yalnız SGK alanları dolu, vergi alanları sıfır (vergi farkı bordro ve matrah bölümünde
 * düzeltilir). Süresi geçmiş ayın satırları muhtasara girmez; e-Bildirge'den verilir.
 */
function duzeltmeSatirlari(f: Firma, d: SgkDuzeltme, donem: string, personel: Map<string, Personel>, uyarilar: string[]): string[] {
  if (d.donem !== donem) throw new DefterHatasi('DONEM', `SGK düzeltmesi ${d.donem} dönemine ait, beyanname ${donem}`);
  if (d.kanal !== 'muhsgk-duzeltme') throw new DefterHatasi('SURE', `${donem} beyannamesinin son günü (${d.sonGun}) geçti; ek/iptal bildirim SGK e-Bildirge v.2'den verilir.`);
  if (!f.sgkSicil) throw new DefterHatasi('ALAN', 'Firma kartında SGK işyeri sicil numarası (26 hane) yok; prim hizmet bildirimi için zorunlu.');
  const sic = sgkSicilParcala(f.sgkSicil);
  const [yil, ay] = donem.split('-') as [string, string];
  const sifir = tutarYaz(0n);
  return d.satirlar.map(x => {
    const p = personel.get(x.personel);
    if (!p) throw new DefterHatasi('PERSONEL', `Personel yok: ${x.personel}`);
    const { ad, soyad } = adSoyad(p, uyarilar);
    return e('sgkCalisanBilgisi', [
      e('belgeMahiyet', x.mahiyet), e('belgeTuru', x.belgeTuru), e('kanun', x.kanun),
      e('isyeriYeniSubeKod', sic.yeniUnite), e('isyeriEskiSubeKod', sic.eskiUnite), e('isyeriSiraNo', sic.siraNo),
      e('isyeriIlKod', sic.il), e('isyeriAraciSiraNo', sic.araci),
      e('tckno', p.tckn), e('ad', ad.slice(0, 100)), e('soyad', soyad.slice(0, 100)),
      e('gun', String(x.gun)), e('hakEdilenUcret', tutarYaz(x.hakEdilenUcret)), x.primIkramiye ? e('primIkramiye', tutarYaz(x.primIkramiye)) : '',
      x.eksikGunSayisi ? e('eksikGunSayisi', String(x.eksikGunSayisi)) : '', x.eksikGunSayisi ? e('eksikGunNedeni', x.eksikGunNedeni!) : '',
      p.meslekKodu ? e('meslekKod', p.meslekKodu) : '',
      e('rapCalisti', '0'), e('tahakkukNeden', x.tahakkukNedeni), e('hizmetAy', String(Number(ay))), e('hizmetYil', yil),
      e('gvMuafMi', '2'), e('ilgiliDonemGvMatrah', sifir), e('hgv', sifir), e('aUIstisnaGV', sifir), e('gvKesinti', sifir),
      e('aUIstisnaDV', sifir), e('damgaVKesinti', sifir),
    ]);
  });
}

/** Bordrodaki prim gün sayısı (30 üzerinden); eski kayıtlarda yoksa tam ay. */
const gunSayisi = (r: BordroKisi): number => r.gun ?? 30;

function sgkSatirlari(f: Firma, calisanlar: Calisan[], donem: string, sonGun: string, uyarilar: string[]): string[] {
  if (!f.sgkSicil) throw new DefterHatasi('ALAN', 'Firma kartında SGK işyeri sicil numarası (26 hane) yok; prim hizmet bildirimi için zorunlu.');
  const sic = sgkSicilParcala(f.sgkSicil);
  const [yil, ay] = donem.split('-') as [string, string];
  const ilk = `${donem}-01`;
  return calisanlar.map(({ p, r }) => {
    const { ad, soyad } = adSoyad(p, uyarilar);
    const gun = gunSayisi(r);
    const girdi = p.giris >= ilk && p.giris <= sonGun, cikti = !!p.cikis && p.cikis >= ilk && p.cikis <= sonGun;
    if (cikti && !p.cikisNedeni) throw new DefterHatasi('ALAN', `${p.ad} bu ay çıkmış ama işten ayrılış nedeni girilmemiş.`);
    const eksik = !girdi && !cikti && gun < 30 ? 30 - gun : 0;
    let eksikNeden = r.eksikGunNedeni;
    if (eksik && !eksikNeden) { eksikNeden = '13'; uyarilar.push(`${p.ad}: ${eksik} eksik gün için neden girilmemiş, "13 diğer nedenler" yazıldı; belgesine göre düzeltin.`); }
    if (!p.meslekKodu) uyarilar.push(`${p.ad}: meslek kodu yok; SGK hizmet bildiriminde istenir (personel kartı).`);
    if (p.engelli) uyarilar.push(`${p.ad}: engelli; engellilik indirimi ve 14857 teşviki bordroda hesaplanmıyor, mali müşavir kontrol etmeli.`);
    // Hak edilen ücret + prim/ikramiye = prime esas kazanç (tavanla sınırlı)
    const prim = r.prim && r.prim < r.s.sgkMatrahi ? r.prim : 0n;
    const hakEdilen = r.s.sgkMatrahi - prim;
    return e('sgkCalisanBilgisi', [
      e('belgeMahiyet', 'A'), e('belgeTuru', p.belgeTuru ?? '01'), e('kanun', p.kanun ?? '05510'),
      e('isyeriYeniSubeKod', sic.yeniUnite), e('isyeriEskiSubeKod', sic.eskiUnite), e('isyeriSiraNo', sic.siraNo),
      e('isyeriIlKod', sic.il), e('isyeriAraciSiraNo', sic.araci),
      e('tckno', p.tckn), e('ad', ad.slice(0, 100)), e('soyad', soyad.slice(0, 100)),
      e('gun', String(gun)), e('hakEdilenUcret', tutarYaz(hakEdilen)), prim ? e('primIkramiye', tutarYaz(prim)) : '',
      girdi ? e('iseGirisGun', p.giris.slice(8, 10)) : '', girdi ? e('iseGirisAy', p.giris.slice(5, 7)) : '',
      cikti ? e('istenCikisGun', p.cikis!.slice(8, 10)) : '', cikti ? e('istenCikisAy', p.cikis!.slice(5, 7)) : '',
      cikti ? e('istenCikisNedeni', p.cikisNedeni!) : '',
      eksik ? e('eksikGunSayisi', String(eksik)) : '', eksik ? e('eksikGunNedeni', eksikNeden!) : '',
      p.meslekKodu ? e('meslekKod', p.meslekKodu) : '',
      e('rapCalisti', '0'), e('tahakkukNeden', 'A'), e('hizmetAy', String(Number(ay))), e('hizmetYil', yil),
      e('gvMuafMi', '2'), e('ilgiliDonemGvMatrah', tutarYaz(r.s.gvMatrahi)),
      e('hgv', tutarYaz(r.s.hesaplananGv)), e('aUIstisnaGV', tutarYaz(r.s.hesaplananGv - r.s.gv)), e('gvKesinti', tutarYaz(r.s.gv)),
      e('aUIstisnaDV', tutarYaz(r.s.hesaplananDamga - r.s.damga)), e('damgaVKesinti', tutarYaz(r.s.damga)),
    ]);
  });
}
