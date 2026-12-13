import type { Fis } from '../cekirdek/defter.ts';
import type { Kurus } from '../cekirdek/para.ts';
import type { Bilanco } from '../rapor/maliTablolar.ts';

/**
 * Ayrıntılı bilanço ve gelir tablosunun GİB e-Beyanname kodları (geçici vergi ve kurumlar/gelir yıllık beyanname ekleri).
 * Kaynak: GİB e-Beyanname Uygulama Hazırlama Kılavuzu, KGECICI_39_Kodlar.xml (ayrintiliBilancoAktif/Pasif, tdhpGelirTablosu)
 * ve GGECICI_25_Kodlar.xml (aynı kodlar; 1123 "Geçici Hesap" yalnız kurumlarda), indirildi 2026-12-11.
 * Biçim: [kod, işaret, düzey, ad]. İşaret satırın üst satıra katılma yönü (BDP'deki ekTablosuToplam): "-" düşülür.
 * Düzey 0 ana bölüm (I, II, ...), 1 grup (A, B, ...), 2 kalem. Toplam satırları (1122, 3111) düzey 0'da en sondadır.
 * Tutarlar eksi işaretsiz yazılır; "(-)" satırlara karşı hesabın (103, 257, 580 ...) mutlak değeri girilir.
 * Elle değiştirmeyin; kılavuz yenilenince yeniden üretilir.
 */
export type GibSatiri = readonly [kod: string, isaret: '+' | '-', duzey: 0 | 1 | 2, ad: string];

