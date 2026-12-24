/**
 * Kaynaklar. İki tür var:
 * - okunan: Muhasebe Altyapı Rehberi hazırlanırken açılıp okunan sayfalar (28.11.2026). Çoğu ikincil kaynak.
 * - resmi: kuralların asıl indirileceği resmî yerler. Bir kural ancak resmî kaynaktan teyit edilince "doğrulandı" sayılabilir.
 * Rehber: https://claude.ai/artifact/KcSY1ErR68HxGMHW7JiHuC
 */
export interface Kaynak {
  kimlik: string;
  ad: string;
  adres: string;
  tur: 'resmi' | 'ikincil' | 'rakip';
  /** Okunduğu tarih; resmî kaynaklarda henüz indirilmediyse boş. */
  okundu?: string;
}

const OKUNDU = '2026-11-28';

const liste: Kaynak[] = [
  // Resmî kaynaklar (kuralların asıl yeri)
  { kimlik: 'resmi-gazete', ad: 'Resmî Gazete', adres: 'https://www.resmigazete.gov.tr', tur: 'resmi' },
  { kimlik: 'gib-mevzuat', ad: 'GİB mevzuat sitesi (kanun, tebliğ, sirküler, özelge)', adres: 'https://www.gib.gov.tr/mevzuat', tur: 'resmi' },
  { kimlik: 'gib-ebelge', ad: 'GİB e-Belge portalı (UBL-TR paketi, kod listeleri, kılavuzlar)', adres: 'https://ebelge.gib.gov.tr', tur: 'resmi' },
  { kimlik: 'gib-edefter', ad: 'e-Defter portalı (XBRL GL şeması, berat ve envanter kılavuzu)', adres: 'https://edefter.gov.tr', tur: 'resmi' },
  { kimlik: 'tcmb-fast-katilimcilar', ad: 'TCMB FAST/EFT katılımcıları ve banka kodları', adres: 'https://www.tcmb.gov.tr/wps/wcm/connect/fast/katilimcilar', tur: 'resmi', okundu: '2026-12-09' },
  { kimlik: 'tcmb-kur', ad: 'TCMB gösterge niteliğindeki kurlar (XML)', adres: 'https://www.tcmb.gov.tr/kurlar/today.xml', tur: 'resmi' },
  { kimlik: 'tuik', ad: 'TÜİK (Yİ-ÜFE endeksleri, NACE)', adres: 'https://www.tuik.gov.tr', tur: 'resmi' },
  { kimlik: 'mevzuat-gov', ad: 'Mevzuat Bilgi Sistemi (kanunların güncel metni)', adres: 'https://www.mevzuat.gov.tr', tur: 'resmi' },
  { kimlik: 'kvkk', ad: 'Kişisel Verileri Koruma Kurumu', adres: 'https://www.kvkk.gov.tr', tur: 'resmi' },

  // Rehberde okunan ikincil kaynaklar
  { kimlik: 'sovos-2026-takvim', ad: 'Sovos: 2026 e-dönüşüm takvimi', adres: 'https://sovos.com/tr/blog/kdv/sirketler-icin-2026-e-donusum-takvimi-ve-zorunluluklar/', tur: 'ikincil', okundu: OKUNDU },
  { kimlik: 'sovos-ozel-entegrator', ad: 'Sovos: Özel entegratör nedir', adres: 'https://sovos.com/tr/blog/kdv/ozel-entegrator-nedir/', tur: 'ikincil', okundu: OKUNDU },
  { kimlik: 'pwc-2026-08-nace', ad: 'PwC 2026/08: NACE koduna uygun KDV oranı', adres: 'https://www.pwc.com.tr/tr/hizmetlerimiz/vergi/dolayli-vergi/bultenler/e-donusum-bultenleri/2026/nace-koduna-uygun-kdv-oranlarina-iliskin-e-fatura-duzenlemeleri-hakkinda-duyuru-yayimlanmistir.html', tur: 'ikincil', okundu: OKUNDU },
  { kimlik: 'narcon-2026-24-nace', ad: 'Narcon 2026/24: NACE KDV oran kontrolü ertelendi (GİB 27.03.2026)', adres: 'https://narcon.com.tr/sirkuler/narcon-2026-24/', tur: 'ikincil', okundu: '2026-12-06' },
  { kimlik: 'pwc-2026-03-ubl', ad: 'PwC 2026/03: UBL-TR 1.2.1 paketi', adres: 'https://www.pwc.com.tr/tr/hizmetlerimiz/vergi/dolayli-vergi/bultenler/e-donusum-bultenleri/2026/ubl-tr-1-2-1-paketi-guncellenmistir.html', tur: 'ikincil', okundu: OKUNDU },
  { kimlik: 'musavirler-kulubu-iso', ad: 'Müşavirler Kulübü: Özel entegrasyon kılavuzu ve ISO şartı', adres: 'https://musavirlerkulubu.com.tr/makale/e-fatura-ozel-entegrasyon-kilavuzu-guncellendi-iso-belgesi-sarti-geldi', tur: 'ikincil', okundu: OKUNDU },
  { kimlik: 'pwc-2025-28-envanter', ad: 'PwC 2025/28: e-Defter envanter kılavuzu', adres: 'https://www.pwc.com.tr/tr/hizmetlerimiz/vergi/dolayli-vergi/bultenler/e-donusum-bultenleri/2025/e-defter-paketi-ve-e-defter-uygulamasi-envanter-defteri-kilavuzu-yayimlanmistir.html', tur: 'ikincil', okundu: OKUNDU },
  { kimlik: 'alomaliye-edefter-uzatma', ad: 'alomaliye: e-Defter süre uzatması (VUK-198)', adres: 'https://www.alomaliye.com/2026/05/11/e-defter-olusturma-imzalama-ve-berat-yukleme-sureleri-uzatildi/amp/', tur: 'ikincil', okundu: OKUNDU },
  { kimlik: 'gib-edefter-paketi', ad: 'GİB e-Defter Paketi (xsd, schematron, örnek Y/K/E dosyaları; 06.05.2026)', adres: 'https://www.edefter.gov.tr/dosyalar/paketler/e-Defter_Paketi.zip', tur: 'resmi', okundu: '2026-12-09' },
  { kimlik: 'gib-edefter-uyumluluk', ad: 'GİB e-Defter: Yazılım Uyumluluk Başvurusu', adres: 'https://www.edefter.gov.tr/edefteryazilimuyumlulukbasvurusu.html', tur: 'resmi', okundu: '2026-12-09' },
  { kimlik: 'gib-edefter-duyurular', ad: 'GİB e-Defter duyuruları (kebir yüklenmez 03.01.2025, yükleme tercihi 20.01.2026, envanter 2025-2026, VUK Sirküleri 198 ve 202)', adres: 'https://www.edefter.gov.tr/duyurular.html', tur: 'resmi', okundu: '2026-12-09' },
  { kimlik: 'alomaliye-edefter-teblig5', ad: 'alomaliye: e-Defter Genel Tebliği Sıra No: 5 (berat süreleri)', adres: 'https://www.alomaliye.com/2024/11/08/elektronik-defter-genel-tebligi-sira-no-5/', tur: 'ikincil', okundu: '2026-12-09' },
  { kimlik: 'pwc-2026-edefter-uyumluluk', ad: 'PwC 2026: e-Defter Paketi ve Yazılım Uyumluluk Kılavuzu güncellendi', adres: 'https://www.pwc.com.tr/tr/hizmetlerimiz/vergi/dolayli-vergi/bultenler/e-donusum-bultenleri/2026/e-defter-paketi-ve-e-defter-uygulamasi-yazilim-uyumluluk-kilavuzu-guncellenmistir-eenvanter-defterine-iliskin-duyuru-yayimlanmistir.html', tur: 'ikincil', okundu: '2026-12-09' },
  { kimlik: 'gib-asgari-kv-rehber', ad: 'GİB Yurt İçi Asgari Kurumlar Vergisi Rehberi (Nisan 2026, alomaliye kopyası)', adres: 'https://www.alomaliye.com/wp-content/uploads/2026/04/yurtici-asgari-kurumlar-nisan-2026.pdf', tur: 'ikincil', okundu: '2026-12-09' },
  { kimlik: 'alomaliye-asgari-kv', ad: 'alomaliye (A. Çakmakcı): Asgari kurumlar vergisi uygulaması', adres: 'https://www.alomaliye.com/2025/01/24/asgari-kurumlar-vergisi-uygulamasi-basliyor/', tur: 'ikincil', okundu: '2026-12-09' },
  { kimlik: 'alomaliye-gt588', ad: 'alomaliye: VUK Genel Tebliği Sıra No: 588 metni', adres: 'https://www.alomaliye.com/2025/12/31/vergi-usul-kanunu-genel-tebligi-sira-no-588/', tur: 'ikincil', okundu: '2026-12-09' },
  { kimlik: 'pwc-bilanco-hadleri', ad: 'PwC: Bilanço usulüne göre defter tutma hadleri (2025-2026)', adres: 'https://www.pwc.com.tr/tr/hizmetlerimiz/vergi/vergi-portali/pratik-bilgiler/hadler-ve-tutarlar/bilanco-usulune-gore-defter-tutma-hadleri.html', tur: 'ikincil', okundu: '2026-12-09' },
  { kimlik: 'alomaliye-sinif-degistirme', ad: 'alomaliye (A. Kartal): VUK 177-180 işletme-bilanço ayrımı', adres: 'https://www.alomaliye.com/2025/12/03/vuk-177-179-180-kapsaminda-isletme-bilanco-ayrimi-ve-2026-icin-tahmini-gecis-hadleri/', tur: 'ikincil', okundu: '2026-12-09' },
  { kimlik: 'alomaliye-berat-donem', ad: 'alomaliye: Berat yükleme dönemi tercihi', adres: 'https://www.alomaliye.com/2026/01/20/e-defter-ve-berat-dosyalarinin-aylik-veya-gecici-vergi-donemleri-bazinda-yuklenebilmesi/', tur: 'ikincil', okundu: OKUNDU },
  { kimlik: 'alomaliye-dbs', ad: 'alomaliye: 2026 DBS defter işlemleri', adres: 'https://www.alomaliye.com/wp-content/uploads/2025/12/2026-defter-islemleri-dbs.pdf', tur: 'ikincil', okundu: OKUNDU },
  { kimlik: 'alomaliye-kdv-oranlari', ad: 'alomaliye: Güncel KDV oranları (2007/13033 BKK birleştirilmiş metin)', adres: 'https://www.alomaliye.com/2015/08/30/kdv-oranlari-guncel/', tur: 'ikincil', okundu: '2026-12-14' },
  { kimlik: 'alomaliye-msugt-2', ad: 'alomaliye: 2 Sıra No.lu Muhasebe Sistemi Uygulama Genel Tebliği (RG 16.12.1993/21790)', adres: 'https://www.alomaliye.com/2000/12/16/2-seri-no-lu-muhasebe-sistemi-uygulama-genel-tebligi/', tur: 'ikincil', okundu: '2026-12-14' },
  { kimlik: 'alomaliye-kdv-gut-57', ad: 'alomaliye: KDV GUT Seri 57', adres: 'https://www.alomaliye.com/2026/01/31/katma-deger-vergisi-genel-uygulama-tebligi-seri-no-57/amp/', tur: 'ikincil', okundu: OKUNDU },
  { kimlik: 'pwc-2026-13-kdv-gut', ad: 'PwC 2026/13: KDV GUT değişikliği (Seri 58)', adres: 'https://www.pwc.com.tr/tr/hizmetlerimiz/vergi/dolayli-vergi/bultenler/kdv-otv-bultenleri/2026/kdv-genel-uygulama-tebliginde-degisiklik1.html', tur: 'ikincil', okundu: OKUNDU },
  { kimlik: 'pwc-2026-02-maktu', ad: 'PwC 2026/2: Yeniden değerleme ile maktu tutarlar', adres: 'https://www.pwc.com.tr/tr/hizmetlerimiz/vergi/dolayli-vergi/bultenler/kdv-otv-bultenleri/2026/yeniden-degerleme-oranina-gore-2026-yili-maktu.html', tur: 'ikincil', okundu: OKUNDU },
  { kimlik: 'yontem-tevkifat', ad: 'Yöntem YMM: Kısmi tevkifat tablosu', adres: 'https://www.yontemymm.com.tr/pratik-bilgiler/kdvde-kismi-tevkifat-tablosu', tur: 'ikincil', okundu: OKUNDU },
  { kimlik: 'alomaliye-7-gun', ad: 'alomaliye: 7 gün süresi karışıklığı', adres: 'https://www.alomaliye.com/2026/01/08/vergi-usul-kanunu-kapsaminda-fatura-duzenlenmesinde-7-gun-suresi-karmasasi/amp/', tur: 'ikincil', okundu: OKUNDU },
  { kimlik: 'alomaliye-vuk-588', ad: 'alomaliye: VUK Genel Tebliği 588', adres: 'https://www.alomaliye.com/2025/12/31/vergi-usul-kanunu-genel-tebligi-sira-no-588-vuk-588/amp/', tur: 'ikincil', okundu: OKUNDU },
  { kimlik: 'pwc-fatura-siniri', ad: 'PwC: Fatura düzenleme sınırı', adres: 'https://www.pwc.com.tr/tr/hizmetlerimiz/vergi/vergi-portali/pratik-bilgiler/hadler-ve-tutarlar/fatura-duzenleme-siniri.html', tur: 'ikincil', okundu: OKUNDU },
  { kimlik: 'muhasebetr-had', ad: 'muhasebetr: 2026 had ve miktarlar', adres: 'https://www.muhasebetr.com/appp/had-ve-miktarlar/', tur: 'ikincil', okundu: OKUNDU },
  { kimlik: 'turmob-saklama', ad: 'TÜRMOB: Defter ve belge saklama süreleri', adres: 'https://www.turmob.org.tr/BasinOdasi/BasinArsiv/Detay/9682a497-ca2e-487e-abb6-fe3440cdfa69/vuk-a-gore-defter-ve-belgelerin-saklanma-sureleri-ve-ozellikli-durumlar', tur: 'ikincil', okundu: OKUNDU },

  // Entegratör seçimi (2026-12-06)
  { kimlik: 'nilvera-gelistirici', ad: 'Nilvera geliştirici belgeleri (REST, OpenAPI)', adres: 'https://developer.nilvera.com', tur: 'ikincil', okundu: '2026-12-06' },
  { kimlik: 'nes-test-swagger', ad: 'NES test ortamı Swagger/OpenAPI (e-Fatura, e-Arşiv, e-İrsaliye, e-SMM, e-MM)', adres: 'https://apitest.nes.com.tr/einvoice/index.html', tur: 'ikincil', okundu: '2026-12-09' },
  { kimlik: 'nes-gelistirici', ad: 'NES Bilişim geliştirici portalı (REST, OpenAPI)', adres: 'https://developertest.nes.com.tr/docs', tur: 'ikincil', okundu: '2026-12-06' },
  { kimlik: 'qnb-entegrasyon', ad: 'QNB eSolutions e-Fatura entegrasyon rehberi (SOAP)', adres: 'https://www.qnbesolutions.com.tr/blog/efatura-entegrasyonu', tur: 'ikincil', okundu: '2026-12-06' },
  { kimlik: 'pwc-2026-39-earsiv-rapor', ad: 'PwC e-Dönüşüm Bülteni 2026/39: yeni e-Arşiv raporlama testi (son gün 07.12.2026)', adres: 'https://www.pwc.com.tr/tr/hizmetlerimiz/vergi/dolayli-vergi/bultenler/e-donusum-bultenleri/2026/ozel-entegratorler-ve-bilgi-islem-sistemleri-entegrasyonu-yapan-mukellefler-icin-raporlama-test-duyurusu-yayimlanmistir.html', tur: 'ikincil', okundu: '2026-12-06' },

  { kimlik: 'parasut-api', ad: 'Paraşüt API v4 belgesi (OpenAPI 4.1.0; OAuth 2.0 + PKCE, JSON:API, sayfa en çok 25, 429 sınırı)', adres: 'https://devhub.parasut.com/api-dokumantasyonu', tur: 'ikincil', okundu: '2026-12-14' },
  { kimlik: 'mihsap-api', ad: 'Mihsap API Postman koleksiyonları (yalnız belge yükleme/okuma; kayıt dışa aktarma ucu yok)', adres: 'https://mihsap.com/gelistiriciler', tur: 'ikincil', okundu: '2026-12-14' },
  { kimlik: 'rfc-7636', ad: 'RFC 7636: OAuth PKCE (S256, Ek B örneği)', adres: 'https://www.rfc-editor.org/rfc/rfc7636', tur: 'ikincil', okundu: '2026-12-14' },
  { kimlik: 'mcp-spesifikasyon', ad: 'Model Context Protocol spesifikasyonu (2025-06-18)', adres: 'https://modelcontextprotocol.io/specification/2025-06-18', tur: 'ikincil', okundu: '2026-12-10' },

  // Rakip kaynakları
  { kimlik: 'logo-go3', ad: 'Logo GO 3 tanıtım broşürü', adres: 'https://cdn.logo.com.tr/files/logocomtr/Uploads/Documents/logo-go-3-tan%C4%B1t%C4%B1m-bro%C5%9F%C3%BCr%C3%BC-tr.pdf', tur: 'rakip', okundu: OKUNDU },
  { kimlik: 'logo-tiger3', ad: 'Logo Tiger 3 tanıtım broşürü', adres: 'https://cdn.logo.com.tr/files/logocomtr/Uploads/Documents/logo-tiger-3-tanitim-brosuru-tr.pdf', tur: 'rakip', okundu: '2026-12-10' },
  { kimlik: 'parasut-ozellik', ad: 'Paraşüt özellikleri', adres: 'https://www.parasut.com/kullanim-kilavuzu/parasut-on-muhasebe-programi-ozellikleri', tur: 'rakip', okundu: OKUNDU },
  { kimlik: 'parasut-ai', ad: 'Paraşüt yapay zekâ özellikleri', adres: 'https://www.parasut.com/yapay-zeka-ozellikleri', tur: 'rakip', okundu: OKUNDU },
  { kimlik: 'rakip-moduller-derleme', ad: 'Luca, Logo, Mikro, Zirve dönem sonu, bordro ve stok modülleri (genel bilgiyle derlendi; tanıtım sayfalarıyla karşılaştırılacak)', adres: 'https://www.logo.com.tr', tur: 'rakip' },
  { kimlik: 'luca-brosur', ad: 'Luca genel broşür', adres: 'https://www.turmobeimza.com.tr/upload/docs/genel_brosur_luca.pdf', tur: 'rakip', okundu: OKUNDU },
  { kimlik: 'karekod-liste', ad: 'Karekod: 2026 ön muhasebe listesi', adres: 'https://www.karekod.org/blog/en-iyi-on-muhasebe-programlari/', tur: 'rakip', okundu: OKUNDU },
  { kimlik: 'ikas-liste', ad: 'ikas: Ön muhasebe programları', adres: 'https://ikas.com/tr/blog/en-iyi-on-muhasebe-programlari', tur: 'rakip', okundu: OKUNDU },
  { kimlik: 'mihsap-ozellik', ad: 'Mihsap: Tüm özellikler', adres: 'https://mihsap.com/mali-musavirler', tur: 'rakip', okundu: OKUNDU },
  { kimlik: 'mihsap-fiyat', ad: 'Mihsap: Fiyat', adres: 'https://mihsap.com/fiyat', tur: 'rakip', okundu: OKUNDU },
  { kimlik: 'mihsap-hesaplayici', ad: 'Mihsap: Müşavir hesapları', adres: 'https://mihsap.com/musavir-hesaplari', tur: 'rakip', okundu: OKUNDU },
  { kimlik: 'mihsap-ana', ad: 'Mihsap: Ana sayfa', adres: 'https://mihsap.com/', tur: 'rakip', okundu: '2026-11-29' },
  { kimlik: 'mihsap-entegrasyon', ad: 'Mihsap: Entegrasyonlar', adres: 'https://mihsap.com/entegrasyonlar', tur: 'rakip', okundu: '2026-11-29' },
  { kimlik: 'mihsap-dijital-kopru', ad: 'Mihsap: QNB Dijital Köprü', adres: 'https://mihsap.com/dijital-kopru', tur: 'rakip', okundu: '2026-11-29' },
  { kimlik: 'mihsap-dbs', ad: 'Mihsap: Defter-Beyan Sistemi rehberi', adres: 'https://mihsap.com/defter-beyan-sistemi', tur: 'rakip', okundu: '2026-11-29' },
  { kimlik: 'mihsap-gelistirici', ad: 'Mihsap: Geliştiriciler / API', adres: 'https://mihsap.com/gelistiriciler', tur: 'rakip', okundu: '2026-11-29' },
  { kimlik: 'mihsap-sss', ad: 'Mihsap: Sık sorulan sorular', adres: 'https://mihsap.com/sss', tur: 'rakip', okundu: '2026-11-29' },
];

export const KAYNAKLAR: ReadonlyMap<string, Kaynak> = new Map(liste.map(k => [k.kimlik, k]));
