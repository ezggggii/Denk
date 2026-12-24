import type { KuralTablosuAdi } from '../cekirdek/kurallar.ts';

/**
 * Yasal yükümlülükler: programın uymak zorunda olduğu kurallar.
 * Kaynak: Muhasebe Altyapı Rehberi, "Yasal çerçeve" bölümü ve altyapı ilkeleri.
 * Program bu kuralları kullanıcıya bırakmadan kendisi uygular; ihlal çoğu zaman doğrudan ceza demektir.
 * Her yükümlülük: hangi hizmette uygulandığı, hangi mevzuata dayandığı, hangi kaynaktan okunduğu ve
 * rakamı varsa hangi kural tablosunda durduğu ile bağlıdır. Testler bu bağların kopmadığını kontrol eder.
 */
export interface Yukumluluk {
  kimlik: string;
  /** Kural, düz cümleyle. */
  kural: string;
  /** Program bu kuralı nasıl uygular. */
  programdaKarsiligi: string;
  hizmetler: readonly string[];
  mevzuat: readonly string[];
  kaynaklar: readonly string[];
  /** Rakam veya süre içeriyorsa değerin tutulduğu kural tablosu. */
  kuralTablosu?: KuralTablosuAdi;
  /** Bu kuralı kesinleştirecek araştırma kuyruğu maddeleri. */
  arastirma?: readonly number[];
  /** Program bu kuralı şu an uyguluyor mu? */
  uygulama: 'kodda' | 'planli';
}

