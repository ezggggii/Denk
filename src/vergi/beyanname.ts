import { DefterHatasi, type Defter, type Fis, type Kullanici } from '../cekirdek/defter.ts';
import { oranla, tlYaz, type Kurus } from '../cekirdek/para.ts';
import { ASGARI_KURUMLAR_VERGISI, GECICI_VERGI } from '../cekirdek/kurallar.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { firmaOku } from '../kartlar/firma.ts';
import { gelirTablosu } from '../rapor/maliTablolar.ts';
import { gelirVergisi, kurumlarVergisi } from './hesaplayici.ts';
import { kdvBeyani, kdvListesi } from './kdv.ts';
import { muhtasarListesi } from './muhtasar.ts';

/**
 * Beyanname hazırlığı (hizmet: vergi.beyanname). Program beyannameyi GİB'e kendisi vermez: e-Beyanname ya da Hazır Beyan
 * sistemine girilecek rakamları, defterle kuruşu kuruşuna aynı ve kaynaklı biçimde hazırlar; mali müşavir kontrol edip verir.
 *
 * KDV-1: kdvBeyani + satış ve indirilecek KDV listeleri. Muhtasar: stopaj kayıtları. Geçici vergi: yılbaşından çeyrek sonuna
 * kümülatif kâr + kanunen kabul edilmeyen giderler (689), oran GECICI_VERGI tablosundan; önceki çeyreklerde hesaplanan geçici
 * vergi ve dönemde kesilen peşin vergiler (193) mahsup edilir. Yıllık: kâr + KKEG − istisna − geçmiş yıl zararı; kurumda asgari
 * kurumlar vergisi (KVK 32/C) ile karşılaştırılır. İstisna ve zarar tutarları defterden çıkmaz, mali müşavir girer.
 */
export interface GeciciVergiTaslagi {
  donem: string; donemKari: Kurus; kkeg: Kurus; matrah: Kurus; oran: number; hesaplanan: Kurus;
  oncekiGeciciVergi: Kurus; pesinOdenenVergi: Kurus; odenecek: Kurus; notlar: string[];
}

const CEYREK_SONU = ['03-31', '06-30', '09-30'] as const;
const KART = 'gecici-vergi';
interface GeciciKaydi { donem: string; hesaplanan: Kurus; odenen: Kurus; kaydeden: string }

function kurumMu(depo: TamDepo) {
  const f = firmaOku(depo);
  if (!f) throw new DefterHatasi('FIRMA', 'Firma kartı yok');
  return !['sahis', 'serbest-meslek', 'adi-ortaklik'].includes(f.hukukiYapi);
}
/**
 * 193 Peşin Ödenen Vergiler iki alt hesapla ayrılır; ayrım açıklamadaki kelimeye değil hesaba dayanır:
 *  - 193.01 ödenen geçici vergi: mahsup, kaydedilen geçici vergi beyanlarından yapılır (çift sayılmaz).
 *  - 193.02 kesinti yoluyla ödenen vergi (müşterinin kestiği stopaj): beyanda mahsup edilir.
 * Alt hesabı belirtilmemiş 193 tutarı mahsup edilmez, uyarı verilir: geçici vergi ödemesi stopaj sanılıp iki kez düşülürse
 * vergi eksik beyan edilir; bu yüzden belirsiz tutarda kullanıcı aleyhine (fazla ödeme, iadesi mümkün) taraf seçilir.
 */
export const PESIN_GECICI_VERGI = '193.01', PESIN_KESINTI = '193.02';
function pesinVergi(depo: TamDepo, bas: string, bit: string): { kesinti: Kurus; belirsiz: Kurus } {
  let kesinti = 0n, belirsiz = 0n;
  for (const f of depo.fisler()) {
    if (f.tarih < bas || f.tarih > bit) continue;
    for (const s of f.satirlar) {
      if (s.hesap.startsWith(PESIN_KESINTI)) kesinti += s.borc - s.alacak;
      else if (s.hesap === '193') belirsiz += s.borc - s.alacak;
    }
  }
  return { kesinti, belirsiz };
}
const belirsizNot = (b: Kurus) => `Alt hesabı belirtilmemiş ${tlYaz(b)} TL peşin vergi (193) mahsup edilmedi. Geçici vergi ödemesiyse ${PESIN_GECICI_VERGI}, müşterinin kestiği stopajsa ${PESIN_KESINTI} hesabına aktarın.`;

