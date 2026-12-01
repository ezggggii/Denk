/**
 * Tekdüzen Hesap Planı ana hesapları (3 haneli).
 * Kaynak: Muhasebe Sistemi Uygulama Genel Tebliği (MSUGT).
 * DURUM: Bilinen plandan derlendi; resmî tebliğ metniyle ve danışman SMMM ile satır satır doğrulanacak
 * (rehberdeki araştırma kuyruğu, madde 6). Doğrulanmadan üretime çıkmaz.
 */
export type HesapTuru = 'aktif' | 'pasif' | 'gelir-tablosu' | 'maliyet' | 'nazim';
export type NormalBakiye = 'borc' | 'alacak';

export interface AnaHesap {
  kod: string;
  ad: string;
  tur: HesapTuru;
  normal: NormalBakiye;
}

const A = (kod: string, ad: string, normal: NormalBakiye = 'borc'): AnaHesap => ({ kod, ad, tur: 'aktif', normal });
const P = (kod: string, ad: string, normal: NormalBakiye = 'alacak'): AnaHesap => ({ kod, ad, tur: 'pasif', normal });
const G = (kod: string, ad: string, normal: NormalBakiye): AnaHesap => ({ kod, ad, tur: 'gelir-tablosu', normal });
const M = (kod: string, ad: string): AnaHesap => ({ kod, ad, tur: 'maliyet', normal: 'borc' });

