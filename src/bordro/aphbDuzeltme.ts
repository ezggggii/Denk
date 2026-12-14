import { DefterHatasi } from '../cekirdek/defter.ts';
import { oranla, type Kurus } from '../cekirdek/para.ts';
import { BORDRO, SGK_APHB_CEZA } from '../cekirdek/kurallar.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { firmaOku } from '../kartlar/firma.ts';
import { vergiTakvimi } from '../vergi/takvim.ts';
import { bordroOku, personeller, type Personel } from './bordro.ts';

/**
 * Ek ve iptal aylık prim ve hizmet bildirimi (hizmet: bordro.sgk-duzeltme; 5510 md. 86 ve 102/1-m; SGK genel yazısı 14.03.2019
 * E.4171008; GİB MUHSGK_22_Kodlar mahiyeti ve tahakkukNedeni listeleri).
 *
 * Kesinleşmiş bir ayın bordrosunda SGK'ya bildirilen gün ya da kazanç sonradan değişirse (unutulan prim, yanlış gün, rapor,
 * belge türü ya da kanun değişikliği), asıl bildirim (A) silinmez; fark ek (E) ya da iptal (I) satırıyla bildirilir:
 *  - Gün ya da kazanç artıyorsa: yalnız artan gün ve kazançla EK satırı.
 *  - Azalıyorsa: azalan gün ve kazançla İPTAL satırı.
 *  - Biri artıp öbürü azalıyorsa, ya da belge türü veya kanun değişiyorsa: eski bildirimin tamamı İPTAL, yenisinin tamamı EK
 *    (belge/kanun değişikliğinde tahakkuk nedeni D).
 * Tahakkuk nedeni: o ayın muhtasar ve prim hizmet beyannamesinin son günü geçmediyse A (yasal süresinde) ve satırlar o ayın
 * düzeltme beyannamesine eklenir (muhsgkHazirla sgkDuzeltme seçeneği); geçtiyse B (yasal süresi dışında) ve belge SGK e-Bildirge
 * v.2 ekranından verilir. Süre dışındaki EK bildirimde 5510 md. 102/1-m-2 idari para cezası: ekte kayıtlı sigortalı başına
 * aylık asgari ücretin sekizde biri, işyeri başına iki asgari ücreti geçmez; tebliğden 15 gün içinde peşin ödenirse dörtte üçü.
 * Prim farkı ve gecikme cezası/zammı SGK'ca tahakkuk ettirilir; program prim farkını tahmin eder, gecikme tutarını hesaplamaz.
 */
export interface SgkDuzeltmeIstegi {
  personel: string;
  /** Doğru prim günü (verilmezse aynı kalır). */
  gun?: number;
  /** Doğru hak edilen ücret (prim ve ikramiye hariç prime esas kazanç). */
  hakEdilenUcret?: Kurus;
  primIkramiye?: Kurus;
  eksikGunNedeni?: string;
  belgeTuru?: string;
  kanun?: string;
}

export interface SgkDuzeltmeSatiri {
  mahiyet: 'E' | 'I'; personel: string; ad: string; tckn: string; belgeTuru: string; kanun: string;
  gun: number; hakEdilenUcret: Kurus; primIkramiye: Kurus; eksikGunSayisi?: number; eksikGunNedeni?: string; tahakkukNedeni: string;
}

export interface SgkDuzeltme {
  donem: string;
  /** muhsgk-duzeltme: o ayın düzeltme beyannamesine eklenir; e-bildirge: SGK e-Bildirge v.2 (yasal süresi dışında, B). */
  kanal: 'muhsgk-duzeltme' | 'e-bildirge';
  sonGun: string;
  satirlar: SgkDuzeltmeSatiri[];
  /** Prime esas kazanç farkı ve tahmini prim farkı (artı: ödenecek, eksi: alacak). */
  matrahFarki: Kurus; primFarki: { isci: Kurus; isveren: Kurus };
  /** Süre dışı ek bildirimde tahmini idari para cezası. */
  ceza?: { tutar: Kurus; pesin: Kurus; sigortali: number };
  uyarilar: string[];
}

const KAPANMIS_TESVIK = ['06111', '14857'];
const yuzde = (t: Kurus, o: number) => oranla(t, BigInt(Math.round(o * 100)), 10_000n);

