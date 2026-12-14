import { createHash } from 'node:crypto';
import { DefterHatasi } from '../cekirdek/defter.ts';
import type { Kurus } from '../cekirdek/para.ts';
import { bul, hepsi, metin, xmlOku, type XmlDugum } from '../ebelge/xml.ts';
import { ublOku } from '../ebelge/ubl.ts';

/**
 * GİB e-Defter (XBRL GL) yevmiye dosyası okuyucu (hizmet: genel.gecis). e-Defter tutan her mükellefin elinde, hangi
 * programı kullanırsa kullansın, aynı GİB şemasında yevmiye dosyaları (VKN-YYYYAA-Y-000000.xml) vardır. Bu yüzden başka
 * programdan geçişin en sağlam yolu budur: Logo, Mikro, Zirve, Luca, ETA hepsi bu biçimi üretmek zorundadır.
 *
 * Okunan alanlar Denk'in kendi ürettiği yevmiye dosyasıyla aynı şemadandır (src/edefter/edefter.ts xbrlGlUret):
 * entryHeader (enteredDate, entryNumber, entryComment, entryNumberCounter, totalDebit/Credit) ve entryDetail (account,
 * amount, debitCreditCode, detailComment, documentType/Number/Date). İmzalı dosya da okunur (imza bölümü atlanır);
 * imzanın geçerliliği burada sınanmaz, GİB beratıyla birlikte saklanır. Ad alanı önekleri xmlOku'da atılır.
 */
export interface OkunanSatir { hesap: string; anaHesapAdi: string; altHesapAdi?: string; borc: Kurus; alacak: Kurus; aciklama?: string; belgeTuru?: string; belgeNo?: string; belgeTarihi?: string }
export interface OkunanMadde { madde: number; fisNo: string; tarih: string; aciklama: string; satirlar: OkunanSatir[] }
export interface OkunanYevmiye { vergiNo: string; unvan: string; /** documentInfo/uniqueID: berat aynı kimliği taşır */ kimlik: string; bas: string; bit: string; donem: string; uygulama?: string; maddeler: OkunanMadde[] }

const altlar = (d: XmlDugum, ad: string): XmlDugum[] => d.cocuk.flatMap(c => (c.ad === ad ? [c] : altlar(c, ad)));

export function yevmiyeOku(xml: string): OkunanYevmiye {
  let kok: XmlDugum;
  try { kok = xmlOku(xml); } catch (e) { throw new DefterHatasi('GECIS', `e-Defter dosyası okunamadı: ${(e as Error).message}`); }
  const { girisler, ...bas } = basliktan(kok);
  return { ...bas, maddeler: hepsi(girisler, 'entryHeader').map((h, i) => maddeCoz(h, i)) };
}

/** Dosyanın madde dışındaki kısmı: VKN, unvan, dönem, kimlik, üreten program. */
function basliktan(kok: XmlDugum): Omit<OkunanYevmiye, 'maddeler'> & { girisler: XmlDugum } {
  const xbrl = kok.ad === 'xbrl' ? kok : bul(kok, 'xbrl');
  const girisler = bul(xbrl, 'accountingEntries');
  if (!xbrl || !girisler) throw new DefterHatasi('GECIS', 'e-Defter (XBRL GL) dosyası değil');
  const tur = metin(girisler, 'documentInfo/entriesType');
  if (tur === 'ledger') throw new DefterHatasi('GECIS', 'Bu büyük defter (kebir) dosyası; geçiş için aynı ayın yevmiye (Y) dosyasını yükleyin');
  if (tur !== 'journal') throw new DefterHatasi('GECIS', `Yevmiye dosyası değil (entriesType: ${tur ?? 'yok'})`);
  const vergiNo = metin(xbrl, 'context/entity/identifier') ?? '';
  const bas = metin(girisler, 'documentInfo/periodCoveredStart') ?? '', bit = metin(girisler, 'documentInfo/periodCoveredEnd') ?? '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(bas) || !/^\d{4}-\d{2}-\d{2}$/.test(bit)) throw new DefterHatasi('GECIS', 'Dosyada dönem başı ve sonu yok');
  const uygulama = metin(girisler, 'documentInfo/sourceApplication');
  const unvan = altlar(girisler, 'organizationIdentifier')[0]?.metin.trim() ?? '';
  return { girisler, vergiNo, unvan, kimlik: metin(girisler, 'documentInfo/uniqueID') ?? '', bas, bit, donem: bas.slice(0, 7), ...(uygulama ? { uygulama } : {}) };
}

