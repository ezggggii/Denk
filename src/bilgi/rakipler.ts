/**
 * Rakiplerin yaptığı her işin bizdeki karşılığı. Hedef: mevcut programların yaptığı her şeyi yapmak ve fazlasını sunmak.
 * Her satır bir hizmete bağlıdır; testler bağlı olmayan rakip özelliği kalmadığını kontrol eder.
 * Kaynaklar: Muhasebe Altyapı Rehberi "Rakip programlarla karşılaştırma" ve "Mihsap karşılaştırması" sekmesi.
 */
export interface RakipOzelligi {
  rakip: string;
  grup: string;
  ozellik: string;
  /** Bizde karşılayan hizmet(ler). */
  hizmetler: readonly string[];
  kaynak: string;
}

const m = (grup: string, ozellik: string, ...hizmetler: string[]): RakipOzelligi => ({ rakip: 'Mihsap', grup, ozellik, hizmetler, kaynak: 'mihsap-ozellik' });

const E = 'Evrak işleme ve muhasebeleştirme', B = 'Banka otomasyonu ve AI ajanları', A = 'AI asistanı, analiz ve raporlar',
  I = 'Entegrasyonlar ve veri aktarımı', O = 'Ofis, mükellef ve uygulamalar', G = 'Veri güvenliği ve erişim', H = 'Müşavir hesaplayıcıları';