export function sgkDuzeltmeHazirla(depo: TamDepo, donem: string, istekler: SgkDuzeltmeIstegi[], bugun: string): SgkDuzeltme {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(donem)) throw new DefterHatasi('DONEM', `Dönem YYYY-AA olmalı: ${donem}`);
  if (!istekler.length) throw new DefterHatasi('ALAN', 'Düzeltilecek personel seçilmedi');
  const b = bordroOku(depo, donem);
  if (!b) throw new DefterHatasi('BORDRO', `${donem} bordrosu kesinleşmemiş; asıl bildirim yok, bordroyu düzeltip kesinleştirin`);
  const f = firmaOku(depo);
  if (!f) throw new DefterHatasi('FIRMA', 'Firma kartı yok');
  const [yil] = donem.split('-').map(Number);
  const takvim = vergiTakvimi(f, yil!, true).find(t => t.ad === 'Muhtasar ve prim hizmet beyannamesi' && t.donem === donem);
  if (!takvim) throw new DefterHatasi('KURAL', `${donem} muhtasar ve prim hizmet beyannamesi son günü bulunamadı`);
  const sureIcinde = bugun <= takvim.sonGun;
  const neden = sureIcinde ? 'A' : 'B';
  const sonGunAy = `${donem}-${String(new Date(Date.UTC(yil!, Number(donem.slice(5)), 0)).getUTCDate()).padStart(2, '0')}`;
  const k = BORDRO.gecerli(sonGunAy).deger;
  const uyarilar: string[] = [];
  const satirlar: SgkDuzeltmeSatiri[] = [];
  const kart = new Map(personeller(depo).map(p => [p.kod, p]));
  const goruldu = new Set<string>();

  for (const d of istekler) {
    if (goruldu.has(d.personel)) throw new DefterHatasi('MUKERRER', `${d.personel} iki kez seçildi`);
    goruldu.add(d.personel);
    const p: Personel | undefined = kart.get(d.personel);
    if (!p) throw new DefterHatasi('PERSONEL', `Personel yok: ${d.personel}`);
    const r = b.satirlar.find(x => x.personel === d.personel);
    // Asıl bildirimdeki değerler (bordroda yoksa sıfır: hiç bildirilmemiş kişi için ek belge)
    const gun0 = r ? r.gun ?? 30 : 0;
    const prim0 = r?.prim && r.prim < r.s.sgkMatrahi ? r.prim : 0n;
    const hak0 = r ? r.s.sgkMatrahi - prim0 : 0n;
    const belge0 = p.belgeTuru ?? '01';
    const kanun0 = r?.s.tesvikKanun ?? (p.kanun && !KAPANMIS_TESVIK.includes(p.kanun) ? p.kanun : '05510');
    const gun1 = d.gun ?? gun0, hak1 = d.hakEdilenUcret ?? hak0, prim1 = d.primIkramiye ?? prim0;
    const belge1 = d.belgeTuru ?? belge0, kanun1 = d.kanun ?? kanun0;
    if (!Number.isInteger(gun1) || gun1 < 0 || gun1 > 30) throw new DefterHatasi('GUN', `${p.ad}: gün 0-30 arası olmalı`);
    if (hak1 < 0n || prim1 < 0n) throw new DefterHatasi('TUTAR', `${p.ad}: kazanç eksi olamaz`);
    const tavan = oranla(k.asgariBrut * BigInt(k.tavanKat), BigInt(gun1), 30n);
    if (hak1 + prim1 > tavan) uyarilar.push(`${p.ad}: yeni prime esas kazanç tavanı (${gun1} gün için) aşıyor; SGK tavanın üstünü kabul etmez.`);
    const taban = oranla(k.asgariBrut, BigInt(gun1), 30n);
    if (gun1 > 0 && hak1 + prim1 < taban) uyarilar.push(`${p.ad}: yeni kazanç ${gun1} günlük asgari ücretin altında.`);
    if (!r) uyarilar.push(`${p.ad}: ${donem} bordrosunda yok; bildirilmemiş çalışma için ek bildirim hazırlandı, bordro ve muhtasar vergi tarafı ayrıca düzeltilmeli.`);
    if (d.gun !== undefined && gun1 < 30 && !d.eksikGunNedeni) uyarilar.push(`${p.ad}: eksik gün nedeni girilmedi, "13 diğer nedenler" yazıldı.`);
    const eksik = (g: number, nedenKodu?: string) => (g > 0 && g < 30 ? { eksikGunSayisi: 30 - g, eksikGunNedeni: nedenKodu ?? '13' } : {});
    const ortak = { personel: p.kod, ad: p.ad, tckn: p.tckn };
    const dGun = gun1 - gun0, dHak = hak1 - hak0, dPrim = prim1 - prim0;
    if (belge1 !== belge0 || kanun1 !== kanun0) {
      // Belge türü ya da kanun değişikliği: eski bildirimin tamamı iptal, yenisi ek (tahakkuk nedeni D)
      if (r) satirlar.push({ mahiyet: 'I', ...ortak, belgeTuru: belge0, kanun: kanun0, gun: gun0, hakEdilenUcret: hak0, primIkramiye: prim0, ...eksik(gun0, r.eksikGunNedeni), tahakkukNedeni: 'D' });
      satirlar.push({ mahiyet: 'E', ...ortak, belgeTuru: belge1, kanun: kanun1, gun: gun1, hakEdilenUcret: hak1, primIkramiye: prim1, ...eksik(gun1, d.eksikGunNedeni ?? r?.eksikGunNedeni), tahakkukNedeni: 'D' });
      if (KAPANMIS_TESVIK.includes(kanun1)) uyarilar.push(`${p.ad}: ${kanun1} teşviki geriye dönük uygulanıyor; uygunluğu ve yasal süre şartı mali müşavirce kontrol edilmeli (süre dışı teşvikte SGK reddedebilir).`);
      continue;
    }
    if (!dGun && !dHak && !dPrim) { uyarilar.push(`${p.ad}: değişiklik yok, satır yazılmadı.`); continue; }
    const artis = dGun >= 0 && dHak >= 0 && dPrim >= 0, azalis = dGun <= 0 && dHak <= 0 && dPrim <= 0;
    if (artis) satirlar.push({ mahiyet: 'E', ...ortak, belgeTuru: belge0, kanun: kanun0, gun: dGun, hakEdilenUcret: dHak, primIkramiye: dPrim, ...eksik(gun1, d.eksikGunNedeni), tahakkukNedeni: neden });
    else if (azalis) satirlar.push({ mahiyet: 'I', ...ortak, belgeTuru: belge0, kanun: kanun0, gun: -dGun, hakEdilenUcret: -dHak, primIkramiye: -dPrim, ...eksik(gun1, d.eksikGunNedeni), tahakkukNedeni: neden });
    else {
      satirlar.push({ mahiyet: 'I', ...ortak, belgeTuru: belge0, kanun: kanun0, gun: gun0, hakEdilenUcret: hak0, primIkramiye: prim0, ...eksik(gun0, r?.eksikGunNedeni), tahakkukNedeni: neden });
      satirlar.push({ mahiyet: 'E', ...ortak, belgeTuru: belge0, kanun: kanun0, gun: gun1, hakEdilenUcret: hak1, primIkramiye: prim1, ...eksik(gun1, d.eksikGunNedeni), tahakkukNedeni: neden });
    }
  }

  const kazanc = (m: 'E' | 'I') => satirlar.filter(s => s.mahiyet === m).reduce((t, s) => t + s.hakEdilenUcret + s.primIkramiye, 0n);
  const matrahFarki = kazanc('E') - kazanc('I');
  const isaret = matrahFarki < 0n ? -1n : 1n, mutlak = matrahFarki * isaret;
  const isci = yuzde(mutlak, k.sgkIsci + k.issizlikIsci) * isaret;
  const isveren = yuzde(mutlak, k.sgkIsveren + k.issizlikIsveren - k.hazineIndirimi) * isaret;
  if (matrahFarki) uyarilar.push('Prim farkı tahmini: işveren hissesinde 5 puan (2026\'dan itibaren 2 puan) Hazine indirimi süresinde ödeme şartıyla uygulandı; teşvikli satırların farkını ve gecikme cezası/zammını SGK tahakkuku belirler.');
  if (matrahFarki && satirlar.some(s => s.mahiyet === 'E' || s.mahiyet === 'I')) uyarilar.push('Ücret değiştiyse gelir ve damga vergisi kesintisi de değişir: bordroyu ve muhtasarın vergi bölümünü mali müşavir düzeltmeli.');

  let ceza: SgkDuzeltme['ceza'];
  const ekKisi = new Set(satirlar.filter(s => s.mahiyet === 'E').map(s => s.personel)).size;
  if (!sureIcinde && ekKisi) {
    const c = SGK_APHB_CEZA.gecerli(takvim.sonGun).deger;
    const asgari = BORDRO.gecerli(takvim.sonGun).deger.asgariBrut;
    const ham = oranla(asgari * BigInt(ekKisi), 1n, BigInt(c.ekBolen));
    const ust = asgari * BigInt(c.ustKat);
    const tutar = ham < ust ? ham : ust;
    ceza = { tutar, pesin: oranla(tutar, BigInt(c.pesinPay), BigInt(c.pesinPayda)), sigortali: ekKisi };
    uyarilar.push(`Süresi dışında ek bildirim: ${ekKisi} sigortalı için tahmini idari para cezası; kurum tebliğinden sonra 15 gün içinde ödenirse dörtte üçü.`);
  }
  if (!sureIcinde) uyarilar.push(`${donem} beyannamesinin son günü (${takvim.sonGun}) geçti: belge SGK e-Bildirge v.2 ekranından "B yasal süresi dışında" koduyla verilir, SGK ünitesi onaylar.`);
  return { donem, kanal: sureIcinde ? 'muhsgk-duzeltme' : 'e-bildirge', sonGun: takvim.sonGun, satirlar, matrahFarki, primFarki: { isci, isveren }, ...(ceza ? { ceza } : {}), uyarilar };
}