export const BILANCO_AKTIF: readonly GibSatiri[] = [
  ['1001', '+', 0, 'I. Dönen Varlıklar'],
  ['1002', '+', 1, 'A. Hazır Değerler'],
  ['1003', '+', 2, '1. Kasa'],
  ['1004', '+', 2, '2. Alınan Çekler'],
  ['1005', '+', 2, '3. Bankalar'],
  ['1006', '-', 2, '4. Verilen Çekler ve Ödeme Emirleri (-)'],
  ['1007', '+', 2, '5. Diğer Hazır Değerler'],
  ['1008', '+', 1, 'B. Menkul Kıymetler'],
  ['1009', '+', 2, '1. Hisse Senetleri'],
  ['1010', '+', 2, '2. Özel Kesim Tahvil, Senet ve Bonoları'],
  ['1011', '+', 2, '3. Kamu Kesimi Tahvil, Senet ve Bonoları'],
  ['1012', '+', 2, '4. Diğer Menkul Kıymetler'],
  ['1013', '-', 2, '5. Menkul Kıymetler Değer Düşüklüğü Karşılığı (-)'],
  ['1014', '+', 1, 'C. Ticari Alacaklar'],
  ['1015', '+', 2, '1. Alıcılar'],
  ['1016', '+', 2, '2. Alacak Senetleri'],
  ['1017', '-', 2, '3. Alacak Senetleri Reeskontu (-)'],
  ['1018', '-', 2, '4. Kazanılmamış Finansal Kiralama Faiz Gelirleri(-)'],
  ['1019', '+', 2, '5. Verilen Depozito ve Teminatlar'],
  ['1020', '+', 2, '6. Diğer Ticari Alacaklar'],
  ['1021', '+', 2, '7. Şüpheli Ticari Alacaklar'],
  ['1022', '-', 2, '8. Şüpheli Ticari Alacaklar Karşılığı (-)'],
  ['1023', '+', 1, 'D. Diğer Alacaklar'],
  ['1024', '+', 2, '1. Ortaklardan Alacaklar'],
  ['1025', '+', 2, '2. İştiraklerden Alacaklar'],
  ['1026', '+', 2, '3. Bağlı Ortaklılardan Alacaklar'],
  ['1027', '+', 2, '4. Personelden Alacaklar'],
  ['1028', '+', 2, '5. Diğer Çeşitli Alacaklar'],
  ['1029', '-', 2, '6. Diğer Alacak Senetleri Reeskontu (-)'],
  ['1030', '+', 2, '7. Şüpheli Diğer Alacaklar'],
  ['1031', '-', 2, '8. Şüpheli Diğer Alacaklar Karşılığı (-)'],
  ['1032', '+', 1, 'E. Stoklar'],
  ['1033', '+', 2, '1. İlk Madde ve Malzeme'],
  ['1034', '+', 2, '2. Yarı Mamuller - Üretim'],
  ['1035', '+', 2, '3. Mamuller'],
  ['1036', '+', 2, '4. Ticari Mallar'],
  ['1037', '+', 2, '5. Diğer Stoklar'],
  ['1038', '-', 2, '6. Stok Değer Düşüklüğü Karşılığı (-)'],
  ['1039', '+', 2, '7. Verilen Sipariş Avansları'],
  ['1040', '+', 1, 'F. Yıllara Yaygın İnşaat ve Onarım Maliyetleri'],
  ['1041', '+', 2, '1. Yıllara Yaygın İnşaat ve Onarım Maliyetleri'],
  ['1042', '+', 2, '2. Yıllara Yaygın İnşaat Enflasyon Düzeltme Hesabı'],
  ['1043', '+', 2, '3. Taşeronlara Verilen Avanslar'],
  ['1044', '+', 1, 'G. Gelecek Aylara Ait Giderler ve Gelir Tahakkukları'],
  ['1045', '+', 2, '1. Gelecek Aylara Ait Giderler'],
  ['1046', '+', 2, '2. Gelir Tahakkukları'],
  ['1047', '+', 1, 'H. Diğer Dönen Varlıklar'],
  ['1048', '+', 2, '1. Devreden KDV'],
  ['1049', '+', 2, '2. İndirilecek KDV'],
  ['1050', '+', 2, '3. Diger KDV'],
  ['1051', '+', 2, '4. Peşin Ödenen Vergiler ve Fonlar'],
  ['1052', '+', 2, '5. İş Avansları'],
  ['1053', '+', 2, '6. Personel Avansları'],
  ['1054', '+', 2, '7. Sayım ve Tesellüm Noksanları'],
  ['1055', '+', 2, '8. Diğer Çeşitli Dönen Varlıklar'],
  ['1056', '-', 2, '9. Diğer Çeşitli Dönen Varlıklar Karşılığı (-)'],
  ['1057', '+', 0, 'II. DURAN VARLIKLAR'],
  ['1058', '+', 1, 'A. Ticari Alacaklar'],
  ['1059', '+', 2, '1. Alıcılar'],
  ['1060', '+', 2, '2. Alacak Senetleri'],
  ['1061', '-', 2, '3. Alacak Senetleri Reeskontu (-)'],
  ['1062', '-', 2, '4. Kazanılmamış Finansal Kiralama Faiz Gelirleri (-)'],
  ['1063', '+', 2, '5. Verilen Depozito ve Teminatlar'],
  ['1064', '-', 2, '6. Şüpheli Alacaklar Karşılığı (-)'],
  ['1065', '+', 1, 'B. Diğer Alacaklar'],
  ['1066', '+', 2, '1. Ortaklardan Alacaklar'],
  ['1067', '+', 2, '2. İştiraklerden Alacaklar'],
  ['1068', '+', 2, '3. Bağlı Ortaklılardan Alacaklar'],
  ['1069', '+', 2, '4. Personelden Alacaklar'],
  ['1070', '+', 2, '5. Diğer Çeşitli Alacaklar'],
  ['1071', '-', 2, '6. Diğer Alacak Senetleri Reeskontu (-)'],
  ['1072', '-', 2, '7. Şüpheli Diğer Alacaklar Karşılığı (-)'],
  ['1073', '+', 1, 'C. Mali Duran Varlıklar'],
  ['1074', '+', 2, '1. Bağlı Menkul Kıymetler'],
  ['1075', '-', 2, '2. Bağlı Menkul Kıymetler Değer Düşüklüğü Karşılığı (-)'],
  ['1076', '+', 2, '3. İştirakler'],
  ['1077', '-', 2, '4. İştiraklere Sermaye Taahhütleri (-)'],
  ['1078', '-', 2, '5. İştirakler Sermaye Payları Değer Düşüklüğü Karşılığı (-)'],
  ['1079', '+', 2, '6. Bağlı Ortaklıklar'],
  ['1080', '-', 2, '7. Bağlı Ortaklıklar Sermaye Taahütleri (-)'],
  ['1081', '-', 2, '8. Bağlı Ortaklıklar Sermaye Payları Değer Düşüklüğü Karşılığı (-)'],
  ['1082', '+', 2, '9. Diğer Mali Duran Varlıklar'],
  ['1083', '-', 2, '10. Diğer Mali Duran Varlıklar Karşılığı (-)'],
  ['1084', '+', 1, 'D. Maddi Duran Varlıklar'],
  ['1085', '+', 2, '1. Arazi ve Arsalar'],
  ['1086', '+', 2, '2. Yer Altı ve Yer Üstü Düzenleri'],
  ['1087', '+', 2, '3. Binalar'],
  ['1088', '+', 2, '4. Tesis, Makina ve Cihazlar'],
  ['1089', '+', 2, '5. Taşıtlar'],
  ['1090', '+', 2, '6. Demirbaşlar'],
  ['1091', '+', 2, '7. Diğer Maddi Duran Varlıklar'],
  ['1092', '-', 2, '8. Birikmiş Amortismanlar (-)'],
  ['1093', '+', 2, '9. Yapılmakta Olan Yatırımlar'],
  ['1094', '+', 2, '10. Verilen Avanslar'],
  ['1095', '+', 1, 'E. Maddi Olmayan Duran Varlıklar'],
  ['1096', '+', 2, '1. Haklar'],
  ['1097', '+', 2, '2. Şerefiye'],
  ['1098', '+', 2, '3. Kuruluş ve Örgütlenme Giderleri'],
  ['1099', '+', 2, '4. Araştırma ve Geliştirme Giderleri'],
  ['1100', '+', 2, '5. Özel Maliyetler'],
  ['1101', '+', 2, '6. Diğer Maddi Olmayan Duran Varlıklar'],
  ['1102', '-', 2, '7. Birikmiş Amortismanlar (-)'],
  ['1103', '+', 2, '8. Verilen Avanslar'],
  ['1104', '+', 1, 'F. Özel Tükenmeye Tabi Varlıklar'],
  ['1105', '+', 2, '1. Arama Giderleri'],
  ['1106', '+', 2, '2. Hazırlık ve Geliştirme Giderleri'],
  ['1107', '+', 2, '3. Diğer Özel Tükenmeye Tabi Varlıklar'],
  ['1108', '-', 2, '4. Birikmiş Tükenme Payları (-)'],
  ['1109', '+', 2, '5. Verilen Avanslar'],
  ['1110', '+', 1, 'G. Gelecek Yıllara Ait Giderler ve Gelir Tahakkukları'],
  ['1111', '+', 2, '1. Gelecek Yıllara Ait Giderler'],
  ['1112', '+', 2, '2. Gelir Tahakkukları'],
  ['1113', '+', 1, 'H. Diğer Duran Varlıklar'],
  ['1114', '+', 2, '1. Gelecek Yıllarda İndirilecek KDV'],
  ['1115', '+', 2, '2. Diğer KDV'],
  ['1116', '+', 2, '3. Gelecek Yıllar İhtiyacı Stoklar'],
  ['1117', '+', 2, '4. Elden Çıkarılacak Stoklar ve Maddi Duran Varlıklar'],
  ['1118', '+', 2, '5. Peşin Ödenen Vergiler ve Fonlar'],
  ['1123', '+', 2, '6. Geçici Hesap'],
  ['1119', '+', 2, '7. Diğer Çeşitli Duran Varlıklar'],
  ['1120', '-', 2, '8. Stok Değer Düşüklüğü Karşılığı (-)'],
  ['1121', '-', 2, '9. Birikmiş Amortismanlar (-)'],
  ['1122', '+', 0, 'AKTİF TOPLAMI'],
];
export const BILANCO_PASIF: readonly GibSatiri[] = [
  ['3001', '+', 0, 'III. Kısa Vadeli Yabancı Kaynaklar'],
  ['3002', '+', 1, 'A. Mali Borçlar'],
  ['3003', '+', 2, '1. Banka Kredileri'],
  ['3004', '+', 2, '2. Finansal Kiralama İşlemlerinden Borçlar'],
  ['3005', '-', 2, '3. Ertelenmiş Finansal Kiralama Borçlanma Maliyetleri (-)'],
  ['3006', '+', 2, '4. Uzun Vadeli Kredilerin Anapara Taksitleri ve Faizleri'],
  ['3007', '+', 2, '5. Tahvil, Anapara, Borç, Taksit ve Faizleri'],
  ['3008', '+', 2, '6. Çıkarılmış Bonolar ve Senetler'],
  ['3009', '+', 2, '7. Çıkarılmış Diğer Menkul Kıymetler'],
  ['3010', '-', 2, '8. Menkul Kıymetler İhraç Farkı (-)'],
  ['3011', '+', 2, '9. Diğer Mali Borçlar'],
  ['3012', '+', 1, 'B. Ticari Borçlar'],
  ['3013', '+', 2, '1. Satıcılar'],
  ['3014', '+', 2, '2. Borç Senetleri'],
  ['3015', '-', 2, '3. Borç Senetleri Reeskontu (-)'],
  ['3016', '+', 2, '4. Alınan Depozito ve Teminatlar'],
  ['3017', '+', 2, '5. Diğer Ticari Borçlar'],
  ['3018', '+', 1, 'C. Diğer Borçlar'],
  ['3019', '+', 2, '1. Ortaklara Borçlar'],
  ['3020', '+', 2, '2. İştiraklere Borçlar'],
  ['3021', '+', 2, '3. Bağlı Ortaklıklara Borçlar'],
  ['3022', '+', 2, '4. Personele Borçlar'],
  ['3023', '+', 2, '5. Diğer Çeşitli Borçlar'],
  ['3024', '-', 2, '6. Diğer Borç Senetleri Reeskontu (-)'],
  ['3025', '+', 1, 'D. Alınan Avanslar'],
  ['3026', '+', 2, '1. Alınan Sipariş Avansları'],
  ['3027', '+', 2, '2. Alınan Diğer Avanslar'],
  ['3028', '+', 1, 'E.Yıllara Yaygın İnşaat ve Onarım Hakedişleri'],
  ['3029', '+', 2, '1. Yıllara Yaygın İnşaat ve Onarım Hakediş Bedelleri'],
  ['3030', '+', 2, '2. Yıllara Yaygın İnşaat Enflasyon Düzeltme Hesabı'],
  ['3031', '+', 1, 'F.Ödenecek Vergi ve Diğer Yükümlülükler'],
  ['3032', '+', 2, '1. Ödenecek Vergi ve Fonlar'],
  ['3033', '+', 2, '2. Ödenecek Sosyal Güvenlik Kesintileri'],
  ['3034', '+', 2, '3. Vadesi Geçmiş Ertelenmiş veya Taksitlendirilmiş Vergi ve Diğer Yükümlülükler'],
  ['3035', '+', 2, '4. Ödenecek Diğer Yükümlülükler'],
  ['3036', '+', 1, 'G. Borç ve Gider Karşılıkları'],
  ['3037', '+', 2, '1. Dönem Karı Vergi ve Diğer Yasal Yükümlülük Karşılıkları'],
  ['3038', '-', 2, '2. Dönem Karının Peşin Ödenen Vergi ve Diğer Yükümlülükleri (-)'],
  ['3039', '+', 2, '3. Kıdem Tazmninatı Karşılığı'],
  ['3040', '+', 2, '4. Maliyet Giderleri Karşılığı'],
  ['3041', '+', 2, '5. Diğer Borç ve Gider Karşılıkları'],
  ['3042', '+', 1, 'H. Gelecek Aylara Ait Gelirler ve Gider Tahakkukları'],
  ['3043', '+', 2, '1. Gelecek Aylara Ait Gelirler'],
  ['3044', '+', 2, '2. Gider Tahakkukları'],
  ['3045', '+', 1, 'I. Diğer Kısa Vadeli Yabancı Kaynaklar'],
  ['3046', '+', 2, '1. Hesaplanan KDV'],
  ['3047', '+', 2, '2. Diğer KDV'],
  ['3048', '+', 2, '3. Merkez ve Şubeler Cari Hesabı'],
  ['3049', '+', 2, '4. Sayım ve Tesellüm Fazlaları'],
  ['3050', '+', 2, '5. Diğer Çeşitli Yabancı Kaynaklar'],
  ['3051', '+', 0, 'IV. Uzun Vadeli Yabancı Kaynaklar'],
  ['3052', '+', 1, 'A. Mali Borçlar'],
  ['3053', '+', 2, '1. Banka Kredileri'],
  ['3054', '+', 2, '2. Finansal Kiralama İşlemlerinden Borçlar'],
  ['3055', '-', 2, '3. Ertelenmiş Finansal Kiralama Borçlanma Maliyetleri (-)'],
  ['3056', '+', 2, '4. Çıkarılmış Tahviller'],
  ['3057', '+', 2, '5. Çıkarılmış Diğer Menkul Kıymetler'],
  ['3058', '-', 2, '6. Menkul Kıymetler İhraç Farkı (-)'],
  ['3059', '+', 2, '7. Diğer Mali Borçlar'],
  ['3060', '+', 1, 'B. Ticari Borçlar'],
  ['3061', '+', 2, '1. Satıcılar'],
  ['3062', '+', 2, '2. Borç Senetleri'],
  ['3063', '-', 2, '3. Borç Senetleri Reeskontu (-)'],
  ['3064', '+', 2, '4. Alınan Depozito ve Teminatlar'],
  ['3065', '+', 2, '5. Diğer Ticari Borçlar'],
  ['3066', '+', 1, 'C. Diğer Borçlar'],
  ['3067', '+', 2, '1. Ortaklara Borçlar'],
  ['3068', '+', 2, '2. İştiraklere Borçlar'],
  ['3069', '+', 2, '3. Bağlı Ortaklıklara Borçlar'],
  ['3070', '+', 2, '4. Diğer Çeşitli Borçlar'],
  ['3071', '-', 2, '5. Diğer Borç Senetleri Reeskontu (-)'],
  ['3072', '+', 2, '6. Kamuya Olan Ertelenmiş veya Taksitlendirilmiş Borçlar'],
  ['3073', '+', 1, 'D. Alınan Avanslar'],
  ['3074', '+', 2, '1. Alınan Sipariş Avansları'],
  ['3075', '+', 2, '2. Alınan Diğer Avanslar'],
  ['3076', '+', 1, 'E. Borç ve Gider Karşılıkları'],
  ['3077', '+', 2, '1. Kıdem Tazminatı Karşılıkları'],
  ['3078', '+', 2, '2. Diğer Borç ve Gider Karşılıkları'],
  ['3079', '+', 1, 'F. Gelecek Yıllara Ait Gelirler ve Gider Tahakkukları'],
  ['3080', '+', 2, '1. Gelecek Yıllara Ait Gelirler'],
  ['3081', '+', 2, '2. Gider Tahakkukları'],
  ['3082', '+', 1, 'G. Diğer Uzun Vadeli Yabancı Kaynaklar'],
  ['3083', '+', 2, '1. Gelecek Yıllara Ertlenen veya Terkin Edilen KDV'],
  ['3084', '+', 2, '2. Tesise Katılma Payları'],
  ['3085', '+', 2, '3. Diğer Çeşitli Uzun Vadeli Yabancı Kaynaklar Toplamı'],
  ['3086', '+', 0, 'V. Öz Kaynaklar'],
  ['3087', '+', 1, 'A. Ödenmiş Sermaye'],
  ['3088', '+', 2, '1. Sermaye'],
  ['3089', '-', 2, '2. Ödenmemiş Sermaye (-)'],
  ['3090', '+', 2, '3. Sermaye Düzeltmesi Olumlu Farkları'],
  ['3091', '-', 2, '4. Sermaye Düzeltmesi Olumsuz Farkları(-)'],
  ['3092', '+', 1, 'B. Sermaye Yedekleri'],
  ['3093', '+', 2, '1. Hisse Senedi İhraç Primleri'],
  ['3094', '+', 2, '2. Hisse Senedi İptal Karları'],
  ['3095', '+', 2, '3. Maddi Duran Varlık Yeniden Değerleme Artışları'],
  ['3096', '+', 2, '4. İştirakler Yeniden Değerleme Artışları'],
  ['3097', '+', 2, '5. Diğer Sermaye Yedekleri'],
  ['3112', '+', 2, '6. Kayda Alınan Emtia Özel Karşılık Hesabı'],
  ['3113', '+', 2, '7. Demirbaş Makine ve Teçhizat Özel Karşılık Hesabı'],
  ['3098', '+', 1, 'C. Kar Yedekleri'],
  ['3099', '+', 2, '1. Yasal Yedekler'],
  ['3100', '+', 2, '2. Statü Yedekleri'],
  ['3101', '+', 2, '3. Olağanüstü Yedekler'],
  ['3102', '+', 2, '4. Diğer Kar Yedekleri'],
  ['3103', '+', 2, '5. Özel Fonlar'],
  ['3104', '+', 1, 'D. Geçmiş Yıl Karları'],
  ['3105', '+', 2, '1. Geçmiş Yıl Karları'],
  ['3106', '-', 1, 'E. Geçmiş Yıllar Zararları (-)'],
  ['3107', '+', 2, '1. Geçmiş Yıllar Zararları (-)'],
  ['3108', '+', 1, 'F. Dönem Net Karı (zararı)'],
  ['3109', '+', 2, '1. Dönem Net Karı'],
  ['3110', '-', 2, '2. Dönem Net Zararı (-)'],
  ['3111', '+', 0, 'PASİF TOPLAMI'],
];
export const GELIR_TABLOSU: readonly GibSatiri[] = [
  ['5001', '+', 0, 'A. Brüt Satışlar'],
  ['5002', '+', 2, '1. Yurtiçi Satışlar'],
  ['5003', '+', 2, '2. Yurtdışı Satışlar'],
  ['5004', '+', 2, '3. Diğer Gelirler'],
  ['5005', '-', 0, 'B. Satış İndirimleri (-)'],
  ['5006', '+', 2, '1. Satıştan İadeler (-)'],
  ['5007', '+', 2, '2. Satış İskontoları (-)'],
  ['5008', '+', 2, '3. Diğer İndirimler (-)'],
  ['5009', '+', 0, 'C.Net Satışlar'],
  ['5010', '-', 0, 'D. Satışların Maliyeti (-)'],
  ['5011', '+', 2, '1. Satılan Mamuller Maliyeti (-)'],
  ['5012', '+', 2, '2. Satılan Ticari Mallar Maliyeti (-)'],
  ['5013', '+', 2, '3. Satılan Hizmet Maliyeti (-)'],
  ['5014', '+', 2, '4. Diğer Satışların Maliyeti (-)'],
  ['5015', '+', 0, 'Brüt Satış Karı veya Zararı'],
  ['5016', '-', 0, 'E. Faaliyet Giderleri (-)'],
  ['5017', '+', 2, '1. Araştırma ve Geliştirme Giderleri (-)'],
  ['5018', '+', 2, '2. Pazarlama, Satış ve Dağıtım Giderleri (-)'],
  ['5019', '+', 2, '3. Genel Yönetim Giderleri (-)'],
  ['5020', '+', 0, 'Faaliyet Karı veya Zararı'],
  ['5021', '+', 0, 'F. Diğer Faaliyetlerden Olağan Gelir ve Karlar'],
  ['5022', '+', 2, '1. İştiraklerden Temettü Gelirleri'],
  ['5023', '+', 2, '2. Bağlı Ortaklıklardan Temettü Gelirleri'],
  ['5024', '+', 2, '3. Faiz Gelirleri'],
  ['5025', '+', 2, '4. Komisyon Gelirleri'],
  ['5026', '+', 2, '5. Konusu Kalmayan Karşılıklar'],
  ['5027', '+', 2, '6. Menkul Kıymet Satış Karları'],
  ['5028', '+', 2, '7. Kambiyo Karları'],
  ['5029', '+', 2, '8. Reeskont Faiz Gelirleri'],
  ['5030', '+', 2, '9. Enflasyon Düzeltmesi Karları'],
  ['5053', '+', 2, '10. Diğer Olağan Gelir ve Karlar'],
  ['5031', '-', 0, 'G. Diğer Faaliyetlerden Olağan Gider ve Zararlar (-)'],
  ['5032', '+', 2, '1. Komisyon Giderleri (-)'],
  ['5033', '+', 2, '2. Karşılık Giderleri (-)'],
  ['5034', '+', 2, '3. Menkul Kıymet Satış Zararları (-)'],
  ['5035', '+', 2, '4. Kambiyo Zararları (-)'],
  ['5036', '+', 2, '5. Reeskont Faiz Giderleri (-)'],
  ['5037', '+', 2, '6. Enflasyon Düzeltmesi Zararları (-)'],
  ['5038', '+', 2, '7. Diğer Olağan Gider ve Zararlar (-)'],
  ['5039', '-', 0, 'H. Finansman Giderleri (-)'],
  ['5040', '+', 2, '1. Kısa Vadeli Borçlanma Giderleri (-)'],
  ['5041', '+', 2, '2. Uzun Vadeli Borçlanma Giderleri (-)'],
  ['5042', '+', 0, 'Olağan Kar veya Zarar'],
  ['5043', '+', 0, 'I. Olağan Dışı Gelir ve Karlar'],
  ['5044', '+', 2, '1. Önceki Dönem Gelir ve Karları'],
  ['5045', '+', 2, '2. Diğer Olağandışı Gelir ve Karlar'],
  ['5046', '-', 0, 'J. Olağandışı Gider ve Zararlar (-)'],
  ['5047', '+', 2, '1. Çalışmayan Kısım Gider ve Zararları (-)'],
  ['5048', '+', 2, '2. Önceki Dönem Gider ve Zararları (-)'],
  ['5049', '+', 2, '3. Diğer Olağandışı Gider ve Zararlar (-)'],
  ['5050', '+', 0, 'Dönem Karı veya Zararı'],
  ['5051', '-', 0, 'K. Dönem Karı, Vergi ve Diğer Yasal Yükümlülük Karşılıkları (-)'],
  ['5052', '+', 0, 'Dönem Net Karı veya Zararı'],
];

