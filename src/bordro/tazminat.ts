import { DefterHatasi, type Defter, type Fis, type FisSatiri, type Kullanici } from '../cekirdek/defter.ts';
import { BORDRO, FAZLA_MESAI, IHBAR_SURELERI, KIDEM_TAVANI } from '../cekirdek/kurallar.ts';
import { oranla, tlYaz, type Kurus } from '../cekirdek/para.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { gelirVergisi } from '../vergi/hesaplayici.ts';
import { CIKIS_NEDENLERI, type Personel } from './bordro.ts';

/**
 * Kıdem ve ihbar tazminatı, fazla çalışma ücreti (hizmet: bordro.tazminat).
 * Kıdem (1475 s.K. md. 14, 4857 geçici md. 6 ile yürürlükte): en az bir yıl çalışmış işçinin sözleşmesi kıdeme hak kazandıran
 * bir nedenle sona erince her tam yıl için 30 günlük giydirilmiş brüt ücret; yıldan artan ay ve günler orantılı. Ücret,
 * sözleşmenin bittiği gündeki kıdem tavanını (KIDEM_TAVANI) aşamaz. Kesinti yalnız damga vergisi; gelir vergisinden istisna
 * (GVK 25/7), SGK primi yok.
 * İhbar (4857 md. 17): belirsiz süreli sözleşmeyi bildirim süresi vermeden fesheden işveren o sürenin ücretini öder. Tavan yok;
 * gelir vergisi (kümülatif matrahla, asgari ücret istisnası uygulanmaz) ve damga vergisi kesilir, SGK primi yok.
 * Kayıt: gider (varsayılan 770; daha önce karşılık ayrıldıysa 372/472) / 335 net, 360 vergiler.
 */

/** Kıdem tazminatına hak kazandıran çıkış nedenleri (SGK kodu). Diğerlerinde hak yok ya da mali müşavirce değerlendirilir. */
export const KIDEM_HAKKI: ReadonlySet<string> = new Set(['4', '5', '8', '9', '10', '11', '12', '13', '14', '15', '17', '18', '23', '24', '25', '27', '28']);
/** İşverenin bildirim süresi vermeden feshinde ihbar tazminatı doğan nedenler. */
export const IHBAR_HAKKI: ReadonlySet<string> = new Set(['4', '15', '17', '18']);
/** Kesin hak yok: istifa, deneme süreli fesih, işverenin haklı nedenle (ahlak, disiplin) feshi. */
const KIDEM_YOK: ReadonlySet<string> = new Set(['1', '2', '3', '26', '29']);

export interface HizmetSuresi { yil: number; ay: number; gun: number; toplamAy: number }

/** Giriş ve çıkış günü dahil hizmet süresi: yıl, ay, gün. */
export function hizmetSuresi(giris: string, cikis: string): HizmetSuresi {
  if (cikis < giris) throw new DefterHatasi('TARIH', 'Çıkış girişten önce olamaz');
  const son = new Date(Date.parse(`${cikis}T00:00:00Z`) + 86_400_000); // dahil: ertesi gün
  const g = new Date(`${giris}T00:00:00Z`);
  let yil = son.getUTCFullYear() - g.getUTCFullYear(), ay = son.getUTCMonth() - g.getUTCMonth(), gun = son.getUTCDate() - g.getUTCDate();
  if (gun < 0) { ay--; gun += new Date(Date.UTC(son.getUTCFullYear(), son.getUTCMonth(), 0)).getUTCDate(); }
  if (ay < 0) { yil--; ay += 12; }
  return { yil, ay, gun, toplamAy: yil * 12 + ay };
}

const binde = (t: Kurus, b: string) => { const [x, y = ''] = b.split('.'); return oranla(t, BigInt(x!) * 100n + BigInt(y.padEnd(2, '0').slice(0, 2)), 100_000n); };

export interface TazminatGirdisi {
  /** Aylık giydirilmiş brüt ücret: çıplak brüt + süreklilik arz eden yemek, yol, ikramiye gibi para ve parayla ölçülebilir menfaatler. */
  giydirilmisBrut: Kurus;
  /** İhbar için çıplak brüt ücret (verilmezse giydirilmiş kullanılır; Yargıtay ihbarda da giydirilmiş ücreti esas alır). */
  ihbarBrut?: Kurus;
  /** İşveren bildirim süresine uydu mu (uyduysa ihbar tazminatı yok). */
  bildirimVerildi?: boolean;
  /** Bu yıl çıkıştan önceki gelir vergisi matrahı (kümülatif), ihbar tazminatının dilimi için. */
  kumulatifMatrah?: Kurus;
  /** Kıdem hakkı listede belirsiz bir nedense mali müşavir onayıyla zorla. */
  kidemHakkiOnayli?: boolean;
}