/** Mihsap'ın 70 özelliği ve 3 hesaplayıcısı (mihsap.com, 28.11.2026). */
export const MIHSAP: readonly RakipOzelligi[] = [
  m(E, 'Fiş, fatura ve Z raporu işleme', 'belge.yukle', 'belge.onay'),
  m(E, 'Dekont ve e-belge tanıma', 'belge.yukle'),
  m(E, 'Çoklu format (PDF, JPG, XML, HTML, Excel ekstre)', 'belge.yukle'),
  m(E, 'Otomatik evrak tasnifi', 'belge.yukle'),
  m(E, 'Envantere uygun e-Fatura (satırları stoğa işleme)', 'stok.kart', 'ebelge.gonder-al'),
  m(E, 'Toplu fatura onaylama (bizde fişler dahil)', 'belge.onay'),
  m(E, 'AI ile diğer belgeleri yorumlama', 'belge.diger'),
  m(E, 'Kullandıkça öğrenen işleme', 'belge.onay'),
  m(E, 'QR kodla telefondan belge yükleme', 'belge.kanallar'),
  m(E, 'Özel e-posta adresiyle belge alma', 'belge.kanallar'),
  m(E, 'Fatura detaylarını düzenleme', 'fatura.satis', 'fatura.alis'),
  m(E, 'Döviz ve TCMB kuru', 'fatura.dovizli', 'banka.virman'),
  m(E, 'KDV ve akaryakıt gider ayrımı', 'belge.sablon'),
  m(E, 'Fatura şablonları', 'belge.sablon'),
  m(E, 'Mükerrer ve hatalı belge kontrolü', 'belge.onay', 'rapor.dijital-denetim'),
  m(E, 'Onayı geri alma ve geri dönüşüm kutusu', 'belge.cop', 'defter.ters-kayit'),
  m(E, 'Diğer belgeleri yönetme', 'belge.diger'),
  m(E, 'OCR ve yükleme durumu takibi', 'belge.durum'),

  m(B, 'Ekstreyi okuyup muhasebeleştirme', 'banka.hareket'),
  m(B, 'Banka virman ajanı', 'banka.virman'),
  m(B, 'AI onay: limitli otomatik onay, anomali kontrolü', 'musavir.ai-onay'),
  m(B, 'Virman eşleştirme ve döviz kontrolü', 'banka.virman'),
  m(B, 'Banka komisyonlarını ayırma', 'banka.hareket'),
  m(B, 'Banka açıklamasına göre hesap eşleştirme kuralları', 'banka.kural'),
  m(B, 'Toplu banka muhasebeleştirme', 'banka.hareket'),
  m(B, 'Banka evrak numarası yönetimi', 'banka.hesap'),

  m(A, 'Akıllı müşavir asistanı', 'asistan.sohbet'),
  m(A, 'AI analizleri ve raporlar', 'asistan.sohbet', 'rapor.ozet'),
  m(A, 'Mükellef bazlı ve toplu raporlama', 'musavir.panel'),
  m(A, 'İşletme için veriyle sohbet', 'asistan.sohbet'),
  m(A, 'Anlık finansal görünüm', 'rapor.ozet'),
  m(A, 'AI ürün desteği', 'asistan.sohbet'),
  m(A, 'MCP bağlantısı', 'asistan.mcp'),
  m(A, 'Mükellef bazlı AI onay ayarları', 'musavir.ai-onay'),
  m(A, 'AI fatura onay raporu', 'musavir.ai-onay', 'defter.denetim-izi'),
  m(A, 'Dönem kontrol raporu', 'defter.donem-kilidi', 'musavir.panel'),
  m(A, 'Dijital denetim (sıra no, alış-satış, KDV, tevkifat)', 'rapor.dijital-denetim'),
  m(A, 'KDV indirim listesi, tevkifatlı satış listesi', 'vergi.kdv'),
  m(A, 'Belge ve banka istatistik paneli', 'belge.durum', 'musavir.panel'),

  m(I, 'Tüm muhasebe programlarıyla entegre', 'musavir.aktarim'),
  m(I, 'Paket programlara otomatik aktarım', 'musavir.aktarim'),
  m(I, 'GİB e-Arşiv / satış entegrasyonu', 'ebelge.gonder-al'),
  m(I, 'e-Fatura / e-Arşiv entegrasyonu', 'ebelge.gonder-al'),
  m(I, 'Defter Beyan Sistemi entegrasyonu', 'vergi.edefter', 'musavir.aktarim'),
  m(I, 'Geliştiriciler için API', 'ayar.baglanti'),
  m(I, 'Birden fazla entegratörden fatura çekme', 'ebelge.gonder-al'),
  m(I, 'Gece otomatik fatura çekimi', 'ebelge.gonder-al', 'belge.kanallar'),
  m(I, 'DBS mükellef ve kayıt türü senkronizasyonu', 'musavir.aktarim'),
  m(I, 'Excel içe ve dışa aktarım', 'genel.excel'),
  m(I, 'Tek fiş ve yeniden aktarım', 'musavir.aktarim'),
  m(I, 'Hesap planı çakışma kontrolü', 'musavir.aktarim', 'defter.hesap-plani'),

  m(O, 'Sınırsız mükellef', 'musavir.panel'),
  m(O, 'Sınırsız kullanıcı', 'ayar.kullanici'),
  m(O, 'Mükellefe özel mobil ve web uygulama', 'ayar.web-mobil'),
  m(O, 'Mükellef bildirimleri', 'genel.bildirim', 'musavir.isletme-tarafi'),
  m(O, 'Mobil, tablet ve masaüstü erişimi', 'ayar.web-mobil'),
  m(O, 'Dijital evrak arşivi (10 yıl)', 'belge.diger', 'ayar.guvenlik'),
  m(O, 'Toplu mükellef ekleme ve senkronizasyon', 'musavir.panel'),
  m(O, 'Mükellefe özel varsayılan hesap ve stok tanımları', 'defter.hesap-plani', 'stok.kart'),
  m(O, 'Şube yönetimi', 'ayar.firma', 'musavir.panel'),
  m(O, 'Çalışan yetkileri', 'ayar.kullanici', 'musavir.panel'),
  m(O, 'Firma bilgileri ve TÜRMOB KPS', 'ayar.firma', 'musavir.panel'),
  m(O, 'İşlem bildirimleri', 'genel.bildirim'),
  m(O, 'Hesap ve plan bilgileri', 'ayar.abonelik'),

  m(G, 'Aktarımda ve depolamada şifreleme', 'ayar.guvenlik'),
  m(G, 'Rol bazlı yetkilendirme', 'ayar.kullanici'),
  m(G, 'Denetim kayıtları', 'defter.denetim-izi'),
  m(G, 'KVKK ve GDPR uyumu', 'ayar.guvenlik'),
  m(G, 'Yedekleme ve felaket kurtarma', 'ayar.guvenlik'),
  m(G, 'Yüksek erişilebilirlik ve güvenlik testleri', 'ayar.guvenlik'),

  { rakip: 'Mihsap', grup: H, ozellik: 'Gelir vergisi hesaplama', hizmetler: ['vergi.hesaplayici'], kaynak: 'mihsap-hesaplayici' },
  { rakip: 'Mihsap', grup: H, ozellik: 'Finansman gider kısıtlaması', hizmetler: ['vergi.hesaplayici'], kaynak: 'mihsap-hesaplayici' },
  { rakip: 'Mihsap', grup: H, ozellik: 'Binek otomobil gider kısıtlaması', hizmetler: ['vergi.hesaplayici', 'belge.sablon'], kaynak: 'mihsap-hesaplayici' },
];