/** Tek Düzen Hesap Planı ana hesabı → ayrıntılı bilanço kalem kodu. Karşı (eksi) hesaplar "(-)" kalemlere gider. */
export const TDHP_BILANCO: Readonly<Record<string, string>> = {
  100: '1003', 101: '1004', 102: '1005', 103: '1006', 108: '1007',
  110: '1009', 111: '1010', 112: '1011', 118: '1012', 119: '1013',
  120: '1015', 121: '1016', 122: '1017', 124: '1018', 126: '1019', 127: '1020', 128: '1021', 129: '1022',
  131: '1024', 132: '1025', 133: '1026', 135: '1027', 136: '1028', 137: '1029', 138: '1030', 139: '1031',
  150: '1033', 151: '1034', 152: '1035', 153: '1036', 157: '1037', 158: '1038', 159: '1039',
  170: '1041', 171: '1041', 172: '1041', 173: '1041', 174: '1041', 175: '1041', 176: '1041', 177: '1041', 178: '1042', 179: '1043',
  180: '1045', 181: '1046',
  190: '1048', 191: '1049', 192: '1050', 193: '1051', 195: '1052', 196: '1053', 197: '1054', 198: '1055', 199: '1056',
  220: '1059', 221: '1060', 222: '1061', 224: '1062', 226: '1063', 229: '1064',
  231: '1066', 232: '1067', 233: '1068', 235: '1069', 236: '1070', 237: '1071', 239: '1072',
  240: '1074', 241: '1075', 242: '1076', 243: '1077', 244: '1078', 245: '1079', 246: '1080', 247: '1081', 248: '1082', 249: '1083',
  250: '1085', 251: '1086', 252: '1087', 253: '1088', 254: '1089', 255: '1090', 256: '1091', 257: '1092', 258: '1093', 259: '1094',
  260: '1096', 261: '1097', 262: '1098', 263: '1099', 264: '1100', 267: '1101', 268: '1102', 269: '1103',
  271: '1105', 272: '1106', 277: '1107', 278: '1108', 279: '1109',
  280: '1111', 281: '1112',
  291: '1114', 292: '1115', 293: '1116', 294: '1117', 295: '1118', 297: '1119', 298: '1120', 299: '1121',
  300: '3003', 301: '3004', 302: '3005', 303: '3006', 304: '3007', 305: '3008', 306: '3009', 308: '3010', 309: '3011',
  320: '3013', 321: '3014', 322: '3015', 326: '3016', 329: '3017',
  331: '3019', 332: '3020', 333: '3021', 335: '3022', 336: '3023', 337: '3024',
  340: '3026', 349: '3027', 350: '3029', 358: '3030',
  360: '3032', 361: '3033', 368: '3034', 369: '3035',
  370: '3037', 371: '3038', 372: '3039', 373: '3040', 379: '3041',
  380: '3043', 381: '3044',
  391: '3046', 392: '3047', 393: '3048', 397: '3049', 399: '3050',
  400: '3053', 401: '3054', 402: '3055', 405: '3056', 407: '3057', 408: '3058', 409: '3059',
  420: '3061', 421: '3062', 422: '3063', 426: '3064', 429: '3065',
  431: '3067', 432: '3068', 433: '3069', 436: '3070', 437: '3071', 438: '3072',
  440: '3074', 449: '3075', 472: '3077', 479: '3078', 480: '3080', 481: '3081',
  492: '3083', 493: '3084', 499: '3085',
  500: '3088', 501: '3089', 502: '3090', 503: '3091',
  520: '3093', 521: '3094', 522: '3095', 523: '3096', 529: '3097',
  540: '3099', 541: '3100', 542: '3101', 548: '3102', 549: '3103',
  570: '3105', 580: '3107', 590: '3109', 591: '3110',
};
/** Eşlenmeyen ya da ters bakiyeli tutarların gideceği "diğer" kalemler. */
const DIGER_AKTIF = '1055', DIGER_PASIF = '3050';