export interface TazminatSonucu {
  sure: HizmetSuresi; neden: string;
  kidem: { hak: boolean; gerekce: string; esasUcret: Kurus; tavan: Kurus; tavanUygulandi: boolean; brut: Kurus; damga: Kurus; net: Kurus };
  ihbar: { hak: boolean; gerekce: string; hafta: number; gun: number; brut: Kurus; gelirVergisi: Kurus; damga: Kurus; net: Kurus };
  toplamNet: Kurus; uyarilar: string[];
}

export function tazminatHesapla(p: Pick<Personel, 'ad' | 'giris' | 'cikis' | 'cikisNedeni'>, g: TazminatGirdisi): TazminatSonucu {
  if (!p.cikis || !p.cikisNedeni) throw new DefterHatasi('CIKIS', `${p.ad}: önce işten çıkış tarihi ve nedeni girilmeli`);
  if (g.giydirilmisBrut <= 0n) throw new DefterHatasi('TUTAR', 'Ücret pozitif olmalı');
  const uyarilar: string[] = [];
  const sure = hizmetSuresi(p.giris, p.cikis);
  const neden = CIKIS_NEDENLERI[p.cikisNedeni] ?? p.cikisNedeni;
  const damgaBinde = BORDRO.gecerli(p.cikis).deger.damgaBinde;

  // Kıdem
  const tavan = KIDEM_TAVANI.gecerli(p.cikis).deger.tavan;
  const esasUcret = g.giydirilmisBrut > tavan ? tavan : g.giydirilmisBrut;
  let kidemHak = KIDEM_HAKKI.has(p.cikisNedeni) || g.kidemHakkiOnayli === true, kidemGerekce: string;
  if (sure.yil < 1) { kidemHak = false; kidemGerekce = 'Hizmet süresi bir yıldan az'; }
  else if (KIDEM_YOK.has(p.cikisNedeni) && !g.kidemHakkiOnayli) { kidemHak = false; kidemGerekce = `${neden}: kıdem tazminatı doğmaz`; }
  else if (!kidemHak) { kidemGerekce = `${neden}: kıdem hakkı olaya göre değişir, mali müşavir onayıyla hesaplanır`; uyarilar.push(kidemGerekce); }
  else kidemGerekce = `${neden}: kıdem tazminatına hak kazandırır (1475 md. 14)`;
  // Her tam yıl için esas ücret; artan ay 1/12, artan gün 1/365 oranında (her parça ayrı yuvarlanır)
  const kidemBrut = kidemHak ? esasUcret * BigInt(sure.yil) + oranla(esasUcret, BigInt(sure.ay), 12n) + oranla(esasUcret, BigInt(sure.gun), 365n) : 0n;
  const kidemDamga = binde(kidemBrut, damgaBinde);
  if (kidemHak && g.giydirilmisBrut > tavan) uyarilar.push(`Giydirilmiş ücret kıdem tavanını (${tlYaz(tavan)} TL) aşıyor; tavan esas alındı`);

  // İhbar
  const ihbarGecerli = IHBAR_HAKKI.has(p.cikisNedeni) && !g.bildirimVerildi;
  const dilim = IHBAR_SURELERI.gecerli(p.cikis).deger.find(d => d.ayKadar === null || sure.toplamAy < d.ayKadar)!;
  const ihbarGun = ihbarGecerli ? dilim.hafta * 7 : 0;
  const ihbarEsas = g.ihbarBrut ?? g.giydirilmisBrut;
  const ihbarBrut = oranla(ihbarEsas, BigInt(ihbarGun), 30n);
  const kum = g.kumulatifMatrah ?? 0n, yil = Number(p.cikis.slice(0, 4));
  const ihbarGv = ihbarBrut ? gelirVergisi(kum + ihbarBrut, yil, true).vergi - gelirVergisi(kum, yil, true).vergi : 0n;
  const ihbarDamga = binde(ihbarBrut, damgaBinde);
  const ihbarGerekce = !IHBAR_HAKKI.has(p.cikisNedeni) ? `${neden}: işverenin ihbar tazminatı ödemesi gerekmez` : g.bildirimVerildi ? 'Bildirim süresi verildi; ihbar tazminatı yok' : `${dilim.hafta} haftalık bildirim süresi verilmeden fesih (4857 md. 17)`;
  if (p.cikisNedeni === '3') uyarilar.push('İstifada işçi bildirim süresine uymadıysa işverene ihbar tazminatı borçlanır; bu hesap işveren alacağını göstermez');

  const kidemNet = kidemBrut - kidemDamga, ihbarNet = ihbarBrut - ihbarGv - ihbarDamga;
  return {
    sure, neden,
    kidem: { hak: kidemHak, gerekce: kidemGerekce, esasUcret, tavan, tavanUygulandi: g.giydirilmisBrut > tavan, brut: kidemBrut, damga: kidemDamga, net: kidemNet },
    ihbar: { hak: ihbarGecerli, gerekce: ihbarGerekce, hafta: ihbarGecerli ? dilim.hafta : 0, gun: ihbarGun, brut: ihbarBrut, gelirVergisi: ihbarGv, damga: ihbarDamga, net: ihbarNet },
    toplamNet: kidemNet + ihbarNet, uyarilar,
  };
}