export const YUKUMLULUKLER: readonly Yukumluluk[] = [
  {
    kimlik: 'fatura-7-gun', kural: 'Fatura, teslim veya hizmetten itibaren 7 gün içinde düzenlenir. Sayma yöntemi tartışmalı.',
    programdaKarsiligi: 'Satış faturasında teslim tarihi girilince süre kontrol edilir; 7 gün geçmişse fatura yine kesilir (satış kayıt dışı kalmasın) ama uyarı verilir. Planlı: irsaliyesi kesilip faturası kesilmemiş teslimler için 5. günde uyarı, düzenleme tarihi ile imza zamanı ayrı alan, dijital denetimde 7 gün kontrolü.',
    hizmetler: ['fatura.satis', 'satis.siparis-irsaliye', 'rapor.dijital-denetim', 'asistan.mevzuat-uyari'],
    mevzuat: ['VUK-231-5'], kaynaklar: ['alomaliye-7-gun'], kuralTablosu: 'FATURA_SURESI', arastirma: [3], uygulama: 'kodda',
  },
  {
    kimlik: 'fatura-siniri', kural: '2026 fatura düzenleme sınırı 12.000 TL.',
    programdaKarsiligi: 'Perakende fiş ile satışta sınır aşılınca fatura zorunluluğu uyarısı.',
    hizmetler: ['fatura.satis', 'belge.yukle'], mevzuat: ['VUK-229-232', 'VUK-GT-588'], kaynaklar: ['pwc-fatura-siniri', 'alomaliye-vuk-588'],
    kuralTablosu: 'VUK_TUTARLARI', uygulama: 'kodda',
  },
  {
    kimlik: 'dogrudan-gider', kural: 'Doğrudan gider yazılabilecek demirbaş sınırı 2026 için 12.000 TL.',
    programdaKarsiligi: 'Demirbaş alımında "gider mi, amortisman mı" önerisi; amortisman tablosu.',
    hizmetler: ['defter.sabit-kiymet', 'belge.yukle', 'fatura.alis'], mevzuat: ['VUK-313', 'VUK-GT-588'], kaynaklar: ['muhasebetr-had'],
    kuralTablosu: 'VUK_TUTARLARI', uygulama: 'kodda',
  },
  {
    kimlik: 'supheli-alacak', kural: 'Şüpheli alacak sınırı 2026 için 25.000 TL.',
    programdaKarsiligi: 'Geciken alacakta şüpheli alacak şartları oluşunca uyarı ve karşılık fişi önerisi.',
    hizmetler: ['cari.tahsilat'], mevzuat: ['VUK-323', 'VUK-GT-588'], kaynaklar: ['muhasebetr-had'],
    kuralTablosu: 'VUK_TUTARLARI', uygulama: 'kodda',
  },
  {
    kimlik: 'bilanco-siniri', kural: 'Bilanço esası sınırları 2026: yıllık alış 2.500.000 TL veya satış 3.500.000 TL; hizmette iş hasılatı 1.200.000 TL; karma faaliyette iş hasılatının 5 katı + satış 2.500.000 TL. Sınır %20\'den fazla ya da iki yıl üst üste aşılırsa ertesi yıl bilanço esasına geçilir; %20\'den fazla ya da üç yıl üst üste altında kalınırsa işletme esasına dönüş hakkı doğar (VUK 179-180).',
    programdaKarsiligi: 'Firma kartındaki defter türü ve son yılların iş hacmi karşılaştırılır; %90\'da "yaklaşıyor", tek yıl %20\'ye kadar aşımda "gelecek yıl da aşılırsa geçiş", kural oluşunca "ertesi yıl geçiş gerekli", bilançoda "dönüş hakkı" uyarısı. Sınır tablosu olmayan yılda tahmin yürütülmez.',
    hizmetler: ['ayar.firma', 'vergi.edefter', 'defter.isletme'], mevzuat: ['VUK-177', 'VUK-178-180', 'VUK-GT-588'], kaynaklar: ['muhasebetr-had', 'alomaliye-gt588', 'pwc-bilanco-hadleri', 'alomaliye-sinif-degistirme'],
    kuralTablosu: 'BILANCO_SINIRLARI', arastirma: [14], uygulama: 'kodda',
  },
  {
    kimlik: 'saklama', kural: 'Defter ve belgeler VUK ile 5 yıl, TTK ile 10 yıl, SGK kayıtları 10 yıl saklanır; amortismana tabi varlık belgesi itfadan sonra 5 yıl daha.',
    programdaKarsiligi: 'Kesin kayıt silinmez; 10 yıl saklama ve arşiv; süresi dolmadan silme engellenir.',
    hizmetler: ['defter.yevmiye', 'defter.ters-kayit', 'belge.diger', 'ayar.guvenlik', 'defter.sabit-kiymet'],
    mevzuat: ['VUK-253', 'TTK', 'SGK-5510'], kaynaklar: ['turmob-saklama'], kuralTablosu: 'SAKLAMA_SURELERI', uygulama: 'kodda',
  },
  {
    kimlik: 'ebelge-zorunlulugu', kural: 'e-Fatura parasal sınırı 2026\'da genel olarak kalktı; basit usul ve işletme esasında 3.000 TL\'ye kadar kâğıt fatura 31.12.2026\'ya kadar. 01.01.2027\'den itibaren tutardan bağımsız e-belge bekleniyor.',
    programdaKarsiligi: 'Her fatura e-Fatura veya e-Arşiv olarak kesilir; kâğıt fatura modülü hiç yapılmaz.',
    hizmetler: ['fatura.satis', 'ebelge.gonder-al'], mevzuat: ['VUK-GT-509', 'VUK-MUK-242'], kaynaklar: ['sovos-2026-takvim'],
    kuralTablosu: 'EBELGE_ESIKLERI', arastirma: [4], uygulama: 'kodda',
  },
  {
    kimlik: 'e-irsaliye', kural: 'e-İrsaliye: bir yılın brüt satış hasılatı 10 milyon TL ve üstüyse izleyen yılın 1 Temmuz\'undan zorunlu (2025 hasılatı için 01.07.2026); bazı sektörlerde hasılattan bağımsız (VUK GT 509 IV.3.5-6).',
    programdaKarsiligi: 'İrsaliye modülü baştan e-İrsaliye uyumlu.',
    hizmetler: ['satis.siparis-irsaliye', 'ebelge.gonder-al'], mevzuat: ['VUK-GT-509', 'UBL-TR'], kaynaklar: ['sovos-2026-takvim'],
    kuralTablosu: 'EBELGE_ESIKLERI', uygulama: 'kodda',
  },
  {
    kimlik: 'nace-kdv', kural: 'e-Faturada alıcı sicil ve faaliyet kodu kontrolü 01.04.2026\'dan; NACE koduna göre KDV oranı kontrolü planlanıyor, istisna için 555 kodu.',
    programdaKarsiligi: 'Kontrol GİB\'in 27.03.2026 duyurusuyla ikinci bir duyuruya kadar ertelendi; resmî NACE → oran tablosu yok. Kodda: firmanın ana ve ek faaliyet kodları, yürürlük ve eşleşmeleri NACE_KDV_KONTROLU tablosunda (eşleşme listesi boş, uydurma değer yok), satış faturasında oran uyuşmazsa kesmeden önce uyarı (engellemez), kalemde "oran kontrolü dışı" (555) işareti; iade, tevkifat ve %0 kalemler kontrol dışı. Bekleyen: 555 kodunun e-Fatura XML\'indeki yeri (araştırma 30). Gerçek kişiye TCKN ve ad, şirkete yalnız VKN.',
    hizmetler: ['fatura.satis', 'ayar.firma', 'rapor.dijital-denetim'], mevzuat: ['NACE-KDV', 'KDVK-28'], kaynaklar: ['pwc-2026-08-nace', 'narcon-2026-24-nace'],
    kuralTablosu: 'NACE_KDV_KONTROLU', arastirma: [30], uygulama: 'kodda',
  },
  {
    kimlik: 'ubl-tr', kural: 'UBL-TR 1.2.1 paketi 12.01.2026\'da güncellendi (yatırım teşviki, vazgeçilen KDV alanı).',
    programdaKarsiligi: 'UBL-TR şeması ve kod listeleri dışarıdan güncellenebilir tablo; kodun içine gömülmez. Her belge GİB şemasıyla doğrulanır.',
    hizmetler: ['ebelge.gonder-al', 'fatura.satis'], mevzuat: ['UBL-TR'], kaynaklar: ['pwc-2026-03-ubl', 'gib-ebelge'], uygulama: 'kodda',
  },
  {
    kimlik: 'e-defter-berat', kural: 'e-Defter beratı aylık veya geçici vergi dönemi bazında yüklenir (tercih hesap döneminin ilk ayında). Aylıkta ilgili ayı izleyen dördüncü ayın 10\'u (gelir vergisi) ya da 14\'ü (diğerleri); geçici vergi tercihinde dönem sonunu izleyen üçüncü ay; hesap dönemi son ayında yıllık beyan ayını izleyen ay. Büyük defter dosyası 2025\'ten beri GİB\'e yüklenmez. Süreler sirkülerle uzayabiliyor (VUK-198, 202).',
    programdaKarsiligi: 'Berat takvimi tablosu ve süre uzatma kaydı; süre yaklaşınca hatırlatma; berat sonrası dönem kilidi.',
    hizmetler: ['vergi.edefter', 'vergi.takvim', 'defter.donem-kilidi', 'asistan.mevzuat-uyari'], mevzuat: ['E-DEFTER', 'VUK-SIRKULER'],
    kaynaklar: ['alomaliye-edefter-uzatma', 'alomaliye-berat-donem', 'pwc-2025-28-envanter', 'gib-edefter-duyurular', 'alomaliye-edefter-teblig5'], arastirma: [9, 26], uygulama: 'kodda',
  },
  {
    kimlik: 'e-defter-uyumluluk', kural: 'e-Defter oluşturan mükellefler GİB\'den uyumluluk onayı almış yazılım kullanmak zorundadır. Yazılım üreticisi dilekçe, taahhütname ve tanıtım raporuyla GİB\'e başvurur, Uyumluluk Test Aracı\'nda test planını (envanter defteri senaryoları dahil) tamamlar; her sürüm için test yenilenir.',
    programdaKarsiligi: 'Onay alınmadan e-Defter gönderimi kapalı (EDEFTER_UYUMLULUK); yerel saklama dizini VKN/HESAP DÖNEMİ/AY; envanter defteri içeriği üretilir.',
    hizmetler: ['vergi.edefter'], mevzuat: ['E-DEFTER'], kaynaklar: ['gib-edefter-uyumluluk', 'pwc-2026-edefter-uyumluluk', 'gib-edefter-paketi'], arastirma: [29], uygulama: 'kodda',
  },
  {
    kimlik: 'asgari-kv', kural: 'Kurumlar vergisi, indirim ve istisnalar düşülmeden önceki kurum kazancının %10\'undan az olamaz (KVK 32/C). Yalnız sayılan istisna ve indirimler düşülür, geçmiş yıl zararı düşülmez; ilk üç hesap dönemi kapsam dışı; geçici vergi dönemlerinde de uygulanır.',
    programdaKarsiligi: 'Yıllık taslakta istisna kalemleri türüyle girilir; izinli olanlar asgari matrahtan düşülür, diğerleri ayrıca gösterilir; teşvik indirimi asgari vergiden düşülür.',
    hizmetler: ['vergi.beyanname'], mevzuat: ['KVK-32-C'], kaynaklar: ['gib-asgari-kv-rehber', 'alomaliye-asgari-kv'], kuralTablosu: 'ASGARI_KURUMLAR_VERGISI', arastirma: [24], uygulama: 'kodda',
  },
  {
    kimlik: 'dbs', kural: '2026 Defter Beyan Sistemi\'nde karşılama ekranı onaylanmadan kayıt atılamıyor; işletme ve bilanço geçişleri ayrı adımlar.',
    programdaKarsiligi: 'DBS kullanan esnaf için aktarım ve geçiş kontrol listesi.',
    hizmetler: ['vergi.edefter', 'musavir.aktarim'], mevzuat: ['DBS'], kaynaklar: ['alomaliye-dbs'], uygulama: 'kodda',
  },
  {
    kimlik: 'tevkifat', kural: 'KDV kısmi tevkifat oranları (örn. temizlik 9/10, işgücü 9/10, yapım 4/10; 1.3.2021\'den beri).',
    programdaKarsiligi: 'Kalemde iş türü seçilince oran tablodan gelir. Satışta 120 ve 391 tevkifat kadar azalır; alışta 191 tam KDV, tevkif edilen 360\'a (2 No.lu KDV). KDV dahil tutar fatura sınırını aşmıyorsa tevkifat uygulanmaz. Tablo 2020 tarihli, teyit gerekli.',
    hizmetler: ['fatura.tevkifat', 'vergi.kdv', 'rapor.dijital-denetim'], mevzuat: ['KDVK-9', 'KDV-GUT'], kaynaklar: ['yontem-tevkifat'],
    kuralTablosu: 'TEVKIFAT_ORANLARI', arastirma: [2], uygulama: 'kodda',
  },
  {
    kimlik: 'kdv-gut-degisiklik', kural: 'KDV GUT değişiklikleri 2026\'da iki kez (Seri 57 ve 58) geldi.',
    programdaKarsiligi: 'KDV kuralları yürürlük tarihli kural tablosunda tutulur; geçmiş dönem kaydı o tarihteki kuralla hesaplanır.',
    hizmetler: ['defter.kural-motoru', 'vergi.kdv'], mevzuat: ['KDV-GUT'], kaynaklar: ['alomaliye-kdv-gut-57', 'pwc-2026-13-kdv-gut'],
    kuralTablosu: 'KDV_ORANLARI', arastirma: [1], uygulama: 'kodda',
  },
  {
    kimlik: 'kdv-indirimli-listeler', kural: '2007/13033 sayılı BKK ekli I sayılı listedeki mal ve hizmetler %1, II sayılı listedekiler %10 KDV\'ye tabidir; listede olmayanlar genel orandadır.',
    programdaKarsiligi: 'Stok kartı ve fatura satırında GTİP ya da ürün adıyla liste sırası bulunur, seçilen oran çelişirse uyarılır.',
    hizmetler: ['vergi.kdv-listeleri', 'fatura.satis'], mevzuat: ['KDVK-28'], kaynaklar: ['alomaliye-kdv-oranlari'],
    kuralTablosu: 'KDV_LISTELERI', arastirma: [1], uygulama: 'kodda',
  },
  {
    kimlik: 'kdv-oranlari', kural: 'Genel KDV oranları %1, %10, %20; geçerli oran dışında KDV uygulanamaz.',
    programdaKarsiligi: 'Fatura satırında geçerli olmayan oran reddedilir.',
    hizmetler: ['fatura.satis', 'fatura.alis', 'belge.yukle'], mevzuat: ['KDVK-28'], kaynaklar: ['resmi-gazete'],
    kuralTablosu: 'KDV_ORANLARI', arastirma: [1], uygulama: 'kodda',
  },
  {
    kimlik: 'hesap-plani-cezasi', kural: 'Tekdüzen hesap planı ve muhasebe programı kurallarına uymamanın 2026 cezası 110.000 TL (VUK 353/6).',
    programdaKarsiligi: 'Planda olmayan hesaba kayıt reddedilir; hesap planı tebliğe uygun tutulur.',
    hizmetler: ['defter.hesap-plani', 'defter.yevmiye'], mevzuat: ['VUK-353', 'THP'], kaynaklar: ['muhasebetr-had'],
    kuralTablosu: 'CEZALAR', arastirma: [5, 6], uygulama: 'kodda',
  },
  {
    kimlik: 'cift-tarafli', kural: 'Her işlem borç = alacak eşitliğiyle yevmiyeye kaydedilir; yevmiye sırası bozulamaz.',
    programdaKarsiligi: 'Borç ve alacak eşit değilse kayıt reddedilir; numara sıralı; zincirleme özet.',
    hizmetler: ['defter.yevmiye', 'defter.denetim-izi'], mevzuat: ['VUK', 'TTK', 'E-DEFTER'], kaynaklar: ['gib-edefter'], uygulama: 'kodda',
  },
  {
    kimlik: 'kayit-degismezligi', kural: 'Kesinleşmiş kayıt değiştirilmez; düzeltme iptal fişi ve yeni fişle yapılır.',
    programdaKarsiligi: 'Ters kayıt; gerekçe zorunlu; denetim izinde iki fiş de görünür.',
    hizmetler: ['defter.ters-kayit', 'defter.denetim-izi'], mevzuat: ['VUK', 'TTK'], kaynaklar: ['gib-edefter'], uygulama: 'kodda',
  },
  {
    kimlik: 'donem-kilidi', kural: 'Beyanı verilmiş ve beratı alınmış döneme kayıt girilmez.',
    programdaKarsiligi: 'Dönem kilidi; açmak yalnız mali müşavir rolüyle ve gerekçeyle.',
    hizmetler: ['defter.donem-kilidi'], mevzuat: ['E-DEFTER', 'VUK'], kaynaklar: ['gib-edefter'], uygulama: 'kodda',
  },
  {
    kimlik: 'dovizli-islem', kural: 'Dövizli işlem TCMB kuruyla TL\'ye çevrilir, dönem sonunda değerlenir.',
    programdaKarsiligi: 'Fiş satırında döviz birimi, döviz tutarı ve kur TL tutarıyla birlikte saklanır; TL tutarı döviz × kur ile tutmazsa fiş reddedilir; döviz hesabına dövizsiz hareket girmez. TCMB kuru internetten otomatik çekilir (işlem gününden önceki son bülten, varsayılan döviz alış), her bülten saklanır ve fişe bülten numarası yazılır; doğru kur henüz yayımlanmadıysa eski kura düşülmez. Dönem sonu değerleme fişi planlı.',
    hizmetler: ['fatura.dovizli', 'banka.virman', 'banka.hesap'], mevzuat: ['VUK-280', 'TCMB-KUR'], kaynaklar: ['tcmb-kur'], arastirma: [15], uygulama: 'kodda',
  },
  {
    kimlik: 'vergi-kimligi', kural: 'Faturada ve kayıtta karşı tarafın vergi kimlik numarası (VKN) ya da T.C. kimlik numarası doğru yazılır.',
    programdaKarsiligi: 'Firma ve cari kartında VKN ve TCKN kontrol hanesiyle denetlenir; şirket TCKN ile kaydedilemez; aynı vergi numarasıyla ikinci cari açılmaz. GİB sorgusuyla varlık kontrolü planlı.',
    hizmetler: ['ayar.firma', 'cari.hesap', 'fatura.satis'], mevzuat: ['VUK-229-232'], kaynaklar: ['gib-mevzuat'], uygulama: 'kodda',
  },
  {
    kimlik: 'zorunlu-bilanco', kural: 'Sermaye şirketleri, kollektif ve komandit şirketler, kooperatifler, iktisadi kamu kuruluşları ve dernek/vakıf iktisadi işletmeleri iş hacminden bağımsız bilanço esasında defter tutar.',
    programdaKarsiligi: 'Firma kartında bu hukuki yapılar için işletme defteri seçilemez; serbest meslek kazanç defteri yalnız serbest meslekte, çiftçi işletme defteri yalnız tarımda seçilir; e-Defter yalnız bilanço esasında ve e-Fatura kullanıcısında.',
    hizmetler: ['ayar.firma', 'defter.isletme'], mevzuat: ['VUK-177', 'VUK-210'], kaynaklar: ['gib-mevzuat'], uygulama: 'kodda',
  },
  {
    kimlik: 'kasa-alacak-bakiye', kural: 'Kasa hesabı alacak bakiyesi veremez: kasada olmayan para ödenemez. Eksi kasa, vergi incelemesinde kayıt dışı işlem şüphesi doğurur.',
    programdaKarsiligi: 'Kasadan çıkış, hareket gününde ya da sonraki herhangi bir günde kasayı (TL ya da döviz) eksiye düşürüyorsa reddedilir; geçmiş tarihli çıkış da kontrol edilir.',
    hizmetler: ['banka.hesap'], mevzuat: ['THP', 'VUK'], kaynaklar: ['resmi-gazete'], arastirma: [6], uygulama: 'kodda',
  },
  {
    kimlik: 'belge-numarasi', kural: 'Belgeler müteselsil sıra numarasıyla düzenlenir; numara atlamaz, tekrar etmez, geri gitmez.',
    programdaKarsiligi: 'Yevmiye numarası ve her kasa/banka hesabının yıllık tahsil ve tediye serileri veritabanı seviyesinde korunur; fiş yazılamazsa numara harcanmaz. Satış faturası GİB biçiminde (3 harf seri + yıl + 9 hane sıra) numaralanır; aynı serinin son faturasından önceki tarihe fatura kesilemez; iptal edilen numara yeniden kullanılmaz.',
    hizmetler: ['banka.hesap', 'defter.yevmiye', 'fatura.satis'], mevzuat: ['VUK-229-232', 'VUK'], kaynaklar: ['gib-mevzuat'], uygulama: 'kodda',
  },
  {
    kimlik: 'kdv-indirim-suresi', kural: 'KDV indirim hakkı, vergiyi doğuran olayın olduğu yılı izleyen takvim yılı sonuna kadar kullanılabilir.',
    programdaKarsiligi: 'Süresi geçmiş KDV\'li alış faturası indirime alınarak kaydedilmez; nasıl kaydedileceğine mali müşavir karar verir.',
    hizmetler: ['fatura.alis', 'vergi.kdv'], mevzuat: ['KDVK-29-34'], kaynaklar: ['gib-mevzuat'], kuralTablosu: 'KDV_INDIRIM_SURESI', uygulama: 'kodda',
  },
  {
    kimlik: 'mukerrer-belge', kural: 'Aynı belge iki kez kayda alınamaz; çift gider ve çift KDV indirimi vergi ziyaı doğurur.',
    programdaKarsiligi: 'Alış faturası tedarikçinin vergi numarası ve fatura numarasıyla tekil; ikinci kayıt reddedilir. Kesinleşmiş fatura veritabanında değiştirilemez ve silinemez, iptal ters kayıtla.',
    hizmetler: ['fatura.alis', 'fatura.satis', 'belge.yukle'], mevzuat: ['VUK', 'KDVK-29-34'], kaynaklar: ['gib-mevzuat'], uygulama: 'kodda',
  },
  {
    kimlik: 'yevmiye-madde-sirasi', kural: 'Yevmiye maddeleri hesap dönemi boyunca tarih sırasıyla, müteselsil numarayla kaydedilir; e-Defter\'de entryNumberCounter yıl içinde boşluksuz artar. Yıl ortasında program değişse de numara kaldığı yerden sürer.',
    programdaKarsiligi: 'Madde numarası e-Defter ve dökümde tarih sırasıyla yeniden verilir (maddeNumaralari). Yıl ortası geçişte eski programın son madde numarası devir kaydı olarak tutulur ve Denk oradan sürer; aktarılan e-Defter dosyalarında boşluk ve tekrar aranır, aynı yılın sonraki beratlı ayından öncesine kayıt eklenmez (src/gecis/gecis.ts).',
    hizmetler: ['vergi.edefter', 'genel.gecis'], mevzuat: ['VUK-215-219', 'E-DEFTER'], kaynaklar: ['gib-edefter'], uygulama: 'kodda',
  },
  {
    kimlik: 'kayit-tasinabilirligi', kural: 'Defter ve belgeler saklama süresi boyunca (VUK 5 yıl, TTK 10 yıl) program değişse de okunabilir biçimde ibraz edilebilmelidir; elektronik kayıtlar incelemede istenen biçimde sunulur.',
    programdaKarsiligi: 'Tam dışa aktarım paketi: CSV, UBL-TR XML, XBRL GL yevmiye, imzalı e-Defter ve beratlar, kayıpsız döküm; her dosyanın SHA-256 özeti (src/gecis/disa.ts). Başka programdan gelen kayıtlar ve özgün fatura XML\'leri Denk\'te saklanır (src/gecis/gecis.ts).',
    hizmetler: ['genel.cikis', 'genel.gecis'], mevzuat: ['VUK-MUK-257', 'VUK-253', 'TTK-ARSIV'], kaynaklar: ['gib-edefter', 'gib-ebelge'], uygulama: 'kodda',
  },
  {
    kimlik: 'kvkk', kural: 'Müşteri TCKN, telefon, adres kişisel veridir; şifreli saklanır, aydınlatma metni ve VERBİS kaydı gerekir; yurt dışına aktarım şarta bağlıdır.',
    programdaKarsiligi: 'Kodda olan: kişisel veri envanteri (gerçek kişi cari, çalışan, asistan günlüğü; VERBİS ve aydınlatma metnine girdi), ilgili kişi başvurusu kaydı ve 30 gün süre uyarısı, çalışan ve cari silme talebinde yasal saklama süresi kontrolü ve süre dolunca anonimleştirme, veri ihlali kaydı ve Kurul\'a 72 saat uyarısı, yapay zekâya giden veride maskeleme (src/guvenlik/kvkk.ts, guvenlik.ts). Veritabanı dosyası baştan sona şifreli (SQLCipher 4, AES-256; anahtar bilgisayarın güvenli kasasında, 24 karakterlik kurtarma anahtarı; yedekler de şifreli; src/guvenlik/anahtar.ts, veritabani.ts; kullanıcı kararı 2026-12-06). Bulut: sunucu Türkiye\'de (Huawei Cloud Türkiye İstanbul, kullanıcı kararı 2026-12-07), veri bilgisayarda şifrelenip gönderilir, sunucu açamaz (src/bulut). Bekleyen: bulut veri işleyen sözleşmesi, aydınlatma metni ve yurt dışı aktarım sözleşmesi (avukat).',
    hizmetler: ['ayar.guvenlik', 'asistan.sohbet', 'cari.hesap'], mevzuat: ['KVKK'], kaynaklar: ['kvkk'], arastirma: [10], uygulama: 'planli',
  },
  {
    kimlik: 'ozel-entegrator', kural: 'e-Belge gönderimi GİB izinli özel entegratör üzerinden; entegratörde ISO 27001 ve TÜRKAK şartı aranır.',
    programdaKarsiligi: 'Kendimiz entegratör olmuyoruz; tek entegratör adaptörü. Kodda: her faturaya bir kez ETTN, göndermeden önce kilit (aynı anda ikinci gönderim yok), bağlantı kopunca belge belirsiz sayılır ve yeniden göndermeden önce entegratöre sorulur, geçici hatada 1, 5, 30, 120, 720 dakika aralıklarla otomatik deneme, kalıcı hatada bildirim (src/ebelge/entegrator.ts). Bekleyen: gerçek entegratör seçimi ve API bağlantısı (araştırma 7).',
    hizmetler: ['ebelge.gonder-al', 'ayar.baglanti'], mevzuat: ['OZEL-ENTEGRATOR', 'VUK-GT-509'], kaynaklar: ['sovos-ozel-entegrator', 'musavirler-kulubu-iso'],
    arastirma: [7], uygulama: 'planli',
  },
  {
    kimlik: 'stopaj', kural: 'Kira, serbest meslek ve benzeri ödemelerde vergi kesintisi yapılır ve muhtasarla beyan edilir.',
    programdaKarsiligi: 'Ödeme türüne göre stopaj oranı tablodan; muhtasar listesi.',
    hizmetler: ['vergi.muhtasar', 'belge.sablon'], mevzuat: ['GVK-94', 'KVK-15', 'MUHSGK'], kaynaklar: ['gib-mevzuat'], arastirma: [8], uygulama: 'kodda',
  },
  {
    kimlik: 'enflasyon', kural: 'Şartları oluştuğunda mali tablolar Yİ-ÜFE ile enflasyon düzeltmesine tabi tutulur.',
    programdaKarsiligi: 'Katsayılar referans veride; düzeltme fişi ayrı.',
    hizmetler: ['defter.enflasyon'], mevzuat: ['VUK-MUK-298'], kaynaklar: ['tuik'], arastirma: [6], uygulama: 'kodda',
  },
  {
    kimlik: 'kayit-dogrulama', kural: 'Program, mali müşavirin hazırladığı örnek işlem setinden kuruşu kuruşuna geçmeden yayına çıkmaz; ilk yayından önce SMMM kapsamlı inceleme yapar.',
    programdaKarsiligi: 'Sınav düzeni kodda (src/dogrulama/ornekSet.ts, npm run ornek-set): mali müşavir ornek-set/ klasörüne işlemleri ve elle hesapladığı hesap bakiyeleri, KDV ve bordro sonuçlarını yazar; program bunları boş defterde uygular, tek kuruş farkı gösterir, her test çalışmasında tekrarlanır. Yayın şartı: en az bir mali müşavir onaylı set ve bütün setlerin geçmesi. Şu an yalnız bizim elle hesapladığımız set var, onaylı set bekleniyor. Her kuralın dogrulandi işareti ancak resmî metin ve SMMM onayıyla açılır.',
    hizmetler: ['defter.kural-motoru'], mevzuat: ['VUK'], kaynaklar: ['resmi-gazete', 'gib-mevzuat'], uygulama: 'kodda',
  },
  {
    kimlik: 'tevsik', kural: 'Belirli tutarı (2026: KDV dahil 30.000 TL) aşan tahsilat ve ödemeler banka, ödeme kuruluşu ya da PTT ile yapılır; kira her tutarda. Aykırılıkta tutarın %10\'u, sınıfa göre asgari tutardan az olmayan özel usulsüzlük cezası; ödeyen 5 iş günü içinde bildirirse ceza kesilmez.',
    programdaKarsiligi: 'Kasa fişleri gün, kişi ve yöne göre toplanır; sınır aşılırsa kritik bildirim, tahmini ceza ve bildirim son günü; faturada nakit ödeme seçilince uyarı; dijital denetimde liste.',
    hizmetler: ['banka.tevsik', 'rapor.dijital-denetim'], mevzuat: ['VUK-MUK-355'], kaynaklar: ['gib-mevzuat', 'resmi-gazete'], kuralTablosu: 'TEVSIK_ZORUNLULUGU', uygulama: 'kodda',
  },
  {
    kimlik: 'yillik-izin', kural: 'En az bir yıl çalışan işçiye yıllık ücretli izin verilir: 1-5 yıl 14, 5-15 yıl 20, 15 yıl ve üstü 26 gün; 18 yaş ve altı ile 50 yaş ve üstüne en az 20 gün. İzne rastlayan hafta tatili ve resmî tatiller izinden sayılmaz; kullanılmayan izin ayrılışta ücret olarak ödenir.',
    programdaKarsiligi: 'Personel için hizmet yılı başına hak, kullanılan (iş günüyle) ve kalan izin hesaplanır; haktan fazla izinde uyarı; ücretsiz izin ve rapor bordroda eksik gün olur.',
    hizmetler: ['bordro.izin-avans', 'genel.bordro'], mevzuat: ['IS-4857-53'], kaynaklar: ['mevzuat-gov'], kuralTablosu: 'YILLIK_IZIN', uygulama: 'kodda',
  },
  {
    kimlik: 'sgk-ek-iptal', kural: 'Bildirilen prim günü ya da kazanç sonradan değişirse ek veya iptal aylık prim ve hizmet belgesi verilir; süresi dışında verilen ek belgede sigortalı başına asgari ücretin sekizde biri (işyeri başına en çok iki asgari ücret) idari para cezası uygulanır.',
    programdaKarsiligi: 'sgkDuzeltmeHazirla fark satırlarını (E/I), tahakkuk nedenini (A, B, D), kanalı (düzeltme muhtasarı ya da e-Bildirge), prim farkını ve tahmini cezayı çıkarır.',
    hizmetler: ['bordro.sgk-duzeltme', 'genel.bordro'], mevzuat: ['SGK-5510-102'], kaynaklar: ['mevzuat-gov'], kuralTablosu: 'SGK_APHB_CEZA', uygulama: 'kodda',
  },
  {
    kimlik: 'sgk-bildirge', kural: 'İşe giriş bildirgesi işe başlamadan en geç bir gün önce (inşaat, tarım, balıkçılıkta aynı gün), işten ayrılış 10 gün içinde verilir; geç işe girişte bir asgari ücret idari para cezası.',
    programdaKarsiligi: 'Personel kaydında son gün hesaplanır, 3 gün kala ve geçince bildirim, bordro önizlemede eksik bildirge uyarısı, geç verilende tahmini ceza.',
    hizmetler: ['bordro.sgk-bildirim', 'genel.bordro'], mevzuat: ['SGK-5510-8'], kaynaklar: ['mevzuat-gov'], kuralTablosu: 'SGK_BILDIRIM', uygulama: 'kodda',
  },
  {
    kimlik: 'e-tebligat-sureleri', kural: 'e-Tebligat kutuya düştüğü günü izleyen 5. günün sonunda tebliğ sayılır. Vergi/ceza ihbarnamesinde dava, uzlaşma ve VUK 376 indirim başvurusu 30 gün; ödeme emrinde 15 gün; SGK idari para cezasında itiraz ve indirimli ödeme 15 gün.',
    programdaKarsiligi: 'Kaydedilen her tebligat için tebliğ günü ve son günler çıkarılır (tatilde izleyen iş günü), bildirim kutusuna 7 gün kala uyarı, 2 gün kala kritik.',
    hizmetler: ['vergi.tebligat', 'asistan.mevzuat-uyari'], mevzuat: ['VUK-107-A'], kaynaklar: ['gib-mevzuat'], kuralTablosu: 'TEBLIGAT_SURELERI', uygulama: 'kodda',
  },
  {
    kimlik: 'fatura-itiraz-8-gun', kural: 'Faturaya 8 gün içinde itiraz edilmezse içeriği kabul edilmiş sayılır; ticari e-Faturada red yanıtı da 8 gün içinde verilir.',
    programdaKarsiligi: 'Gelen fatura denetlenir; sorun varsa son gün bildirilir, ticari faturada red yanıtı, temel faturada itiraz yazısı taslağı. Yanıtlanmış fatura ikinci kez yanıtlanamaz.',
    hizmetler: ['ebelge.gelen-kontrol', 'ebelge.gonder-al'], mevzuat: ['TTK-21'], kaynaklar: ['gib-ebelge'], kuralTablosu: 'TICARI_FATURA_YANIT', uygulama: 'kodda',
  },
  {
    kimlik: 'kkeg', kural: 'Para ve vergi cezaları, gecikme zammı ve faizleri kurum kazancından indirilemez (kanunen kabul edilmeyen gider).',
    programdaKarsiligi: 'Gider ve ödeme kaydında açıklamadan tanınan kalemler 689\'a yazılır, geçici ve yıllık beyanda matraha eklenir; yıl sonu dökümü.',
    hizmetler: ['vergi.kkeg', 'fatura.alis', 'vergi.beyanname'], mevzuat: ['KVK-11'], kaynaklar: ['mevzuat-gov'], kuralTablosu: 'KKEG_KALEMLERI', uygulama: 'kodda',
  },
  {
    kimlik: 'kidem-tazminati', kural: 'En az bir yıl çalışan işçinin sözleşmesi kıdeme hak kazandıran bir nedenle sona erince her tam yıl için 30 günlük giydirilmiş ücret ödenir; tavan çıkış günündeki genelgeyle belirlenir. Yalnız damga vergisi kesilir.',
    programdaKarsiligi: 'Çıkış nedeni ve süreden hak belirlenir, tavan KIDEM_TAVANI tablosundan, kıst süre ay ve gün oranıyla; deftere 770/372 / 335, 360.',
    hizmetler: ['bordro.tazminat'], mevzuat: ['IS-1475-14', 'GVK-25'], kaynaklar: ['mevzuat-gov'], kuralTablosu: 'KIDEM_TAVANI', uygulama: 'kodda',
  },
  {
    kimlik: 'ihbar-suresi', kural: 'Belirsiz süreli sözleşmeyi bildirim süresi vermeden fesheden taraf 2, 4, 6 ya da 8 haftalık ücret tutarında ihbar tazminatı öder.',
    programdaKarsiligi: 'Hizmet süresine göre hafta seçilir; gelir vergisi kümülatif matrahla, damga vergisi kesilir.',
    hizmetler: ['bordro.tazminat'], mevzuat: ['IS-4857-17'], kaynaklar: ['mevzuat-gov'], kuralTablosu: 'IHBAR_SURELERI', uygulama: 'kodda',
  },
  {
    kimlik: 'fazla-calisma', kural: 'Fazla çalışma %50, fazla sürelerle çalışma %25 zamlı ödenir; yılda 270 saati geçemez; işçinin yazılı onayı gerekir.',
    programdaKarsiligi: 'Bordroda saat girilince ek ödeme hesaplanır, 270 saati aşınca ve onay için uyarı verilir.',
    hizmetler: ['bordro.tazminat', 'genel.bordro'], mevzuat: ['IS-4857-41'], kaynaklar: ['mevzuat-gov'], kuralTablosu: 'FAZLA_MESAI', uygulama: 'kodda',
  },
  {
    kimlik: 'reeskont', kural: 'Senet reeskontu iç iskontoyla TCMB reeskont faiziyle yapılır; alacak senetlerini reeskont eden borç senetlerini de reeskont etmek zorundadır.',
    programdaKarsiligi: 'Reeskont alacak ve borç senetlerine birlikte uygulanır; ertesi gün ters kayıtla açılır.',
    hizmetler: ['defter.donem-sonu'], mevzuat: ['VUK-281-285'], kaynaklar: ['mevzuat-gov'], uygulama: 'kodda',
  },
  {
    kimlik: 'yasal-yedek', kural: 'Yıllık kârın %5\'i sermayenin %20\'sine kadar 1. tertip; ortaklara sermayenin %5\'ini aşan dağıtımın %10\'u 2. tertip yasal yedek olarak ayrılır.',
    programdaKarsiligi: 'Kâr dağıtımında yedekler hesaplanıp 540\'a yazılır; kâr yetmezse dağıtım yazılmaz.',
    hizmetler: ['defter.kar-dagitimi'], mevzuat: ['TTK-519'], kaynaklar: ['mevzuat-gov'], uygulama: 'kodda',
  },
  {
    kimlik: 'yil-sonu-kapanis', kural: 'Gelir tablosu hesapları dönem sonunda 690 üzerinden kapatılır, net sonuç 590/591\'e aktarılır; bilanço hesapları kapanış fişiyle kapatılıp yeni yıl açılış fişiyle açılır.',
    programdaKarsiligi: 'Yıl sonu kapanışı adım adım fiş yazar, açılış e-Defter\'in ilk maddesi olur.',
    hizmetler: ['defter.kapanis'], mevzuat: ['THP', 'TTK-64'], kaynaklar: ['mevzuat-gov'], uygulama: 'kodda',
  },
  {
    kimlik: 'ortak-adat', kural: 'Ortaklara faizsiz ya da emsalin altında faizle borç verilmesi örtülü kazanç dağıtımı sayılabilir; dönem sonunda faiz hesaplanıp fatura edilir.',
    programdaKarsiligi: '131 hesabının günlük bakiyesinden adat ve faiz çıkarılır, faiz faturası kesilir; çeyrek sonunda bakiye varsa hatırlatma, dijital denetimde uyarı.',
    hizmetler: ['rapor.adat', 'rapor.dijital-denetim'], mevzuat: ['KVK-13'], kaynaklar: ['mevzuat-gov'], uygulama: 'kodda',
  },
  {
    kimlik: 'kur-farki-kdv', kural: 'Dövizli işlemde tahsilat ya da ödemede doğan kur farkı KDV matrahına girer; lehine fark doğan taraf, asıl işlemin oranıyla fatura düzenler.',
    programdaKarsiligi: 'Tahsilat/ödeme kaydında dövizli faturası olan cariye hatırlatma, farkın oranlara bölünmesi, 646 hesabına kur farkı faturası.',
    hizmetler: ['fatura.kur-farki', 'fatura.dovizli'], mevzuat: ['KDVK-24'], kaynaklar: ['gib-mevzuat'], uygulama: 'kodda',
  },
  {
    kimlik: 'efatura-esigi', kural: 'Brüt satış hasılatı eşiği (2025 ve sonrası 3 milyon TL, internetten satışta 500 bin TL) aşılırsa izleyen yılın 1 Temmuz\'unda e-Fatura, ertesi yıl başında e-Defter zorunlu; e-Fatura kullanıcısına e-Arşiv düzenlenemez.',
    programdaKarsiligi: 'Brüt satış izlenir, %90\'da uyarı, aşınca geçiş tarihleri; e-Arşiv göndermeden hemen önce alıcı GİB listesinde sorgulanır.',
    hizmetler: ['ebelge.tur-kontrolu', 'ebelge.gonder-al'], mevzuat: ['VUK-GT-509'], kaynaklar: ['gib-ebelge'], kuralTablosu: 'EBELGE_ESIKLERI', uygulama: 'kodda',
  },
  {
    kimlik: 'kdv-iade', kural: 'Kısmi tevkifat ve ihracattan doğan, indirimle giderilemeyen KDV iade edilir; tutar devreden KDV\'yi, ihracatta istisna bedeli × genel oranı aşamaz; talep iade hakkının doğduğu yılı izleyen 2. yılın sonuna kadar yapılır.',
    programdaKarsiligi: 'Dönem için tevkifat ve ihracat bedeli toplanır, sınırlar uygulanır, talep tutarı ve son günü gösterilir; indirilecek KDV ve satış faturaları listeleri CSV hazırlanır.',
    hizmetler: ['vergi.kdv-iade', 'vergi.kdv'], mevzuat: ['KDVK-29-34'], kaynaklar: ['gib-mevzuat'], kuralTablosu: 'KDV_IADE', uygulama: 'kodda',
  },
];