/** Gelir tablosu: 6 grubu ana hesap (3 hane), 7/A grubu iki haneyle (yansıtılmamış maliyet). */
export const TDHP_GELIR: Readonly<Record<string, string>> = {
  600: '5002', 601: '5003', 602: '5004', 610: '5006', 611: '5007', 612: '5008',
  620: '5011', 621: '5012', 622: '5013', 623: '5014', 630: '5017', 631: '5018', 632: '5019',
  640: '5022', 641: '5023', 642: '5024', 643: '5025', 644: '5026', 645: '5027', 646: '5028', 647: '5029', 648: '5030', 649: '5053',
  653: '5032', 654: '5033', 655: '5034', 656: '5035', 657: '5036', 658: '5037', 659: '5038',
  660: '5040', 661: '5041', 671: '5044', 679: '5045', 680: '5047', 681: '5048', 689: '5049', 691: '5051',
  75: '5017', 76: '5018', 77: '5019', 78: '5040', 71: '5019', 72: '5019', 73: '5019', 74: '5019',
};
/** Alacak bakiyeli (gelir) kalemler: tutar = −bakiye. */
const GELIR_KALEMLERI = new Set(['5002', '5003', '5004', '5022', '5023', '5024', '5025', '5026', '5027', '5028', '5029', '5030', '5053', '5044', '5045']);