const r = (rakip: string, ozellik: string, kaynak: string, ...hizmetler: string[]): RakipOzelligi => ({ rakip, grup: 'Çekirdek modüller', ozellik, hizmetler, kaynak });

/** Logo GO 3, Paraşüt, Luca, Logo İşbaşı'nın çekirdek modülleri ve kullanıcının alıştığı davranışlar. */
export const DIGER_RAKIPLER: readonly RakipOzelligi[] = [
  r('Logo GO 3', 'Cari hesaplar', 'logo-go3', 'cari.hesap'),
  r('Logo GO 3', 'Stok (seri/lot, çoklu birim)', 'logo-go3', 'stok.kart', 'stok.lot'),
  r('Logo GO 3', 'Fiyat listeleri ve geçerlilik süreli fiyat koşulları', 'logo-go3', 'stok.fiyat'),
  r('Logo GO 3', 'Bütçe yönetimi', 'logo-go3', 'rapor.butce'),
  r('Logo Tiger 3', 'Yönetimsel raporlama için masraf merkezi ve proje kartları', 'logo-tiger3', 'rapor.masraf-merkezi'),
  r('Logo GO 3', 'Sipariş, irsaliye, fatura döngüsü tek tıkla', 'logo-go3', 'satis.siparis-irsaliye'),
  r('Logo GO 3', 'Kasa', 'logo-go3', 'banka.hesap'),
  r('Logo GO 3', 'Banka', 'logo-go3', 'banka.hareket', 'banka.hesap'),
  r('Logo GO 3', 'Kredi kartı', 'logo-go3', 'banka.kredi-karti'),
  r('Logo GO 3', 'Çek ve senet', 'logo-go3', 'banka.cek-senet'),
  r('Logo GO 3', 'Dövizli belge', 'logo-go3', 'fatura.dovizli'),
  r('Logo GO 3', 'Belgeden otomatik muhasebe fişi, standart hesap planı', 'logo-go3', 'defter.yevmiye', 'defter.hesap-plani'),
  r('Logo GO 3', 'KDV, muhtasar ve Ba-Bs hazırlığı', 'logo-go3', 'vergi.kdv', 'vergi.muhtasar', 'vergi.babs'),
  r('Logo GO 3', 'Klavye kısayolları (F2 ile yeni fatura)', 'logo-go3', 'genel.kisayol'),
  r('Paraşüt', 'Satışlar ve giderler', 'parasut-ozellik', 'fatura.satis', 'fatura.alis'),
  r('Paraşüt', 'Nakit (kasa, banka, çek)', 'parasut-ozellik', 'banka.hareket', 'banka.cek-senet'),
  r('Paraşüt', 'Stok ve depo', 'parasut-ozellik', 'stok.kart', 'stok.depo'),
  r('Paraşüt', 'Teklif', 'parasut-ozellik', 'satis.siparis-irsaliye'),
  r('Paraşüt', 'Raporlar', 'parasut-ozellik', 'rapor.ozet', 'rapor.mali-tablolar'),
  r('Paraşüt', 'Fiş okuma', 'parasut-ai', 'belge.yukle'),
  r('Paraşüt', 'Soru-cevap raporlama ve yardım asistanı', 'parasut-ai', 'asistan.sohbet'),
  r('Paraşüt', 'Kullanıcı ekleme ve kişi başı yetki', 'parasut-ozellik', 'ayar.kullanici'),
  r('Paraşüt', 'Excel\'den içe ve dışa aktarım', 'parasut-ozellik', 'genel.excel'),
  r('Luca', 'VKN/TCKN ile otomatik cari kart', 'luca-brosur', 'cari.vkn-sorgu', 'cari.hesap'),
  r('Luca', 'Banka ekstresi aktarımı', 'luca-brosur', 'banka.hareket'),
  r('Luca', 'Bordro', 'luca-brosur', 'genel.bordro'),
  r('Luca', 'Sabit kıymet', 'luca-brosur', 'defter.sabit-kiymet'),
  r('Luca', 'Yevmiye fişi', 'luca-brosur', 'defter.yevmiye'),
  r('Luca', 'Enflasyon muhasebesi', 'luca-brosur', 'defter.enflasyon'),
  r('Luca', 'GİB e-Beyanname\'ye tek tıkla gönderim', 'luca-brosur', 'vergi.beyanname'),
  r('Logo İşbaşı', 'Kasa, banka, cari, stok, teklif, sipariş', 'ikas-liste', 'banka.hesap', 'cari.hesap', 'stok.kart', 'satis.siparis-irsaliye'),
  r('Logo İşbaşı', 'Sesli komutla fatura', 'karekod-liste', 'asistan.sohbet'),
  r('Evobulut', 'e-Defter, hesap bakiyeleri, bilanço', 'karekod-liste', 'vergi.edefter', 'rapor.mali-tablolar'),
  // 2026-12-17: muhasebe ve ön muhasebe programlarında yaygın dönem sonu, bordro ve stok modülleri (genel bilgiyle derlendi;
  // tanıtım sayfalarıyla tek tek karşılaştırılacak, kaynak 'rakip-moduller-derleme').
  r('Luca', 'Dönem sonu işlemleri: yansıtma, gelir tablosu ve bilanço kapanışı, açılış fişi', 'rakip-moduller-derleme', 'defter.kapanis'),
  r('Luca', 'Senet reeskontu, gelecek aylara ait gider/gelir dağıtımı', 'rakip-moduller-derleme', 'defter.donem-sonu'),
  r('Luca', 'Kıdem ve ihbar tazminatı, fazla mesai', 'rakip-moduller-derleme', 'bordro.tazminat'),
  r('Logo GO 3', 'Banka kredileri ve ödeme planı', 'rakip-moduller-derleme', 'banka.kredi'),
  r('Logo GO 3', 'Üretim: ürün reçetesi ve üretim fişi', 'rakip-moduller-derleme', 'stok.uretim'),
  r('Logo GO 3', 'İthalat dosyası ve maliyet dağıtımı', 'rakip-moduller-derleme', 'stok.ithalat'),
  r('Logo GO 3', 'Cari hesap mutabakatı (e-mutabakat)', 'rakip-moduller-derleme', 'cari.mutabakat'),
  r('Luca', 'Kâr dağıtımı ve yasal yedek', 'rakip-moduller-derleme', 'defter.kar-dagitimi'),
];