/**
 * Tazminatı deftere yazar: gider (ya da karşılık) borç; 335 net, 360 gelir ve damga vergisi alacak.
 * `karsilikHesabi` verilirse (372 ya da 472) kıdem önce oradan düşülür, aşan kısım gider olur.
 */
export function tazminatKaydet(depo: TamDepo, defter: Defter, p: Personel, g: TazminatGirdisi & { tarih: string; giderHesabi?: string; karsilikHesabi?: '372' | '472' }, kim: Kullanici): { sonuc: TazminatSonucu; fis: Fis } {
  if (kim.rol !== 'sahip' && kim.rol !== 'mali-musavir') throw new DefterHatasi('YETKI', 'Tazminatı işletme sahibi ya da mali müşavir kaydeder');
  const r = tazminatHesapla(p, g);
  const toplamBrut = r.kidem.brut + r.ihbar.brut;
  if (!toplamBrut) throw new DefterHatasi('TUTAR', `${p.ad}: ödenecek tazminat yok`);
  const gider = g.giderHesabi ?? '770';
  const satirlar: FisSatiri[] = [];
  let kidemGider = r.kidem.brut;
  if (g.karsilikHesabi && r.kidem.brut) {
    const k = depo.fisler().flatMap(f => f.satirlar).filter(s => s.hesap === g.karsilikHesabi || s.hesap.startsWith(`${g.karsilikHesabi}.`)).reduce((a, s) => a + s.alacak - s.borc, 0n);
    const kullan = k > 0n ? (k < r.kidem.brut ? k : r.kidem.brut) : 0n;
    if (kullan) satirlar.push({ hesap: g.karsilikHesabi, borc: kullan, alacak: 0n, aciklama: `${p.ad} kıdem tazminatı (karşılıktan)` });
    kidemGider -= kullan;
  }
  if (kidemGider) satirlar.push({ hesap: gider, borc: kidemGider, alacak: 0n, aciklama: `${p.ad} kıdem tazminatı` });
  if (r.ihbar.brut) satirlar.push({ hesap: gider, borc: r.ihbar.brut, alacak: 0n, aciklama: `${p.ad} ihbar tazminatı` });
  satirlar.push({ hesap: '335', borc: 0n, alacak: r.toplamNet, aciklama: `${p.ad} net tazminat` });
  if (r.ihbar.gelirVergisi) satirlar.push({ hesap: '360', borc: 0n, alacak: r.ihbar.gelirVergisi, aciklama: `${p.ad} ihbar tazminatı gelir vergisi` });
  const damga = r.kidem.damga + r.ihbar.damga;
  if (damga) satirlar.push({ hesap: '360', borc: 0n, alacak: damga, aciklama: `${p.ad} tazminat damga vergisi` });
  const fis = defter.kaydet({ tarih: g.tarih, aciklama: `${p.ad} kıdem ve ihbar tazminatı`, kaynakBelge: `TAZMINAT-${p.kod}`, satirlar }, kim);
  return { sonuc: r, fis };
}