/** Geçici vergi ödemesini 193.01'e kaydeder (karşı hesap banka ya da kasa). */
export function geciciVergiOdemesi(defter: Defter, g: { donem: string; tarih: string; tutar: Kurus; karsiHesap: string }, kim: Kullanici): Fis {
  if (g.tutar <= 0n) throw new DefterHatasi('TUTAR', 'Ödeme tutarı pozitif olmalı');
  return defter.kaydet({ tarih: g.tarih, aciklama: `Geçici vergi ödemesi ${g.donem}`, kaynakBelge: `GECICI-VERGI-${g.donem}`,
    satirlar: [{ hesap: PESIN_GECICI_VERGI, borc: g.tutar, alacak: 0n }, { hesap: g.karsiHesap, borc: 0n, alacak: g.tutar }] }, kim);
}
const kkeg = (depo: TamDepo, bas: string, bit: string) => depo.fisler().filter(f => f.tarih >= bas && f.tarih <= bit).flatMap(f => f.satirlar).filter(s => s.hesap.startsWith('689')).reduce((a, s) => a + s.borc - s.alacak, 0n);

/** Geçici vergi taslağı; ceyrek 1-3 (4. dönem kaldırıldı). */
export function geciciVergiTaslagi(depo: TamDepo, yil: number, ceyrek: 1 | 2 | 3): GeciciVergiTaslagi {
  const bas = `${yil}-01-01`, bit = `${yil}-${CEYREK_SONU[ceyrek - 1]}`;
  const kurum = kurumMu(depo);
  const fisler = depo.fisler();
  const donemKari = gelirTablosu(fisler, bas, bit).donemKari;
  const k = kkeg(depo, bas, bit);
  const matrah = donemKari + k > 0n ? donemKari + k : 0n;
  const t = GECICI_VERGI.gecerli(bit).deger;
  const oran = kurum ? t.kurum : t.gercekKisi;
  const hesaplanan = oranla(matrah, BigInt(oran), 100n);
  const onceki = depo.kartlar<GeciciKaydi>(KART).filter(x => x.donem.startsWith(`${yil}-Ç`) && Number(x.donem.slice(-1)) < ceyrek).reduce((a, x) => a + x.hesaplanan, 0n);
  const { kesinti: pesin, belirsiz } = pesinVergi(depo, bas, bit);
  const net = hesaplanan - onceki - (pesin > 0n ? pesin : 0n);
  const notlar = ['Kümülatif matrah; önceki çeyreklerin geçici vergisi mahsup edildi.'];
  if (belirsiz) notlar.push(belirsizNot(belirsiz));
  if (donemKari < 0n) notlar.push('Dönem zararı: geçici vergi çıkmaz; zarar yıllık beyanda dikkate alınır.');
  if (!kurum) notlar.push('Gerçek kişide matraha diğer kazanç unsurları eklenmez; yalnız ticari/mesleki kazanç.');
  return { donem: `${yil}-Ç${ceyrek}`, donemKari, kkeg: k, matrah, oran, hesaplanan, oncekiGeciciVergi: onceki, pesinOdenenVergi: pesin > 0n ? pesin : 0n, odenecek: net > 0n ? net : 0n, notlar };
}

/** Verilen geçici vergi beyanını kaydeder (sonraki çeyrek mahsubu için). Mali müşavir. */
export function geciciVergiKaydet(depo: TamDepo, t: GeciciVergiTaslagi, kim: Kullanici) {
  if (kim.rol !== 'mali-musavir') throw new DefterHatasi('YETKI', 'Geçici vergi beyanını mali müşavir kaydeder');
  if (depo.kart(KART, t.donem)) throw new DefterHatasi('TEKRAR', `${t.donem} geçici vergisi zaten kaydedildi`);
  depo.kartYaz<GeciciKaydi>(KART, t.donem, { donem: t.donem, hesaplanan: t.hesaplanan, odenen: t.odenecek, kaydeden: `${kim.ad} (${kim.rol})` });
}