/** Bizde olup rakiplerde (özellikle Mihsap'ta) olmayanlar. */
export const BIZE_OZGU: readonly { ozellik: string; hizmetler: readonly string[] }[] = [
  { ozellik: 'Kendi defterimiz: fatura, cari, stok, kasa, çek/senet, hesap bakiyeleri; paket programa ihtiyaç yok', hizmetler: ['defter.yevmiye', 'rapor.mali-tablolar'] },
  { ozellik: 'İşletme sahibinin günlük programı (Mihsap yalnız mali müşavir aracı)', hizmetler: ['fatura.satis', 'rapor.ozet'] },
  { ozellik: 'İnternet yokken çalışan masaüstü program', hizmetler: ['ayar.baglanti'] },
  { ozellik: '7 gün fatura süresi, fatura sınırı, bilanço sınırı gibi yasal uyarıların işletme tarafında verilmesi', hizmetler: ['asistan.mevzuat-uyari', 'ayar.firma'] },
  { ozellik: 'Tahsilat takibi ve hatırlatma', hizmetler: ['cari.tahsilat'] },
  { ozellik: 'WhatsApp\'tan belge ve soru', hizmetler: ['belge.kanallar'] },
  { ozellik: 'Fişlerde de toplu onay', hizmetler: ['belge.onay'] },
];

const ms = (kaynak: string, grup: string) => (ozellik: string, ...hizmetler: string[]): RakipOzelligi => ({ rakip: 'Mihsap', grup, ozellik, hizmetler, kaynak });