export interface GibTablo { satirlar: Map<string, Kurus>; uyarilar: string[] }

const ekle = (m: Map<string, Kurus>, k: string, v: Kurus) => m.set(k, (m.get(k) ?? 0n) + v);

/** Kalemlerden grup, bölüm ve toplam satırlarını üretir (BDP'deki toplama sırası). Sıfır satırlar yazılmaz, toplam hep yazılır. */
function topla(tablo: readonly GibSatiri[], kalem: Map<string, Kurus>): Map<string, Kurus> {
  const m = new Map<string, Kurus>();
  let bolum: string | undefined, grup: string | undefined;
  const isaret = new Map(tablo.map(([k, i]) => [k, i === '-' ? -1n : 1n]));
  const bolumler: string[] = [];
  for (const [kod, , d] of tablo) {
    if (d === 0) { if (/TOPLAMI$/.test(tablo.find(x => x[0] === kod)![3])) continue; bolum = kod; grup = undefined; bolumler.push(kod); m.set(kod, 0n); }
    else if (d === 1) { grup = kod; m.set(kod, 0n); }
    else {
      const v = kalem.get(kod) ?? 0n; m.set(kod, v);
      const ust = grup ?? bolum!; ekle(m, ust, isaret.get(kod)! * v);
    }
  }
  // grupları bölümlere ekle
  bolum = undefined;
  for (const [kod, , d] of tablo) {
    if (d === 0) bolum = kod;
    else if (d === 1) ekle(m, bolum!, isaret.get(kod)! * m.get(kod)!);
  }
  const toplam = tablo.find(x => /TOPLAMI$/.test(x[3]))![0];
  m.set(toplam, bolumler.reduce((a, b) => a + isaret.get(b)! * m.get(b)!, 0n));
  for (const [k, v] of [...m]) if (v === 0n && k !== toplam) m.delete(k);
  return m;
}

