import type { Mevzuat } from './tipler.ts';

/**
 * Programın dayandığı mevzuat. Madde numaraları ikincil kaynaklardan derlendi;
 * hepsi resmî metinle karşılaştırılana kadar dogrulandi: false kalır.
 * Rakamlar burada değil, src/cekirdek/kurallar.ts içindeki yürürlük tarihli tablolarda durur.
 */
const liste: Mevzuat[] = [
  { kimlik: 'KVK-32-C', ad: '5520 sayılı Kurumlar Vergisi Kanunu madde 32/C (7524 sayılı Kanunla eklendi)', kisa: 'KVK 32/C', belirledigi: 'Yurt içi asgari kurumlar vergisi', dogrulandi: false },
  { kimlik: 'GVK-120', ad: 'GVK madde 120', kisa: 'GVK 120', belirledigi: 'Geçici vergi dönemleri, oranı ve mahsubu', dogrulandi: false },
  { kimlik: 'AATUHK-51', ad: '6183 sayılı Amme Alacaklarının Tahsil Usulü Hakkında Kanun madde 51', kisa: '6183 m. 51', belirledigi: 'Vadesinde ödenmeyen vergiye gecikme zammı', dogrulandi: false },
  { kimlik: 'GVK-67-68', ad: 'GVK madde 67-68', kisa: 'GVK 67-68', belirledigi: 'Serbest meslek kazancının tahsil esasıyla tespiti ve indirilecek giderler', dogrulandi: false },
  { kimlik: 'TTK-64', ad: 'TTK madde 64-88', kisa: 'TTK 64', belirledigi: 'Ticari defterler, envanter ve finansal tabloların düzenlenmesi', dogrulandi: false },
  { kimlik: 'VUK-274-275', ad: 'VUK madde 274-275', kisa: 'VUK 274', belirledigi: 'Emtianın maliyet bedeliyle değerlenmesi ve maliyet yöntemleri', dogrulandi: false },
  { kimlik: 'VUK-186', ad: 'VUK madde 185-188', kisa: 'VUK 186', belirledigi: 'Envanter çıkarma ve sayım', dogrulandi: false },
  { kimlik: 'ILK-IS-ODEME', ad: '6493 sayılı Ödeme ve Menkul Kıymet Mutabakat Sistemleri Kanunu ve 5464 sayılı Banka Kartları ve Kredi Kartları Kanunu', kisa: '5464 / 6493', belirledigi: 'POS, kredi kartı ve ödeme hizmetleri', dogrulandi: false },
  { kimlik: 'CEK-KANUNU', ad: '5941 sayılı Çek Kanunu', kisa: '5941', belirledigi: 'Çekin karşılıksız çıkması, ibraz süreleri ve karekodlu çek', dogrulandi: false },
  { kimlik: 'E-SMM', ad: 'e-Serbest Meslek Makbuzu (VUK GT 509)', kisa: 'e-SMM', belirledigi: 'Serbest meslek makbuzunun elektronik düzenlenmesi', dogrulandi: false },
  { kimlik: 'E-IRSALIYE', ad: 'e-İrsaliye (VUK GT 509)', kisa: 'e-İrsaliye', belirledigi: 'Sevk irsaliyesinin elektronik düzenlenmesi', dogrulandi: false },
  { kimlik: 'TTK-ARSIV', ad: 'TTK madde 82', kisa: 'TTK 82', belirledigi: 'Ticari defter ve belgelerin 10 yıl saklanması', dogrulandi: false },
  { kimlik: 'VUK-MUK-257', ad: 'VUK mükerrer madde 257', kisa: 'VUK mük. 257', belirledigi: 'Bilgi işlem ve elektronik kayıt düzeni; vergi incelemesinde verinin sunulması', dogrulandi: false },
  // Vergi Usul Kanunu (213)
  { kimlik: 'VUK', ad: '213 sayılı Vergi Usul Kanunu', kisa: 'VUK', belirledigi: 'Defter tutma, belge düzeni, değerleme, saklama ve cezalar', dogrulandi: false },
  { kimlik: 'VUK-177', ad: 'VUK madde 177', kisa: 'VUK 177', belirledigi: 'Bilanço esasına tabi olma sınırları (işletme defteri mi bilanço mu)', dogrulandi: false },
  { kimlik: 'VUK-178-180', ad: 'VUK madde 178-180', kisa: 'VUK 178-180', belirledigi: 'İkinci sınıf tüccarlar, işletme hesabı esası ve sınıf değiştirme', dogrulandi: false },
  { kimlik: 'VUK-210', ad: 'VUK madde 210', kisa: 'VUK 210', belirledigi: 'Serbest meslek kazanç defteri', dogrulandi: false },
  { kimlik: 'VUK-215-219', ad: 'VUK madde 215 ve 219', kisa: 'VUK 215, 219', belirledigi: 'Kayıt nizamı ve kayıt zamanı: yevmiye maddelerinin tarih sırasıyla ve müteselsil numarayla kaydı', dogrulandi: false },
  { kimlik: 'VUK-229-232', ad: 'VUK madde 229-232', kisa: 'VUK 229-232', belirledigi: 'Fatura tanımı, zorunlu bilgileri ve fatura düzenleme sınırı', dogrulandi: false },
  { kimlik: 'VUK-231-5', ad: 'VUK madde 231/5', kisa: 'VUK 231/5', belirledigi: 'Faturanın teslimden itibaren 7 gün içinde düzenlenmesi', dogrulandi: false },
  { kimlik: 'VUK-253', ad: 'VUK madde 253', kisa: 'VUK 253', belirledigi: 'Defter ve belgelerin 5 yıl saklanması', dogrulandi: false },
  { kimlik: 'VUK-323', ad: 'VUK madde 323', kisa: 'VUK 323', belirledigi: 'Şüpheli alacak karşılığı', dogrulandi: false },
  { kimlik: 'VUK-353', ad: 'VUK madde 353', kisa: 'VUK 353', belirledigi: 'Belge düzenini bozan durumlarda özel usulsüzlük cezası', dogrulandi: false },
  { kimlik: 'VUK-MUK-242', ad: 'VUK mükerrer madde 242 ve 257', kisa: 'VUK mük. 242', belirledigi: 'Elektronik belge, defter ve kayıt düzenleme yetkisi', dogrulandi: false },
  { kimlik: 'VUK-280', ad: 'VUK madde 280', kisa: 'VUK 280', belirledigi: 'Dövizli işlemlerin değerlemesi ve kur farkı', dogrulandi: false },
  { kimlik: 'VUK-GT-509', ad: 'VUK Genel Tebliği Sıra No 509', kisa: 'VUK GT 509', belirledigi: 'e-Fatura, e-Arşiv, e-İrsaliye, e-SMM, e-Müstahsil zorunlulukları ve uygulama esasları', dogrulandi: false },
  { kimlik: 'VUK-GT-588', ad: 'VUK Genel Tebliği Sıra No 588', kisa: 'VUK GT 588', belirledigi: '2026 yılı had ve tutarları (fatura sınırı, doğrudan gider, şüpheli alacak vb.)', dogrulandi: false },
  { kimlik: 'VUK-GT-565', ad: 'VUK Genel Tebliği Sıra No 565', kisa: 'Ba-Bs kaldırıldı', belirledigi: 'Eylül 2024 ve sonraki dönemler için Form Ba ve Bs verilmemesi (RG 25.09.2024/32673)', dogrulandi: false },
  { kimlik: 'VUK-GT-396', ad: 'VUK Genel Tebliği Sıra No 396 ve değişiklikleri', kisa: 'Ba-Bs', belirledigi: 'Mal ve hizmet alış-satış bildirim formları (Ba-Bs); Ağustos 2024 ve önceki dönemler için', dogrulandi: false },
  { kimlik: 'E-DEFTER', ad: 'Elektronik Defter Genel Tebliği (Sıra No 1) ve e-Defter uygulama kılavuzları', kisa: 'e-Defter GT', belirledigi: 'e-Defter oluşturma, berat yükleme süreleri ve saklama', dogrulandi: false },
  { kimlik: 'DBS', ad: 'Defter Beyan Sistemi düzenlemeleri', kisa: 'DBS', belirledigi: 'İşletme defteri ve serbest meslek kazanç defteri tutanların kayıt ve beyan sistemi', dogrulandi: false },
  { kimlik: 'UBL-TR', ad: 'GİB UBL-TR 1.2.1 paket ve kılavuzları', kisa: 'UBL-TR', belirledigi: 'e-Fatura ve e-Arşiv XML formatı, doğrulama kuralları, yuvarlama', dogrulandi: false },

  { kimlik: 'VUK-313', ad: 'VUK madde 313-321', kisa: 'VUK 313', belirledigi: 'Amortisman ve doğrudan gider yazma sınırı', dogrulandi: false },
  { kimlik: 'VUK-MUK-298', ad: 'VUK mükerrer madde 298', kisa: 'VUK mük. 298', belirledigi: 'Enflasyon düzeltmesi (Yİ-ÜFE)', dogrulandi: false },
  { kimlik: 'VUK-SIRKULER', ad: 'VUK sirkülerleri (ör. VUK-198/2026-4)', kisa: 'VUK sirküler', belirledigi: 'Süre uzatmaları ve uygulama açıklamaları', dogrulandi: false },
  { kimlik: 'NACE-KDV', ad: 'GİB duyurusu: NACE koduna uygun KDV oranı ve alıcı sicil kontrolü', kisa: 'NACE kontrolü', belirledigi: 'e-Faturada faaliyet koduna göre KDV oranı kontrolü (01.04.2026 başlayacaktı, 27.03.2026 duyurusuyla ertelendi), oran kontrolü dışı satış için 555 kodu', dogrulandi: false },
  { kimlik: 'MUHSGK', ad: 'Muhtasar ve prim hizmet beyannamesi düzenlemeleri', kisa: 'MUHSGK', belirledigi: 'Stopaj ve SGK prim bildirimlerinin aylık beyanı', dogrulandi: false },
  { kimlik: 'KVK-15', ad: 'KVK madde 15', kisa: 'KVK 15', belirledigi: 'Kurumların yaptığı ödemelerde vergi kesintisi', dogrulandi: false },
  { kimlik: 'TTK-KIYMETLI-EVRAK', ad: 'TTK kıymetli evrak hükümleri (bono, çek)', kisa: 'TTK çek-bono', belirledigi: 'Çek ve senedin şekil şartları, ibraz ve vade', dogrulandi: false },
  { kimlik: 'VERGI-TAKVIMI', ad: 'GİB vergi takvimi ve süre duyuruları', kisa: 'Vergi takvimi', belirledigi: 'Beyan, ödeme ve berat yükleme tarihleri', dogrulandi: false },

  { kimlik: 'DAMGA', ad: '488 sayılı Damga Vergisi Kanunu', kisa: 'DVK', belirledigi: 'Damga vergisi ve beyanı', dogrulandi: false },
  { kimlik: 'OTV', ad: '4760 sayılı Özel Tüketim Vergisi Kanunu', kisa: 'ÖTVK', belirledigi: 'ÖTV, (IV) sayılı liste beyanı', dogrulandi: false },
  { kimlik: 'GEKAP', ad: '2872 sayılı Çevre Kanunu ek madde 11', kisa: 'GEKAP', belirledigi: 'Geri kazanım katılım payı beyanı', dogrulandi: false },
  { kimlik: 'DBS-532', ad: 'VUK Genel Tebliği Sıra No 532', kisa: 'VUK GT 532', belirledigi: 'Defter Beyan Sisteminde kayıt süreleri', dogrulandi: false },

  // Katma Değer Vergisi Kanunu (3065)
  { kimlik: 'KDVK', ad: '3065 sayılı Katma Değer Vergisi Kanunu', kisa: 'KDVK', belirledigi: 'KDV doğuşu, matrah, indirim ve beyan', dogrulandi: false },
  { kimlik: 'KDVK-9', ad: 'KDVK madde 9', kisa: 'KDVK 9', belirledigi: 'KDV tevkifatı (sorumlu sıfatıyla beyan)', dogrulandi: false },
  { kimlik: 'KDVK-28', ad: 'KDVK madde 28 ve Cumhurbaşkanı kararları', kisa: 'KDVK 28', belirledigi: 'KDV oranları', dogrulandi: false },
  { kimlik: 'KDVK-29-34', ad: 'KDVK madde 29 ve 34', kisa: 'KDVK 29, 34', belirledigi: 'İndirilecek KDV ve indirim için belge şartı, indirim süresi', dogrulandi: false },
  { kimlik: 'KDV-GUT', ad: 'KDV Genel Uygulama Tebliği', kisa: 'KDV GUT', belirledigi: 'Tevkifat oranları ve iş türleri, iade ve istisna uygulaması', dogrulandi: false },

  // Gelir ve Kurumlar Vergisi
  { kimlik: 'GVK', ad: '193 sayılı Gelir Vergisi Kanunu', kisa: 'GVK', belirledigi: 'Ticari kazanç, giderler, gelir vergisi tarifesi', dogrulandi: false },
  { kimlik: 'GVK-40', ad: 'GVK madde 40 ve 68', kisa: 'GVK 40, 68', belirledigi: 'İndirilecek giderler; binek otomobil gider kısıtlaması', dogrulandi: false },
  { kimlik: 'GVK-41', ad: 'GVK madde 41', kisa: 'GVK 41', belirledigi: 'Kabul edilmeyen giderler; finansman gider kısıtlaması', dogrulandi: false },
  { kimlik: 'GVK-94', ad: 'GVK madde 94', kisa: 'GVK 94', belirledigi: 'Vergi kesintisi (stopaj): kira, serbest meslek ödemeleri vb.', dogrulandi: false },
  { kimlik: 'GVK-103', ad: 'GVK madde 103', kisa: 'GVK 103', belirledigi: 'Gelir vergisi tarifesi', dogrulandi: false },
  { kimlik: 'KVK', ad: '5520 sayılı Kurumlar Vergisi Kanunu', kisa: 'KVK', belirledigi: 'Kurum kazancı; KVK 11 kabul edilmeyen indirimler (binek oto, finansman gideri)', dogrulandi: false },

  // Ticaret, sosyal güvenlik, kişisel veri
  { kimlik: 'TTK', ad: '6102 sayılı Türk Ticaret Kanunu', kisa: 'TTK', belirledigi: 'Ticari defterler (md. 64-65) ve 10 yıl saklama (md. 82)', dogrulandi: false },
  { kimlik: 'SGK-5510', ad: '5510 sayılı Sosyal Sigortalar ve Genel Sağlık Sigortası Kanunu', kisa: '5510', belirledigi: 'Bildirge ve belgelerin 10 yıl saklanması', dogrulandi: false },
  { kimlik: 'KVKK', ad: '6698 sayılı Kişisel Verilerin Korunması Kanunu', kisa: 'KVKK', belirledigi: 'Kişisel verinin işlenmesi, saklanması, yurt dışına aktarımı', dogrulandi: false },
  { kimlik: 'THP', ad: 'Muhasebe Sistemi Uygulama Genel Tebliği (Tekdüzen Hesap Planı)', kisa: 'MSUGT', belirledigi: 'Hesap planı ve hesapların işleyişi', dogrulandi: false },
  { kimlik: 'TCMB-KUR', ad: 'TCMB gösterge niteliğindeki döviz kurları', kisa: 'TCMB kuru', belirledigi: 'Dövizli işlemlerde ve değerlemede kullanılan kur', dogrulandi: false },
  { kimlik: 'OZEL-ENTEGRATOR', ad: 'GİB özel entegrasyon izni kılavuzu', kisa: 'Özel entegratör', belirledigi: 'e-Belge entegratörlerinin teknik ve güvenlik şartları', dogrulandi: false },
  // 2026-12-11: akıllı otomasyonlar (nakit sınırı, SGK bildirimi, tebligat, gelen fatura, KKEG, ortak faizi, kur farkı)
  { kimlik: 'VUK-MUK-355', ad: 'VUK mükerrer madde 355 ve VUK Genel Tebliği Sıra No 459 (GT 575 ile değişik)', kisa: 'VUK mük. 355', belirledigi: 'Tahsilat ve ödemelerin banka ya da PTT ile belgelendirilmesi; 30.000 TL sınırı ve özel usulsüzlük cezası', dogrulandi: false },
  // 2026-12-14: SGK prim teşvikleri (bordro.tesvik)
  { kimlik: 'ISKUR-4447-G10', ad: '4447 sayılı İşsizlik Sigortası Kanunu geçici madde 10 (6111 sayılı Kanunla)', kisa: '4447 geç. 10 (6111)', belirledigi: 'Genç, kadın ve mesleki belge sahibi istihdamında işveren hissesinin Fondan karşılanması, süreler', dogrulandi: false },
  { kimlik: 'IS-4857-30', ad: '4857 sayılı İş Kanunu madde 30', kisa: '4857 m. 30', belirledigi: 'Engelli çalıştırma zorunluluğu ve engelli sigortalının işveren hissesinin alt sınır üzerinden Hazineden karşılanması (14857)', dogrulandi: false },
  { kimlik: 'SGK-5510-G112', ad: '5510 sayılı Kanun geçici madde 109 ve 112', kisa: '5510 geç. 112', belirledigi: 'Asgari ücret desteği: prim gün sayısı başına günlük destek (2025: 33,33 TL, 2026: 42,33 TL)', dogrulandi: false },
  { kimlik: 'VUK-281-285', ad: 'VUK madde 281 ve 285', kisa: 'VUK 281, 285', belirledigi: 'Alacak ve borç senetlerinin reeskontu (iç iskonto, TCMB reeskont faizi)', dogrulandi: false },
  { kimlik: 'IS-1475-14', ad: '1475 sayılı İş Kanunu madde 14 (4857 geçici madde 6 ile yürürlükte)', kisa: '1475 m. 14', belirledigi: 'Kıdem tazminatı hakkı, tutarı ve tavanı', dogrulandi: false },
  { kimlik: 'IS-4857-17', ad: '4857 sayılı İş Kanunu madde 17', kisa: '4857 m. 17', belirledigi: 'Bildirim (ihbar) süreleri ve ihbar tazminatı', dogrulandi: false },
  { kimlik: 'IS-4857-41', ad: '4857 sayılı İş Kanunu madde 41 ve 47, Fazla Çalışma Yönetmeliği', kisa: '4857 m. 41', belirledigi: 'Fazla çalışma ve fazla sürelerle çalışma ücreti, yıllık 270 saat sınırı, genel tatil ücreti', dogrulandi: false },
  { kimlik: 'GVK-25', ad: 'GVK madde 25/7', kisa: 'GVK 25/7', belirledigi: 'Kıdem tazminatının gelir vergisinden istisnası', dogrulandi: false },
  { kimlik: 'TTK-519', ad: 'TTK madde 519 ve 608-610', kisa: 'TTK 519', belirledigi: 'Yasal yedek akçeler (1. ve 2. tertip) ve kâr payı dağıtımı', dogrulandi: false },
  { kimlik: 'IS-4857-53', ad: '4857 sayılı İş Kanunu madde 53-59 ve ek madde 2', kisa: '4857 m. 53', belirledigi: 'Yıllık ücretli izin hakkı ve süresi, izin günlerinin sayımı, ayrılışta kullanılmayan izin ücreti, mazeret izinleri', dogrulandi: false },
  { kimlik: 'IS-4857-32', ad: '4857 sayılı İş Kanunu madde 32 ve 34', kisa: '4857 m. 32', belirledigi: 'Ücretin ödenmesi; avans ve ücretten yapılan kesintiler, ücret ödemenin gecikmesi', dogrulandi: false },
  { kimlik: 'SGK-5510-102', ad: '5510 sayılı Kanun madde 86 ve 102/1-m', kisa: '5510 m. 102/1-m', belirledigi: 'Aylık prim ve hizmet belgesinin ek ve iptal bildirimi; süresinde verilmeyen asıl ve ek belgenin idari para cezası', dogrulandi: false },
  { kimlik: 'SGK-5510-8', ad: '5510 sayılı Kanun madde 8, 9 ve 102', kisa: '5510 m. 8-9', belirledigi: 'İşe giriş ve işten ayrılış bildirgesi süreleri, geç bildirimin idari para cezası', dogrulandi: false },
  { kimlik: 'VUK-107-A', ad: 'VUK madde 107/A, İYUK madde 7, VUK ek madde 1 ve 376, 6183 madde 58', kisa: 'VUK 107/A', belirledigi: 'Elektronik tebligatın tebliğ sayıldığı gün; dava, uzlaşma, ceza indirimi ve ödeme emri süreleri', dogrulandi: false },
  { kimlik: 'TTK-21', ad: 'TTK madde 21/2', kisa: 'TTK 21/2', belirledigi: 'Faturaya 8 gün içinde itiraz edilmezse içeriği kabul edilmiş sayılır', dogrulandi: false },
  { kimlik: 'KVK-11', ad: 'KVK madde 11/1-d ve GVK madde 41', kisa: 'KVK 11', belirledigi: 'Para ve vergi cezaları, gecikme zammı ve faizlerinin gider yazılamaması (KKEG)', dogrulandi: false },
  { kimlik: 'KVK-13', ad: 'KVK madde 13 (transfer fiyatlandırması yoluyla örtülü kazanç dağıtımı)', kisa: 'KVK 13', belirledigi: 'Ortaklara faizsiz borç verilmesinin örtülü kazanç sayılması; emsal faiz (adat) hesabı', dogrulandi: false },
  { kimlik: 'KDVK-24', ad: 'KDVK madde 24/c ve KDV Genel Uygulama Tebliği (kur farkı)', kisa: 'KDVK 24/c', belirledigi: 'Dövizli işlemde tahsilatta doğan kur farkının KDV matrahına girmesi ve kur farkı faturası', dogrulandi: false },
];

export const MEVZUAT: ReadonlyMap<string, Mevzuat> = new Map(liste.map(m => [m.kimlik, m]));