/**
 * Mihsap sitesinin "Tüm Özellikler" dışındaki sayfaları (29.11.2026): fiyat karşılaştırma tablosu, ana sayfa,
 * entegrasyonlar, Defter-Beyan rehberi, geliştirici API'si ve sık sorulan sorular. Sitede "100+" iddiası entegrasyon sayısı için.
 */
const f = ms('mihsap-fiyat', 'Fiyat karşılaştırma tablosu');
const a = ms('mihsap-ana', 'Ana sayfa');
const e = ms('mihsap-entegrasyon', 'Entegrasyonlar sayfası');
const d = ms('mihsap-dbs', 'Defter-Beyan Sistemi sayfası');
const g = ms('mihsap-gelistirici', 'Geliştiriciler / API');
const q = ms('mihsap-sss', 'Sık sorulan sorular');
const k = ms('mihsap-dijital-kopru', 'QNB Dijital Köprü');

export const MIHSAP_SITE: readonly RakipOzelligi[] = [
  f('Fiş, fatura, Z raporu otomatik muhasebeleştirme (OCR/IDP)', 'belge.yukle', 'belge.onay'),
  f('GİB e-Arşiv / satış entegrasyonu', 'ebelge.gonder-al'),
  f('e-Fatura / e-Arşiv entegrasyonu', 'ebelge.gonder-al'),
  f('Mükellefe özel mobil ve web uygulama', 'ayar.web-mobil'),
  f('Mükellef bildirim özelliği', 'genel.bildirim'),
  f('Mali müşavir yazılımları entegrasyonu', 'musavir.aktarim'),
  f('Sınırsız mükellef ekleme', 'musavir.panel'),
  f('Sınırsız kullanıcı ekleme', 'ayar.kullanici'),
  f('Yapay zekâ banka anlamlandırma', 'banka.hareket'),
  f('Banka virman robotiği', 'banka.virman'),
  f('Envantere uygun e-Fatura (ayrıntılı stok kayıt)', 'stok.kart'),
  f('Toplu fatura onaylama', 'belge.onay'),
  f('Yapay zekâ ile diğer mükellef belgeleri', 'belge.diger'),
  f('Akıllı müşavir asistanı (aylık soru kotası)', 'asistan.sohbet'),
  f('AI Onay (mükellef ve fatura limitli)', 'musavir.ai-onay'),
  f('MCP bağlantısı', 'asistan.mcp'),
  f('Evrak sınırı (plan başına kota)', 'ayar.abonelik'),
  f('Dijital evrak arşivleme (2-5 yıl)', 'belge.diger', 'ayar.guvenlik'),
  f('Paket aşım ücreti (evrak başına)', 'ayar.abonelik'),
  f('DBS entegrasyonu (ek modül)', 'vergi.edefter'),

  a('Fatura, dekont, e-belge otomatik tanıma', 'belge.yukle'),
  a('Yapay zekâ ile rapor ve analiz üretimi', 'asistan.sohbet', 'rapor.ozet'),
  a('Tek panelden tüm mükellefler', 'musavir.panel'),
  a('Sadece yüklenen evraklara göre ödeme', 'ayar.abonelik'),
  a('Telefon veya tablet üzerinden yükleme', 'belge.kanallar'),
  a('Yüklenen evrakların paket programa otomatik aktarımı', 'musavir.aktarim'),
  a('Evrak tasnifi, tek tıkla görüntüleme, temassız arşivleme', 'belge.diger', 'belge.yukle'),
  a('Mükellef bazında, toplu ve ay bazlı raporlama', 'musavir.panel', 'rapor.mali-tablolar'),
  a('Makine öğrenimi ile sürekli gelişim', 'belge.onay'),
  a('Uçtan uca şifreleme (TLS 1.3, AES-256, alan bazlı)', 'ayar.guvenlik'),
  a('7/24 kesintisiz erişim', 'ayar.guvenlik'),
  a('Bağımsız güvenlik testleri, OWASP ASVS L2', 'ayar.guvenlik'),
  a('100+ e-Fatura, banka ve muhasebe yazılımı entegrasyonu', 'ebelge.gonder-al', 'banka.hareket', 'musavir.aktarim'),
  a('Dashboard ve doğal dilde rapor / sohbet', 'asistan.sohbet', 'rapor.ozet'),
  a('Web sitesinde canlı demo (belge okutma)', 'genel.deneme'),

  e('Mevcut muhasebe programını değiştirmeden otomasyon', 'musavir.aktarim'),
  e('Masaüstü uygulamasıyla programa doğrudan veri aktarımı', 'musavir.aktarim', 'ayar.baglanti'),
  e('Mobil uygulama (App Store, Google Play, AppGallery)', 'ayar.web-mobil'),
  e('Masaüstü uygulama (Mac App Store, Microsoft Store)', 'ayar.baglanti'),
  e('3 gün ücretsiz deneme', 'genel.deneme'),

  d('Tüm entegratörlerden ve mobil / web kanalından faturaları tek yerde toplama', 'ebelge.gonder-al', 'belge.kanallar'),
  d('Belgeleri mükellefe göre otomatik ayırma', 'belge.yukle', 'musavir.panel'),
  d('Belgeyi matrah, KDV, stopaj, tevkifat satırlarına ayırma', 'belge.yukle', 'fatura.tevkifat', 'vergi.muhtasar'),
  d('Onaylanan kayıtları DBS\'ye gönderme, onaysız gönderim yok', 'vergi.edefter'),
  d('AI Onay: demirbaş, yatırım ve özel kalemleri otomatik onaylamaz', 'musavir.ai-onay', 'defter.sabit-kiymet'),
  d('AI Onay: geçmiş kararlardan öğrenme ve anomali kontrolü', 'musavir.ai-onay'),
  d('DBS defter türleri: işletme, çiftçi işletme, serbest meslek, amortisman, envanter, damga', 'vergi.edefter', 'ayar.firma'),
  d('DBS beyannameleri: yıllık gelir, MUHSGK, KDV, geçici, damga, ÖTV IV, GEKAP', 'vergi.beyanname'),
  d('Fatura, perakende fiş, Z raporu ve günlük hasılatın DBS\'ye toplu aktarımı', 'vergi.edefter', 'genel.excel'),
  d('DBS alt kullanıcı ve toplu yetkilendirme', 'vergi.edefter', 'ayar.kullanici'),
  d('e-SMM ve e-Arşiv faturalarını görüntüleme', 'ebelge.gonder-al'),

  g('Belge yükle, muhasebe verisini JSON al', 'genel.api'),
  g('Fiş ve fatura OCR servisi', 'genel.api', 'belge.yukle'),
  g('Banka ekstresi PDF okuma servisi', 'genel.api', 'banka.hareket'),
  g('Kimlik doğrulama, örnek koleksiyon ve belge sayfası', 'genel.api'),

  k('Banka pazar yerinde satış ve banka müşterisine indirim', 'genel.deneme'),

  q('Hangi muhasebe programlarıyla çalışır', 'musavir.aktarim'),
  q('Fatura kesilebilir mi', 'fatura.satis'),
  q('Kimler hesap açabilir', 'ayar.kullanici', 'musavir.panel'),
  q('Faturalar otomatik okunur mu (OCR)', 'belge.yukle'),
  q('Desteklenen dosya formatları', 'belge.yukle'),
  q('Dosya boyutu ve yükleme sınırı', 'belge.yukle', 'ayar.abonelik'),
  q('Telefondan fatura veya Z raporu yükleme', 'belge.kanallar'),
  q('Fiş ve faturaları toplu onaylama', 'belge.onay'),
  q('Onaylanmış faturayı silme veya geri alma', 'defter.ters-kayit', 'belge.cop'),
  q('İlk akaryakıt faturasında otomatik sınıflandırma', 'belge.sablon'),
  q('Varsayılan hesap ayarı geçmiş faturaları değiştirir mi', 'defter.hesap-plani'),
  q('Yüklenen belgenin nerede olduğunu görme', 'belge.durum'),
  q('Banka hareketlerini hesaplara işleme', 'banka.hareket'),
  q('Banka virman ajanı ne yapar', 'banka.virman'),
  q('Onaylı hareketi olan ekstreyi silme', 'banka.hareket', 'defter.ters-kayit'),
  q('AI fatura onayı nasıl çalışır', 'musavir.ai-onay'),
  q('Yapay zekâ asistanı ve ürün desteği', 'asistan.sohbet', 'genel.destek'),
  q('Ofis takibi için raporlar', 'musavir.panel'),
  q('e-Fatura entegratörü bağlama', 'ebelge.gonder-al', 'ayar.baglanti'),
  q('Otomatik fatura çekimi ve zamanı', 'ebelge.gonder-al'),
  q('Entegratör kullanıcı adı veya şifre hatası', 'ayar.baglanti', 'genel.destek'),
  q('Muhasebe programı bağlantı şifresini güncelleme', 'ayar.baglanti'),
  q('Doğrudan aktarım için masaüstü uygulama gerekli mi', 'musavir.aktarim', 'ayar.baglanti'),
  q('Çakışan veya üst hesabı olmayan hesapları düzeltme', 'defter.hesap-plani', 'musavir.aktarim'),
  q('Programda olup listede olmayan mükellef', 'musavir.panel'),
  q('Defter-Beyan bağlantısını kurma', 'vergi.edefter'),
  q('Oluşmayan KDV raporunu düzeltme', 'vergi.kdv', 'rapor.dijital-denetim'),
  q('Çalışanı belirli mükelleflerle sınırlama', 'musavir.panel', 'ayar.kullanici'),
  q('Kalan kontör ve yenileme tarihi', 'ayar.abonelik'),
  q('Mükellef ayarlarını açma', 'musavir.panel', 'ayar.firma'),
  q('Desteklenen tarayıcılar', 'ayar.baglanti'),
  q('Destekle iletişim', 'genel.destek'),
  q('Veriler güvende mi', 'ayar.guvenlik'),
  q('Ücretsiz deneme nasıl işler', 'genel.deneme'),
  q('Web tabanlı muhasebe programı entegrasyonu', 'musavir.aktarim'),
  q('Listede görünmeyen mükellefler', 'musavir.panel'),
  q('Mükellef eklemenin kaç yolu var', 'musavir.panel', 'genel.excel'),
  q('Mükellefin faturalarını yükleme', 'belge.yukle'),
  q('Yüklenen faturalar nereye gider, nasıl işlenir', 'belge.onay', 'belge.durum'),
  q('Muhasebeleşen belgeleri görme', 'defter.yevmiye', 'belge.durum'),
  q('Eksik veya yanlış tarihli faturaları bulma', 'rapor.dijital-denetim'),
  q('Yanlış aktarılan faturayı geri alma', 'musavir.aktarim', 'defter.ters-kayit'),
  q('Banka ekstresi ekleme', 'banka.hareket'),
  q('Mükellefin kendi belgesini yüklemesi', 'belge.kanallar', 'musavir.isletme-tarafi'),
  q('Her seferinde aynı hesap kodunu otomatik doldurma', 'banka.kural', 'belge.onay'),
  q('Sıralı cari hesap açılışını otomatikleştirme', 'cari.hesap', 'defter.hesap-plani'),
  q('Muhasebe programı bağlantısını kurma', 'musavir.aktarim'),
  q('İşlenmiş belgeleri Excel ile alma', 'genel.excel'),
];

/** Rakibin entegre olduğu e-belge sağlayıcıları ve bankalar. Seçeceğimiz entegratör ve banka bağlantıları bu listeden önceliklendirilir (araştırma kuyruğu madde 7). */
export const ENTEGRASYON_HEDEFLERI = {
  eBelge: ['Nilvera', 'Nesbilgi', 'Kolaysoft', 'İce Teknoloji', 'Hızlı Bilişim', 'Mysoft', 'EDM', 'Doğan e-Dönüşüm', 'İzibiz', 'Logo İşbaşı', 'Ödeal', 'e-Faturam Cepte', 'QNB eFinans', 'Dijital Smart', 'Uyumsoft', 'Türkkep', 'Süper Entegratör', 'Protel', 'GAİ', 'Sovos', 'Sysmond', 'Türk Fatura', 'GİB e-Arşiv Portal'],
  bankalar: ['Akbank', 'Garanti BBVA', 'Halkbank', 'İş Bankası', 'QNB', 'Vakıfbank', 'Ziraat Katılım'],
  muhasebeProgramlari: ['Luca', 'Zirve', 'Logo', 'Mikro', 'ETA', 'Kalfa', 'Defter Beyan Sistemi'],
} as const;
