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
  const maddeler = hepsi(girisler, 'entryHeader').map((h, i): OkunanMadde => {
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
  });
  const unvan = altlar(girisler, 'organizationIdentifier')[0]?.metin.trim() ?? '';
  return { vergiNo, unvan, kimlik: metin(girisler, 'documentInfo/uniqueID') ?? '', bas, bit, donem: bas.slice(0, 7), ...(uygulama ? { uygulama } : {}), maddeler };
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