/** Kalemin üst satırlarla birlikte toplama etkisi (+1 / −1): "(-)" kalem ya da "(-)" grubun altındaki kalem. */
function etkiliIsaret(tablo: readonly GibSatiri[], kod: string): bigint {
  const i = tablo.findIndex(x => x[0] === kod);
  let s = tablo[i]![1] === '-' ? -1n : 1n;
  for (let j = i - 1; j >= 0; j--) if (tablo[j]![2] < tablo[i]![2]) { if (tablo[j]![2] === 1 && tablo[j]![1] === '-') s = -s; break; }
  return s;
}

/**
 * Defter bilançosunu (maliTablolar.bilanco) GİB ayrıntılı bilanço kodlarına çevirir. Ters bakiyeli hesap karşı tarafın
 * "diğer" kalemine alınır (aktifte eksi → 3050, pasifte eksi → 1055) ve uyarılır; eşlenmeyen hesap aynı tarafın "diğer" kalemine gider.
 */
export function gibBilanco(b: Bilanco, gecHesapVar = false): { aktif: GibTablo; pasif: GibTablo } {
  const ua: string[] = [], up: string[] = [];
  const ka = new Map<string, Kurus>(), kp = new Map<string, Kurus>();
  const yerlestir = (taraf: 'aktif' | 'pasif', kod: string, ad: string, tutar: Kurus) => {
    const tablo = taraf === 'aktif' ? BILANCO_AKTIF : BILANCO_PASIF, u = taraf === 'aktif' ? ua : up;
    let g = TDHP_BILANCO[kod];
    if (!g || (g === '1123' && !gecHesapVar)) { g = taraf === 'aktif' ? DIGER_AKTIF : DIGER_PASIF; u.push(`${kod} ${ad}: GİB kalemiyle eşlenemedi, "${taraf === 'aktif' ? 'Diğer Çeşitli Dönen Varlıklar' : 'Diğer Çeşitli Yabancı Kaynaklar'}" satırına yazıldı.`); }
    const v = etkiliIsaret(tablo, g) * tutar;
    if (v < 0n) {
      const karsi = taraf === 'aktif' ? DIGER_PASIF : DIGER_AKTIF;
      (taraf === 'aktif' ? kp : ka).set(karsi, ((taraf === 'aktif' ? kp : ka).get(karsi) ?? 0n) - v);
      u.push(`${kod} ${ad} ters bakiye veriyor; tutar karşı tarafın "diğer" satırına alındı. Mali müşavir doğru kaleme (ör. eksi banka → 300 Banka Kredileri) almalı.`);
      return;
    }
    ekle(taraf === 'aktif' ? ka : kp, g, v);
  };
  for (const s of b.aktif) yerlestir('aktif', s.kod, s.ad, s.tutar);
  for (const s of b.pasif) yerlestir('pasif', s.kod, s.ad, s.tutar);
  return { aktif: { satirlar: topla(BILANCO_AKTIF, ka), uyarilar: ua }, pasif: { satirlar: topla(BILANCO_PASIF, kp), uyarilar: up } };
}