export const ANA_HESAPLAR: readonly AnaHesap[] = [
  // 1 Dönen varlıklar
  A('100', 'Kasa'), A('101', 'Alınan Çekler'), A('102', 'Bankalar'), A('103', 'Verilen Çekler ve Ödeme Emirleri (-)', 'alacak'),
  A('108', 'Diğer Hazır Değerler'), A('110', 'Hisse Senetleri'), A('120', 'Alıcılar'), A('121', 'Alacak Senetleri'),
  A('126', 'Verilen Depozito ve Teminatlar'), A('128', 'Şüpheli Ticari Alacaklar'), A('129', 'Şüpheli Ticari Alacaklar Karşılığı (-)', 'alacak'),
  A('131', 'Ortaklardan Alacaklar'), A('135', 'Personelden Alacaklar'), A('136', 'Diğer Çeşitli Alacaklar'),
  A('150', 'İlk Madde ve Malzeme'), A('151', 'Yarı Mamuller'), A('152', 'Mamuller'), A('153', 'Ticari Mallar'),
  A('157', 'Diğer Stoklar'), A('159', 'Verilen Sipariş Avansları'), A('170', 'Yıllara Yaygın İnşaat ve Onarım Maliyetleri'), A('180', 'Gelecek Aylara Ait Giderler'),
  A('181', 'Gelir Tahakkukları'), A('190', 'Devreden KDV'), A('191', 'İndirilecek KDV'), A('192', 'Diğer KDV'),
  A('193', 'Peşin Ödenen Vergiler ve Fonlar'), A('195', 'İş Avansları'), A('196', 'Personel Avansları'),
  // 2 Duran varlıklar
  A('220', 'Alıcılar (uzun vadeli)'), A('226', 'Verilen Depozito ve Teminatlar (uzun vadeli)'),
  A('250', 'Arazi ve Arsalar'), A('252', 'Binalar'), A('253', 'Tesis, Makine ve Cihazlar'), A('254', 'Taşıtlar'),
  A('255', 'Demirbaşlar'), A('257', 'Birikmiş Amortismanlar (-)', 'alacak'), A('258', 'Yapılmakta Olan Yatırımlar'),
  A('260', 'Haklar'), A('264', 'Özel Maliyetler'), A('268', 'Birikmiş Amortismanlar (maddi olmayan) (-)', 'alacak'),
  A('280', 'Gelecek Yıllara Ait Giderler'),
  // 3 Kısa vadeli yabancı kaynaklar
  P('300', 'Banka Kredileri'), P('309', 'Diğer Mali Borçlar'), P('320', 'Satıcılar'), P('321', 'Borç Senetleri'),
  P('326', 'Alınan Depozito ve Teminatlar'), P('331', 'Ortaklara Borçlar'), P('335', 'Personele Borçlar'),
  P('336', 'Diğer Çeşitli Borçlar'), P('340', 'Alınan Sipariş Avansları'), P('360', 'Ödenecek Vergi ve Fonlar'),
  P('361', 'Ödenecek Sosyal Güvenlik Kesintileri'), P('368', 'Vadesi Geçmiş, Ertelenmiş veya Taksitlendirilmiş Vergi ve Diğer Yükümlülükler'),
  P('370', 'Dönem Kârı Vergi ve Diğer Yasal Yükümlülük Karşılıkları'), P('371', 'Dönem Kârının Peşin Ödenen Vergi ve Diğer Yükümlülükleri (-)', 'borc'),
  P('380', 'Gelecek Aylara Ait Gelirler'), P('381', 'Gider Tahakkukları'), P('391', 'Hesaplanan KDV'), P('392', 'Diğer KDV'),
  // 4 Uzun vadeli yabancı kaynaklar
  P('400', 'Banka Kredileri (uzun vadeli)'), P('420', 'Satıcılar (uzun vadeli)'), P('472', 'Kıdem Tazminatı Karşılığı'),
  // 5 Öz kaynaklar
  P('500', 'Sermaye'), P('501', 'Ödenmemiş Sermaye (-)', 'borc'), P('502', 'Sermaye Düzeltmesi Olumlu Farkları'), P('503', 'Sermaye Düzeltmesi Olumsuz Farkları (-)', 'borc'), P('520', 'Hisse Senedi İhraç Primleri'),
  P('522', 'MDV Yeniden Değerleme Artışları'), P('540', 'Yasal Yedekler'), P('549', 'Özel Fonlar'),
  P('570', 'Geçmiş Yıllar Kârları'), P('580', 'Geçmiş Yıllar Zararları (-)', 'borc'),
  P('590', 'Dönem Net Kârı'), P('591', 'Dönem Net Zararı (-)', 'borc'),
  // 6 Gelir tablosu
  G('600', 'Yurt İçi Satışlar', 'alacak'), G('601', 'Yurt Dışı Satışlar', 'alacak'), G('602', 'Diğer Gelirler', 'alacak'),
  G('610', 'Satıştan İadeler (-)', 'borc'), G('611', 'Satış İskontoları (-)', 'borc'), G('612', 'Diğer İndirimler (-)', 'borc'),
  G('620', 'Satılan Mamuller Maliyeti (-)', 'borc'), G('621', 'Satılan Ticari Mallar Maliyeti (-)', 'borc'),
  G('622', 'Satılan Hizmet Maliyeti (-)', 'borc'), G('630', 'Araştırma ve Geliştirme Giderleri (-)', 'borc'),
  G('631', 'Pazarlama, Satış ve Dağıtım Giderleri (-)', 'borc'), G('632', 'Genel Yönetim Giderleri (-)', 'borc'),
  G('640', 'İştiraklerden Temettü Gelirleri', 'alacak'), G('642', 'Faiz Gelirleri', 'alacak'), G('643', 'Komisyon Gelirleri', 'alacak'),
  G('646', 'Kambiyo Kârları', 'alacak'), G('648', 'Enflasyon Düzeltmesi Kârları', 'alacak'), G('649', 'Diğer Olağan Gelir ve Kârlar', 'alacak'),
  G('653', 'Komisyon Giderleri (-)', 'borc'), G('654', 'Karşılık Giderleri (-)', 'borc'), G('656', 'Kambiyo Zararları (-)', 'borc'), G('658', 'Enflasyon Düzeltmesi Zararları (-)', 'borc'),
  G('659', 'Diğer Olağan Gider ve Zararlar (-)', 'borc'), G('660', 'Kısa Vadeli Borçlanma Giderleri (-)', 'borc'),
  G('671', 'Önceki Dönem Gelir ve Kârları', 'alacak'), G('679', 'Diğer Olağandışı Gelir ve Kârlar', 'alacak'),
  G('681', 'Önceki Dönem Gider ve Zararları (-)', 'borc'), G('689', 'Diğer Olağandışı Gider ve Zararlar (-)', 'borc'),
  G('690', 'Dönem Kârı veya Zararı', 'alacak'), G('691', 'Dönem Kârı Vergi ve Diğer Yasal Yükümlülük Karşılıkları (-)', 'borc'),
  G('692', 'Dönem Net Kârı veya Zararı', 'alacak'), G('698', 'Enflasyon Düzeltme Hesabı', 'alacak'),
  // 7 Maliyet hesapları (7/A seçeneği)
  M('710', 'Direkt İlk Madde ve Malzeme Giderleri'), M('720', 'Direkt İşçilik Giderleri'), M('730', 'Genel Üretim Giderleri'),
  M('740', 'Hizmet Üretim Maliyeti'), M('750', 'Araştırma ve Geliştirme Giderleri'), M('760', 'Pazarlama, Satış ve Dağıtım Giderleri'),
  M('770', 'Genel Yönetim Giderleri'), M('780', 'Finansman Giderleri'),
  // 9 Nazım hesaplar
  { kod: '900', ad: 'Borçlu Nazım Hesaplar', tur: 'nazim', normal: 'borc' },
  { kod: '901', ad: 'Alacaklı Nazım Hesaplar', tur: 'nazim', normal: 'alacak' },
];

const DIZIN = new Map(ANA_HESAPLAR.map(h => [h.kod, h]));

/** "770", "770.01" veya "770.01.003" gibi bir kodun ana hesabını bulur. */
export function anaHesap(kod: string): AnaHesap | undefined {
  if (!/^\d{3}(\.\d{1,4})*$/.test(kod)) return undefined;
  return DIZIN.get(kod.slice(0, 3));
}