/**
 * Kıdem tazminatı karşılığı (dönem sonu, isteğe bağlı): bugün çıksa ödenecek kıdem tutarı. Karşılık gideri vergi matrahından
 * düşülmez (KKEG; ödendiği yıl gider olur, GVK 40 / KVK 11), bu yüzden Denk karşılığı KKEG listesine yazılacak biçimde açıklar.
 */
export function kidemKarsiligi(personel: readonly Personel[], tarih: string, ucretler: Record<string, Kurus> = {}): { satirlar: { kod: string; ad: string; sure: HizmetSuresi; tutar: Kurus }[]; toplam: Kurus } {
  const tavan = KIDEM_TAVANI.gecerli(tarih).deger.tavan;
  const satirlar = personel.filter(p => !p.cikis || p.cikis > tarih).map(p => {
    const sure = hizmetSuresi(p.giris, tarih);
    const u = ucretler[p.kod] ?? p.brut;
    const e = u > tavan ? tavan : u;
    const tutar = sure.yil < 1 ? 0n : e * BigInt(sure.yil) + oranla(e, BigInt(sure.ay), 12n) + oranla(e, BigInt(sure.gun), 365n);
    return { kod: p.kod, ad: p.ad, sure, tutar };
  });
  return { satirlar, toplam: satirlar.reduce((a, s) => a + s.tutar, 0n) };
}

export interface FazlaMesaiGirdisi {
  /** %50 zamlı fazla çalışma saati (haftalık 45 saati aşan). */
  fazlaCalismaSaat?: number;
  /** %25 zamlı fazla sürelerle çalışma saati (sözleşmede haftalık süre 45'ten azsa, 45'e kadar olan). */
  fazlaSureSaat?: number;
  /** Genel tatilde (ulusal bayram, dini bayram, 1 Ocak, 1 Mayıs, 15 Temmuz) çalışılan gün: her gün için bir günlük ilave ücret. */
  genelTatilGunu?: number;
  /** Bu yıl daha önce yapılmış fazla çalışma saati (270 saat sınırı için). */
  yilIcindeOnceki?: number;
}

/** Fazla çalışma ve genel tatil ücreti (bordroya ek ödeme olarak girer: SGK, gelir ve damga vergisine tabidir). */
export function fazlaMesaiTutari(aylikBrut: Kurus, tarih: string, g: FazlaMesaiGirdisi): { saatUcreti: Kurus; fazlaCalisma: Kurus; fazlaSure: Kurus; genelTatil: Kurus; toplam: Kurus; uyarilar: string[] } {
  const k = FAZLA_MESAI.gecerli(tarih).deger;
  const fc = g.fazlaCalismaSaat ?? 0, fs = g.fazlaSureSaat ?? 0, gt = g.genelTatilGunu ?? 0;
  for (const [ad, v] of [['fazla çalışma', fc], ['fazla süre', fs], ['genel tatil', gt]] as const)
    if (!Number.isFinite(v) || v < 0 || Math.round(v * 2) !== v * 2) throw new DefterHatasi('SAAT', `${ad}: eksi olmayan, yarım saatlik değer girilmeli`);
  const uyarilar: string[] = [];
  // Saat ücreti kuruşa yuvarlanmadan çarpılır: aylık × saat × (100 + zam) / (225 × 100); yarım saat için 2 ile genişletilir
  const fazlaCalisma = oranla(aylikBrut, BigInt(Math.round(fc * 2)) * BigInt(100 + k.fazlaCalismaZammi), BigInt(k.aylikSaat) * 200n);
  const fazlaSure = oranla(aylikBrut, BigInt(Math.round(fs * 2)) * BigInt(100 + k.fazlaSureZammi), BigInt(k.aylikSaat) * 200n);
  const genelTatil = oranla(aylikBrut, BigInt(Math.round(gt * 2)), 60n);
  const toplamSaat = (g.yilIcindeOnceki ?? 0) + fc + fs;
  if (toplamSaat > k.yillikAzami) uyarilar.push(`Yıllık fazla çalışma ${toplamSaat} saat; yasal sınır ${k.yillikAzami} saat (4857 md. 41/8, idari para cezası md. 102)`);
  if (fc + fs) uyarilar.push('Fazla çalışma için işçinin yazılı onayı alınmış olmalı (Fazla Çalışma Yönetmeliği md. 9)');
  return { saatUcreti: oranla(aylikBrut, 1n, BigInt(k.aylikSaat)), fazlaCalisma, fazlaSure, genelTatil, toplam: fazlaCalisma + fazlaSure + genelTatil, uyarilar };
}