/** Dönem gelir tablosu (bas..bit, kapanış fişleri hariç) GİB TDHP gelir tablosu kodlarıyla. */
export function gibGelirTablosu(fisler: readonly Fis[], bas: string, bit: string): GibTablo {
  const uyarilar: string[] = [];
  const kalem = new Map<string, Kurus>();
  const bakiye = new Map<string, Kurus>();
  for (const f of fisler) if (f.tarih >= bas && f.tarih <= bit && !f.kaynakBelge?.startsWith('KAPANIS-')) for (const s of f.satirlar) {
    if (!/^[67]/.test(s.hesap)) continue;
    const k = s.hesap.startsWith('7') ? s.hesap.slice(0, 2) : s.hesap.slice(0, 3);
    bakiye.set(k, (bakiye.get(k) ?? 0n) + s.borc - s.alacak);
  }
  for (const [k, v] of [...bakiye].sort(([a], [c]) => a.localeCompare(c))) {
    if (!v || k === '690' || k === '692' || k === '79') continue;
    let g = TDHP_GELIR[k];
    if (!g) { g = /^6[0-2]/.test(k) || /^6[4]/.test(k) ? (k.startsWith('64') ? '5053' : '5004') : /^6[5]/.test(k) ? '5038' : /^6[7]/.test(k) ? '5045' : '5049'; uyarilar.push(`${k} hesabı GİB gelir tablosunda eşlenemedi, "${GELIR_TABLOSU.find(x => x[0] === g)![3]}" satırına yazıldı.`); }
    if (/^7[1-4]$/.test(k)) uyarilar.push(`${k} grubu maliyet hesapları dönem sonunda yansıtılmamış (${k}1/${k}2); genel yönetim giderine yazıldı. Yansıtma kaydını yapın.`);
    ekle(kalem, g, GELIR_KALEMLERI.has(g) ? -v : v);
  }
  for (const [g, v] of kalem) if (v < 0n) uyarilar.push(`Gelir tablosu ${g} (${GELIR_TABLOSU.find(x => x[0] === g)![3].replace(/^\.\s*/, '')}) ters bakiye veriyor; eksi yazıldı.`);
  // Gruplar ve ara toplamlar (BDP hesaplaAyrintiliGelirTablosu sırası)
  const m = new Map<string, Kurus>(kalem);
  let grup: string | undefined;
  for (const [kod, , d] of GELIR_TABLOSU) {
    if (d === 0) grup = ['5001', '5005', '5010', '5016', '5021', '5031', '5039', '5043', '5046', '5051'].includes(kod) ? kod : undefined;
    else if (grup) ekle(m, grup, m.get(kod) ?? 0n);
  }
  const v = (k: string) => m.get(k) ?? 0n;
  m.set('5051', v('5051'));
  m.set('5009', v('5001') - v('5005'));
  m.set('5015', v('5009') - v('5010'));
  m.set('5020', v('5015') - v('5016'));
  m.set('5042', v('5020') + v('5021') - v('5031') - v('5039'));
  m.set('5050', v('5042') + v('5043') - v('5046'));
  m.set('5052', v('5050') - v('5051'));
  for (const [k, x] of [...m]) if (x === 0n && k !== '5052') m.delete(k);
  const sirali = new Map<string, Kurus>();
  for (const [kod] of GELIR_TABLOSU) if (m.has(kod)) sirali.set(kod, m.get(kod)!);
  return { satirlar: sirali, uyarilar };
}