/** Tek entryHeader düğümünü maddeye çevirir; borç ve alacak tutmazsa reddeder. */
function maddeCoz(h: XmlDugum, i: number): OkunanMadde {
  const madde = Number(metin(h, 'entryNumberCounter'));
  const tarih = metin(h, 'enteredDate') ?? '';
  if (!Number.isInteger(madde) || madde < 1) throw new DefterHatasi('GECIS', `${i + 1}. maddede madde numarası (entryNumberCounter) yok`);
  const satirlar = hepsi(h, 'entryDetail').map((d): OkunanSatir => {
    const ana = metin(d, 'account/accountMainID') ?? '';
    const alt = metin(d, 'account/accountSub/accountSubID');
    // Çoğu program alt hesap kodunu tam yazar (120.01.001); yalnız alt bölümü yazanlar ana kodla birleştirilir.
    const hesap = alt ? (alt.startsWith(ana) ? alt : `${ana}.${alt}`) : ana;
    const tutar = ublOku(metin(d, 'amount'));
    const yon = metin(d, 'debitCreditCode');
    if (yon !== 'D' && yon !== 'C') throw new DefterHatasi('GECIS', `Madde ${madde}: borç/alacak kodu (debitCreditCode) D ya da C olmalı`);
    const altAd = metin(d, 'account/accountSub/accountSubDescription');
    const o = { aciklama: metin(d, 'detailComment'), belgeTuru: metin(d, 'documentType'), belgeNo: metin(d, 'documentNumber'), belgeTarihi: metin(d, 'documentDate') };
    return {
      hesap, anaHesapAdi: metin(d, 'account/accountMainDescription') ?? '', ...(altAd ? { altHesapAdi: altAd } : {}),
      borc: yon === 'D' ? tutar : 0n, alacak: yon === 'C' ? tutar : 0n,
      ...Object.fromEntries(Object.entries(o).filter(([, v]) => v)),
    };
  });
  const b = satirlar.reduce((a, s) => a + s.borc, 0n), a = satirlar.reduce((x, s) => x + s.alacak, 0n);
  if (b !== a) throw new DefterHatasi('GECIS', `Madde ${madde}: borç (${b}) ve alacak (${a}) tutmuyor`);
  const tb = metin(h, 'totalDebit'), ta = metin(h, 'totalCredit');
  if ((tb && ublOku(tb) !== b) || (ta && ublOku(ta) !== a)) throw new DefterHatasi('GECIS', `Madde ${madde}: başlıktaki toplam satırlarla tutmuyor`);
  return { madde, fisNo: metin(h, 'entryNumber') ?? String(madde), tarih, aciklama: metin(h, 'entryComment') ?? satirlar[0]?.aciklama ?? `Madde ${madde}`, satirlar };
}

// ───────────────────────── Akışla okuma (büyük dosya) ─────────────────────────

/** Okunacak dosya parçaları: fs.createReadStream, fetch gövdesi ya da bellekteki dilimler. */
export type BaytAkisi = AsyncIterable<Uint8Array | string> | Iterable<Uint8Array | string>;
export type AkisDosyasi =
  | { tur: 'yevmiye'; yevmiye: OkunanYevmiye; ozet: string; bayt: number }
  | { tur: 'berat'; berat: ReturnType<typeof beratOku>; ozet: string; bayt: number };

/** Tek madde (entryHeader) en çok bu kadar olabilir; kapanmayan etiket belleği doldurmasın. */
export const AKIS_MADDE_SINIRI = 32 * 1024 * 1024;
/** Berat ve madde dışı kısım (başlık, imza) küçüktür; bu sınırı geçen dosya bozuk sayılır. */
export const AKIS_BASLIK_SINIRI = 8 * 1024 * 1024;

/**
 * e-Defter yevmiye dosyasını belleğe tümüyle almadan okur (hizmet: genel.gecis). Büyük firmaların aylık yevmiye dosyası
 * 200 MB'ı geçebilir; yevmiyeOku tüm dosyayı tek metin ve tek ağaç yaptığı için bu boyutta belleği aşar. Burada dosya
 * parça parça çözülür, her entryHeader kapandığı anda maddeye çevrilir ve metni atılır. Bellekte yalnız o an okunan madde,
 * dosyanın madde dışı kısmı (başlık, imza) ve çıkan madde listesi kalır.
 *
 * Madde dışı kısım (maddelerden önceki ve sonraki metin) birleştirildiğinde maddesiz, geçerli bir XBRL GL belgesi olur;
 * VKN, dönem, kimlik ve unvan ondan yevmiyeOku ile aynı kuralla okunur. Sonuç yevmiyeOku ile birebir aynıdır. Özet, ham
 * baytların SHA-256'sıdır (sha256sum ile aynı).
 */
