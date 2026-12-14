/**
 * Tekdüzen Hesap Planı ana hesapları (3 haneli), eksiksiz.
 * Kaynak: Muhasebe Sistemi Uygulama Genel Tebliği (Sıra No: 1), Resmî Gazete 26.12.1992/21447 mükerrer, "V-B Hesap Planı";
 * metin 2026-12-10'da Resmî Gazete arşivinden okundu (test/veri/resmi/tekduzen-hesap-plani-1992.txt) ve kodlar satır satır
 * karşılaştırıldı. Sonradan eklenen hesaplar SONRAKI_EKLER'de kaynağıyla. Adlarda alışılmış kısaltmalar (KDV) kullanıldı.
 * DURUM: SMMM son incelemesinde onaylanacak (bkz. docs/SORULACAKLAR.md).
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
const M = (kod: string, ad: string, normal: NormalBakiye = 'borc'): AnaHesap => ({ kod, ad, tur: 'maliyet', normal });

export const ANA_HESAPLAR: readonly AnaHesap[] = [
  // 1 Dönen varlıklar
  A('100', 'Kasa'), A('101', 'Alınan Çekler'), A('102', 'Bankalar'),
  A('103', 'Verilen Çekler ve Ödeme Emirleri (-)', 'alacak'), A('108', 'Diğer Hazır Değerler'), A('110', 'Hisse Senetleri'),
  A('111', 'Özel Kesim Tahvil, Senet ve Bonoları'), A('112', 'Kamu Kesimi Tahvil, Senet ve Bonoları'), A('118', 'Diğer Menkul Kıymetler'),
  A('119', 'Menkul Kıymetler Değer Düşüklüğü Karşılığı (-)', 'alacak'), A('120', 'Alıcılar'), A('121', 'Alacak Senetleri'),
  A('122', 'Alacak Senetleri Reeskontu (-)', 'alacak'), A('126', 'Verilen Depozito ve Teminatlar'), A('127', 'Diğer Ticari Alacaklar'), A('128', 'Şüpheli Ticari Alacaklar'),
  A('129', 'Şüpheli Ticari Alacaklar Karşılığı (-)', 'alacak'), A('131', 'Ortaklardan Alacaklar'), A('132', 'İştiraklerden Alacaklar'),
  A('133', 'Bağlı Ortaklıklardan Alacaklar'), A('135', 'Personelden Alacaklar'), A('136', 'Diğer Çeşitli Alacaklar'),
  A('137', 'Diğer Alacak Senetleri Reeskontu (-)', 'alacak'), A('138', 'Şüpheli Diğer Alacaklar'), A('139', 'Şüpheli Diğer Alacaklar Karşılığı (-)', 'alacak'),
  A('150', 'İlk Madde ve Malzeme'), A('151', 'Yarı Mamuller'), A('152', 'Mamuller'),
  A('153', 'Ticari Mallar'), A('157', 'Diğer Stoklar'), A('158', 'Stok Değer Düşüklüğü Karşılığı (-)', 'alacak'),
  A('159', 'Verilen Sipariş Avansları'), ...['170', '171', '172', '173', '174', '175', '176', '177'].map(k => A(k, 'Yıllara Yaygın İnşaat ve Onarım Maliyetleri')),
  A('178', 'Yıllara Yaygın İnşaat Enflasyon Düzeltme Hesabı'), A('179', 'Taşeronlara Verilen Avanslar'),
  A('180', 'Gelecek Aylara Ait Giderler'), A('181', 'Gelir Tahakkukları'), A('190', 'Devreden KDV'),
  A('191', 'İndirilecek KDV'), A('192', 'Diğer KDV'), A('193', 'Peşin Ödenen Vergiler ve Fonlar'),
  A('195', 'İş Avansları'), A('196', 'Personel Avansları'), A('197', 'Sayım ve Tesellüm Noksanları'),
  A('198', 'Diğer Çeşitli Dönen Varlıklar'), A('199', 'Diğer Dönen Varlıklar Karşılığı (-)', 'alacak'),
  // 2 Duran varlıklar
  A('220', 'Alıcılar (uzun vadeli)'), A('221', 'Alacak Senetleri'), A('222', 'Alacak Senetleri Reeskontu (-)', 'alacak'),
  A('226', 'Verilen Depozito ve Teminatlar (uzun vadeli)'), A('229', 'Şüpheli Alacaklar Karşılığı (-)', 'alacak'), A('231', 'Ortaklardan Alacaklar'),
  A('232', 'İştiraklerden Alacaklar'), A('233', 'Bağlı Ortaklıklardan Alacaklar'), A('235', 'Personelden Alacaklar'),
  A('236', 'Diğer Çeşitli Alacaklar'), A('237', 'Diğer Alacak Senetleri Reeskontu (-)', 'alacak'), A('239', 'Şüpheli Diğer Alacaklar Karşılığı (-)', 'alacak'),
  A('240', 'Bağlı Menkul Kıymetler'), A('241', 'Bağlı Menkul Kıymetler Değer Düşüklüğü Karşılığı (-)', 'alacak'), A('242', 'İştirakler'),
  A('243', 'İştiraklere Sermaye Taahhütleri (-)', 'alacak'), A('244', 'İştirakler Sermaye Payları Değer Düşüklüğü Karşılığı (-)', 'alacak'), A('245', 'Bağlı Ortaklıklar'),
  A('246', 'Bağlı Ortaklıklara Sermaye Taahhütleri (-)', 'alacak'), A('247', 'Bağlı Ortaklıklar Sermaye Payları Değer Düşüklüğü Karşılığı (-)', 'alacak'), A('248', 'Diğer Mali Duran Varlıklar'),
  A('249', 'Diğer Mali Duran Varlıklar Karşılığı (-)', 'alacak'), A('250', 'Arazi ve Arsalar'), A('251', 'Yer Altı ve Yer Üstü Düzenleri'),
  A('252', 'Binalar'), A('253', 'Tesis, Makine ve Cihazlar'), A('254', 'Taşıtlar'),
  A('255', 'Demirbaşlar'), A('256', 'Diğer Maddi Duran Varlıklar'), A('257', 'Birikmiş Amortismanlar (-)', 'alacak'),
  A('258', 'Yapılmakta Olan Yatırımlar'), A('259', 'Verilen Avanslar'), A('260', 'Haklar'),
  A('261', 'Şerefiye'), A('262', 'Kuruluş ve Örgütlenme Giderleri'), A('263', 'Araştırma ve Geliştirme Giderleri'),
  A('264', 'Özel Maliyetler'), A('267', 'Diğer Maddi Olmayan Duran Varlıklar'), A('268', 'Birikmiş Amortismanlar (maddi olmayan) (-)', 'alacak'),
  A('269', 'Verilen Avanslar'), A('271', 'Arama Giderleri'), A('272', 'Hazırlık ve Geliştirme Giderleri'),
  A('277', 'Diğer Özel Tükenmeye Tabi Varlıklar'), A('278', 'Birikmiş Tükenme Payları (-)', 'alacak'), A('279', 'Verilen Avanslar'),
  A('280', 'Gelecek Yıllara Ait Giderler'), A('281', 'Gelir Tahakkukları'), A('291', 'Gelecek Yıllarda İndirilecek Katma Değer Vergisi'),
  A('292', 'Diğer Katma Değer Vergisi'), A('293', 'Gelecek Yıllar İhtiyacı Stoklar'), A('294', 'Elden Çıkarılacak Stoklar ve Maddi Duran Varlıklar'), A('295', 'Peşin Ödenen Vergiler ve Fonlar'),
  A('297', 'Diğer Çeşitli Duran Varlıklar'), A('298', 'Stok Değer Düşüklüğü Karşılığı (-)', 'alacak'), A('299', 'Birikmiş Amortismanlar (-)', 'alacak'),
  // 3 Kısa vadeli yabancı kaynaklar
  P('300', 'Banka Kredileri'), P('303', 'Uzun Vadeli Kredilerin Anapara Taksitleri ve Faizleri'), P('304', 'Tahvil Anapara Borç, Taksit ve Faizleri'),
  P('305', 'Çıkarılmış Bonolar ve Senetler'), P('306', 'Çıkarılmış Diğer Menkul Kıymetler'), P('308', 'Menkul Kıymetler İhraç Farkı (-)', 'borc'),
  P('309', 'Diğer Mali Borçlar'), P('320', 'Satıcılar'), P('321', 'Borç Senetleri'),
  P('322', 'Borç Senetleri Reeskontu (-)', 'borc'), P('326', 'Alınan Depozito ve Teminatlar'), P('329', 'Diğer Ticari Borçlar'),
  P('331', 'Ortaklara Borçlar'), P('332', 'İştiraklere Borçlar'), P('333', 'Bağlı Ortaklıklara Borçlar'),
  P('335', 'Personele Borçlar'), P('336', 'Diğer Çeşitli Borçlar'), P('337', 'Diğer Borç Senetleri Reeskontu (-)', 'borc'),
  P('340', 'Alınan Sipariş Avansları'), P('349', 'Alınan Diğer Avanslar'),
  ...['350', '351', '352', '353', '354', '355', '356', '357'].map(k => P(k, 'Yıllara Yaygın İnşaat ve Onarım Hakediş Bedelleri')), P('358', 'Yıllara Yaygın İnşaat Enflasyon Düzeltme Hesabı'),
  P('360', 'Ödenecek Vergi ve Fonlar'), P('361', 'Ödenecek Sosyal Güvenlik Kesintileri'), P('368', 'Vadesi Geçmiş, Ertelenmiş veya Taksitlendirilmiş Vergi ve Diğer Yükümlülükler'),
  P('369', 'Ödenecek Diğer Yükümlülükler'), P('370', 'Dönem Kârı Vergi ve Diğer Yasal Yükümlülük Karşılıkları'), P('371', 'Dönem Kârının Peşin Ödenen Vergi ve Diğer Yükümlülükleri (-)', 'borc'),
  P('372', 'Kıdem Tazminatı Karşılığı'), P('373', 'Maliyet Giderleri Karşılığı'), P('379', 'Diğer Borç ve Gider Karşılıkları'),
  P('380', 'Gelecek Aylara Ait Gelirler'), P('381', 'Gider Tahakkukları'), P('391', 'Hesaplanan KDV'),
  P('392', 'Diğer KDV'), P('393', 'Merkez ve Şubeler Cari Hesabı', 'borc'), P('397', 'Sayım ve Tesellüm Fazlaları'), P('399', 'Diğer Çeşitli Yabancı Kaynaklar'),
  // 4 Uzun vadeli yabancı kaynaklar
  P('400', 'Banka Kredileri (uzun vadeli)'), P('405', 'Çıkarılmış Tahviller'), P('407', 'Çıkarılmış Diğer Menkul Kıymetler'),
  P('408', 'Menkul Kıymetler İhraç Farkı (-)', 'borc'), P('409', 'Diğer Mali Borçlar'), P('420', 'Satıcılar (uzun vadeli)'),
  P('421', 'Borç Senetleri'), P('422', 'Borç Senetleri Reeskontu (-)', 'borc'), P('426', 'Alınan Depozito ve Teminatlar'),
  P('429', 'Diğer Ticari Borçlar'), P('431', 'Ortaklara Borçlar'), P('432', 'İştiraklere Borçlar'),
  P('433', 'Bağlı Ortaklıklara Borçlar'), P('436', 'Diğer Çeşitli Borçlar'), P('437', 'Diğer Borç Senetleri Reeskontu (-)', 'borc'), P('438', 'Kamuya Olan Ertelenmiş veya Taksitlendirilmiş Borçlar'),
  P('440', 'Alınan Sipariş Avansları'), P('449', 'Alınan Diğer Avanslar'),
  P('472', 'Kıdem Tazminatı Karşılığı'), P('479', 'Diğer Borç ve Gider Karşılıkları'), P('480', 'Gelecek Yıllara Ait Gelirler'),
  P('481', 'Gider Tahakkukları'), P('492', 'Gelecek Yıllara Ertelenen veya Terkin Edilecek Katma Değer Vergisi'), P('493', 'Tesise Katılma Payları'),
  P('499', 'Diğer Çeşitli Uzun Vadeli Yabancı Kaynaklar'),
  // 5 Öz kaynaklar
  P('500', 'Sermaye'), P('501', 'Ödenmemiş Sermaye (-)', 'borc'), P('502', 'Sermaye Düzeltmesi Olumlu Farkları'),
  P('503', 'Sermaye Düzeltmesi Olumsuz Farkları (-)', 'borc'), P('520', 'Hisse Senedi İhraç Primleri'), P('521', 'Hisse Senedi İptal Kârları'),
  P('522', 'MDV Yeniden Değerleme Artışları'), P('523', 'İştirakler Yeniden Değerleme Artışları'), P('529', 'Diğer Sermaye Yedekleri'),
  P('540', 'Yasal Yedekler'), P('541', 'Statü Yedekleri'), P('542', 'Olağanüstü Yedekler'),
  P('548', 'Diğer Kâr Yedekleri'), P('549', 'Özel Fonlar'), P('570', 'Geçmiş Yıllar Kârları'),
  P('580', 'Geçmiş Yıllar Zararları (-)', 'borc'), P('590', 'Dönem Net Kârı'), P('591', 'Dönem Net Zararı (-)', 'borc'),
  // 6 Gelir tablosu hesapları
  G('600', 'Yurt İçi Satışlar', 'alacak'), G('601', 'Yurt Dışı Satışlar', 'alacak'), G('602', 'Diğer Gelirler', 'alacak'),
  G('610', 'Satıştan İadeler (-)', 'borc'), G('611', 'Satış İskontoları (-)', 'borc'), G('612', 'Diğer İndirimler (-)', 'borc'),
  G('620', 'Satılan Mamuller Maliyeti (-)', 'borc'), G('621', 'Satılan Ticari Mallar Maliyeti (-)', 'borc'), G('622', 'Satılan Hizmet Maliyeti (-)', 'borc'),
  G('623', 'Diğer Satışların Maliyeti (-)', 'borc'), G('630', 'Araştırma ve Geliştirme Giderleri (-)', 'borc'), G('631', 'Pazarlama, Satış ve Dağıtım Giderleri (-)', 'borc'),
  G('632', 'Genel Yönetim Giderleri (-)', 'borc'), G('640', 'İştiraklerden Temettü Gelirleri', 'alacak'), G('641', 'Bağlı Ortaklıklardan Temettü Gelirleri', 'alacak'),
  G('642', 'Faiz Gelirleri', 'alacak'), G('643', 'Komisyon Gelirleri', 'alacak'), G('644', 'Konusu Kalmayan Karşılıklar', 'alacak'),
  G('645', 'Menkul Kıymet Satış Kârları', 'alacak'), G('646', 'Kambiyo Kârları', 'alacak'), G('647', 'Reeskont Faiz Gelirleri', 'alacak'), G('648', 'Enflasyon Düzeltmesi Kârları', 'alacak'), G('649', 'Diğer Olağan Gelir ve Kârlar', 'alacak'),
  G('653', 'Komisyon Giderleri (-)', 'borc'), G('654', 'Karşılık Giderleri (-)', 'borc'),
  G('655', 'Menkul Kıymet Satış Zararları (-)', 'borc'), G('656', 'Kambiyo Zararları (-)', 'borc'), G('657', 'Reeskont Faiz Giderleri (-)', 'borc'), G('658', 'Enflasyon Düzeltmesi Zararları (-)', 'borc'), G('659', 'Diğer Olağan Gider ve Zararlar (-)', 'borc'),
  G('660', 'Kısa Vadeli Borçlanma Giderleri (-)', 'borc'), G('661', 'Uzun Vadeli Borçlanma Giderleri (-)', 'borc'), G('671', 'Önceki Dönem Gelir ve Kârları', 'alacak'),
  G('679', 'Diğer Olağandışı Gelir ve Kârlar', 'alacak'), G('680', 'Çalışmayan Kısım Gider ve Zararları (-)', 'borc'), G('681', 'Önceki Dönem Gider ve Zararları (-)', 'borc'),
  G('689', 'Diğer Olağandışı Gider ve Zararlar (-)', 'borc'), G('690', 'Dönem Kârı veya Zararı', 'alacak'), G('691', 'Dönem Kârı Vergi ve Diğer Yasal Yükümlülük Karşılıkları (-)', 'borc'),
  G('692', 'Dönem Net Kârı veya Zararı', 'alacak'), G('697', 'Yıllara Yaygın İnşaat Enflasyon Düzeltme Hesabı', 'alacak'), G('698', 'Enflasyon Düzeltme Hesabı', 'alacak'),
  // 7 Maliyet hesapları (7/A ve 7/B seçenekleri)
  M('700', 'Maliyet Muhasebesi Bağlantı Hesabı'), M('701', 'Maliyet Muhasebesi Yansıtma Hesabı', 'alacak'), M('710', 'Direkt İlk Madde ve Malzeme Giderleri'),
  M('711', 'Direkt İlk Madde ve Malzeme Yansıtma Hesabı', 'alacak'), M('712', 'Direkt İlk Madde ve Malzeme Fiyat Farkı'), M('713', 'Direkt İlk Madde ve Malzeme Miktar Farkı'),
  M('720', 'Direkt İşçilik Giderleri'), M('721', 'Direkt İşçilik Giderleri Yansıtma Hesabı', 'alacak'), M('722', 'Direkt İşçilik Ücret Farkları'),
  M('723', 'Direkt İşçilik Süre (zaman) Farkları'), M('730', 'Genel Üretim Giderleri'), M('731', 'Genel Üretim Giderleri Yansıtma Hesabı', 'alacak'),
  M('732', 'Genel Üretim Giderleri Bütçe Farkları'), M('733', 'Genel Üretim Giderleri Verimlilik Farkları'), M('734', 'Genel Üretim Giderleri Kapasite Farkları'),
  M('740', 'Hizmet Üretim Maliyeti'), M('741', 'Hizmet Üretim Maliyeti Yansıtma Hesabı', 'alacak'), M('742', 'Hizmet Üretim Maliyeti Fark Hesapları'),
  M('750', 'Araştırma ve Geliştirme Giderleri'), M('751', 'Araştırma ve Geliştirme Giderleri Yansıtma Hesabı', 'alacak'), M('752', 'Araştırma ve Geliştirme Gider Farkları'),
  M('760', 'Pazarlama, Satış ve Dağıtım Giderleri'), M('761', 'Pazarlama Satış ve Dağıtım Giderleri Yansıtma Hesabı', 'alacak'), M('762', 'Pazarlama Satış ve Dağıtım Giderleri Fark Hesabı'),
  M('770', 'Genel Yönetim Giderleri'), M('771', 'Genel Yönetim Giderleri Yansıtma Hesabı', 'alacak'), M('772', 'Genel Yönetim Gider Farkları Hesabı'),
  M('780', 'Finansman Giderleri'), M('781', 'Finansman Giderleri Yansıtma Hesabı', 'alacak'), M('782', 'Finansman Giderleri Fark Hesabı'),
  M('790', 'İlk Madde ve Malzeme Giderleri'), M('791', 'İşçi Ücret ve Giderleri'), M('792', 'Memur Ücret ve Giderleri'),
  M('793', 'Dışarıdan Sağlanan Fayda ve Hizmetler'), M('794', 'Çeşitli Giderler'), M('795', 'Vergi, Resim ve Harçlar'),
  M('796', 'Amortismanlar ve Tükenme Payları'), M('797', 'Finansman Giderleri'), M('798', 'Gider Çeşitleri Yansıtma Hesabı', 'alacak'),
  M('799', 'Üretim Maliyet Hesabı'),
  // 9 Nazım hesaplar
  { kod: '900', ad: 'Borçlu Nazım Hesaplar', tur: 'nazim', normal: 'borc' }, { kod: '901', ad: 'Alacaklı Nazım Hesaplar', tur: 'nazim', normal: 'alacak' },
];

/**
 * 1992 tarihli ana metinde boş bırakılmış, sonradan eklenmiş hesaplar ve kaynakları. Diğer bütün kodlar ana metinde
 * (test/veri/resmi/tekduzen-hesap-plani-1992.txt) birebir var; test bunu denetler.
 */