export interface YillikTaslak {
  yil: number; tur: 'kurumlar' | 'gelir'; ticariKar: Kurus; kkeg: Kurus; istisnalar: Kurus; gecmisZarar: Kurus; matrah: Kurus;
  hesaplanan: Kurus; asgari?: Kurus; tahakkukEden: Kurus; geciciVergiMahsubu: Kurus; pesinVergiMahsubu: Kurus; odenecek: Kurus; iade: Kurus; notlar: string[];
}

export function yillikBeyanTaslagi(depo: TamDepo, yil: number, g: { istisnalar?: Kurus; gecmisZarar?: Kurus } = {}): YillikTaslak {
  const kurum = kurumMu(depo);
  const bas = `${yil}-01-01`, bit = `${yil}-12-31`;
  const fisler = depo.fisler();
  const ticariKar = gelirTablosu(fisler, bas, bit).donemKari;
  const k = kkeg(depo, bas, bit);
  const istisnalar = g.istisnalar ?? 0n, gecmisZarar = g.gecmisZarar ?? 0n;
  const ham = ticariKar + k;
  const m = ham - istisnalar - gecmisZarar;
  const matrah = m > 0n ? m : 0n;
  const notlar: string[] = [];
  let hesaplanan: Kurus, asgari: Kurus | undefined;
  if (kurum) {
    hesaplanan = kurumlarVergisi(matrah, yil);
    try {
      asgari = oranla(ham > 0n ? ham : 0n, BigInt(ASGARI_KURUMLAR_VERGISI.gecerli(bit).deger.oran), 100n);
      if (asgari > hesaplanan) notlar.push('Asgari kurumlar vergisi hesaplanandan yüksek; asgari tutar tahakkuk eder (KVK 32/C). Asgari vergiden düşülebilecek istisnalar mali müşavirce kontrol edilmeli.');
    } catch { /* tablo yok */ }
  } else {
    hesaplanan = gelirVergisi(matrah, yil).vergi;
    notlar.push('Yalnız bu işletmenin kazancı; ücret, kira, menkul sermaye gibi diğer gelirler beyannameye ayrıca eklenir.');
  }
  const tahakkukEden = asgari !== undefined && asgari > hesaplanan ? asgari : hesaplanan;
  const gecici = depo.kartlar<GeciciKaydi>(KART).filter(x => x.donem.startsWith(`${yil}-Ç`)).reduce((a, x) => a + x.hesaplanan, 0n);
  const { kesinti: pesin, belirsiz } = pesinVergi(depo, bas, bit);
  const p = pesin > 0n ? pesin : 0n;
  if (belirsiz) notlar.push(belirsizNot(belirsiz));
  const net = tahakkukEden - gecici - p;
  if (net < 0n) notlar.push('Mahsup edilemeyen geçici vergi ve peşin vergi, süresinde istenirse iade veya mahsup edilir.');
  return { yil, tur: kurum ? 'kurumlar' : 'gelir', ticariKar, kkeg: k, istisnalar, gecmisZarar, matrah, hesaplanan, ...(asgari !== undefined ? { asgari } : {}), tahakkukEden, geciciVergiMahsubu: gecici, pesinVergiMahsubu: p, odenecek: net > 0n ? net : 0n, iade: net < 0n ? -net : 0n, notlar };
}

/** Ayın beyanname paketi: KDV-1 ve muhtasar taslağı ile ekleri. */
export function aylikBeyanPaketi(depo: TamDepo, donem: string) {
  return { kdv: kdvBeyani(depo, donem), satislar: kdvListesi(depo, donem, 'satis'), alislar: kdvListesi(depo, donem, 'alis'), muhtasar: muhtasarListesi(depo, donem) };
}