export async function yevmiyeAkisOku(kaynak: BaytAkisi): Promise<AkisDosyasi> {
  const cozucu = new TextDecoder('utf-8');
  const hash = createHash('sha256');
  let bayt = 0, tampon = '', disMetin = '', onek: string | undefined, kapanis = '', berat: boolean | undefined, sira = 0;
  const maddeler: OkunanMadde[] = [];
  const acilis = /<([\w.-]+:)?entryHeader[\s>/]/;
  const isle = (son: boolean) => {
    if (berat === undefined && (tampon.length >= 2000 || son)) berat = /<(\w+:)?berat[\s>]/.test(tampon.slice(0, 2000));
    if (berat !== false) return; // berat ya da henüz karar verilemedi: tümü tamponda kalır
    for (;;) {
      const m = acilis.exec(tampon);
      if (!m) {
        // Açılış etiketi iki parçaya bölünmüş olabilir; son '<'dan sonrası bekletilir.
        const lt = son ? -1 : tampon.lastIndexOf('<');
        const kes = lt >= 0 && tampon.length - lt < 64 ? lt : tampon.length;
        disMetin += tampon.slice(0, kes); tampon = tampon.slice(kes);
        break;
      }
      disMetin += tampon.slice(0, m.index); tampon = tampon.slice(m.index);
      if (onek === undefined) {
        onek = m[1] ?? ''; kapanis = `</${onek}entryHeader>`;
        // Kebir maddeleri tek başına denk değildir; tür, ilk madde çözülmeden önce sınanır (yevmiyeOku ile aynı ileti).
        const tur = /<(?:[\w.-]+:)?entriesType(?:\s[^>]*)?>\s*([^<]*?)\s*</.exec(disMetin)?.[1];
        if (tur === 'ledger') throw new DefterHatasi('GECIS', 'Bu büyük defter (kebir) dosyası; geçiş için aynı ayın yevmiye (Y) dosyasını yükleyin');
        if (tur !== undefined && tur !== 'journal') throw new DefterHatasi('GECIS', `Yevmiye dosyası değil (entriesType: ${tur})`);
      }
      const k = tampon.indexOf(kapanis);
      if (k < 0) { if (tampon.length > AKIS_MADDE_SINIRI) throw new DefterHatasi('GECIS', `${sira + 1}. madde kapanmıyor ya da ${AKIS_MADDE_SINIRI / 1048576} MB'tan büyük`); break; }
      const parca = tampon.slice(0, k + kapanis.length);
      tampon = tampon.slice(k + kapanis.length);
      let d: XmlDugum;
      try { d = xmlOku(parca); } catch (e) { throw new DefterHatasi('GECIS', `${sira + 1}. madde okunamadı: ${(e as Error).message}`); }
      // Çözülen metinler parçanın alt dizisidir ve onu (dolayısıyla okunan tamponu) bellekte tutar; kopyalanarak bağ koparılır.
      maddeler.push(structuredClone(maddeCoz(d, sira++)));
    }
    if (disMetin.length > AKIS_BASLIK_SINIRI) throw new DefterHatasi('GECIS', 'Dosyanın madde dışı kısmı çok büyük; e-Defter yevmiye dosyası değil');
  };
  for await (const p of kaynak) {
    if (typeof p === 'string') { hash.update(p); bayt += Buffer.byteLength(p); tampon += p; }
    else { hash.update(p); bayt += p.byteLength; tampon += cozucu.decode(p, { stream: true }); }
    isle(false);
    if (berat && tampon.length > AKIS_BASLIK_SINIRI) throw new DefterHatasi('GECIS', 'Berat dosyası beklenenden büyük');
  }
  tampon += cozucu.decode();
  isle(true);
  const ozet = hash.digest('hex');
  if (berat) return { tur: 'berat', berat: beratOku(tampon), ozet, bayt };
  let kok: XmlDugum;
  try { kok = xmlOku(disMetin + tampon); } catch (e) { throw new DefterHatasi('GECIS', `e-Defter dosyası okunamadı: ${(e as Error).message}`); }
  const { girisler: _g, ...bas } = basliktan(kok);
  return { tur: 'yevmiye', yevmiye: { ...bas, maddeler }, ozet, bayt };
}

/** Yevmiye beratı (YB) dosyasının dönemi ve VKN'si; geçişte "bu ayın beratı alınmış" kanıtı olarak saklanır. */
export function beratOku(xml: string): { vergiNo: string; donem: string; tur: 'Y' | 'K'; kimlik: string } {
  let kok: XmlDugum;
  try { kok = xmlOku(xml); } catch (e) { throw new DefterHatasi('GECIS', `Berat dosyası okunamadı: ${(e as Error).message}`); }
  if (kok.ad !== 'berat') throw new DefterHatasi('GECIS', 'e-Defter berat dosyası değil');
  const xbrl = bul(kok, 'xbrl');
  const tur = metin(bul(xbrl, 'accountingEntries'), 'documentInfo/entriesType');
  const bas = metin(bul(xbrl, 'accountingEntries'), 'documentInfo/periodCoveredStart') ?? '';
  if (!/^\d{4}-\d{2}/.test(bas)) throw new DefterHatasi('GECIS', 'Beratta dönem yok');
  return { vergiNo: metin(xbrl, 'context/entity/identifier') ?? '', donem: bas.slice(0, 7), tur: tur === 'ledger' ? 'K' : 'Y', kimlik: metin(bul(xbrl, 'accountingEntries'), 'documentInfo/uniqueID') ?? '' };
}