export const SONRAKI_EKLER: Readonly<Record<string, string>> = {
  '178': 'MSUGT Sıra No 12, RG 5.5.2004/25453', '358': 'MSUGT Sıra No 12, RG 5.5.2004/25453',
  '502': 'MSUGT Sıra No 12, RG 5.5.2004/25453', '503': 'MSUGT Sıra No 12, RG 5.5.2004/25453',
  '648': 'MSUGT Sıra No 12, RG 5.5.2004/25453', '658': 'MSUGT Sıra No 12, RG 5.5.2004/25453',
  '697': 'MSUGT Sıra No 12, RG 5.5.2004/25453', '698': 'MSUGT Sıra No 12, RG 5.5.2004/25453',
  // MSUGT Sıra No 2 (RG 16.12.1993/21790), B bölümü: yeni hesaplar; C bölümü: kod düzeltmeleri (bkz. MSUGT2_DUZELTMELERI)
  ...Object.fromEntries(['127', '170', '171', '172', '173', '174', '175', '176', '177', '179', '190', '195', '295', '350', '351', '352', '353', '354', '355', '356', '357', '393', '645', '646', '647', '655', '656'].map(k => [k, 'MSUGT Sıra No 2, RG 16.12.1993/21790 (yeni hesap)'])),
  ...Object.fromEntries(['231', '232', '233', '336', '397', '436', '657'].map(k => [k, 'MSUGT Sıra No 2, RG 16.12.1993/21790 (kod düzeltmesi)'])),
  '900': '9 Nazım hesaplar sınıfı (ana metinde alt hesaplar serbest)', '901': '9 Nazım hesaplar sınıfı (ana metinde alt hesaplar serbest)',
};

/**
 * 1992 ana metnindeki kodların MSUGT Sıra No 2 (RG 16.12.1993/21790, C bölümü 7-12) ile düzeltilmiş karşılıkları. Ana metindeki
 * 230-232 aslında 231-233'tür; 339, 398, 439 ve 652 de 336, 397, 436 ve 657 olarak düzeltilmiştir. Metni alomaliye.com'daki
 * tebliğ tam metninden 2026-12-14'te okundu. Eski kodla gelen veride (aktarım, OCR) bu tablo kullanılır.
 */
export const MSUGT2_DUZELTMELERI: Readonly<Record<string, string>> = {
  '230': '231', '231': '232', '232': '233', '339': '336', '398': '397', '439': '436', '652': '657',
};

const DIZIN = new Map(ANA_HESAPLAR.map(h => [h.kod, h]));

/** "770", "770.01" veya "770.01.003" gibi bir kodun ana hesabını bulur. */
export function anaHesap(kod: string): AnaHesap | undefined {
  if (!/^\d{3}(\.\d{1,4})*$/.test(kod)) return undefined;
  return DIZIN.get(kod.slice(0, 3));
}
