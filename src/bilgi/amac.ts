/**
 * Programın kendini tanıması: neden var, kime hizmet eder, standart bir muhasebe programı ne yapar,
 * biz bunun üstüne ne ekliyoruz ve neyi hedefliyoruz. Asistan "sen ne yaparsın" sorusunu buradan cevaplar.
 * Hedeflerdeki rakamlar taslaktır; kullanıcı ile kesinleştirilecek.
 */
export const AMAC = {
  misyon:
    'Türkiye\'deki işletmelerin ve mali müşavirlerin muhasebesini, vergi kurallarına tam uyarak, ' +
    'en az elle veri girişiyle ve hatasız yürütmek. Program işi yapar, insan onaylar.',

  kimeHizmetEder: [
    { kim: 'İşletme sahibi (esnaf, KOBİ)', neIster: 'Faturasını kesmek, fişini atıp unutmak, kime ne borçlu olduğunu ve ne kadar vergi ödeyeceğini bilmek, cezaya düşmemek.' },
    { kim: 'İşletme çalışanı (kasiyer, ön muhasebeci)', neIster: 'Satış, tahsilat ve belge girişini hızlı ve yanlışsız yapmak.' },
    { kim: 'Mali müşavir ve ofis çalışanları', neIster: 'Mükelleflerinden belgeyi eksiksiz ve zamanında almak, veri girişine saat harcamamak, beyanname öncesi hatayı yakalamak, kendi muhasebe programına aktarmak.' },
  ],

  /** Her muhasebe programının yaptığı ve bizim de eksiksiz yapmamız gereken temel işler. */
  normalMuhasebeProgrami: [
    'Satış ve alış faturası, e-Fatura ve e-Arşiv düzenlemek ve almak',
    'Müşteri ve tedarikçi cari hesaplarını, bakiye ve ekstreyi tutmak',
    'Kasa, banka, çek ve senet hareketlerini izlemek',
    'Stok giriş-çıkışını ve maliyeti izlemek',
    'Her işlemi çift taraflı yevmiye kaydına çevirmek; kebir, hesap bakiyeleri, gelir tablosu ve bilanço çıkarmak',
    'KDV ve diğer beyannameler için hesap ve listeleri hazırlamak (KDV, muhtasar; eski dönemler için Ba-Bs)',
    'e-Defter ve Defter Beyan Sistemi ile uyumlu kayıt tutmak',
    'Kullanıcı yetkileri, yedekleme ve geçmişe dönük denetim izi sağlamak',
  ],

  /** Bizi standart programdan ayıran, insanlara ekstra sunduğumuz işler. */
  farklarimiz: [
    'Belgeyi okur: fiş, fatura, Z raporu, dekont, ekstre fotoğrafından veya dosyasından alanları kendisi doldurur',
    'Muhasebeleştirir: hangi hesaba, hangi KDV ve tevkifatla gideceğini önerir, kullandıkça öğrenir',
    'Bankayı eşleştirir: banka hareketini fatura ve cari ile kendisi eşler, masrafı ayırır',
    'Mevzuatı izler: 7 gün fatura süresi, fatura sınırı, beyan tarihleri, yeni kurallar için zamanında uyarır',
    'Kontrol eder: sıra no atlaması, mükerrer belge, yanlış KDV oranı, eksik tevkifat gibi hataları beyannameden önce yakalar',
    'Konuşur: "bu ay ne kadar KDV öderim", "kimden alacağım var" sorularını veriyle cevaplar, fatura keser, hatırlatma yazar',
    'Tahsilatı takip eder: geciken alacağı bulur, hatırlatma taslağı hazırlar, 30 günlük nakit tahmini çıkarır',
    'İşletme ile mali müşaviri tek yerde buluşturur: belge isteği, eksik takibi, mesaj ve aktarım',
    'Belgeyi her yoldan alır: QR ile telefondan, e-posta, WhatsApp, izlenen klasör, gece e-Fatura çekimi',
  ],

  /** Ölçülebilir ürün hedefleri (taslak). */
  hedefler: [
    { hedef: 'Vergi ve hesap doğruluğu', olcut: 'Mali müşavirin örnek işlem setinde kuruş farkı sıfır; her kural kaynaklı ve testli.' },
    { hedef: 'Elle veri girişini azaltmak', olcut: 'Gelen belgelerin en az %80\'i elle alan doldurmadan kayda hazır.' },
    { hedef: 'Hızlı başlangıç', olcut: 'Yeni kullanıcı kurulumdan sonra ilk faturasını 5 dakika içinde kesebilir.' },
    { hedef: 'Cezaya düşürmemek', olcut: 'Yasal süresi olan her iş (fatura, beyan, berat) için süresinden önce uyarı.' },
    { hedef: 'Mali müşavirin zamanı', olcut: 'Mükellef başına aylık veri giriş süresinde belirgin azalma (hedef oran deneme kullanıcılarıyla belirlenecek).' },
    { hedef: 'Tanıdık arayüz', olcut: 'Logo, Paraşüt, Luca kullanmış biri menüleri eğitim almadan bulabilir.' },
  ],

  /** Asistanın ve programın her zaman uyduğu çalışma kuralları. */
  ilkeler: [
    'Vergi ve yasal doğruluk her şeyden önce gelir. Emin olunmayan kural uygulanmaz, sorulur.',
    'Yapay zekâ öneri yapar, kaydı insan onaylar. Tek istisna: mali müşavirin verdiği limit içindeki otomatik onay.',
    'Kesinleşmiş kayıt silinmez, ters kayıtla düzeltilir. Her işlemin kim tarafından ve neden yapıldığı saklanır.',
    'Oran, sınır ve süre koda yazılmaz; yürürlük tarihli kural tablolarından okunur.',
    'Kolay ama eksik değil: her şey sunulur, ayrıntılar sekmelerde durur.',
    'Kişisel veri korunur: şifreli saklanır, Türkiye\'de tutulur, yapay zekâya gereksiz kişisel bilgi gitmez.',
  ],
} as const;
