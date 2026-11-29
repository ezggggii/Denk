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
  m(A, 'MCP bağlantısı', 'ayar.baglanti'),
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
  m(O, 'Mükellefe özel mobil ve web uygulama', 'ayar.baglanti'),
  m(O, 'Mükellef bildirimleri', 'genel.bildirim', 'musavir.isletme-tarafi'),
  m(O, 'Mobil, tablet ve masaüstü erişimi', 'ayar.baglanti'),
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
  r('Logo GO 3', 'Stok (seri/lot, çoklu birim)', 'logo-go3', 'stok.kart'),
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
  r('Paraşüt', 'Stok ve depo', 'parasut-ozellik', 'stok.kart'),
  r('Paraşüt', 'Teklif', 'parasut-ozellik', 'satis.siparis-irsaliye'),
  r('Paraşüt', 'Raporlar', 'parasut-ozellik', 'rapor.ozet', 'rapor.mali-tablolar'),
  r('Paraşüt', 'Fiş okuma', 'parasut-ai', 'belge.yukle'),
  r('Paraşüt', 'Soru-cevap raporlama ve yardım asistanı', 'parasut-ai', 'asistan.sohbet'),
  r('Paraşüt', 'Kullanıcı ekleme ve kişi başı yetki', 'parasut-ozellik', 'ayar.kullanici'),
  r('Paraşüt', 'Excel\'den içe ve dışa aktarım', 'parasut-ozellik', 'genel.excel'),
  r('Luca', 'VKN/TCKN ile otomatik cari kart', 'luca-brosur', 'cari.hesap', 'genel.kisayol'),
  r('Luca', 'Banka ekstresi aktarımı', 'luca-brosur', 'banka.hareket'),
  r('Luca', 'Bordro', 'luca-brosur', 'genel.bordro'),
  r('Luca', 'Sabit kıymet', 'luca-brosur', 'defter.sabit-kiymet'),
  r('Luca', 'Yevmiye fişi', 'luca-brosur', 'defter.yevmiye'),
  r('Luca', 'Enflasyon muhasebesi', 'luca-brosur', 'defter.enflasyon'),
  r('Luca', 'GİB e-Beyanname\'ye tek tıkla gönderim', 'luca-brosur', 'vergi.beyanname'),
  r('Logo İşbaşı', 'Kasa, banka, cari, stok, teklif, sipariş', 'ikas-liste', 'banka.hesap', 'cari.hesap', 'stok.kart', 'satis.siparis-irsaliye'),
  r('Logo İşbaşı', 'Sesli komutla fatura', 'karekod-liste', 'asistan.sohbet'),
  r('Evobulut', 'e-Defter, mizan, bilanço', 'karekod-liste', 'vergi.edefter', 'rapor.mali-tablolar'),
];

/** Bizde olup rakiplerde (özellikle Mihsap'ta) olmayanlar. */
export const BIZE_OZGU: readonly { ozellik: string; hizmetler: readonly string[] }[] = [
  { ozellik: 'Kendi defterimiz: fatura, cari, stok, kasa, çek/senet, mizan; paket programa ihtiyaç yok', hizmetler: ['defter.yevmiye', 'rapor.mali-tablolar'] },
  { ozellik: 'İşletme sahibinin günlük programı (Mihsap yalnız mali müşavir aracı)', hizmetler: ['fatura.satis', 'rapor.ozet'] },
  { ozellik: 'İnternet yokken çalışan masaüstü program', hizmetler: ['ayar.baglanti'] },
  { ozellik: '7 gün fatura süresi, fatura sınırı, bilanço sınırı gibi yasal uyarıların işletme tarafında verilmesi', hizmetler: ['asistan.mevzuat-uyari', 'ayar.firma'] },
  { ozellik: 'Tahsilat takibi ve hatırlatma', hizmetler: ['cari.tahsilat'] },
  { ozellik: 'WhatsApp\'tan belge ve soru', hizmetler: ['belge.kanallar'] },
  { ozellik: 'Fişlerde de toplu onay', hizmetler: ['belge.onay'] },
];
