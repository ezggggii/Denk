# Denk: Ne yapar, neden var

Bu dosya `src/bilgi` içeriğinden otomatik üretilir (`npm run katalog`). Elle düzenleme yapmayın; değişikliği koddaki kataloğa yazın.

## Amaç

Türkiye'deki işletmelerin ve mali müşavirlerin muhasebesini, vergi kurallarına tam uyarak, en az elle veri girişiyle ve hatasız yürütmek. Program işi yapar, insan onaylar.

## Kime hizmet eder

- **İşletme sahibi (esnaf, KOBİ):** Faturasını kesmek, fişini atıp unutmak, kime ne borçlu olduğunu ve ne kadar vergi ödeyeceğini bilmek, cezaya düşmemek.
- **İşletme çalışanı (kasiyer, ön muhasebeci):** Satış, tahsilat ve belge girişini hızlı ve yanlışsız yapmak.
- **Mali müşavir ve ofis çalışanları:** Mükelleflerinden belgeyi eksiksiz ve zamanında almak, veri girişine saat harcamamak, beyanname öncesi hatayı yakalamak, kendi muhasebe programına aktarmak.

## Normal bir muhasebe programı ne yapar

- Satış ve alış faturası, e-Fatura ve e-Arşiv düzenlemek ve almak
- Müşteri ve tedarikçi cari hesaplarını, bakiye ve ekstreyi tutmak
- Kasa, banka, çek ve senet hareketlerini izlemek
- Stok giriş-çıkışını ve maliyeti izlemek
- Her işlemi çift taraflı yevmiye kaydına çevirmek; kebir, hesap bakiyeleri, gelir tablosu ve bilanço çıkarmak
- KDV ve diğer beyannameler için hesap ve listeleri hazırlamak (KDV, muhtasar; eski dönemler için Ba-Bs)
- e-Defter ve Defter Beyan Sistemi ile uyumlu kayıt tutmak
- Kullanıcı yetkileri, yedekleme ve geçmişe dönük denetim izi sağlamak

## Denk bunlara ek olarak ne yapar

- Belgeyi okur: fiş, fatura, Z raporu, dekont, ekstre fotoğrafından veya dosyasından alanları kendisi doldurur
- Muhasebeleştirir: hangi hesaba, hangi KDV ve tevkifatla gideceğini önerir, kullandıkça öğrenir
- Bankayı eşleştirir: banka hareketini fatura ve cari ile kendisi eşler, masrafı ayırır
- Mevzuatı izler: 7 gün fatura süresi, fatura sınırı, beyan tarihleri, yeni kurallar için zamanında uyarır
- Kontrol eder: sıra no atlaması, mükerrer belge, yanlış KDV oranı, eksik tevkifat gibi hataları beyannameden önce yakalar
- Konuşur: "bu ay ne kadar KDV öderim", "kimden alacağım var" sorularını veriyle cevaplar, fatura keser, hatırlatma yazar
- Tahsilatı takip eder: geciken alacağı bulur, hatırlatma taslağı hazırlar, 30 günlük nakit tahmini çıkarır
- İşletme ile mali müşaviri tek yerde buluşturur: belge isteği, eksik takibi, mesaj ve aktarım
- Belgeyi her yoldan alır: QR ile telefondan, e-posta, WhatsApp, izlenen klasör, gece e-Fatura çekimi

## Hedefler (taslak)

| Hedef | Ölçüt |
| --- | --- |
| Vergi ve hesap doğruluğu | Mali müşavirin örnek işlem setinde kuruş farkı sıfır; her kural kaynaklı ve testli. |
| Elle veri girişini azaltmak | Gelen belgelerin en az %80'i elle alan doldurmadan kayda hazır. |
| Hızlı başlangıç | Yeni kullanıcı kurulumdan sonra ilk faturasını 5 dakika içinde kesebilir. |
| Cezaya düşürmemek | Yasal süresi olan her iş (fatura, beyan, berat) için süresinden önce uyarı. |
| Mali müşavirin zamanı | Mükellef başına aylık veri giriş süresinde belirgin azalma (hedef oran deneme kullanıcılarıyla belirlenecek). |
| Tanıdık arayüz | Logo, Paraşüt, Luca kullanmış biri menüleri eğitim almadan bulabilir. |

## Çalışma ilkeleri

1. Vergi ve yasal doğruluk her şeyden önce gelir. Emin olunmayan kural uygulanmaz, sorulur.
2. Yapay zekâ öneri yapar, kaydı insan onaylar. Tek istisna: mali müşavirin verdiği limit içindeki otomatik onay.
3. Kesinleşmiş kayıt silinmez, ters kayıtla düzeltilir. Her işlemin kim tarafından ve neden yapıldığı saklanır.
4. Oran, sınır ve süre koda yazılmaz; yürürlük tarihli kural tablolarından okunur.
5. Kolay ama eksik değil: her şey sunulur, ayrıntılar sekmelerde durur.
6. Kişisel veri korunur: şifreli saklanır, Türkiye'de tutulur, yapay zekâya gereksiz kişisel bilgi gitmez.

## Hizmet kataloğu

Toplam 97 hizmet: 58 temel muhasebe işlevi, 39 Denk farkı.

### Defter

#### Yevmiye defteri

- **Amaç:** Her işlemi çift taraflı, değiştirilemez ve sıralı bir kayıt olarak tutmak.
- **Kim kullanır:** mali müşavir, müşavir ofis çalışanı, işletme sahibi
- **Ne için:** Yasal defteri tutmak; Bir işlemin hangi hesaplara gittiğini görmek
- **Otomasyon:** Her belgeden fiş üretir; Borç ve alacak eşit değilse kaydı reddeder; Yevmiye numarasını sırayla verir
- **Kurallar:** Borç toplamı alacak toplamına eşit olmalı; Tutarlar kuruş cinsinden tam sayı, kayan nokta yok; Bir satırda borç ve alacak aynı anda dolu olamaz
- **Mevzuat:** VUK, TTK, MSUGT
- **Nasıl çalışır:** Tek bir değişmez defter; her kayıt bir öncekinin özetini taşır (zincirleme özet), araya kayıt sokmak veya değiştirmek fark edilir.
- **Yeri:** Raporlar > Muhasebe > Yevmiye ve kebir · Faz 1 · çalışıyor

#### Ters kayıtla düzeltme

- **Amaç:** Yanlış kaydı silmeden, izini koruyarak düzeltmek.
- **Kim kullanır:** mali müşavir, işletme sahibi
- **Ne için:** Hatalı girilen faturayı iptal etmek; Yanlış hesaba atılan gideri düzeltmek
- **Otomasyon:** Orijinal fişin tam tersini üretir; İki fişi birbirine bağlar; Gerekçeyi denetim izine yazar
- **Kurallar:** Kesinleşmiş kayıt silinmez; Gerekçe zorunlu; Ters kaydın tersi alınamaz, yeni kayıt girilir
- **Mevzuat:** VUK, TTK
- **Nasıl çalışır:** Silme yerine iptal; hesap bakiyelerinde ikisi birbirini sıfırlar, denetimde ikisi de görünür.
- **Yeri:** Faturalar > fatura detayı > İptal et · Faz 1 · çalışıyor

#### Dönem kilidi

- **Amaç:** Beyanı verilmiş veya beratı alınmış aya sonradan kayıt girilmesini önlemek.
- **Kim kullanır:** mali müşavir
- **Ne için:** Beyanname sonrası ayı kapatmak; Zorunlu bir düzeltme için ayı gerekçeyle açmak
- **Otomasyon:** Beyan ve e-Defter beratı sonrası kilitlemeyi önerir; Kilitli aya kayıt denemesini engeller
- **Kurallar:** Kilidi yalnız mali müşavir rolü açar; Açarken gerekçe zorunlu ve denetim izine yazılır
- **Mevzuat:** e-Defter GT, VUK
- **Nasıl çalışır:** Ay bazında kilit; kilitli dönemdeki düzeltme sonraki açık döneme ters kayıtla yapılır.
- **Yeri:** Raporlar > Dönem kontrol · Faz 1 · çalışıyor

#### Denetim izi

- **Amaç:** Kimin, ne zaman, neyi, hangi gerekçeyle yaptığını kanıtlanabilir biçimde saklamak.
- **Kim kullanır:** mali müşavir, işletme sahibi
- **Ne için:** Bir kaydı kimin girdiğini görmek; Asistanın hangi kaydı önerdiğini ve güvenini görmek; Vergi incelemesinde kayıt bütünlüğünü göstermek
- **Otomasyon:** Her işlemi kaydeder; Zincirin bozulup bozulmadığını kendisi doğrular
- **Kurallar:** Kayıt elle mi, asistan önerisiyle mi geldi ayrı tutulur; Denetim kaydı silinemez
- **Mevzuat:** VUK, KVKK
- **Nasıl çalışır:** SHA-256 zincirleme özet; her açılışta ve yedekten dönüşte doğrulama.
- **Yeri:** Raporlar > Kontrol > Denetim kayıtları · Faz 1 · çalışıyor

#### Tekdüzen hesap planı

- **Amaç:** Kayıtları resmî hesap planına uygun hesaplara işlemek.
- **Kim kullanır:** mali müşavir, müşavir ofis çalışanı
- **Ne için:** Alt hesap açmak; Varsayılan satış, gider ve KDV hesaplarını belirlemek
- **Otomasyon:** Cari, banka ve stok kartı açılınca alt hesabı kendisi açar; Planda olmayan hesaba kaydı reddeder
- **Kurallar:** Ana hesaplar Tekdüzen Hesap Planına uygun olmalı; Alt hesap ana hesabın altında açılır; Varsayılan hesap değişikliği geçmiş kayıtları değiştirmez, yalnız sonrakilere uygulanır; Üst hesabı olmayan veya çakışan hesap kayda izin vermez
- **Mevzuat:** MSUGT
- **Nasıl çalışır:** Ana hesaplar sabit tablo; alt hesaplar firmaya özel ve mali müşavirin programıyla çakışma kontrolünden geçer.
- **Yeri:** Ayarlar > Varsayılan hesaplar · Faz 1 · çalışıyor

#### Yürürlük tarihli kural tabloları (fark)

- **Amaç:** Vergi oranlarının, sınırların ve sürelerin işlem tarihinde geçerli değerle uygulanmasını sağlamak.
- **Kim kullanır:** mali müşavir
- **Ne için:** Geçmiş tarihli bir faturayı o günün oranıyla doğru hesaplamak; Yeni yıl tutarlarının ne zaman devreye girdiğini görmek
- **Otomasyon:** İşlem tarihine göre doğru kuralı seçer; Geçerli kural yoksa sessizce varsayılan kullanmaz, hata verir; Kurallar programdan ayrı güncellenir
- **Kurallar:** Hiçbir oran, sınır veya süre koda yazılmaz; Her kuralın kaynağı ve doğrulanma durumu tutulur
- **Mevzuat:** KDVK 28, VUK GT 588
- **Nasıl çalışır:** Her kural başlangıç ve bitiş tarihiyle saklanır; çakışan tarih aralığı kabul edilmez.
- **Yeri:** Ayarlar > Asistan > Mevzuat uyarıları · Faz 1 · çalışıyor

#### İşletme defteri ve serbest meslek kazanç defteri

- **Amaç:** Bilanço esasına tabi olmayan işletmelerin (ikinci sınıf tüccar, serbest meslek, çiftçi) yasal defterini tutmak.
- **Kim kullanır:** işletme sahibi, mali müşavir, müşavir ofis çalışanı
- **Ne için:** Şahıs işletmesinin gider ve hasılatını işletme defterine yazmak; Serbest meslek makbuzlarını kazanç defterine işlemek; DBS'ye defter kaydı göndermek
- **Otomasyon:** Fatura ve gideri işletme defterinin gider/hasılat sütununa atar; KDV ve stopajı ayrı sütunda tutar; Yıl sonu kâr hesabını çıkarır
- **Kurallar:** İşletme defteri çift taraflı değildir; gider ve hasılat sütunları; Sınır aşılınca ertesi yıl bilanço esasına geçiş; Kesin kayıt silinmez, düzeltme kaydıyla değişir
- **Mevzuat:** VUK 178-180, VUK 210, VUK 177, DBS
- **Nasıl çalışır:** Belge ve onay akışı bilanço ile aynı; yalnız defter biçimi farklı. Firma kartındaki defter türü hangi defterin tutulacağını belirler.
- **Yeri:** Muhasebe > İşletme defteri · Faz 2 · çalışıyor

#### Demirbaş ve amortisman

- **Amaç:** Demirbaş alımlarını doğrudan gider mi amortisman mı ayırmak ve amortismanı hesaplamak.
- **Kim kullanır:** mali müşavir, işletme sahibi
- **Ne için:** Bilgisayar, makine, araç alımını kaydetmek; Yıl sonu amortisman fişi
- **Otomasyon:** Doğrudan gider sınırına göre öneri yapar; Amortisman tablosunu ve fişini üretir; Belge saklama süresini itfadan sonra 5 yıl uzatır
- **Yapay zekâ:** Faturadaki kalemin demirbaş olup olmadığını fark eder.
- **Kurallar:** Doğrudan gider sınırı yıllık tutardan; Amortisman oranları ilgili listeden; Amortismana tabi varlık belgesi itfadan sonra 5 yıl saklanır
- **Mevzuat:** VUK 313, VUK GT 588, VUK 253
- **Nasıl çalışır:** Sabit kıymet kartı + amortisman planı; fiş yıl sonu veya dönem sonu.
- **Yeri:** Raporlar > Muhasebe > Demirbaş ve amortisman · Faz 3 · çalışıyor

#### Enflasyon düzeltmesi

- **Amaç:** Mali tabloları gerektiğinde enflasyon düzeltmesine tabi tutmak.
- **Kim kullanır:** mali müşavir
- **Ne için:** Dönem sonu enflasyon düzeltmesi
- **Otomasyon:** Yİ-ÜFE katsayılarını çeker; Parasal olmayan kalemleri düzeltir ve fişi önerir
- **Kurallar:** Uygulanıp uygulanmayacağı ve dönemleri mevzuata göre (2026 uygulaması teyit edilecek)
- **Mevzuat:** VUK mük. 298
- **Nasıl çalışır:** Katsayılar referans veri tablosunda; düzeltme fişi ayrı ve geri alınabilir.
- **Yeri:** Raporlar > Muhasebe > Enflasyon düzeltmesi · Faz 4 · çalışıyor

#### Yıl sonu kapanış ve yeni yıl açılışı

- **Amaç:** Yılı yasal sırayla kapatmak: gider yansıtması, vergi karşılığı, gelir tablosu ve bilanço kapanışı, yeni yılın açılış fişi.
- **Kim kullanır:** mali müşavir, işletme sahibi
- **Ne için:** Aralık sonunda defteri kapatmak; Yeni yılın açılış fişini yazmak; Kârı geçmiş yıllara devretmek
- **Otomasyon:** 7xx giderlerini yansıtma hesaplarıyla 6xx'e aktarır; 6xx hesaplarını 690-692 üzerinden 590/591'e kapatır; Bütün bilanço hesaplarını kapatıp 1 Ocak açılış fişini yazar; Açılışı e-Defter'in ilk, kapanışı son maddesi yapar; Kapanışı ters kayıtla geri alır
- **Kurallar:** Kapanıştan sonra raporlar aynı rakamı verir (kapanış fişleri raporda sayılmaz); Vergi karşılığını mali müşavir verir; 193 peşin vergi 371'e mahsup edilir; Bir yıl bir kez kapatılır
- **Mevzuat:** MSUGT, TTK 64
- **Nasıl çalışır:** src/defter/kapanis.ts; etiketler YANSITMA-, VERGI-KARSILIGI-, KAPANIS-GELIR-, KAPANIS-BILANCO-, ACILIS-.
- **Yeri:** Muhasebe > Dönem sonu > Yıl sonu kapanışı · Faz 5 · çalışıyor

#### Dönem sonu değerleme ve tahakkuklar

- **Amaç:** Dönemsellik ilkesine uygun kâr: senet reeskontu, peşin ödenen gider ve peşin alınan gelirin aylara dağıtımı, kredi faiz tahakkuku.
- **Kim kullanır:** mali müşavir
- **Ne için:** Yıl sonunda vadeli senetleri bugünkü değere indirmek; Peşin kira ve sigortayı aylara yaymak; Kredi faizini tahakkuk ettirmek
- **Otomasyon:** Portföydeki senetlerden reeskontu iç iskontoyla hesaplar ve ertesi gün ters kaydını yazar; Peşin gider/geliri her ay 180-280 (380-480) arasında kaydırır; İşlenmemiş ayları sırayla işler, tekrar işlemez
- **Kurallar:** Alacak senetlerini reeskonta tabi tutan borç senetlerini de tutar (VUK 285); Reeskont oranı TCMB reeskont faizidir, kullanıcı girer; 180/380 gelecek 12 ayı, 280/480 sonrasını gösterir
- **Mevzuat:** VUK 281, 285, MSUGT
- **Nasıl çalışır:** src/defter/reeskont.ts, src/defter/dagitim.ts, src/banka/kredi.ts faizTahakkuku. Şüpheli alacak karşılığı cari.tahsilat'ta; kur değerlemesi banka.degerleme'de.
- **Yeri:** Muhasebe > Dönem sonu · Faz 5 · çalışıyor

#### Kâr dağıtımı ve yasal yedek

- **Amaç:** Genel kurul kararıyla kârı yasal yedek, ortak payları ve stopajla doğru dağıtmak.
- **Kim kullanır:** mali müşavir, işletme sahibi
- **Ne için:** Önceki yıl kârını ortaklara dağıtmak; Yasal yedek tutarını bulmak; Kâr payı stopajını hesaplamak
- **Otomasyon:** 1. ve 2. tertip yasal yedeği hesaplar; Gerçek kişi ortakta %15 stopajı keser, kurum ortakta kesmez; Dağıtılmayan kârı 570'e aktarır
- **Kurallar:** 1. tertip: kârın %5'i, yedek sermayenin %20'sine ulaşana kadar; 2. tertip: dağıtılandan sermayenin %5'i düşülünce kalanın %10'u; Kâr payı stopajı muhtasarda 061 koduyla
- **Mevzuat:** TTK 519, GVK 94
- **Nasıl çalışır:** src/defter/karDagitimi.ts; stopaj oranı STOPAJ_ORANLARI kar-payi.
- **Yeri:** Muhasebe > Dönem sonu > Kâr dağıtımı · Faz 5 · çalışıyor

### Faturalar

#### Satış faturası

- **Amaç:** Satışı yasal fatura olarak düzenlemek ve muhasebeye işlemek.
- **Kim kullanır:** işletme sahibi, çalışan
- **Ne için:** Müşteriye fatura kesmek; Satışı cariye ve stoğa yansıtmak
- **Otomasyon:** KDV'yi satır bazında hesaplar, iskonto ve ondalık miktarı yuvarlama hatası olmadan uygular; 120 / 600 / 391 fişini üretir; GİB biçiminde, atlamayan fatura numarası verir; Alıcı e-Fatura mükellefiyse e-Fatura, değilse e-Arşiv seçer; Teslimden 7 gün geçtiyse uyarır; Stoğu düşer (planlı)
- **Yapay zekâ:** Önceki faturalardan müşteri, ürün ve fiyatı doldurur; doldurduğu alanları işaretler.
- **Kurallar:** Fatura teslimden itibaren 7 gün içinde düzenlenir; Geçerli KDV oranı dışında oran kabul edilmez; Fatura sınırının üstündeki satışta fatura zorunlu; perakende fişle satışta sınır aşılınca uyarı; KDV oranı satıcının NACE koduyla çelişirse kesmeden önce uyarı; istisnada 555 kodu; Gerçek kişi alıcıda TCKN ve ad, şirkette yalnız VKN; Düzenleme tarihi ile imza zamanı ayrı alan
- **Mevzuat:** VUK 229-232, VUK 231/5, KDVK 28, VUK GT 509, UBL-TR, NACE kontrolü
- **Nasıl çalışır:** Tek form, e-belge türü alıcıya göre seçilir; kâğıt fatura modülü yok.
- **Yeri:** Faturalar > Yeni fatura (F2) · Faz 1 · çalışıyor

#### Alış ve gider faturası

- **Amaç:** Alınan faturayı gider veya stok olarak kaydedip KDV'sini indirime almak.
- **Kim kullanır:** işletme sahibi, çalışan, mali müşavir
- **Ne için:** Tedarikçi faturasını işlemek; İndirilecek KDV'yi doğru hesaba almak
- **Otomasyon:** Gider veya stok / 191 / 320 fişini üretir; Aynı tedarikçinin aynı faturasının ikinci kez girilmesini engeller; KDV indirim süresi geçmiş faturayı yakalar; Gelen e-Faturayı her gece kendisi çeker ve onay kuyruğuna düşürür
- **Yapay zekâ:** Faturanın içeriğine göre gider hesabını önerir; benzer faturalardan öğrenir.
- **Kurallar:** KDV indirimi için belge şartı; İndirim hakkı süresi; Binek oto ve finansman gideri kısıtlamaları
- **Mevzuat:** KDVK 29, 34, GVK 40, 68, GVK 41, KVK
- **Nasıl çalışır:** Gider hesabı önerisi kural + geçmiş + yapay zekâ sırasıyla; emin değilse sorar.
- **Yeri:** Faturalar ve e-Belgeler > Gelen · Faz 1 · çalışıyor

#### KDV tevkifatı

- **Amaç:** Tevkifata tabi işlerde KDV'nin doğru kısmını ayırmak ve sorumlu sıfatıyla beyanını sağlamak.
- **Kim kullanır:** işletme sahibi, mali müşavir
- **Ne için:** Tevkifatlı satış faturası kesmek; Tevkifatlı alışı 2 No.lu KDV'ye yansıtmak
- **Otomasyon:** İş türüne göre tevkifat oranını tablodan bulur; Satışta 120 ve 391'i, alışta 320 ve 360'ı tevkifata göre ayırır; Fatura sınırının altındaki işlemde tevkifatı uygulamaz ve söyler; Cari kartındaki varsayılan iş türünü o cariye kesilen satış faturasının kalemlerine getirir (kalemde değiştirilebilir ya da kaldırılabilir); Belirlenmiş alıcı dışındaki yapım işinde 5 milyon TL sınırını, vergi numarasız alıcıda kapsamı hatırlatır
- **Yapay zekâ:** Fatura içeriğinden tevkifata tabi olabilecek işi fark eder ve uyarır.
- **Kurallar:** Oran iş türüne göre KDV GUT tablosundan; Tevkifat sınırının altındaki işlemde uygulanmaz
- **Mevzuat:** KDVK 9, KDV GUT
- **Nasıl çalışır:** Tevkifat tablosu kural motorunda; iş türü kodu faturada saklanır.
- **Yeri:** Faturalar > Yeni fatura > Tevkifat · Faz 2 · çalışıyor

#### Dövizli fatura

- **Amaç:** Dövizli işlemi TL karşılığıyla doğru kaydetmek ve kur farkını izlemek.
- **Kim kullanır:** işletme sahibi, mali müşavir
- **Ne için:** İhracat veya dövizli satış; Dövizli alışı TL'ye çevirmek
- **Otomasyon:** TCMB kurunu internetten canlı çeker, her bülteni saklar; internet yokken saklı kurla çalışır; İşlem kurunu ve bülten numarasını fiş satırına yazar; Dönem sonu değerleme fişini önerir
- **Kurallar:** İşlem günü kuru ve TL karşılığı saklanır; Değerleme ayrı fişle yapılır
- **Mevzuat:** VUK 280, TCMB kuru
- **Nasıl çalışır:** Kur bir kez alınır, değiştirilemez; fark değerleme fişiyle oluşur.
- **Yeri:** Faturalar > Yeni fatura > Para birimi · Faz 2 · çalışıyor

#### Serbest meslek makbuzu

- **Amaç:** Serbest meslek erbabının (avukat, mühendis, danışman, doktor) makbuzunu stopaj ve KDV ile doğru düzenlemek.
- **Kim kullanır:** işletme sahibi, mali müşavir
- **Ne için:** Şirkete kesilen makbuzda %20 stopaj; Kişiye kesilen makbuz; Netten brüte makbuz tutarı bulmak
- **Otomasyon:** Stopajı ve KDV'yi hesaplar; Kesilen stopajı 193 peşin ödenen vergilere yazar; Netten brüte çevirir; Muhtasar için stopaj kaydı tutar
- **Kurallar:** Stopajı yalnız vergi kesintisi yapmakla yükümlü alıcı keser; şahsa kesilen makbuzda stopaj yok; Serbest meslek kazancı tahsil esasına göre
- **Mevzuat:** GVK 94, e-SMM, GVK 67-68
- **Nasıl çalışır:** Makbuz SMM serisiyle numaralanır; stopaj oranı kural tablosundan.
- **Yeri:** Faturalar > Serbest meslek makbuzu · Faz 2 · çalışıyor

#### Müstahsil makbuzu ve e-Müstahsil

- **Amaç:** Çiftçiden ürün ya da zirai hizmet alan işletmenin müstahsil makbuzunu kesinti oranlarıyla doğru düzenlemek ve e-Müstahsil olarak raporlamak.
- **Kim kullanır:** işletme sahibi, mali müşavir
- **Ne için:** Çiftçiden hayvan, süt, sebze, tahıl alımı; Borsada tescilli ürün alımı; Zirai hizmet alımı
- **Otomasyon:** Kesinti oranını ürün türü ve borsa tesciline göre bulur; Mera fonu, borsa tescil ücreti ve SGK prim kesintisini ayrı hesaplara yazar; Kesintiyi muhtasar listesine ekler; e-Müstahsil belgesini GİB kılavuzuna göre üretir, SMS doğrulamasını yazar
- **Kurallar:** Müstahsil makbuzu gerçek usulde vergilendirilmeyen çiftçiye, T.C. kimlik numarasıyla düzenlenir; KDV yoktur; 05.11.2026'dan itibaren e-Müstahsilde ıslak imza yerine çiftçinin telefonuna giden SMS kodu zorunlu
- **Mevzuat:** GVK 94, VUK GT 509
- **Nasıl çalışır:** Makbuz MMK serisiyle numaralanır; oranlar kural tablosundan (MUSTAHSIL_STOPAJ); belge entegratör üzerinden gönderilir.
- **Yeri:** Faturalar > Müstahsil makbuzu · Faz 2 · çalışıyor

#### Teklif, sipariş ve irsaliye

- **Amaç:** Teklif, sipariş, irsaliye ve fatura döngüsünü tek tıkla birbirine çevirmek.
- **Kim kullanır:** işletme sahibi, çalışan
- **Ne için:** Müşteriye teklif vermek; Siparişi irsaliyeye, irsaliyeyi faturaya çevirmek; Mal sevkinde e-İrsaliye düzenlemek
- **Otomasyon:** Belgeyi bir sonrakine tek tıkla dönüştürür; Faturası kesilmemiş irsaliye için 5. günde uyarır; Hasılat eşiğini geçen firmada e-İrsaliyeyi zorunlu tutar
- **Kurallar:** İrsaliyeli teslimde fatura 7 gün içinde; e-İrsaliye eşiği ve başlangıcı kural tablosundan
- **Mevzuat:** VUK 231/5, VUK GT 509, UBL-TR
- **Nasıl çalışır:** Belgeler aynı satırları taşır, dönüşümde yeniden giriş yok (Logo'daki döngü).
- **Yeri:** Faturalar > Teklif, Sipariş, İrsaliye · Faz 2 · çalışıyor

#### Pazaryeri bağlantısı (Trendyol, Hepsiburada, n11, Amazon) (fark)

- **Amaç:** Pazaryerindeki siparişleri elle girmeden faturaya, stoğa ve hakediş kaydına çevirmek.
- **Kim kullanır:** işletme sahibi, çalışan
- **Ne için:** Trendyol siparişlerini faturalamak; Satılan ürünü stoktan düşmek; Trendyol ödemesini komisyon ve kesintileriyle bankaya eşlemek
- **Otomasyon:** Siparişleri belirli aralıklarla çeker, aynı paketi iki kez yazmaz; İstenirse hazırlanan paketin faturasını kendiliğinden keser (yalnız sahip açar); Alacağı alıcıdan pazaryeri carisine aktarır; İptal ve iade gelen faturalı paketi dikkat listesine alır; Ödeme talimatı başına brüt, komisyon, kesinti ve net hesaplar
- **Kurallar:** Fatura tutarı: brüt − satıcı indirimi (pazaryerinin karşıladığı indirim düşülmez; SMMM onayı bekliyor); Banka tutarı ekstre netiyle tutmazsa ödeme kaydedilmez; Anahtarlar veritabanına yazılmaz, bilgisayarın kasasında durur
- **Mevzuat:** VUK 231/5, UBL-TR
- **Nasıl çalışır:** Trendyol satıcı API (Basic kimlik, User-Agent zorunlu, 2 haftalık sipariş, 15 günlük ekstre aralığı); Hepsiburada (Basic satıcı:servis anahtarı, 24 saatlik pencere), n11 REST (appkey/appsecret, 15 gün), Amazon SP-API (LWA belirteci, Orders v0). Her istemci ortak paket biçimine çevirir; paket kartı pazaryeri-paket. Hakediş şimdilik yalnız Trendyol.
- **Yeri:** Faturalar > Pazaryeri · Faz 2 · çalışıyor

#### Kur farkı faturası (fark)

- **Amaç:** Dövizli faturanın tahsilatı ya da ödemesi farklı kurdan olunca kur farkını hesaplayıp kimin fatura keseceğini söylemek ve faturayı hazırlamak.
- **Kim kullanır:** işletme sahibi, mali müşavir
- **Ne için:** Dövizli satışta tahsilattan sonra kur farkı faturası kesmek; Karşı taraftan kur farkı faturası beklendiğini bilmek
- **Otomasyon:** Tahsilat ya da ödeme kaydında dövizli faturası olan cariyi tanır ve hatırlatır; Farkı KDV oranlarına göre böler, matrah ve KDV'yi çıkarır; Tek tıkla 646 hesabına kur farkı faturası keser
- **Kurallar:** Kur farkı KDV matrahına girer, aslın oranıyla; Lehine fark çıkan taraf fatura keser
- **Mevzuat:** KDVK 24/c
- **Nasıl çalışır:** src/belge/kurFarki.ts; kesilen fatura olağan satış faturası (seri, e-belge, defter aynı yol).
- **Yeri:** Faturalar > Dövizli fatura · Faz 5 · çalışıyor

### Giderler ve Fişler

#### Belge yükleme ve okuma (fark)

- **Amaç:** Fiş, fatura, Z raporu, dekont ve ekstreyi elle yazmadan kayda çevirmek.
- **Kim kullanır:** işletme sahibi, çalışan, müşavir ofis çalışanı
- **Ne için:** Akaryakıt veya market fişini telefonla çekip atmak; Mali müşavire belge göndermek
- **Otomasyon:** Belge türünü kendisi tanır; Tarih, VKN, tutar, KDV oranlarını okur; JPG, PNG, PDF ve XML kabul eder; Fotoğraftaki ya da PDF'teki GİB karekodunu bulup alanları kesin okur; Karekod yoksa Türkçe OCR ile bilgisayarda okur; belge internete ya da yurt dışına gönderilmez; Taranmış PDF'i görüntüden okur; Z raporunda nakit ve kartlı satışı ayırır; kartlı kısmı POS alacağına yazar, banka yatırınca komisyonla kapanır
- **Yapay zekâ:** Okuma bilgisayarda yapılır (Tesseract OCR, pdf.js); her belgeye güven puanı verir, tutarlar tutmazsa puan düşer ve kullanıcıya sorulur.
- **Kurallar:** Okunan KDV oranı geçerli oranlardan biri olmalı; Doğrudan gider sınırı üstündeki demirbaş gider yazılmaz
- **Mevzuat:** VUK 229-232, KDVK 29, 34, VUK GT 588, VUK 313
- **Nasıl çalışır:** Önce yapılandırılmış veri (XML, karekod), sonra PDF metni, en son yerel OCR; sonuç her zaman onaya düşer. KVKK md. 9 nedeniyle yurt dışı yapay zekâ servisi kullanılmaz.
- **Yeri:** Giderler ve Fişler > Belge yükle · Faz 2 · çalışıyor

#### Belge gönderme kanalları (fark)

- **Amaç:** Belgenin işletmeden programa hangi yoldan olursa olsun kaybolmadan gelmesi.
- **Kim kullanır:** işletme sahibi, çalışan
- **Ne için:** Telefondan QR ile yüklemek; Belgeyi özel e-posta adresine iletmek; WhatsApp'tan atmak; Bilgisayardaki bir klasörü izletmek
- **Otomasyon:** Her kanaldan gelen belgeyi aynı onay kuyruğuna düşürür; Gece gelen e-Faturaları çeker; Firmanın belge posta kutusunu (IMAP) okur, PDF, fotoğraf ve XML eklerini kuyruğa alır; aynı e-postayı iki kez almaz, istenirse yalnız izinli gönderenlerden kabul eder; WhatsApp'tan gelen fiş ve fatura fotoğrafını ya da PDF'ini Meta imzasını doğrulayıp indirir; yalnız işletme sahibinin kaydettiği numaralardan kabul eder (numara sunucuda özetle durur), belgeyi firmanın cihaz anahtarlarına mühürleyip şifreli gelen kutusuna koyar; bilgisayar ya da bulut çalışanı açıp onay kuyruğuna alır, sunucudan siler
- **Kurallar:** Belge orijinaliyle saklanır; E-postayla gelen belge onaysız deftere yazılmaz; posta kutusu şifresi bilgisayarın kasasında durur
- **Mevzuat:** VUK 253, KVKK
- **Nasıl çalışır:** Kanallar yalnızca giriş kapısı; işleme tek merkezde yapılır.
- **Yeri:** Giderler ve Fişler > Belge yükle · Faz 2 · demoda, kodu yazılacak

#### Onay bekleyen belgeler (fark)

- **Amaç:** Okunan belgeleri insan onayından geçirip toplu halde kayda almak.
- **Kim kullanır:** işletme sahibi, mali müşavir, müşavir ofis çalışanı
- **Ne için:** Günün fişlerini tek tıkla onaylamak; Mükerrer belgeyi ayıklamak
- **Otomasyon:** Aynı VKN ve belge numarasını mükerrer olarak işaretler; Kullanıcının düzeltmelerinden öğrenir; Limit içindeki belgeyi otomatik onaylar (izin verildiyse)
- **Yapay zekâ:** Öneri ve güven skoru üretir; kayıt kesinleşmeden insan onayı alınır.
- **Kurallar:** Asistan kaydı onaysız kesinleştirmez; Otomatik onay yalnız mali müşavirin belirlediği limit içinde
- **Mevzuat:** VUK
- **Nasıl çalışır:** Güven skoru eşiği + mükerrer kontrolü + öğrenme; her onay denetim izine yazılır.
- **Yeri:** Giderler ve Fişler > Onay bekleyen · Faz 2 · çalışıyor

#### Belge işlem durumu (fark)

- **Amaç:** Hangi belgenin okunduğunu, okunamadığını ve hangi kanaldan geldiğini göstermek.
- **Kim kullanır:** işletme sahibi, müşavir ofis çalışanı
- **Ne için:** Okunamayan belgeyi yeniden çekmek; Kanal kullanımını görmek
- **Otomasyon:** Kanal ve durum bazında sayar; Okunamayanı sahibine geri bildirir
- **Nasıl çalışır:** Belge yaşam döngüsü: geldi, okundu, onaylandı, kaydedildi.
- **Yeri:** Giderler ve Fişler > İşlem durumu · Faz 2 · çalışıyor

#### Diğer belgeler arşivi (fark)

- **Amaç:** Sözleşme, bildirge, vergi levhası gibi kayıt gerektirmeyen belgeleri saklamak ve paylaşmak.
- **Kim kullanır:** işletme sahibi, mali müşavir
- **Ne için:** Kira sözleşmesini müşavirle paylaşmak; Belgenin özetini okumak
- **Otomasyon:** Belgeyi sınıflandırır; Saklama süresini hesaplar
- **Yapay zekâ:** Belgenin kısa özetini çıkarır, önemli tarihleri yakalar.
- **Kurallar:** VUK belgeleri 5 yıl, TTK ve SGK belgeleri 10 yıl saklanır
- **Mevzuat:** VUK 253, TTK, 5510
- **Nasıl çalışır:** Belge türüne göre saklama süresi kural tablosundan.
- **Yeri:** Giderler ve Fişler > Diğer belgeler · Faz 3 · çalışıyor

#### Gider şablonları (fark)

- **Amaç:** Tekrarlayan giderleri doğru hesap ve kısıtlamalarla tek tıkla kaydetmek.
- **Kim kullanır:** işletme sahibi, mali müşavir
- **Ne için:** Akaryakıt; Mutfak malzemesi; Kira; Elektrik ve su faturaları
- **Otomasyon:** Şablon hesabı, KDV'yi ve stopajı uygular; Binek otomobil gider kısıtlamasını hesaplar
- **Kurallar:** Binek otomobil giderlerinde kısıtlama; Kira ödemesinde stopaj
- **Mevzuat:** GVK 40, 68, GVK 94, KVK
- **Nasıl çalışır:** Şablon = hazır hesap + kural seti; mali müşavir firmaya özel şablon açabilir.
- **Yeri:** Giderler ve Fişler > Şablonlar · Faz 2 · çalışıyor

#### Çöp kutusu

- **Amaç:** Yanlışlıkla silinen taslağı geri almak.
- **Kim kullanır:** işletme sahibi, çalışan
- **Ne için:** Silinen taslak belgeyi geri getirmek
- **Otomasyon:** Süresi dolan taslakları temizler
- **Kurallar:** Yalnız taslaklar silinebilir; kesinleşmiş kayıt çöpe gitmez
- **Mevzuat:** VUK
- **Nasıl çalışır:** Taslak ile kesin kayıt ayrı tutulur.
- **Yeri:** Giderler ve Fişler > Çöp kutusu · Faz 2 · çalışıyor

### Cari Hesaplar

#### Cari hesaplar

- **Amaç:** Müşteri ve tedarikçi bazında alacak ve borcu izlemek.
- **Kim kullanır:** işletme sahibi, çalışan, mali müşavir
- **Ne için:** Kime ne borçlu olduğunu görmek; Ekstre göndermek; Excel'den cari aktarmak
- **Otomasyon:** Cari açılınca 120 ve/veya 320 altında sıradaki alt hesabı kendisi açar; Bakiyeyi ve yürüyen bakiyeli ekstreyi defterden hesaplar; Aynı vergi numarasıyla ikinci cari açılmasını engeller; VKN'den unvanı doldurur (e-Fatura kayıtlıysa entegratörden)
- **Kurallar:** Her cari bir alt hesaba bağlıdır (120 / 320); VKN ve TCKN kontrol hanesiyle denetlenir; Cari silinmez, pasife alınır; bakiyesi olan cari pasife alınamaz; Gerçek kişi cari kişisel veridir (KVKK)
- **Mevzuat:** MSUGT, KVKK
- **Nasıl çalışır:** Cari kart = alt hesap; bakiye her zaman defterden hesaplanır, ayrı tutulmaz.
- **Yeri:** Cari Hesaplar · Faz 1 · çalışıyor

#### Vergi numarasıyla sorgulama

- **Amaç:** Vergi ya da TC kimlik numarasından numaranın doğruluğunu, e-Fatura kaydını ve unvanı bulup cari kartı doldurmak.
- **Kim kullanır:** işletme sahibi, çalışan, mali müşavir
- **Ne için:** Yeni müşteri açarken unvanı elle yazmamak; Faturanın e-Fatura mı e-Arşiv mi kesileceğini bilmek
- **Otomasyon:** Kontrol hanesini denetler; Entegratörden GİB e-Fatura kayıtlı kullanıcı listesini sorgular; unvan ve posta kutularını getirir; Aynı numarayla açılmış cari varsa gösterir
- **Kurallar:** GİB internet vergi dairesindeki sorgu ekranı robot doğrulaması istediği için program kullanmaz; e-Fatura'ya kayıtlı olmayanın unvanı elle yazılır
- **Mevzuat:** VUK GT 509, KVKK
- **Nasıl çalışır:** Önce yerel kontrol, sonra entegratör; sonuç öneri olarak forma dolar, kullanıcı kaydeder.
- **Yeri:** Cari Hesaplar > Yeni cari · Faz 2 · çalışıyor

#### Tahsilat takibi ve hatırlatma (fark)

- **Amaç:** Geciken alacağı bulup tahsil edilmesini kolaylaştırmak.
- **Kim kullanır:** işletme sahibi
- **Ne için:** Vadesi geçen faturaları görmek; Müşteriye nazik hatırlatma göndermek
- **Otomasyon:** Vadesi geçeni listeler; Yaşlandırma raporu çıkarır
- **Yapay zekâ:** Hatırlatma mesajı taslağı yazar; gönderim kullanıcı onayıyla.
- **Kurallar:** Şüpheli alacak sınırı ve şartları
- **Mevzuat:** VUK 323, VUK GT 588
- **Nasıl çalışır:** Vade + ödeme geçmişi; mesaj asla onaysız gönderilmez.
- **Yeri:** Ana Sayfa > Geciken tahsilat · Faz 3 · çalışıyor

#### Cari ve ürün kartından akıllı varsayılanlar (fark)

- **Amaç:** Faturada her seferinde aynı seçimi (tevkifat, istisna kodu, döviz, senaryo, stopaj) elle yapmayı kaldırmak ve hatayı önlemek.
- **Kim kullanır:** işletme sahibi, çalışan, mali müşavir
- **Ne için:** İhracat müşterisine istisna kodunu otomatik koymak; Kira ödenen kişiye stopajı hatırlatmak; Ürün kartındaki KDV oranından farklı oran girilince uyarı almak
- **Otomasyon:** Cari kartındaki istisna kodu, para birimi, e-Fatura senaryosu ve stopaj türünü faturaya taşır; Kartta varsayılan yoksa faturadaki seçimi karta kaydetmeyi önerir
- **Kurallar:** Varsayılan yalnız boş alanı doldurur; kullanıcının girdiği değer ezilmez
- **Mevzuat:** KDVK, GVK 94
- **Nasıl çalışır:** Uygulama fatura.ts varsayilanlariUygula; öneriler FaturaSonucu.oneriler ile ekrana gelir.
- **Yeri:** Cari Hesaplar > Kart · Faz 5 · çalışıyor

#### Cari hesap mutabakatı

- **Amaç:** Dönem sonunda müşteri ve tedarikçiyle bakiyede uzlaşmak, farkları yakalamak.
- **Kim kullanır:** işletme sahibi, mali müşavir, müşavir ofis çalışanı
- **Ne için:** Mutabakat mektubu hazırlamak; Toplu mutabakat; Karşı tarafın cevabını işlemek
- **Otomasyon:** Tarihteki bakiyeyi ve yönünü mektuba yazar; Bakiyesi olan bütün carilere toplu hazırlar; Karşı bakiyeyle farkı çıkarır
- **Kurallar:** Mektup taslaktır, gönderim kullanıcı onayıyla
- **Mevzuat:** TTK 64
- **Nasıl çalışır:** src/kartlar/mutabakat.ts.
- **Yeri:** Cari Hesaplar > Mutabakat · Faz 5 · çalışıyor

### Kasa ve Banka

#### Banka hareketleri ve eşleştirme (fark)

- **Amaç:** Banka hareketlerini fatura ve cariyle eşleştirip toplu muhasebeleştirmek.
- **Kim kullanır:** işletme sahibi, mali müşavir, müşavir ofis çalışanı
- **Ne için:** Ekstreyi yükleyip ayın bankasını kapatmak; Kayıt gerektirmeyen hareketi yok saymak
- **Otomasyon:** Ekstre dosyasını okur: PDF, Excel (.xlsx), CSV, MT940 ve camt.053; sütunları başlıktan kendisi bulur, çok satırlı açıklamayı birleştirir; Bankayı IBAN'daki EFT kodundan tanır; ekstredeki IBAN seçilen hesabınkiyle çelişirse yüklemez; Her satırda bakiyeyi kontrol eder (önceki bakiye + tutar = bakiye); tutmazsa ya da borç/alacak karışmışsa uyarır; Okunamayan satırı listeler, aynı ekstre ikinci kez (başka biçimde de olsa) yüklenirse tekrar eklemez; Açıklamadaki vergi numarası ya da unvandan cariyi bulur, tutar açık bakiyeye eşitse güveni yükseltir; Güvenilir önerileri toplu onaylar; Banka masrafını ana tutardan ayrı satıra yazar; Ekstre bakiyesiyle defter bakiyesini karşılaştırır (mutabakat); Açık bankacılıktan hareket çeker (planlı)
- **Yapay zekâ:** Eşleşmeyen hareketin açıklamasından hesap önerir.
- **Kurallar:** Masraf ve komisyon ayrı satır; Eşleşme insan onayıyla kesinleşir; Onaylanmış hareketi olan ekstre silinemez; önce ters kayıt
- **Mevzuat:** MSUGT, KDVK 29, 34
- **Nasıl çalışır:** Kural (açıklama eşleştirme) > geçmiş > yapay zekâ; toplu onay.
- **Yeri:** Kasa ve Banka > Hareketler · Faz 2 · çalışıyor

#### Dönem sonu döviz değerlemesi

- **Amaç:** Dövizli kasa, banka, alacak ve borçları dönem sonunda TCMB kuruyla değerleyip kur farkını kaydetmek.
- **Kim kullanır:** mali müşavir
- **Ne için:** Ay ve yıl sonu kur farkı; Geçici vergi dönemi değerlemesi
- **Otomasyon:** Döviz bakiyelerini bulur; TCMB kuruyla yeni TL karşılığını hesaplar; Kambiyo kârı (646) ve zararını (656) kaydeder
- **Kurallar:** Değerleme VUK 280'e göre borsa rayici / TCMB döviz alış kuru (kur türü araştırma 15); Fişi mali müşavir kaydeder
- **Mevzuat:** VUK 280, TCMB kuru
- **Nasıl çalışır:** Döviz bakiyesi ve TL karşılığı fiş satırlarında birlikte durduğu için fark kuruşu kuruşuna hesaplanır.
- **Yeri:** Kasa ve Banka > Dönem sonu değerleme · Faz 2 · çalışıyor

#### Virmanlar

- **Amaç:** Kendi hesaplar arası para transferini iki ucuyla doğru kaydetmek.
- **Kim kullanır:** işletme sahibi, mali müşavir
- **Ne için:** Bankadan kasaya para çekmek; Döviz hesabına transfer
- **Otomasyon:** İki ucu eşleştirir; Dövizli virmanda TCMB kuru ve kur farkını hesaplar
- **Kurallar:** Virman gelir veya gider değildir
- **Mevzuat:** VUK 280, TCMB kuru
- **Nasıl çalışır:** İki hareket tek fişte, ara hesap kullanmadan.
- **Yeri:** Kasa ve Banka > Virmanlar · Faz 2 · çalışıyor

#### Banka eşleştirme kuralları (fark)

- **Amaç:** Tekrarlayan banka hareketlerini kullanıcının tanımladığı kurala göre otomatik hesaba atmak.
- **Kim kullanır:** mali müşavir, işletme sahibi
- **Ne için:** "POS komisyonu" geçen her hareketi 780'e atmak
- **Otomasyon:** Açıklamada geçen metne ve yöne göre hesabı seçer; Türkçe harf ve büyük-küçük harf farkını gözetmez
- **Kurallar:** Kural önerisi onaysız fiş yazmaz
- **Mevzuat:** MSUGT
- **Nasıl çalışır:** Kullanıcı kuralı her zaman yapay zekâ önerisinden önce gelir.
- **Yeri:** Kasa ve Banka > Kurallar · Faz 2 · çalışıyor

#### Kasa, banka hesapları ve fiş serileri

- **Amaç:** Kasa, banka ve döviz hesaplarını ve belge numaralarını yönetmek.
- **Kim kullanır:** işletme sahibi, mali müşavir
- **Ne için:** Yeni banka hesabı açmak; Fiş serisi ve numarasını belirlemek
- **Otomasyon:** Döviz hesabındaki harekete TCMB kurunu kendisi getirir; Kasaya 100, bankaya 102 altında alt hesap açar; Tahsil ve tediye fişine hesabın yıllık serisinden sıradaki numarayı verir; IBAN'dan banka kodunu çıkarır
- **Kurallar:** Belge numarası atlamaz ve tekrar etmez; Banka hesabı için geçerli IBAN zorunlu, aynı IBAN iki kez açılmaz; Döviz hesabında her hareket döviz tutarı ve kuruyla; Kasa eksi bakiye veremez
- **Mevzuat:** VUK 229-232, MSUGT
- **Nasıl çalışır:** Numara bulutta kesinleşir, çevrimdışında geçici numara verilir.
- **Yeri:** Kasa ve Banka > Hesaplar · Faz 1 · çalışıyor

#### Çek ve senet

- **Amaç:** Alınan ve verilen çek ve senetleri vadesine, durumuna ve cirosuna göre izlemek.
- **Kim kullanır:** işletme sahibi, çalışan, mali müşavir
- **Ne için:** Müşteri çekini portföye almak; Çeki ciro etmek veya bankaya tahsile vermek; Vadesi gelen senetleri görmek
- **Otomasyon:** Vadesi yaklaşanı hatırlatır; Durum değişikliğinde (tahsil, ciro, karşılıksız) fişi üretir
- **Kurallar:** Çek ve senet şekil şartları; Her durum değişikliği bir fişle defterde
- **Mevzuat:** TTK çek-bono, MSUGT
- **Nasıl çalışır:** 101 / 103 / 121 / 321 hesapları; çekin yaşam döngüsü durum makinesi olarak.
- **Yeri:** Kasa ve Banka > Çek ve senet · Faz 2 · çalışıyor

#### Kredi kartı ve POS

- **Amaç:** Şirket kredi kartı harcamalarını ve POS tahsilatlarını doğru hesaplarda izlemek.
- **Kim kullanır:** işletme sahibi, mali müşavir
- **Ne için:** Kart ekstresini işlemek; POS blokeli tahsilatları izlemek
- **Otomasyon:** Ekstreyi okuyup harcamaları belgeyle eşler; POS komisyonunu ayırır
- **Kurallar:** Komisyon ayrı gider satırı
- **Mevzuat:** MSUGT, KDVK 29, 34
- **Nasıl çalışır:** Kart bir banka hesabı gibi; ödeme günü virmanla kapanır.
- **Yeri:** Kasa ve Banka > Kredi kartı · Faz 2 · çalışıyor

#### Nakit sınırı bekçisi (30.000 TL) (fark)

- **Amaç:** Sınırı aşan nakit tahsilat ve ödemeyi, kiranın kasadan ödenmesini kayıt anında yakalayıp özel usulsüzlük cezasını önlemek.
- **Kim kullanır:** işletme sahibi, çalışan, mali müşavir
- **Ne için:** Büyük tutarlı nakit ödemeden önce uyarı almak; Ödemeyi yaptıysa 5 iş günü içinde vergi dairesine bildirerek cezadan kurtulmak
- **Otomasyon:** Kasa fişlerini aynı gün, aynı kişi ve yön için toplar; Faturada ödeme şekli nakit ve tutar sınırı aşıyorsa uyarır; Tahmini cezayı ve kendiliğinden bildirim son gününü yazar; Dijital denetimde yıl içindeki ihlalleri listeler
- **Kurallar:** 2026: KDV dahil 30.000 TL üstü tahsilat ve ödeme banka, ödeme kuruluşu ya da PTT ile; Kira her tutarda bankadan; Ceza %10, sınıfa göre asgari tutardan az olamaz
- **Mevzuat:** VUK mük. 355
- **Nasıl çalışır:** Kaydı engellemez (para el değiştirmiş olabilir); bildirim kutusuna kritik yazar. Tutarlar TEVSIK_ZORUNLULUGU tablosunda.
- **Yeri:** Kasa ve Banka > Kasa · Faz 5 · çalışıyor

#### Banka kredileri

- **Amaç:** Kredinin ödeme planını, taksitlerini, faiz giderini ve kısa-uzun vade ayrımını defterde doğru izlemek.
- **Kim kullanır:** işletme sahibi, mali müşavir
- **Ne için:** Kredi ödeme planını görmek; Taksiti tek tıkla kaydetmek; Yıl sonu faiz tahakkuku
- **Otomasyon:** Eşit taksitli ya da eşit anaparalı planı çıkarır; Taksitte anapara, faiz, BSMV ve KKDF'yi ayırır; Her taksitte 13. taksiti 400'den 303'e aktarır; Dönem sonu faizini 381'e tahakkuk ettirir
- **Kurallar:** 12 ay içinde ödenecek anapara kısa vadeli (300/303), sonrası 400; BSMV ve KKDF oranlarını banka belirler
- **Mevzuat:** MSUGT
- **Nasıl çalışır:** src/banka/kredi.ts; bankanın kendi planı da girilebilir.
- **Yeri:** Kasa ve Banka > Krediler · Faz 5 · çalışıyor

### Stok

#### Stok takibi

- **Amaç:** Ürün miktarını, maliyetini ve kritik seviyesini izlemek.
- **Kim kullanır:** işletme sahibi, çalışan
- **Ne için:** Ne kadar ürün kaldığını görmek; Kritik seviyede sipariş vermek
- **Otomasyon:** Satış faturasıyla stok düşer; Gelen e-Fatura satırlarını stok kartlarıyla eşleştirip girer; Yeni ürün için stok kartı önerir
- **Yapay zekâ:** Fatura satırı ile stok kartını adından eşleştirir.
- **Kurallar:** Stok değerlemesi VUK değerleme hükümlerine göre
- **Mevzuat:** VUK, MSUGT
- **Nasıl çalışır:** Stok hareketi her zaman bir belgeye bağlı.
- **Yeri:** Stok · Faz 2 · çalışıyor

#### Çoklu depo ve depolar arası aktarım

- **Amaç:** Malın hangi depoda, şubede ya da araçta olduğunu bilmek ve yerini değiştirmek.
- **Kim kullanır:** işletme sahibi, çalışan
- **Ne için:** Şubedeki stoğu görmek; Merkezden şubeye mal göndermek; Depo sayımı
- **Otomasyon:** Tek depolu işletmede depo seçtirmez (merkez depo kendiliğinden); Depoda olmayan malın satışını engeller; Aktarım maliyeti korur, muhasebe fişi yazmaz; Faturanın iptali malı aynı depoya geri koyar; İçinde mal olan depo kapatılamaz
- **Kurallar:** Maliyet depo başına değil işletme geneline tek ortalamadır (VUK 274); Aktarım satış ya da alış sayılmaz
- **Mevzuat:** VUK 274
- **Nasıl çalışır:** Depo stok hareketinin bir alanıdır; maliyet ve defter değişmez, yalnız yer bilgisi eklenir.
- **Yeri:** Stok > Depolar · Faz 2 · çalışıyor

#### Seri numarası ve lot (parti) takibi

- **Amaç:** Satılan cihazın seri numarasını, gıda ve ilacın parti ve son kullanma tarihini izlemek.
- **Kim kullanır:** işletme sahibi, çalışan
- **Ne için:** Garantide hangi cihazın kime satıldığını bulmak; Son kullanma tarihi yaklaşan partiyi önce satmak; Geri çağırmada partiyi bulmak
- **Otomasyon:** Lotta son kullanma tarihi en yakın parti önce çıkar (FEFO); Aynı seri numarası iki kez stoğa giremez; Fatura iptali aynı seri numarasını geri koyar; Son kullanma tarihine 30 gün kala uyarı, geçince kritik uyarı
- **Kurallar:** Seri numarası yalnız adetli üründe, her numara bir birim
- **Nasıl çalışır:** Lot/seri stok hareketine bağlı; eldeki lotlar hareketlerden hesaplanır, ayrı tablo tutulmaz.
- **Yeri:** Stok > Seri ve lot · Faz 2 · çalışıyor

#### Fiyat listeleri

- **Amaç:** Müşteriye, miktara ve tarihe göre doğru satış fiyatını önermek.
- **Kim kullanır:** işletme sahibi, çalışan
- **Ne için:** Bayiye ayrı fiyat; Toptan alımda indirimli basamak; Zam listesini belli bir günden geçerli yapmak
- **Otomasyon:** Cari listesi > genel liste > stok kartı sırasıyla fiyat bulur; KDV dahil listeden KDV hariç birim fiyatı ayırır; Yeni başlayan liste eskisini kendiliğinden geçer
- **Kurallar:** Fiyat öneridir, faturada değiştirilebilir
- **Nasıl çalışır:** Liste geçerlilik aralığıyla saklanır, geçmiş fiyatlar kaybolmaz.
- **Yeri:** Stok > Fiyat listeleri · Faz 2 · çalışıyor

#### Üretim ve reçete

- **Amaç:** Üreten işletmede hammaddeyi reçeteyle mamule dönüştürmek ve mamulün maliyetini bulmak.
- **Kim kullanır:** işletme sahibi, çalışan, mali müşavir
- **Ne için:** Ürün reçetesi tanımlamak; Üretim fişi kesmek; Birim maliyeti görmek
- **Otomasyon:** Hammaddeyi ortalama maliyetle stoktan düşer; Mamulü hammadde, işçilik ve genel üretim gideriyle stoka alır; Stok yetmezse üretimi durdurur
- **Kurallar:** Mamul maliyet bedeliyle değerlenir; İşçilik ve GÜG yansıtma hesaplarıyla yüklenir
- **Mevzuat:** VUK 274, MSUGT
- **Nasıl çalışır:** src/stok/uretim.ts.
- **Yeri:** Stok > Üretim · Faz 5 · çalışıyor

#### İthalat dosyası ve maliyet dağıtımı

- **Amaç:** İthal malın maliyetine navlun, sigorta, gümrük ve masrafları doğru dağıtmak.
- **Kim kullanır:** işletme sahibi, mali müşavir
- **Ne için:** İthalat dosyasını kapatmak; Kalem bazında maliyet görmek
- **Otomasyon:** Mal bedelini kurla TL'ye çevirir; Masrafları değer ya da miktarla dağıtır; Stok girişlerini ve 153/159 fişini yazar
- **Kurallar:** Gümrük vergisi ve masraflar maliyete girer, gümrükte ödenen KDV girmez
- **Mevzuat:** VUK 274
- **Nasıl çalışır:** src/stok/ithalat.ts.
- **Yeri:** Stok > İthalat · Faz 5 · çalışıyor

### Raporlar

#### Hesap bakiyeleri, gelir tablosu, bilanço

- **Amaç:** İşletmenin mali durumunu resmî tablolar halinde göstermek.
- **Kim kullanır:** mali müşavir, işletme sahibi
- **Ne için:** Ay sonunda hesap bakiyelerini almak; Yıl sonu bilanço ve gelir tablosu; Bankaya mali tablo vermek
- **Otomasyon:** Defterden anında hesaplar; Hesap bakiyelerinin dengede olup olmadığını kontrol eder
- **Kurallar:** Ters kayıtlar dahil tüm fişler toplanır
- **Mevzuat:** MSUGT, VUK 177
- **Nasıl çalışır:** Raporlar ayrı veri tutmaz, her zaman defterden üretilir.
- **Yeri:** Raporlar > Muhasebe · Faz 1 · çalışıyor

#### Masraf merkezi ve proje bazında kâr/zarar

- **Amaç:** Şube, proje, araç ya da bölüm başına ne kazanıldığını ve harcandığını görmek.
- **Kim kullanır:** işletme sahibi, mali müşavir
- **Ne için:** Hangi şube kâr ediyor; Proje maliyeti; Ortak gideri (kira) şubelere paylaştırmak
- **Otomasyon:** Fiş satırını yüzdeyle birkaç merkeze dağıtır; Hesap ve açıklama kuralıyla yeni kayıtları kendiliğinden merkeze atar; Dağıtılmamış tutarı ayrı gösterir; toplam dönem sonucuna eşittir
- **Kurallar:** Yönetim bilgisidir: yasal deftere ve e-Defter'e girmez, fiş değişmez
- **Nasıl çalışır:** Etiket fiş satırına ayrı kayıtla bağlanır; sonradan düzeltilebilir.
- **Yeri:** Raporlar > Masraf merkezleri · Faz 3 · çalışıyor

#### Bütçe ve gerçekleşen karşılaştırması

- **Amaç:** Yıl için gelir-gider planı yapıp ay ay sapmayı görmek.
- **Kim kullanır:** işletme sahibi, mali müşavir
- **Ne için:** Gider bütçesi aşıldı mı; Satış hedefine ne kadar kaldı
- **Otomasyon:** Hesap ve masraf merkezi bazında aylık plan; Giderde aşımı, gelirde hedefin altını işaretler
- **Kurallar:** Bütçe gelir ya da gider hesabına (6, 7. sınıf) yapılır
- **Nasıl çalışır:** Gerçekleşen defterden ve masraf merkezi dağılımından hesaplanır.
- **Yeri:** Raporlar > Bütçe · Faz 3 · çalışıyor

#### Gelir-gider ve nakit akış

- **Amaç:** İşletme sahibine ne kazandığını ve parasının nereye gittiğini sade göstermek.
- **Kim kullanır:** işletme sahibi
- **Ne için:** Bu ay ne kadar sattım; Nakit ne zaman sıkışır
- **Otomasyon:** Aylık satış, gider, tahsil edilecek, tahmini KDV kartları; 30 günlük nakit tahmini
- **Yapay zekâ:** Vadeler ve geçmişe bakarak nakit tahmini ve yorum üretir.
- **Nasıl çalışır:** Ana Sayfada en çok sorulan dört sayı; ayrıntı raporlarda.
- **Yeri:** Ana Sayfa ve Raporlar · Faz 3 · çalışıyor

#### Dijital denetim (fark)

- **Amaç:** Beyannameden önce cezaya yol açabilecek hataları yakalamak.
- **Kim kullanır:** mali müşavir, müşavir ofis çalışanı
- **Ne için:** Ay kapanmadan kontrol; Eksik veya hatalı belgeyi bulmak
- **Otomasyon:** Sıra no atlaması; Alış-satış ve KDV oranı uyumu; Tevkifat kontrolü; 7 gün fatura süresi; Mükerrer belge; Eksik veya yanlış tarihli faturayı bulma (entegratördeki ile defterdeki karşılaştırılır); KDV raporunun neden oluşmadığını açıklama
- **Yapay zekâ:** Bulduğu her sorunu sade dille açıklar ve çözüm önerir.
- **Kurallar:** Fatura 7 gün içinde; NACE koduna göre KDV oranı kontrolü
- **Mevzuat:** VUK 231/5, VUK 353, KDVK 9, KDVK 28, NACE kontrolü
- **Nasıl çalışır:** Kontroller kural tablosundan çalışır; her kontrolün mevzuat kaynağı gösterilir.
- **Yeri:** Raporlar > Dijital denetim · Faz 3 · çalışıyor

#### Ortak borcu adat faizi (fark)

- **Amaç:** Ortağın şirketten çektiği paranın faizini gün gün hesaplayıp faturasını kesmek; örtülü kazanç cezasını önlemek.
- **Kim kullanır:** mali müşavir, işletme sahibi
- **Ne için:** Dönem sonunda 131 hesabına faiz hesaplamak; Faiz faturasını kesmek
- **Otomasyon:** Günlük bakiyeden adat çıkarır; Faizi ve faturayı (642, KDV dahil) hazırlar; Çeyrek sonunda 131 bakiyesi varsa hatırlatır
- **Kurallar:** Ortaklara faizsiz borç örtülü kazanç dağıtımı sayılabilir; Faiz oranı emsal (ör. TCMB avans faizi) seçilir
- **Mevzuat:** KVK 13
- **Nasıl çalışır:** src/rapor/adat.ts; oran kullanıcı ya da mali müşavir tarafından girilir.
- **Yeri:** Raporlar > Adat · Faz 5 · çalışıyor

### Vergi

#### KDV hesabı ve listeleri

- **Amaç:** KDV beyannamesine esas tutarları ve listeleri hazırlamak.
- **Kim kullanır:** mali müşavir, işletme sahibi
- **Ne için:** Bu ay ne kadar KDV ödeneceğini görmek; KDV indirim listesi; Tevkifatlı satış listesi
- **Otomasyon:** 391 ve 191 hesaplarından aylık KDV'yi hesaplar; İndirim listesini çıkarır
- **Kurallar:** İndirilecek KDV belge ve süre şartına bağlı
- **Mevzuat:** KDVK, KDVK 29, 34, KDVK 9, KDV GUT
- **Nasıl çalışır:** Liste formatları GİB'in beklediği alanlarla.
- **Yeri:** Raporlar > Vergi · Faz 3 · çalışıyor

#### Ba-Bs ve fatura bilgileri

- **Amaç:** Geçmiş dönemler (Ağustos 2024 ve öncesi) için Ba-Bs listesini hazırlamak; Eylül 2024 sonrası formun kalktığını göstermek.
- **Kim kullanır:** mali müşavir
- **Ne için:** Eski dönem Ba-Bs düzeltmesi ve incelemesi; Karşı tarafla mutabakat
- **Otomasyon:** Cari ve fatura bazında sınırı aşanları toplar; Eylül 2024 ve sonrası dönem seçilirse liste üretmez, kaldırıldığını söyler
- **Kurallar:** Bildirim sınırı ve kapsamı tebliğe göre; Eylül 2024 ve sonrası dönemler için Ba-Bs verilmez (VUK GT 565)
- **Mevzuat:** Ba-Bs, Ba-Bs kaldırıldı
- **Nasıl çalışır:** Sınır ve kaldırılma tarihi kural tablosunda; takvimde artık Ba-Bs günü yok.
- **Yeri:** Raporlar > Vergi > Ba-Bs özeti · Faz 3 · çalışıyor

#### Vergi hesaplayıcıları (fark)

- **Amaç:** Sık sorulan vergi hesaplarını kurala uygun ve kaynağıyla yapmak.
- **Kim kullanır:** mali müşavir, işletme sahibi
- **Ne için:** Gelir vergisi hesabı; Finansman gider kısıtlaması; Binek otomobil gider kısıtlaması
- **Otomasyon:** Yılın tarifesini ve sınırlarını kural tablosundan alır
- **Kurallar:** Tarife ve sınırlar ilgili yılın değeriyle
- **Mevzuat:** GVK 103, GVK 41, GVK 40, 68, KVK
- **Nasıl çalışır:** Hesaplayıcı defterle aynı kural motorunu kullanır.
- **Yeri:** Raporlar > Hesaplayıcılar · Faz 3 · çalışıyor

#### e-Defter ve Defter Beyan Sistemi

- **Amaç:** Yasal defterleri GİB'e uygun biçimde oluşturmak ve süresinde beratlamak.
- **Kim kullanır:** mali müşavir
- **Ne için:** Aylık e-Defter berat yüklemesi; İşletme defteri tutanlarda DBS kaydı
- **Otomasyon:** Takılı mali mühür kartını ve sertifikasını bulur, kartı dener; Yevmiye ve büyük defteri mali mühürle (XAdES) imzalar, imza değerini berata yazar, beratı imzalar ve GİB kurallarına göre denetler; GİB'in onay mührüyle dönen beratın bizim imzamızı taşıdığını kontrol eder; Berat takvimini izler ve uyarır; Berat sonrası dönemi kilitlemeyi önerir; DBS'ye işletme, çiftçi işletme, serbest meslek, amortisman, envanter ve damga vergisi defter kayıtlarını matrah, KDV, stopaj ve tevkifat satırlarıyla gönderir; onaysız gönderim yok; Fatura, perakende satış fişi, Z raporu ve günlük hasılatı DBS'ye toplu aktarır; DBS alt kullanıcılarını ve mükellef bazlı yetkileri izler
- **Kurallar:** Berat yükleme süreleri ve uzatmalar; Defter türü (işletme / bilanço) sınırlara göre; İmza mali mühür kartında atılır (PKCS#11); özel anahtar kartı terk etmez, PIN saklanmaz; Süresi geçmiş sertifikayla ya da sertifikayla doğrulanamayan imzayla defter imzalanmaz
- **Mevzuat:** e-Defter GT, DBS, VUK GT 532, VUK 177, VUK sirküler
- **Nasıl çalışır:** Doğrudan veya mali müşavirin programı üzerinden; çift yükleme engellenir.
- **Yeri:** Mali Müşavirim ve Müşavir Paneli > Dönem kontrol · Faz 4 · çalışıyor

#### Stopaj ve muhtasar listesi

- **Amaç:** Kira, serbest meslek gibi ödemelerdeki stopajı hesaplayıp muhtasar beyannamesine hazırlamak.
- **Kim kullanır:** mali müşavir, işletme sahibi
- **Ne için:** Kira ödemesinde stopaj hesabı; Aylık muhtasar listesi
- **Otomasyon:** Ödeme türüne göre stopaj oranını uygular; Muhtasar ve prim hizmet listesini çıkarır; Her stopaj kaydına muhtasar ödeme tür kodunu ve belge türünü yazar (kira 041, serbest meslek 022, müstahsil 091-096)
- **Kurallar:** Stopaj oranları yıllık kararlardan; Kesilen vergi 360 hesabında izlenir
- **Mevzuat:** GVK 94, KVK 15, MUHSGK
- **Nasıl çalışır:** Stopaj oranı tablosu kural motorunda; liste beyanname alanlarıyla.
- **Yeri:** Raporlar > Vergi > Muhtasar ve stopaj listesi · Faz 3 · çalışıyor

#### Vergi takvimi

- **Amaç:** Beyan, ödeme ve berat tarihlerini firmaya özel takvimde göstermek.
- **Kim kullanır:** işletme sahibi, mali müşavir
- **Ne için:** Bu ay hangi beyannameler var; Süre uzatıldı mı
- **Otomasyon:** Takvimi GİB duyurularından günceller; Süre uzatmalarını kaydeder; Yaklaşan tarihi bildirir
- **Kurallar:** Tarihler ve uzatmalar resmî duyuruya göre
- **Mevzuat:** Vergi takvimi, VUK sirküler, e-Defter GT
- **Nasıl çalışır:** Takvim referans veri tablosu; firma türüne göre süzülür.
- **Yeri:** Raporlar > Vergi > Vergi takvimi; Bildirimler · Faz 3 · çalışıyor

#### Beyanname hazırlığı ve gönderimi

- **Amaç:** KDV, muhtasar ve prim hizmet, geçici vergi, yıllık gelir ve kurumlar vergisi, damga vergisi, ÖTV (IV sayılı liste) ve GEKAP beyannamelerini hazırlayıp mali müşavirin onayıyla gönderime hazır hale getirmek.
- **Kim kullanır:** mali müşavir
- **Ne için:** Beyannameyi defterden doldurmak; e-Beyanname dosyası almak; Defter Beyan Sistemi üzerinden beyan
- **Otomasyon:** Beyanname alanlarını defterden doldurur; Tutarsızlığı göndermeden önce gösterir; KDV1 e-Beyanname XML dosyasını ve yükleme paketini (ZIP) GİB şemasına (KDV1_45) uygun üretir: vergi dairesi kodu, kısmi tevkifat kodları (601-627) ve fatura bazında tevkifat eki dahil; Geçici vergi beyannamesi dosyasını (gerçek kişi GGECICI_25, kurum KGECICI_39) bilanço esasında üretir: kümülatif kâr + KKEG, önceki dönem ve stopaj mahsubu, kurumda yurt içi asgari geçici vergi, damga vergisi; ayrıntılı bilanço ve gelir tablosu Tek Düzen hesaplardan GİB kodlarına eşlenir; Muhtasar ve prim hizmet beyannamesi dosyasını (MUHSGK_22) kesinleşmiş bordro ve stopaj kayıtlarından üretir: ödeme tür kodları, damga vergisi 302 satırı, ücret dışı ödemelerin alıcı bildirimi, işçi sayısı ve sigortalı başına SGK bildirimi
- **Kurallar:** Beyanname mali müşavir onayı olmadan gönderilmez; e-Beyanname dosyası ISO-8859-9, tutarlar noktalı ve eksisiz, tarih GGAAYYYY (GİB Uygulama Hazırlama Kılavuzu)
- **Mevzuat:** KDVK, MUHSGK, VUK, GVK, KVK, DVK, ÖTVK, GEKAP, DBS
- **Nasıl çalışır:** Önce dosya üretimi, doğrudan gönderim sonraki aşamada (Luca'da tek tıkla gönderim var).
- **Yeri:** Raporlar > Vergi > Beyanname hazırlığı · Faz 4 · çalışıyor

#### İndirimli KDV oranı rehberi (fark)

- **Amaç:** Ürün ya da hizmetin %1, %10 ya da %20 KDV'ye tabi olduğunu resmî listelere göre önermek ve yanlış oranı fatura kesmeden önce yakalamak.
- **Kim kullanır:** işletme sahibi, mali müşavir
- **Ne için:** Yeni ürün kartında doğru KDV oranını seçmek; Gıda, tekstil, ilaç, yeme-içme gibi indirimli oranlı işlerde dayanağı görmek
- **Otomasyon:** GTİP numarasından listedeki sırayı kesin bulur, hariç tutulan pozisyonları ayıklar; GTİP yoksa ürün adından olası sırayı önerir; Seçilen oran listeyle çelişirse ya da indirimli oranın dayanağı yoksa uyarır; Oranı o tarihte geçerli KDV oranları tablosundan alır
- **Kurallar:** I sayılı listedekiler %1, II sayılı listedekiler %10, diğerleri %20; Sıraların ayrıntılı şartları (alıcı, alan sınırı, ruhsat tarihi) metinden kontrol edilir
- **Mevzuat:** KDVK 28
- **Nasıl çalışır:** src/vergi/kdvListeleri.ts (kdvListesiAra, kdvOraniKontrol); liste sıraları KDV_LISTELERI tablosunda; stok kartında gtip alanı.
- **Yeri:** Stok kartı ve fatura satırı > KDV oranı · Faz 2 · çalışıyor

#### Kanunen kabul edilmeyen giderleri otomatik ayırma (fark)

- **Amaç:** Trafik cezası, vergi cezası, gecikme zammı gibi gider yazılamayan kalemleri kayıt anında 689'a ayırmak, beyanda matraha eklemek.
- **Kim kullanır:** işletme sahibi, mali müşavir
- **Ne için:** Ceza ödemesini doğru hesaba yazmak; Yıl sonunda KKEG dökümünü almak
- **Otomasyon:** Gider faturası ve kasa/banka ödemesinde açıklamadan tanır; 689 hesabına yazar ve uyarır; Geçici ve yıllık beyanda matraha ekler
- **Kurallar:** Para ve vergi cezaları, gecikme zammı ve faizi gider yazılamaz
- **Mevzuat:** KVK 11
- **Nasıl çalışır:** src/vergi/kkeg.ts; tanınan kalemler KKEG_KALEMLERI tablosunda. Binek oto kısıtları ayrıca hesap şablonunda.
- **Yeri:** Giderler ve Fişler · Faz 5 · çalışıyor

#### Tebligat ve itiraz süresi takvimi (fark)

- **Amaç:** e-Tebligatla gelen ceza, ödeme emri ve SGK cezalarının itiraz, uzlaşma ve indirim sürelerini kaçırmamak.
- **Kim kullanır:** işletme sahibi, mali müşavir, müşavir ofis çalışanı
- **Ne için:** Ceza ihbarnamesinde indirim ve dava süresini görmek; Ödeme emrinin 15 gününü takip etmek
- **Otomasyon:** Kutuya düşme tarihinden tebliğ gününü (5. gün) çıkarır; Son günleri tatile göre kaydırır; 7 gün kala uyarır, 2 gün kala ve geçince kritik yazar
- **Kurallar:** e-Tebligat kutuya düştüğü günü izleyen 5. gün tebliğ sayılır; Dava, uzlaşma ve ceza indirimi 30 gün; ödeme emri 15 gün; SGK idari para cezası 15 gün
- **Mevzuat:** VUK 107/A
- **Nasıl çalışır:** src/vergi/tebligat.ts; süreler TEBLIGAT_SURELERI tablosunda.
- **Yeri:** Vergi > Tebligatlar · Faz 5 · çalışıyor

#### KDV iade hazırlığı (fark)

- **Amaç:** Tevkifatlı satış ve ihracattan doğan KDV iade hakkını kaçırmamak, tutarı ve son günü göstermek, listeleri hazırlamak.
- **Kim kullanır:** mali müşavir, işletme sahibi
- **Ne için:** Dönemin iade edilebilir KDV'sini görmek; İndirilecek KDV ve satış faturaları listelerini indirmek
- **Otomasyon:** Tevkif edilen KDV ve ihracat bedelini faturalardan toplar; Devreden KDV ve genel oran sınırını uygular; Talep son gününü (2 yıl) yazar; Listeleri CSV olarak hazırlar
- **Kurallar:** İade edilecek KDV devreden KDV'yi aşamaz; İhracatta istisna bedeli × genel oranı aşamaz; Talep izleyen 2. yılın sonuna kadar
- **Mevzuat:** KDVK 29, 34
- **Nasıl çalışır:** src/vergi/kdvIade.ts; oran ve süre KDV_IADE tablosunda. Yüklenilen KDV dağıtımı ve YMM/teminat sınırları mali müşavirde.
- **Yeri:** Vergi > KDV iadesi · Faz 5 · çalışıyor

### e-Belgeler

#### e-Fatura, e-Arşiv ve diğer e-belgeler

- **Amaç:** Elektronik belgeleri entegratör üzerinden göndermek ve almak.
- **Kim kullanır:** işletme sahibi, çalışan, mali müşavir
- **Ne için:** e-Fatura göndermek; Gelen faturaları toplu kabul etmek; Kontör takibi
- **Otomasyon:** Her gece (varsayılan 02:30) gelen e-Faturaları çeker, gönderilmiş belgelerin durumunu günceller; bilgisayar kapalıysa açılışta kaçırılan çekimi yapar, hata olursa artan aralıkla yeniden dener; Alıcının birden çok posta kutusu varsa seçtirir ve cari kartta saklar; Gönderimi tekrar dener, çift göndermez; e-İrsaliye, e-SMM ve e-Müstahsil belgelerini üretir ve GİB kurallarıyla göndermeden önce denetler; Alıcı e-İrsaliye kayıtlı değilse kâğıt irsaliye gerektiğini söyler
- **Kurallar:** UBL-TR formatı ve GİB doğrulama kuralları; e-Belge zorunluluk kapsamı; Kâğıt fatura modülü yok; her fatura e-Fatura veya e-Arşiv; UBL-TR şeması ve kod listeleri dışarıdan güncellenen tablo; Entegratör ISO 27001 ve TÜRKAK şartını taşımalı
- **Mevzuat:** VUK GT 509, VUK mük. 242, UBL-TR, Özel entegratör
- **Nasıl çalışır:** Entegratörden bağımsız tek arayüz; birincil Nilvera, yedek NES (müşterinin mevcut entegratörü de seçilebilir); birden fazla entegratörden çekim; her belge GİB şemasıyla doğrulanır.
- **Yeri:** e-Belgeler · Faz 2 · çalışıyor

#### Gelen faturada 8 gün itiraz bekçisi (fark)

- **Amaç:** Gelen e-Faturadaki yanlışları (yanlış alıcı, KDV, oran, toplam, mükerrer, fiyat sıçraması) 8 günlük itiraz süresi dolmadan yakalamak.
- **Kim kullanır:** işletme sahibi, çalışan, mali müşavir
- **Ne için:** Hatalı faturayı süresinde reddetmek; Temel faturada KEP ya da noter itirazı taslağı almak
- **Otomasyon:** Gelen her faturayı okuyup denetler; Sorunluysa son günü bildirim kutusuna yazar; Ticari faturada red yanıtını gönderir, temel faturada itiraz yazısı taslağı hazırlar
- **Kurallar:** Ticari faturada 8 gün içinde yanıt verilmezse kabul sayılır; Temel faturaya itiraz TTK 21/2 ile 8 gün içinde
- **Mevzuat:** TTK 21/2
- **Nasıl çalışır:** src/ebelge/gelenKontrol.ts; süre TICARI_FATURA_YANIT tablosunda.
- **Yeri:** e-Belgeler > Gelen · Faz 5 · çalışıyor

#### e-Belge türü son kontrolü ve e-Fatura eşiği (fark)

- **Amaç:** Faturanın yanlış türde (e-Arşiv yerine e-Fatura) gitmesini önlemek ve satışlar e-Fatura eşiğine yaklaşınca geçişi zamanında başlatmak.
- **Kim kullanır:** işletme sahibi, mali müşavir
- **Ne için:** Alıcı yeni e-Fatura kullanıcısı olduysa gönderimden önce yakalamak; Geçiş tarihini ve e-Defter başlangıcını bilmek
- **Otomasyon:** e-Arşiv göndermeden hemen önce alıcıyı GİB listesinde sorgular, kayıtlıysa durdurur ve cari kartını düzeltir; Brüt satışı izler: %90'da uyarı, aşınca geçiş ve e-Defter tarihlerini yazar
- **Kurallar:** e-Fatura kullanıcısına e-Arşiv fatura düzenlenemez; Brüt satış eşiği aşılınca izleyen yılın 1 Temmuz'unda e-Fatura, sonraki yılın başında e-Defter
- **Mevzuat:** VUK GT 509
- **Nasıl çalışır:** src/vergi/ebelgeGecis.ts ve entegrator.ts ebelgeGonder; eşik EBELGE_ESIKLERI tablosunda.
- **Yeri:** e-Belgeler · Faz 5 · çalışıyor

### Mali Müşavir

#### Mali Müşavirim (fark)

- **Amaç:** İşletmenin, mali müşavirinin istediklerini görmesi ve hızlı yanıtlaması.
- **Kim kullanır:** işletme sahibi
- **Ne için:** Eksik belge isteğini görmek; Aktarım durumunu takip etmek; Müşavire mesaj atmak
- **Otomasyon:** Eksik belge isteğini bildirime çevirir
- **Mevzuat:** KVKK
- **Nasıl çalışır:** İşletme ile müşavir aynı veriyi görür; e-posta ve telefon trafiği azalır.
- **Yeri:** Mali Müşavirim · Faz 3 · çalışıyor

#### Müşavir paneli ve mükellefler (fark)

- **Amaç:** Mali müşavirin tüm mükelleflerini tek ekrandan yönetmesi.
- **Kim kullanır:** mali müşavir, müşavir ofis çalışanı
- **Ne için:** Mükellef eklemek; Mükellef × ay durumunu görmek; Toplu rapor almak; Ofis çalışanına mükellef atamak; Mükellefin defterini davet koduyla bilgisayara getirmek; Tablodan bir mükellefin defterine geçip çalışmak; Mükellefin izniyle onun adına e-Belge göndermek
- **Otomasyon:** Excel'den toplu mükellef ekler; TÜRMOB KPS ile bilgileri günceller; Hangi mükellefin hangi ayı eksik gösterir; Mükellef defterini uçtan uca şifreli bulut eşitlemesiyle getirir; müşavirin kaydı mükellefe kendiliğinden döner
- **Kurallar:** Mükellef sayısı sınırsız; Çalışan yalnız atandığı mükellefi görür; Her mükellefin defteri ayrı, şifreli dosyada; anahtarı bilgisayarın kasasında; Defter, mükellef müşavirin bilgisayarını parmak iziyle onaylamadan gelmez; Mükellef adına e-Belge yalnız mükellefin izniyle ve mükellefin kendi entegratör hesabıyla gider; ofisin anahtarı kullanılmaz; Bırakılan mükellefin eşitlemesi durur, dosyası silinmez (VUK 253)
- **Mevzuat:** KVKK
- **Nasıl çalışır:** Ofis = çalışanlar + atamalar + şubeler; yetki rol bazlı.
- **Yeri:** Müşavir Paneli > Mükellefler, Dönem kontrol, Ofis · Faz 3 · çalışıyor

#### Muhasebe programına aktarım (fark)

- **Amaç:** Kayıtları mali müşavirin kullandığı programa hatasız aktarmak.
- **Kim kullanır:** mali müşavir, müşavir ofis çalışanı
- **Ne için:** Luca, Zirve, Logo, Mikro, ETA veya DBS'ye aktarmak; Hatalı aktarımı yeniden göndermek
- **Otomasyon:** Aynı günün faturalarını tek fişte birleştirebilir; Hesap planı çakışmasını önceden kontrol eder; Aktarılanı işaretler, tekrar aktarmaz
- **Kurallar:** Hedef programın hesap planıyla uyum
- **Mevzuat:** MSUGT, DBS
- **Nasıl çalışır:** Her hedef program için ayrı adaptör; aktarım denetim izine yazılır.
- **Yeri:** Müşavir Paneli > Aktarım · Faz 4 · çalışıyor

#### Yapay zekâ onay ayarları (fark)

- **Amaç:** Mali müşavirin, asistanın hangi kayıtları kendi başına onaylayabileceğini sınırlaması.
- **Kim kullanır:** mali müşavir
- **Ne için:** Mükellef bazında alış ve satış limiti koymak; Anormal tutarda durdurmak
- **Otomasyon:** Limit içindeki ve güveni yüksek belgeyi otomatik onaylar; Anormal tutarı insana yönlendirir
- **Yapay zekâ:** Kendi güvenini ölçer; eşik altındaysa onaya bırakır.
- **Kurallar:** Varsayılan: otomatik onay kapalı; Her otomatik onay AI onay raporunda görünür; Demirbaş, yatırım ve özel kalemler otomatik onaylanmaz, kullanıcıya ayrılır; Kullanıcının geçmiş sınıflandırma kararlarından öğrenir, benzer belgeye uygular
- **Mevzuat:** VUK
- **Nasıl çalışır:** Limit + güven skoru + anormallik kontrolü üçü birden sağlanmalı.
- **Yeri:** Müşavir Paneli > AI onay ayarları · Faz 3 · çalışıyor

### Asistan

#### Asistan (fark)

- **Amaç:** Kullanıcının sorularını kendi verisiyle cevaplamak ve işleri onun yerine hazırlamak.
- **Kim kullanır:** işletme sahibi, çalışan, mali müşavir, müşavir ofis çalışanı
- **Ne için:** "Bu ay ne kadar KDV öderim?"; Fatura kestirmek; Rapor istemek; Mevzuat sormak; "Z raporunu nasıl yüklerim?"
- **Otomasyon:** Soruyu ilgili hizmete yönlendirir; Cevabı veriye ve kaynağa dayandırır
- **Yapay zekâ:** Bu bilgi katmanını okuyarak programın ne yaptığını bilir; emin olmadığı mevzuatta kaynağını ve belirsizliği söyler.
- **Kurallar:** Kayıt kesinleştirmez, taslak hazırlar; Mevzuat cevabında kaynak gösterir; Kişisel veriyi gereksiz yere modele göndermez
- **Mevzuat:** KVKK
- **Nasıl çalışır:** Bilgi katmanı + kullanıcının verisi + kural tabloları; cevap her zaman bir hizmete ve kaynağa bağlanır.
- **Yeri:** Sağ panel (her ekranda) · Faz 3 · çalışıyor

#### Kendi yapay zekâ uygulamanızla bağlantı (MCP) (fark)

- **Amaç:** Kullanıcının seçtiği yapay zekâ uygulamasının (Claude masaüstü gibi) Denk verisini yalnız okuyarak soruları cevaplaması.
- **Kim kullanır:** işletme sahibi, mali müşavir
- **Ne için:** "Bu ay en çok kime borçluyum?" diye kendi yapay zekâ uygulamasına sormak; Hesap bakiyelerini başka bir araçta yorumlatmak
- **Otomasyon:** Bilgisayardaki köprü (denk-motor --mcp) yalnız bu bilgisayardaki Denk'e bağlanır; Yalnız okuma: kayıt yazamaz, belge gönderemez; Her okuma denetim kaydına yazılır; Anahtar bir kez gösterilir, veritabanında yalnız özeti durur
- **Yapay zekâ:** Araç listesi ve açıklamaları yapay zekâ uygulamasına verilir; tutarlar kuruş olarak döner.
- **Kurallar:** Varsayılan kapalı; yalnız işletme sahibi, verinin yapay zekâ sağlayıcısına (yurt dışına olabilir) aktarılmasını onaylayarak açar; Yurt dışı aktarım için hukuki dayanak avukatla netleşmeden satışta açık tutulmaz
- **Mevzuat:** KVKK
- **Nasıl çalışır:** Model Context Protocol (JSON-RPC) üzerinden motorun salt okunur uçlarına vekil; erişim tek anahtarla ve denetim kaydıyla.
- **Yeri:** Ayarlar > e-Belge > Yapay zekâ bağlantısı · Faz 3 · çalışıyor

#### Süre ve mevzuat uyarıları (fark)

- **Amaç:** Yasal süreleri ve kural değişikliklerini kullanıcı cezaya düşmeden haber vermek.
- **Kim kullanır:** işletme sahibi, mali müşavir
- **Ne için:** Fatura süresi dolmak üzere; Beyan ve berat tarihi yaklaşıyor; Yeni tebliğ çıktı
- **Otomasyon:** Resmî Gazete ve GİB duyurularını takip eder; Süreleri kural tablosundan hesaplar; Bildirim zilinde gösterir
- **Yapay zekâ:** Yeni düzenlemenin işletmeyi etkileyip etkilemediğini özetler; kural tablosuna geçmeden önce insan onayı ister.
- **Kurallar:** Yeni kural doğrulanmadan uygulanmaz
- **Mevzuat:** VUK 231/5, e-Defter GT, VUK GT 509, Vergi takvimi, VUK sirküler
- **Nasıl çalışır:** İzleme otomatik, kural değişikliği onaylı.
- **Yeri:** Bildirimler ve Ayarlar > Asistan · Faz 3 · çalışıyor

### Ayarlar ve Güvenlik

#### Firma ve şube bilgileri

- **Amaç:** Firmanın vergi kimliğini, defter türünü ve e-belge durumunu doğru tanımlamak.
- **Kim kullanır:** işletme sahibi, mali müşavir
- **Ne için:** İlk kurulum; Şube eklemek; NACE kodu ve defter türünü girmek
- **Otomasyon:** VKN ve TCKN kontrol hanesini denetler; Hukuki yapıya göre yasal olmayan defter türü seçimini engeller; Ciroya göre defter türü sınırına yaklaşınca ve aşınca uyarır; Her değişikliği hangi alanın değiştiğiyle denetim izine yazar; VKN ile bilgileri doldurur (GİB / TÜRMOB KPS, planlı)
- **Kurallar:** Defter türü bilanço esası sınırlarına göre: bilanço, işletme, çiftçi işletme, serbest meslek kazanç defteri; NACE koduna göre KDV oranı kontrolü
- **Mevzuat:** VUK 177, VUK 178-180, VUK GT 509, NACE kontrolü
- **Nasıl çalışır:** Firma bilgisi tüm kuralların girdisidir; değişiklik denetim izine yazılır.
- **Yeri:** Ayarlar > Firma, Şubeler · Faz 1 · çalışıyor

#### Kullanıcılar ve roller

- **Amaç:** Herkesin yalnızca işi kadar yetkiyle çalışması.
- **Kim kullanır:** işletme sahibi, mali müşavir
- **Ne için:** Kasiyer eklemek; Mali müşaviri davet etmek; Salt okunur kullanıcı
- **Otomasyon:** Rol dışı işlemi engeller; Parola özetle saklanır (scrypt), 5 hatalı denemede hesap 15 dakika kilitlenir; İki adımlı giriş (telefondaki doğrulama uygulamasıyla 6 haneli kod); 8 saat hareketsiz oturum kapanır; kapatılan kullanıcının oturumu hemen düşer; Her giriş ve başarısız deneme denetim kaydına yazılır; Çift tıklamada aynı kayıt iki kez yapılmaz (istek kimliği)
- **Kurallar:** Roller: işletme sahibi, çalışan, mali müşavir, salt okunur; Kullanıcı sayısı sınırsız
- **Mevzuat:** KVKK
- **Nasıl çalışır:** Yetki kontrolü defter çekirdeğinde, arayüzde değil.
- **Yeri:** Ayarlar > Kullanıcılar · Faz 1 · çalışıyor

#### Güvenlik, yedek ve KVKK

- **Amaç:** Verinin kaybolmamasını, çalınmamasını ve yasal sürece uygun saklanmasını sağlamak.
- **Kim kullanır:** işletme sahibi, mali müşavir
- **Ne için:** Yedekten geri dönmek; İki adımlı giriş; Kişisel veri talebine cevap vermek
- **Otomasyon:** Saatlik yerel, gecelik bulut yedeği; Aylık geri yükleme testi; Saklama süresi dolmadan silmeyi engeller; Kayıt dosyası baştan sona şifreli (AES-256); anahtar bilgisayarın güvenli kasasında, kurtarma anahtarı kurulumda bir kez gösterilir; Bilgisayar değişince kayıtlar kurtarma anahtarıyla açılır; eski şifresiz dosya ilk açılışta şifrelenir; Kişisel veri envanterini çıkarır (VERBİS ve aydınlatma metni için); KVKK başvurusunun 30 günlük cevap süresini izler; Veri ihlalinde Kurul'a 72 saatlik bildirim süresini hatırlatır; Süre dolan çalışan ve müşteri verisini anonimleştirir
- **Kurallar:** Kişisel veri şifreli ve Türkiye'de; Saklama: VUK 5 yıl, TTK ve SGK 10 yıl (rakip Mihsap planına göre 2-5 yıl arşivliyor, biz yasal süre kadar); Aktarımda TLS 1.3, depolamada AES-256 ve alan bazlı şifreleme; OWASP ASVS seviye 2 ve bağımsız güvenlik testi; 7/24 erişim, yüksek erişilebilirlik
- **Mevzuat:** KVKK, VUK 253, TTK, 5510
- **Nasıl çalışır:** Yedek her gün doğrulanır; geri yükleme testi başarısızsa uyarı.
- **Yeri:** Ayarlar > Güvenlik · Faz 2 · çalışıyor

#### Bulut eşitleme ve kurtarma (fark)

- **Amaç:** Aynı firmayı işletme sahibinin ve mali müşavirin bilgisayarında aynı anda güncel tutmak; bilgisayar kaybolsa da veriyi geri getirmek.
- **Kim kullanır:** işletme sahibi, mali müşavir
- **Ne için:** Müşaviri davet etmek; İkinci bilgisayarı bağlamak; Kaybolan bilgisayarın verisini geri getirmek; Müşavirin erişimini kaldırmak
- **Otomasyon:** Yerelde yapılan her değişiklik aynı işlemde günlüğe düşer, internet gelince kendiliğinden gönderilir; Diğer cihazların değişiklikleri aynı sırayla uygulanır; Veri bilgisayardan çıkmadan şifrelenir; bulut sunucusu muhasebe verisini açamaz; Müşavir davet koduyla katılır; işletme sahibi parmak izini karşılaştırıp onaylayınca veri açılır; Erişimi kaldırılan cihaz için yeni anahtara geçilir; Gecelik şifreli anlık görüntü; yeni cihaz oradan başlar; Vergi numarası ve kurtarma anahtarıyla yeni bilgisayarda her şey geri gelir; Çakışan kayıt sessizce birleştirilmez; eşitleme durur ve açık mesajla bildirilir
- **Kurallar:** Sunucu ve veritabanı Türkiye'de (Huawei Cloud Türkiye, İstanbul; kullanıcı kararı 2026-12-07); Bulutta paketler yalnız eklenir; değiştirilemez, silinemez; Jeton, davet kodu ve kurtarma girişi sunucuda yalnız özetiyle durur; Kullanıcı hesapları, parola özetleri, API anahtarları ve bağlantı ayarları cihazda kalır, buluta gitmez; Program bulut olmadan da tam çalışır
- **Mevzuat:** KVKK
- **Nasıl çalışır:** Yerel öncelikli: her iş önce yerel veritabanında; bulut uçtan uca şifreli değişiklik günlüğü. Yalnız standart PostgreSQL, sağlayıcı değiştirilebilir.
- **Yeri:** Ayarlar > Bulut ve cihazlar · Faz 2 · çalışıyor

#### Bilgisayar kapalıyken çalışma (bulut çalışanı) (fark)

- **Amaç:** İşletme sahibinin bilgisayarı kapalıyken de zamanlanmış işlerin yapılması: gelen e-Faturalar gece çekilsin, gönderilemeyen e-Belgeler yeniden gönderilsin, kur ve hatırlatmalar hazır olsun.
- **Kim kullanır:** işletme sahibi, mali müşavir
- **Ne için:** Bilgisayarı akşam kapatıp sabah gelen faturaları hazır bulmak; Tatildeyken e-Belge işlerinin aksamaması; Müşavirin, mükellefin bilgisayarı kapalıyken de güncel veri görmesi
- **Otomasyon:** Tek tuşla açılır: bulut çalışanı firmaya davetle katılan bir cihaz olur; Çalışanın anahtarı iki ayrı kanaldan karşılaştırılıp otomatik onaylanır; Entegratör API anahtarı yalnız çalışanın açabileceği biçimde mühürlenip doğrudan ona gider; Gece e-Fatura çekimi, e-Belge yeniden gönderimi, TCMB kuru ve süre hatırlatmaları bulutta yapılır; sonuç eşitlemeyle gelir; Bilgisayar açıkken aynı işleri yapmaz; bulut çalışanına ulaşılamazsa bilgisayar yedek olarak yapar; Kapatınca çalışanın kopyası silinir ve yeni firma anahtarına geçilir
- **Kurallar:** Varsayılan kapalı; yalnız işletme sahibi açar ve kapatır; Eşitleme sunucusu veriyi açamaz; bulut çalışanı ayrı sunucuda ve Türkiye'de; Bulut çalışanı yevmiye fişi yazan iş yapmaz (numara çakışmasını önlemek için); Mali mühürle imza ve cihaz onayı gibi işler bilgisayarda kalır (src/bulut/gorevler.ts CIHAZDA_KALANLAR)
- **Mevzuat:** KVKK, Özel entegratör
- **Nasıl çalışır:** Bulut çalışanı, müşavir bilgisayarıyla aynı davet ve şifreleme yolunu kullanan bir cihazdır; ayrı bir güven modeli yoktur. İş listesi ve cihazda kalanlar tek dosyada (gorevler.ts).
- **Yeri:** Ayarlar > Bulut ve cihazlar · Faz 2 · çalışıyor

#### Web ve mobil uygulama

- **Amaç:** İşletme sahibinin, çalışanının ve mali müşavirinin bilgisayar başında olmadan telefondan ve tarayıcıdan aynı defterle çalışabilmesi.
- **Kim kullanır:** işletme sahibi, mali müşavir
- **Ne için:** Yoldayken fatura kesmek, tahsilat girmek; Fişin fotoğrafını çekip belge kuyruğuna göndermek; Kasa, banka, alacak ve KDV durumuna telefondan bakmak; Muhasebecinin ofis dışından mükellefin defterine bakması
- **Otomasyon:** Masaüstündeki motor ve arayüzün aynısı çalışır; masaüstünde düzeltilen her kural web ve mobilde de aynı anda geçerli olur; Webde yazılan kayıt bulut bölgesinde numaralanır ve eşitlemeyle masaüstüne kendiliğinden gelir; Telefona uygulama olarak kurulur (ana ekrana ekle); mağaza paketleri aynı kabuğu sarar; Belge fotoğrafı Türkiye'deki sunucuda yerel okuyucuyla okunur; Web erişimi kapatılınca firma kodu geçersiz olur, açık oturumlar düşer
- **Kurallar:** Kullanıcı "yürürlüğe geçir" diyene kadar hiçbir gerçek firmaya açılmaz (src/web/yururluk.ts); Yalnız işletme sahibi açar; önce "bilgisayarım kapalıyken de çalışsın" açık olmalı (veri o sunucudaki kopyadan gelir); Web hesapları masaüstündeki hesaplardan ayrıdır; sahibin bilgisayarından mühürlenerek açılır, parola eşitleme sunucusundan geçmez; Kurulum, kurtarma anahtarı, bulut ve cihaz yönetimi, kullanıcı yönetimi, API anahtarları, mali mühür ve ofis kipi masaüstünde kalır; Muhasebe verisi telefonda ve tarayıcıda saklanmaz; yalnız uygulama kabuğu önbelleğe alınır; Firma kodu ve giriş denemeleri hız sınırlı; 5 yanlış parolada hesap kilitlenir; Sunucu Türkiye'de (Huawei Cloud İstanbul)
- **Mevzuat:** KVKK
- **Nasıl çalışır:** Web ve mobil ayrı bir program değil, kapıdır (src/web/kapi.ts): bulut çalışanındaki firma kopyası üzerinde masaüstündeki motoru (src/arayuz/motor.ts) açar, tarayıcıya ortak arayüzü (masaustu/arayuz) verir. Kopya iş mantığı yoktur. Telefona özel ekranlar arayüz çalışmasında tasarlanacak.
- **Yeri:** Ayarlar > Bulut ve cihazlar > Web ve mobil · Faz 2 · çalışıyor

#### Bağlantılar ve uygulamalar (fark)

- **Amaç:** Programı entegratör, banka, muhasebe programı ve diğer araçlarla bağlamak; her cihazdan erişmek.
- **Kim kullanır:** işletme sahibi, mali müşavir
- **Ne için:** Entegratör bağlamak; Banka bağlamak; API anahtarı almak; Telefona uygulamayı kurmak
- **Otomasyon:** Bağlantı koptuğunda veya entegratör / program şifresi hatalı olduğunda uyarır, şifre güncelleme ekranı açar; Masaüstü çevrimdışı çalışır, bağlanınca eşitler; Masaüstü Windows, Mac ve Linux için imzalı kurulum paketiyle dağıtılır; yeni sürüm imzası doğrulanarak kullanıcı onayıyla kurulur; Web ve mobil uygulama ayrı hizmette (ayar.web-mobil)
- **Kurallar:** Belge numarası ve yevmiye sırası bulutta kesinleşir
- **Mevzuat:** Özel entegratör, KVKK
- **Nasıl çalışır:** Masaüstü ana ürün (yerel veritabanı), bulut eşitleme; mobil ve web ek kanal.
- **Yeri:** Ayarlar > e-Belge, Uygulamalar · Faz 2 · çalışıyor

#### Abonelik ve kontör

- **Amaç:** Planı, kontör bakiyesini ve yenilemeyi göstermek.
- **Kim kullanır:** işletme sahibi, mali müşavir
- **Ne için:** Kontör almak; Plan değiştirmek
- **Otomasyon:** Kontör azalınca uyarır
- **Nasıl çalışır:** Fiyat modeli henüz belirlenmedi (en sona bırakıldı). Rakip modeli: plan başına evrak kotası, arşiv süresi, evrak başı aşım ücreti, yalnız yüklenen evraka göre ödeme, 3 gün ücretsiz deneme.
- **Yeri:** Ayarlar > Abonelik · Faz 5 · çalışıyor

### Genel

#### Bordro

- **Amaç:** Personel maaş, SGK ve vergi kesintilerini hesaplamak.
- **Kim kullanır:** mali müşavir, işletme sahibi
- **Ne için:** Aylık maaş bordrosu; SGK bildirgesi
- **Otomasyon:** Brütten nete ve netten brüte hesaplar; Asgari ücret gelir ve damga vergisi istisnasını uygular; Kümülatif vergi matrahını ay ay taşır; Tahakkuk fişini ve muhtasar stopaj kaydını kendisi yazar; Asgari ücret, SGK tavanı ve oranları kural tablosundan alır; SGK işe giriş ve işten ayrılış bildirgesini toplu yükleme XML'i olarak hazırlar (uyg.sgk.gov.tr 4A), bildirim son gününü gösterir; Aylık prim ve hizmet bildirimini muhtasar ve prim hizmet beyannamesinin içinde sigortalı başına üretir (gün, eksik gün nedeni, giriş/çıkış, meslek kodu, belge türü, kanun no)
- **Kurallar:** Brüt ücret asgari ücretin altında olamaz; SGK primi tavanla sınırlı; Hazine indirimi primlerin süresinde ödenmesi şartıyla; Bordroyu mali müşavir kesinleştirir
- **Mevzuat:** 5510, GVK 94, GVK 103, MUHSGK, DVK
- **Nasıl çalışır:** Hesap motoru hazır (kural tablosundan). SGK bildirimleri dosya olarak üretilir, yüklemeyi işveren ya da mali müşavir yapar. Teşvikler (6111, 7103, 14857 vb.) şimdilik personel kartında kanun koduyla seçilir, uygunluk hesabı sonra (araştırma 13).
- **Yeri:** Personel > Bordro · Faz 5 · çalışıyor

#### Excel içe ve dışa aktarım

- **Amaç:** Cari, stok, mükellef ve hareketleri Excel'den almak, her listeyi Excel'e vermek.
- **Kim kullanır:** işletme sahibi, mali müşavir, müşavir ofis çalışanı
- **Ne için:** Eski programdan geçiş; Listeyi Excel'de incelemek
- **Otomasyon:** Sütunları kendisi eşler; Hatalı satırları ayrı gösterir, içeri almaz
- **Kurallar:** İçe alınan her kayıt normal doğrulamalardan geçer
- **Mevzuat:** KVKK
- **Nasıl çalışır:** İçe aktarım taslak üretir, onaydan sonra kayda döner.
- **Yeri:** Her listede Excel düğmesi; Ayarlar > e-Belge · Faz 2 · çalışıyor

#### Başka programdan Denk'e geçiş

- **Amaç:** Logo, Mikro, Zirve, Luca, ETA, Paraşüt ya da Mihsap kullanan işletmenin bütün kayıtlarını getirip Denk'te kaldığı yerden devam etmesi.
- **Kim kullanır:** işletme sahibi, mali müşavir, müşavir ofis çalışanı
- **Ne için:** Yıl başında ya da yıl ortasında programı değiştirmek; Mali müşavirin yeni mükellefi eski programından almak; Geçmiş yılların defterini ve faturalarını tek yerde toplamak
- **Otomasyon:** GİB e-Defter yevmiye dosyalarından bütün fişleri, alt hesap adlarını ve belge bilgilerini alır; Beratı eski programda alınmış ayları kilitler, bir daha göndermez; Yıl ortası geçişte yevmiye madde numarasını eski programın kaldığı yerden sürdürür; Bakiye listesinden açılış fişi kurar, borç ve alacak tutmazsa yazmaz; Programların farklı sütun adlarını tanır, tanımadığını elle eşletir; Carinin eski muhasebe hesabını korur; Toplu indirilen e-Fatura/e-Arşiv XML'lerinden (ZIP dahil) eksik carileri açar, faturaları saklar; Aktarılan fatura gelen kutusundan yeniden onaya düşmez; Aktarımdan sonra her hesabı eski programın bakiyesiyle karşılaştırır; Paraşüt hesabıyla giriş yapıp carileri, ürünleri, faturaları (e-belgeleri imzalı XML'iyle) ve kasa/banka bakiyelerini dosya indirmeden çeker; 200 MB'ı aşan e-Defter dosyalarını belleğe almadan parça parça okur
- **Kurallar:** Geçiş yarım kalmaz: tek satır hatalıysa hiçbir şey yazılmaz; Yevmiye madde numarası hesap dönemi boyunca kesintisiz sürer; Aynı ay iki kez aktarılmaz; Faturalar deftere ikinci kez yazılmaz; Yalnız işletme sahibi ya da mali müşavir yapar; her adım denetim izine yazılır
- **Mevzuat:** VUK 215, 219, e-Defter GT, UBL-TR, MSUGT, VUK 253, KVKK
- **Nasıl çalışır:** En sağlam yol GİB e-Defter yevmiye dosyası (her program aynı şemayı üretir); yoksa yevmiye Excel'i ve açılış bakiyesi. Paraşüt (ön muhasebe, fiş API'si yok) kartlar ve faturalar için API'den çekilir, defter müşavirin programından gelir; Mihsap'ın dışa aktarma API'si yok, fişleri müşavirin programına gittiği için o programın e-Defter'i kullanılır. Önce bütün dosya denetlenir, sonra tek işlemde yazılır (src/gecis).
- **Yeri:** Ayarlar > Başka programdan geçiş · Faz 2 · çalışıyor

#### Tam dışa aktarım (Denk'ten çıkış) (fark)

- **Amaç:** Kullanıcının bütün kayıtlarını her programın okuyabildiği standart biçimlerde tek pakette alması; verisi hiçbir zaman Denk'e bağlı kalmaz.
- **Kim kullanır:** işletme sahibi, mali müşavir
- **Ne için:** Başka programa geçmek; Kayıtların bir kopyasını 10 yıl saklamak; Vergi incelemesinde kayıtları sunmak
- **Otomasyon:** Hesap planı, yıllık bakiyeler, yevmiye (yasal madde numarasıyla), cariler, stoklar, faturalar CSV olarak; e-Fatura/e-Arşiv UBL-TR XML dosyaları; Kilitli aylar için XBRL GL yevmiye; Kayıpsız tam döküm (özet zinciriyle); Her dosyanın SHA-256 özetiyle içindekiler listesi
- **Kurallar:** Şifre, API anahtarı ve bağlantı sırları pakete girmez; Yalnız işletme sahibi ya da mali müşavir alır; her indirme denetim izine yazılır; Paket kişisel veri içerir
- **Mevzuat:** VUK mük. 257, VUK 253, TTK 82, KVKK, UBL-TR, e-Defter GT
- **Nasıl çalışır:** Bağımlılıksız ZIP; dosya adları ve sütunlar Denk'in kendi geçiş aracının ve yaygın programların tanıdığı adlarla (src/gecis/disa.ts).
- **Yeri:** Ayarlar > Verilerimi dışa aktar · Faz 2 · çalışıyor

#### Klavye kısayolları ve hızlı giriş

- **Amaç:** Logo ve Luca alışkanlığı olanların fareye dokunmadan hızlı çalışması.
- **Kim kullanır:** çalışan, müşavir ofis çalışanı, mali müşavir
- **Ne için:** F2 ile yeni fatura; Listede klavyeyle gezinmek
- **Otomasyon:** VKN veya TCKN yazınca cari kartı doldurur
- **Nasıl çalışır:** Rakiplerdeki tanıdık tuşlar korunur.
- **Yeri:** Her ekranda · Faz 2 · çalışıyor

#### Bildirimler (fark)

- **Amaç:** Aktarım, e-Fatura, belge, süre, mevzuat ve ürün haberlerini tek yerde toplamak.
- **Kim kullanır:** işletme sahibi, mali müşavir, müşavir ofis çalışanı
- **Ne için:** Yeni gelen faturayı görmek; Sürenin dolduğunu öğrenmek
- **Otomasyon:** Olayları türüne göre sınıflar; Önemliyi öne çıkarır
- **Nasıl çalışır:** Başlıktaki zil; mükellef bildirimleri müşavir tarafına da düşer.
- **Yeri:** Başlıktaki zil > Bildirimler · Faz 2 · çalışıyor

#### Geliştirici API'si (fark)

- **Amaç:** Başka yazılımların belge okuma, muhasebeleştirme ve banka ekstresi okuma servislerimizi kullanabilmesi.
- **Kim kullanır:** mali müşavir, işletme sahibi
- **Ne için:** Kendi yazılımından belge gönderip muhasebe verisi almak; Fiş ve fatura OCR; Banka ekstresi PDF'ini hareket listesine çevirmek
- **Otomasyon:** Belge yükle (JPEG, PNG, PDF, XML, HTML) → matrah, KDV, tevkifat, tarih alanlarını JSON döndürür; Banka ekstresi PDF'ini (Akbank, Garanti, Halkbank, İş Bankası, QNB, Vakıfbank, Ziraat Katılım ve diğerleri) hareket bazında veriye çevirir; Anahtarla kimlik doğrulama, istek kaydı, kullanım sınırı
- **Kurallar:** API anahtarı kullanıcı başına, yetkisi sınırlı; API'den gelen kayıt da onay kuyruğuna düşer; Kişisel veri KVKK kurallarına göre
- **Mevzuat:** KVKK
- **Nasıl çalışır:** Programın kendi kullandığı servislerin aynısı dışarı açılır; örnek koleksiyon ve belge sayfası yayımlanır.
- **Yeri:** Ayarlar > e-Belge > API · Faz 5 · çalışıyor

#### Ücretsiz deneme ve canlı demo (fark)

- **Amaç:** Yeni kullanıcının satın almadan önce programı kendi belgesiyle denemesi.
- **Kim kullanır:** işletme sahibi, mali müşavir
- **Ne için:** Siteden kayıt olmadan bir belgeyi okutup sonucu görmek; Belirli süre ücretsiz kullanmak
- **Otomasyon:** Deneme süresi bitmeden hatırlatır; Denemede girilen veri satın alınca korunur
- **Kurallar:** Demoya yüklenen belge saklanmaz ve kişisel veri maskelenir
- **Mevzuat:** KVKK
- **Nasıl çalışır:** Rakipte 3 gün deneme ve IP başına 30 günde 1 belge web demosu var; süre ve kota fiyatla birlikte belirlenecek.
- **Yeri:** Web sitesi ve ilk kurulum · Faz 5 · çalışıyor

#### Destek ve yardım merkezi

- **Amaç:** Kullanıcının takıldığı yerde hızlıca cevap bulması.
- **Kim kullanır:** işletme sahibi, çalışan, mali müşavir, müşavir ofis çalışanı
- **Ne için:** Sık sorulan soruları okumak; Destek ekibine yazmak; Bağlantı hatasını çözmek
- **Otomasyon:** Asistan önce ürün yardımıyla cevap verir, çözemezse destek kaydı açar; Hata mesajına göre ilgili yardım sayfasını gösterir
- **Kurallar:** Destek ekibi kullanıcı verisine yalnız izinle ve kayıtlı erişir
- **Mevzuat:** KVKK
- **Nasıl çalışır:** Sık sorulan sorular bu katalogdan üretilir; her hizmetin "nasıl" cevabı hazır.
- **Yeri:** Asistan ve Ayarlar > Destek · Faz 3 · çalışıyor

#### SGK işe giriş ve çıkış bekçisi (fark)

- **Amaç:** İşe giriş bildirgesini işe başlamadan önce, ayrılışı 10 gün içinde vermeyi unutturmamak.
- **Kim kullanır:** işletme sahibi, mali müşavir
- **Ne için:** Yeni personelin bildirgesini zamanında vermek; Ayrılan personelin bildirgesini takip etmek
- **Otomasyon:** Personel kaydında son günü çıkarır; Son güne 3 gün kala ve geçince bildirim yazar; Bordro önizlemede eksik bildirgeyi gösterir; Geç verilen bildirgede tahmini idari para cezasını yazar
- **Kurallar:** İşe giriş en geç bir gün önce (inşaat, tarım, balıkçılıkta aynı gün); Ayrılış 10 gün içinde; Geç işe giriş cezası bir asgari ücret
- **Mevzuat:** 5510 m. 8-9
- **Nasıl çalışır:** bordro.ts sgkBildirimleri; süreler SGK_BILDIRIM tablosunda.
- **Yeri:** Personel > Bordro · Faz 5 · çalışıyor

#### SGK teşvik önerisi ve uygulaması (fark)

- **Amaç:** Her çalışan için hangi SGK prim teşvikinin uygun olduğunu, işverene aylık etkisini ve en avantajlı kanun kodunu söylemek; asgari ücret desteğini tahmin etmek.
- **Kim kullanır:** işletme sahibi, mali müşavir
- **Ne için:** Yeni işe alınan genç, kadın ya da belgeli çalışan için 6111 teşvikini kaçırmamak; Engelli çalışanda 14857 teşvikini uygulamak; Asgari ücret desteğini önceden bilmek
- **Otomasyon:** Doğum tarihi, cinsiyet, İŞKUR kaydı, işsizlik ve mesleki belgeden 6111 süresini (6-54 ay) ve bitiş gününü bulur; İlave istihdam şartını önceki 6 ayın bordrolarından denetler; Seçilen kanun kodu o ay uygun değilse 05510 ile hesaplar ve uyarır; Uygun teşvikler arasından işverene en çok kazandıranı önerir; Teşvik tutarını işveren maliyetinden ve SGK borcundan düşer (Fon ya da Hazine karşılar, gider yazılmaz); Asgari ücret desteğini önceki yılın aynı ayından tahmin eder; Eksik bilgiyi soru olarak listeler
- **Kurallar:** 6111: önceki 6 ayda sigortalı olmayan, ortalamaya ilave, 18 yaşından büyük; kadın ve 18-29 erkek 24/36/48 ay, 29 üstü erkek belgeyle 24 ay, İŞKUR +6 ay ya da yalnız İŞKUR 6 ay; aynı kişi için bir kez; 31.12.2028'e kadar işe alınanlar; 14857: engelli sigortalıda alt sınır üzerinden kalan işveren hissesi Hazineden; 81/ı (2 ya da 5 puan) önce uygulanır, teşvik kalan işveren hissesine; Asgari ücret desteği 2026: günlük 42,33 TL, 2025 aynı ayında günlük kazancı 1.300 TL (TİS 2.600 TL) ve altı bildirilenlerin günü kadar; Ortak şart: beyan ve ödeme süresinde, SGK borcu yok, kayıt dışı tespiti yok
- **Mevzuat:** 4447 geç. 10 (6111), 4857 m. 30, 5510 geç. 112, 5510
- **Nasıl çalışır:** src/bordro/tesvikKurallari.ts (saf kurallar), tesvik.ts tesvikRaporu ve asgariUcretDestegi, bordro.ts bordroHesapla tesvik girdisi; oranlar SGK_TESVIK_6111, SGK_TESVIK_ENGELLI, ASGARI_UCRET_DESTEGI tablolarında. Diğer teşvikler (15921, 02828, 03294, yatırım, Ar-Ge, kültür) kanun kodu elle seçilerek gönderilir, tutarı hesaplanmaz.
- **Yeri:** Personel > Bordro · Faz 5 · çalışıyor

#### İzin ve avans takibi

- **Amaç:** Yıllık izin hakkını, kullanılan ve kalan izni izlemek; ücretsiz izin ve raporu SGK gününe, verilen avansı bordroya kendiliğinden işlemek.
- **Kim kullanır:** işletme sahibi, mali müşavir
- **Ne için:** Çalışanın kaç gün yıllık izni kaldığını görmek; Ücretsiz izin ya da rapor günlerinin bordroda eksik gün olarak çıkması; Ay içinde verilen avansın maaştan düşülmesi
- **Otomasyon:** Kıdeme ve yaşa göre her hizmet yılında doğan yıllık izni hesaplar; İzin gününü pazar ve resmî tatilleri düşerek sayar; Ücretsiz izin, rapor, doğum ve yol izni, devamsızlık günlerini prim gününden düşer ve eksik gün nedeni kodunu (1, 15, 19, 20, 21; birden fazlaysa 12) yazar; Avansı 196 hesabına alır, bordroda net ücretten düşer, net yetmezse kalanı sonraki aya devreder; Çakışan izni ve kesinleşmiş aya düşen iznin silinmesini engeller
- **Kurallar:** En az bir yıl çalışana yıllık izin; 1-5 yıl 14, 5-15 yıl 20, 15 yıl ve üstü 26 gün; 18 yaş ve altı ile 50 yaş ve üstüne en az 20 gün; yer altında 4 gün fazla; İzne rastlayan hafta tatili, ulusal bayram ve genel tatil izinden sayılmaz; Yıllık izin ve mazeret izni ücretlidir, prim günü düşmez; Avans ücretin kendisidir; vergi ve SGK matrahını değiştirmez
- **Mevzuat:** 4857 m. 53, 4857 m. 32, 5510, MUHSGK
- **Nasıl çalışır:** src/bordro/izin.ts (izin kayıtları, yillikIzinHakki, ayinIzinleri → bordroOnizle), src/bordro/avans.ts (avansVer, bordroKaydet içinde avansMahsupPlani); süreler YILLIK_IZIN tablosunda.
- **Yeri:** Personel > İzin ve avans · Faz 5 · çalışıyor

#### Ek ve iptal SGK bildirimi

- **Amaç:** Kesinleşmiş bir ayda SGK'ya eksik ya da fazla bildirilen gün ve kazancı ek (E) veya iptal (I) bildirimle düzeltmek.
- **Kim kullanır:** işletme sahibi, mali müşavir
- **Ne için:** Sonradan ödenen primi ya da unutulan günü bildirmek; Fazla bildirilen günü iptal etmek; Belge türü ya da teşvik kanunu değişikliği
- **Otomasyon:** Asıl bildirimle doğru değerleri karşılaştırıp yalnız farkı ek ya da iptal satırı yapar; artış ve azalış karışıksa eskiyi tümden iptal edip yenisini ekler; Belge türü ya da kanun değişikliğinde tahakkuk nedeni D yazar; Beyannamenin son günü geçmediyse satırları düzeltme muhtasarına ekler (A), geçtiyse e-Bildirge yolunu ve B kodunu gösterir; Prim farkını tahmin eder, süre dışı ek bildirimde idari para cezasını ve peşin ödeme tutarını hesaplar
- **Kurallar:** Asıl bildirim silinmez, fark ek ya da iptal belgeyle bildirilir; Süre dışında verilen ek belgede sigortalı başına asgari ücretin sekizde biri ceza, işyeri başına iki asgari ücreti geçmez; 15 günde ödenirse dörtte üçü; Gecikme cezası ve zammını SGK tahakkuk ettirir
- **Mevzuat:** 5510 m. 102/1-m, 5510, MUHSGK
- **Nasıl çalışır:** src/bordro/aphbDuzeltme.ts sgkDuzeltmeHazirla; muhsgkHazirla sgkDuzeltme seçeneğiyle satırları düzeltme beyannamesine ekler; ceza oranları SGK_APHB_CEZA tablosunda.
- **Yeri:** Personel > SGK düzeltme · Faz 5 · çalışıyor

#### Kıdem ve ihbar tazminatı, fazla mesai

- **Amaç:** İşten ayrılan çalışanın kıdem ve ihbar tazminatını tavan, süre ve vergiyle doğru hesaplamak; fazla mesaiyi bordroya katmak.
- **Kim kullanır:** işletme sahibi, mali müşavir
- **Ne için:** Çıkışta ödenecek tazminatı görmek; Kıdem tazminatı karşılığını ayırmak; Fazla mesai ve bayram çalışmasını ödemek
- **Otomasyon:** Hizmet süresini yıl-ay-gün çıkarır; Çıkış nedenine göre kıdem ve ihbar hakkını belirler; Kıdem tavanını çıkış gününe göre uygular; İhbar süresini kıdeme göre seçer; Fazla mesaiyi %50 / %25 zamla hesaplar, 270 saat sınırında uyarır
- **Kurallar:** Kıdem için en az bir yıl; istifa ve haklı fesihte yok; Kıdemden yalnız damga vergisi kesilir; İhbardan gelir ve damga vergisi kesilir; Saat ücreti aylık brüt / 225
- **Mevzuat:** 1475 m. 14, 4857 m. 17, 4857 m. 41, GVK 25/7
- **Nasıl çalışır:** src/bordro/tazminat.ts; tablolar KIDEM_TAVANI, IHBAR_SURELERI, FAZLA_MESAI.
- **Yeri:** Personel > Çıkış ve tazminat · Faz 5 · çalışıyor

## Yasal yükümlülükler

Programın uymak zorunda olduğu kurallar. Rakamlar yürürlük tarihli kural tablolarında durur; hepsi ikincil kaynaktan, teyit bekliyor.

| Kural | Programda karşılığı | Hizmetler | Kural tablosu | Kaynak | Durum |
| --- | --- | --- | --- | --- | --- |
| Fatura, teslim veya hizmetten itibaren 7 gün içinde düzenlenir. Sayma yöntemi tartışmalı. | Satış faturasında teslim tarihi girilince süre kontrol edilir; 7 gün geçmişse fatura yine kesilir (satış kayıt dışı kalmasın) ama uyarı verilir. Planlı: irsaliyesi kesilip faturası kesilmemiş teslimler için 5. günde uyarı, düzenleme tarihi ile imza zamanı ayrı alan, dijital denetimde 7 gün kontrolü. | Satış faturası, Teklif, sipariş ve irsaliye, Dijital denetim, Süre ve mevzuat uyarıları | FATURA_SURESI | [alomaliye: 7 gün süresi karışıklığı](https://www.alomaliye.com/2026/01/08/vergi-usul-kanunu-kapsaminda-fatura-duzenlenmesinde-7-gun-suresi-karmasasi/amp/) | kodda (araştırma 3) |
| 2026 fatura düzenleme sınırı 12.000 TL. | Perakende fiş ile satışta sınır aşılınca fatura zorunluluğu uyarısı. | Satış faturası, Belge yükleme ve okuma | VUK_TUTARLARI | [PwC: Fatura düzenleme sınırı](https://www.pwc.com.tr/tr/hizmetlerimiz/vergi/vergi-portali/pratik-bilgiler/hadler-ve-tutarlar/fatura-duzenleme-siniri.html), [alomaliye: VUK Genel Tebliği 588](https://www.alomaliye.com/2025/12/31/vergi-usul-kanunu-genel-tebligi-sira-no-588-vuk-588/amp/) | kodda |
| Doğrudan gider yazılabilecek demirbaş sınırı 2026 için 12.000 TL. | Demirbaş alımında "gider mi, amortisman mı" önerisi; amortisman tablosu. | Demirbaş ve amortisman, Belge yükleme ve okuma, Alış ve gider faturası | VUK_TUTARLARI | [muhasebetr: 2026 had ve miktarlar](https://www.muhasebetr.com/appp/had-ve-miktarlar/) | kodda |
| Şüpheli alacak sınırı 2026 için 25.000 TL. | Geciken alacakta şüpheli alacak şartları oluşunca uyarı ve karşılık fişi önerisi. | Tahsilat takibi ve hatırlatma | VUK_TUTARLARI | [muhasebetr: 2026 had ve miktarlar](https://www.muhasebetr.com/appp/had-ve-miktarlar/) | kodda |
| Bilanço esası sınırları 2026: yıllık alış 2.500.000 TL veya satış 3.500.000 TL; hizmette iş hasılatı 1.200.000 TL; karma faaliyette iş hasılatının 5 katı + satış 2.500.000 TL. Sınır %20'den fazla ya da iki yıl üst üste aşılırsa ertesi yıl bilanço esasına geçilir; %20'den fazla ya da üç yıl üst üste altında kalınırsa işletme esasına dönüş hakkı doğar (VUK 179-180). | Firma kartındaki defter türü ve son yılların iş hacmi karşılaştırılır; %90'da "yaklaşıyor", tek yıl %20'ye kadar aşımda "gelecek yıl da aşılırsa geçiş", kural oluşunca "ertesi yıl geçiş gerekli", bilançoda "dönüş hakkı" uyarısı. Sınır tablosu olmayan yılda tahmin yürütülmez. | Firma ve şube bilgileri, e-Defter ve Defter Beyan Sistemi, İşletme defteri ve serbest meslek kazanç defteri | BILANCO_SINIRLARI | [muhasebetr: 2026 had ve miktarlar](https://www.muhasebetr.com/appp/had-ve-miktarlar/), [alomaliye: VUK Genel Tebliği Sıra No: 588 metni](https://www.alomaliye.com/2025/12/31/vergi-usul-kanunu-genel-tebligi-sira-no-588/), [PwC: Bilanço usulüne göre defter tutma hadleri (2025-2026)](https://www.pwc.com.tr/tr/hizmetlerimiz/vergi/vergi-portali/pratik-bilgiler/hadler-ve-tutarlar/bilanco-usulune-gore-defter-tutma-hadleri.html), [alomaliye (A. Kartal): VUK 177-180 işletme-bilanço ayrımı](https://www.alomaliye.com/2025/12/03/vuk-177-179-180-kapsaminda-isletme-bilanco-ayrimi-ve-2026-icin-tahmini-gecis-hadleri/) | kodda (araştırma 14) |
| Defter ve belgeler VUK ile 5 yıl, TTK ile 10 yıl, SGK kayıtları 10 yıl saklanır; amortismana tabi varlık belgesi itfadan sonra 5 yıl daha. | Kesin kayıt silinmez; 10 yıl saklama ve arşiv; süresi dolmadan silme engellenir. | Yevmiye defteri, Ters kayıtla düzeltme, Diğer belgeler arşivi, Güvenlik, yedek ve KVKK, Demirbaş ve amortisman | SAKLAMA_SURELERI | [TÜRMOB: Defter ve belge saklama süreleri](https://www.turmob.org.tr/BasinOdasi/BasinArsiv/Detay/9682a497-ca2e-487e-abb6-fe3440cdfa69/vuk-a-gore-defter-ve-belgelerin-saklanma-sureleri-ve-ozellikli-durumlar) | kodda |
| e-Fatura parasal sınırı 2026'da genel olarak kalktı; basit usul ve işletme esasında 3.000 TL'ye kadar kâğıt fatura 31.12.2026'ya kadar. 01.01.2027'den itibaren tutardan bağımsız e-belge bekleniyor. | Her fatura e-Fatura veya e-Arşiv olarak kesilir; kâğıt fatura modülü hiç yapılmaz. | Satış faturası, e-Fatura, e-Arşiv ve diğer e-belgeler | EBELGE_ESIKLERI | [Sovos: 2026 e-dönüşüm takvimi](https://sovos.com/tr/blog/kdv/sirketler-icin-2026-e-donusum-takvimi-ve-zorunluluklar/) | kodda (araştırma 4) |
| e-İrsaliye: bir yılın brüt satış hasılatı 10 milyon TL ve üstüyse izleyen yılın 1 Temmuz'undan zorunlu (2025 hasılatı için 01.07.2026); bazı sektörlerde hasılattan bağımsız (VUK GT 509 IV.3.5-6). | İrsaliye modülü baştan e-İrsaliye uyumlu. | Teklif, sipariş ve irsaliye, e-Fatura, e-Arşiv ve diğer e-belgeler | EBELGE_ESIKLERI | [Sovos: 2026 e-dönüşüm takvimi](https://sovos.com/tr/blog/kdv/sirketler-icin-2026-e-donusum-takvimi-ve-zorunluluklar/) | kodda |
| e-Faturada alıcı sicil ve faaliyet kodu kontrolü 01.04.2026'dan; NACE koduna göre KDV oranı kontrolü planlanıyor, istisna için 555 kodu. | Kontrol GİB'in 27.03.2026 duyurusuyla ikinci bir duyuruya kadar ertelendi; resmî NACE → oran tablosu yok. Kodda: firmanın ana ve ek faaliyet kodları, yürürlük ve eşleşmeleri NACE_KDV_KONTROLU tablosunda (eşleşme listesi boş, uydurma değer yok), satış faturasında oran uyuşmazsa kesmeden önce uyarı (engellemez), kalemde "oran kontrolü dışı" (555) işareti; iade, tevkifat ve %0 kalemler kontrol dışı. Bekleyen: 555 kodunun e-Fatura XML'indeki yeri (araştırma 30). Gerçek kişiye TCKN ve ad, şirkete yalnız VKN. | Satış faturası, Firma ve şube bilgileri, Dijital denetim | NACE_KDV_KONTROLU | [PwC 2026/08: NACE koduna uygun KDV oranı](https://www.pwc.com.tr/tr/hizmetlerimiz/vergi/dolayli-vergi/bultenler/e-donusum-bultenleri/2026/nace-koduna-uygun-kdv-oranlarina-iliskin-e-fatura-duzenlemeleri-hakkinda-duyuru-yayimlanmistir.html), [Narcon 2026/24: NACE KDV oran kontrolü ertelendi (GİB 27.03.2026)](https://narcon.com.tr/sirkuler/narcon-2026-24/) | kodda (araştırma 30) |
| UBL-TR 1.2.1 paketi 12.01.2026'da güncellendi (yatırım teşviki, vazgeçilen KDV alanı). | UBL-TR şeması ve kod listeleri dışarıdan güncellenebilir tablo; kodun içine gömülmez. Her belge GİB şemasıyla doğrulanır. | e-Fatura, e-Arşiv ve diğer e-belgeler, Satış faturası |  | [PwC 2026/03: UBL-TR 1.2.1 paketi](https://www.pwc.com.tr/tr/hizmetlerimiz/vergi/dolayli-vergi/bultenler/e-donusum-bultenleri/2026/ubl-tr-1-2-1-paketi-guncellenmistir.html), [GİB e-Belge portalı (UBL-TR paketi, kod listeleri, kılavuzlar)](https://ebelge.gib.gov.tr) | kodda |
| e-Defter beratı aylık veya geçici vergi dönemi bazında yüklenir (tercih hesap döneminin ilk ayında). Aylıkta ilgili ayı izleyen dördüncü ayın 10'u (gelir vergisi) ya da 14'ü (diğerleri); geçici vergi tercihinde dönem sonunu izleyen üçüncü ay; hesap dönemi son ayında yıllık beyan ayını izleyen ay. Büyük defter dosyası 2025'ten beri GİB'e yüklenmez. Süreler sirkülerle uzayabiliyor (VUK-198, 202). | Berat takvimi tablosu ve süre uzatma kaydı; süre yaklaşınca hatırlatma; berat sonrası dönem kilidi. | e-Defter ve Defter Beyan Sistemi, Vergi takvimi, Dönem kilidi, Süre ve mevzuat uyarıları |  | [alomaliye: e-Defter süre uzatması (VUK-198)](https://www.alomaliye.com/2026/05/11/e-defter-olusturma-imzalama-ve-berat-yukleme-sureleri-uzatildi/amp/), [alomaliye: Berat yükleme dönemi tercihi](https://www.alomaliye.com/2026/01/20/e-defter-ve-berat-dosyalarinin-aylik-veya-gecici-vergi-donemleri-bazinda-yuklenebilmesi/), [PwC 2025/28: e-Defter envanter kılavuzu](https://www.pwc.com.tr/tr/hizmetlerimiz/vergi/dolayli-vergi/bultenler/e-donusum-bultenleri/2025/e-defter-paketi-ve-e-defter-uygulamasi-envanter-defteri-kilavuzu-yayimlanmistir.html), [GİB e-Defter duyuruları (kebir yüklenmez 03.01.2025, yükleme tercihi 20.01.2026, envanter 2025-2026, VUK Sirküleri 198 ve 202)](https://www.edefter.gov.tr/duyurular.html), [alomaliye: e-Defter Genel Tebliği Sıra No: 5 (berat süreleri)](https://www.alomaliye.com/2024/11/08/elektronik-defter-genel-tebligi-sira-no-5/) | kodda (araştırma 9, 26) |
| e-Defter oluşturan mükellefler GİB'den uyumluluk onayı almış yazılım kullanmak zorundadır. Yazılım üreticisi dilekçe, taahhütname ve tanıtım raporuyla GİB'e başvurur, Uyumluluk Test Aracı'nda test planını (envanter defteri senaryoları dahil) tamamlar; her sürüm için test yenilenir. | Onay alınmadan e-Defter gönderimi kapalı (EDEFTER_UYUMLULUK); yerel saklama dizini VKN/HESAP DÖNEMİ/AY; envanter defteri içeriği üretilir. | e-Defter ve Defter Beyan Sistemi |  | [GİB e-Defter: Yazılım Uyumluluk Başvurusu](https://www.edefter.gov.tr/edefteryazilimuyumlulukbasvurusu.html), [PwC 2026: e-Defter Paketi ve Yazılım Uyumluluk Kılavuzu güncellendi](https://www.pwc.com.tr/tr/hizmetlerimiz/vergi/dolayli-vergi/bultenler/e-donusum-bultenleri/2026/e-defter-paketi-ve-e-defter-uygulamasi-yazilim-uyumluluk-kilavuzu-guncellenmistir-eenvanter-defterine-iliskin-duyuru-yayimlanmistir.html), [GİB e-Defter Paketi (xsd, schematron, örnek Y/K/E dosyaları; 06.05.2026)](https://www.edefter.gov.tr/dosyalar/paketler/e-Defter_Paketi.zip) | kodda (araştırma 29) |
| Kurumlar vergisi, indirim ve istisnalar düşülmeden önceki kurum kazancının %10'undan az olamaz (KVK 32/C). Yalnız sayılan istisna ve indirimler düşülür, geçmiş yıl zararı düşülmez; ilk üç hesap dönemi kapsam dışı; geçici vergi dönemlerinde de uygulanır. | Yıllık taslakta istisna kalemleri türüyle girilir; izinli olanlar asgari matrahtan düşülür, diğerleri ayrıca gösterilir; teşvik indirimi asgari vergiden düşülür. | Beyanname hazırlığı ve gönderimi | ASGARI_KURUMLAR_VERGISI | [GİB Yurt İçi Asgari Kurumlar Vergisi Rehberi (Nisan 2026, alomaliye kopyası)](https://www.alomaliye.com/wp-content/uploads/2026/04/yurtici-asgari-kurumlar-nisan-2026.pdf), [alomaliye (A. Çakmakcı): Asgari kurumlar vergisi uygulaması](https://www.alomaliye.com/2025/01/24/asgari-kurumlar-vergisi-uygulamasi-basliyor/) | kodda (araştırma 24) |
| 2026 Defter Beyan Sistemi'nde karşılama ekranı onaylanmadan kayıt atılamıyor; işletme ve bilanço geçişleri ayrı adımlar. | DBS kullanan esnaf için aktarım ve geçiş kontrol listesi. | e-Defter ve Defter Beyan Sistemi, Muhasebe programına aktarım |  | [alomaliye: 2026 DBS defter işlemleri](https://www.alomaliye.com/wp-content/uploads/2025/12/2026-defter-islemleri-dbs.pdf) | kodda |
| KDV kısmi tevkifat oranları (örn. temizlik 9/10, işgücü 9/10, yapım 4/10; 1.3.2021'den beri). | Kalemde iş türü seçilince oran tablodan gelir. Satışta 120 ve 391 tevkifat kadar azalır; alışta 191 tam KDV, tevkif edilen 360'a (2 No.lu KDV). KDV dahil tutar fatura sınırını aşmıyorsa tevkifat uygulanmaz. Tablo 2020 tarihli, teyit gerekli. | KDV tevkifatı, KDV hesabı ve listeleri, Dijital denetim | TEVKIFAT_ORANLARI | [Yöntem YMM: Kısmi tevkifat tablosu](https://www.yontemymm.com.tr/pratik-bilgiler/kdvde-kismi-tevkifat-tablosu) | kodda (araştırma 2) |
| KDV GUT değişiklikleri 2026'da iki kez (Seri 57 ve 58) geldi. | KDV kuralları yürürlük tarihli kural tablosunda tutulur; geçmiş dönem kaydı o tarihteki kuralla hesaplanır. | Yürürlük tarihli kural tabloları, KDV hesabı ve listeleri | KDV_ORANLARI | [alomaliye: KDV GUT Seri 57](https://www.alomaliye.com/2026/01/31/katma-deger-vergisi-genel-uygulama-tebligi-seri-no-57/amp/), [PwC 2026/13: KDV GUT değişikliği (Seri 58)](https://www.pwc.com.tr/tr/hizmetlerimiz/vergi/dolayli-vergi/bultenler/kdv-otv-bultenleri/2026/kdv-genel-uygulama-tebliginde-degisiklik1.html) | kodda (araştırma 1) |
| 2007/13033 sayılı BKK ekli I sayılı listedeki mal ve hizmetler %1, II sayılı listedekiler %10 KDV'ye tabidir; listede olmayanlar genel orandadır. | Stok kartı ve fatura satırında GTİP ya da ürün adıyla liste sırası bulunur, seçilen oran çelişirse uyarılır. | İndirimli KDV oranı rehberi, Satış faturası | KDV_LISTELERI | [alomaliye: Güncel KDV oranları (2007/13033 BKK birleştirilmiş metin)](https://www.alomaliye.com/2015/08/30/kdv-oranlari-guncel/) | kodda (araştırma 1) |
| Genel KDV oranları %1, %10, %20; geçerli oran dışında KDV uygulanamaz. | Fatura satırında geçerli olmayan oran reddedilir. | Satış faturası, Alış ve gider faturası, Belge yükleme ve okuma | KDV_ORANLARI | [Resmî Gazete](https://www.resmigazete.gov.tr) | kodda (araştırma 1) |
| Tekdüzen hesap planı ve muhasebe programı kurallarına uymamanın 2026 cezası 110.000 TL (VUK 353/6). | Planda olmayan hesaba kayıt reddedilir; hesap planı tebliğe uygun tutulur. | Tekdüzen hesap planı, Yevmiye defteri | CEZALAR | [muhasebetr: 2026 had ve miktarlar](https://www.muhasebetr.com/appp/had-ve-miktarlar/) | kodda (araştırma 5, 6) |
| Her işlem borç = alacak eşitliğiyle yevmiyeye kaydedilir; yevmiye sırası bozulamaz. | Borç ve alacak eşit değilse kayıt reddedilir; numara sıralı; zincirleme özet. | Yevmiye defteri, Denetim izi |  | [e-Defter portalı (XBRL GL şeması, berat ve envanter kılavuzu)](https://edefter.gov.tr) | kodda |
| Kesinleşmiş kayıt değiştirilmez; düzeltme iptal fişi ve yeni fişle yapılır. | Ters kayıt; gerekçe zorunlu; denetim izinde iki fiş de görünür. | Ters kayıtla düzeltme, Denetim izi |  | [e-Defter portalı (XBRL GL şeması, berat ve envanter kılavuzu)](https://edefter.gov.tr) | kodda |
| Beyanı verilmiş ve beratı alınmış döneme kayıt girilmez. | Dönem kilidi; açmak yalnız mali müşavir rolüyle ve gerekçeyle. | Dönem kilidi |  | [e-Defter portalı (XBRL GL şeması, berat ve envanter kılavuzu)](https://edefter.gov.tr) | kodda |
| Dövizli işlem TCMB kuruyla TL'ye çevrilir, dönem sonunda değerlenir. | Fiş satırında döviz birimi, döviz tutarı ve kur TL tutarıyla birlikte saklanır; TL tutarı döviz × kur ile tutmazsa fiş reddedilir; döviz hesabına dövizsiz hareket girmez. TCMB kuru internetten otomatik çekilir (işlem gününden önceki son bülten, varsayılan döviz alış), her bülten saklanır ve fişe bülten numarası yazılır; doğru kur henüz yayımlanmadıysa eski kura düşülmez. Dönem sonu değerleme fişi planlı. | Dövizli fatura, Virmanlar, Kasa, banka hesapları ve fiş serileri |  | [TCMB gösterge niteliğindeki kurlar (XML)](https://www.tcmb.gov.tr/kurlar/today.xml) | kodda (araştırma 15) |
| Faturada ve kayıtta karşı tarafın vergi kimlik numarası (VKN) ya da T.C. kimlik numarası doğru yazılır. | Firma ve cari kartında VKN ve TCKN kontrol hanesiyle denetlenir; şirket TCKN ile kaydedilemez; aynı vergi numarasıyla ikinci cari açılmaz. GİB sorgusuyla varlık kontrolü planlı. | Firma ve şube bilgileri, Cari hesaplar, Satış faturası |  | [GİB mevzuat sitesi (kanun, tebliğ, sirküler, özelge)](https://www.gib.gov.tr/mevzuat) | kodda |
| Sermaye şirketleri, kollektif ve komandit şirketler, kooperatifler, iktisadi kamu kuruluşları ve dernek/vakıf iktisadi işletmeleri iş hacminden bağımsız bilanço esasında defter tutar. | Firma kartında bu hukuki yapılar için işletme defteri seçilemez; serbest meslek kazanç defteri yalnız serbest meslekte, çiftçi işletme defteri yalnız tarımda seçilir; e-Defter yalnız bilanço esasında ve e-Fatura kullanıcısında. | Firma ve şube bilgileri, İşletme defteri ve serbest meslek kazanç defteri |  | [GİB mevzuat sitesi (kanun, tebliğ, sirküler, özelge)](https://www.gib.gov.tr/mevzuat) | kodda |
| Kasa hesabı alacak bakiyesi veremez: kasada olmayan para ödenemez. Eksi kasa, vergi incelemesinde kayıt dışı işlem şüphesi doğurur. | Kasadan çıkış, hareket gününde ya da sonraki herhangi bir günde kasayı (TL ya da döviz) eksiye düşürüyorsa reddedilir; geçmiş tarihli çıkış da kontrol edilir. | Kasa, banka hesapları ve fiş serileri |  | [Resmî Gazete](https://www.resmigazete.gov.tr) | kodda (araştırma 6) |
| Belgeler müteselsil sıra numarasıyla düzenlenir; numara atlamaz, tekrar etmez, geri gitmez. | Yevmiye numarası ve her kasa/banka hesabının yıllık tahsil ve tediye serileri veritabanı seviyesinde korunur; fiş yazılamazsa numara harcanmaz. Satış faturası GİB biçiminde (3 harf seri + yıl + 9 hane sıra) numaralanır; aynı serinin son faturasından önceki tarihe fatura kesilemez; iptal edilen numara yeniden kullanılmaz. | Kasa, banka hesapları ve fiş serileri, Yevmiye defteri, Satış faturası |  | [GİB mevzuat sitesi (kanun, tebliğ, sirküler, özelge)](https://www.gib.gov.tr/mevzuat) | kodda |
| KDV indirim hakkı, vergiyi doğuran olayın olduğu yılı izleyen takvim yılı sonuna kadar kullanılabilir. | Süresi geçmiş KDV'li alış faturası indirime alınarak kaydedilmez; nasıl kaydedileceğine mali müşavir karar verir. | Alış ve gider faturası, KDV hesabı ve listeleri | KDV_INDIRIM_SURESI | [GİB mevzuat sitesi (kanun, tebliğ, sirküler, özelge)](https://www.gib.gov.tr/mevzuat) | kodda |
| Aynı belge iki kez kayda alınamaz; çift gider ve çift KDV indirimi vergi ziyaı doğurur. | Alış faturası tedarikçinin vergi numarası ve fatura numarasıyla tekil; ikinci kayıt reddedilir. Kesinleşmiş fatura veritabanında değiştirilemez ve silinemez, iptal ters kayıtla. | Alış ve gider faturası, Satış faturası, Belge yükleme ve okuma |  | [GİB mevzuat sitesi (kanun, tebliğ, sirküler, özelge)](https://www.gib.gov.tr/mevzuat) | kodda |
| Yevmiye maddeleri hesap dönemi boyunca tarih sırasıyla, müteselsil numarayla kaydedilir; e-Defter'de entryNumberCounter yıl içinde boşluksuz artar. Yıl ortasında program değişse de numara kaldığı yerden sürer. | Madde numarası e-Defter ve dökümde tarih sırasıyla yeniden verilir (maddeNumaralari). Yıl ortası geçişte eski programın son madde numarası devir kaydı olarak tutulur ve Denk oradan sürer; aktarılan e-Defter dosyalarında boşluk ve tekrar aranır, aynı yılın sonraki beratlı ayından öncesine kayıt eklenmez (src/gecis/gecis.ts). | e-Defter ve Defter Beyan Sistemi, Başka programdan Denk'e geçiş |  | [e-Defter portalı (XBRL GL şeması, berat ve envanter kılavuzu)](https://edefter.gov.tr) | kodda |
| Defter ve belgeler saklama süresi boyunca (VUK 5 yıl, TTK 10 yıl) program değişse de okunabilir biçimde ibraz edilebilmelidir; elektronik kayıtlar incelemede istenen biçimde sunulur. | Tam dışa aktarım paketi: CSV, UBL-TR XML, XBRL GL yevmiye, imzalı e-Defter ve beratlar, kayıpsız döküm; her dosyanın SHA-256 özeti (src/gecis/disa.ts). Başka programdan gelen kayıtlar ve özgün fatura XML'leri Denk'te saklanır (src/gecis/gecis.ts). | Tam dışa aktarım (Denk'ten çıkış), Başka programdan Denk'e geçiş |  | [e-Defter portalı (XBRL GL şeması, berat ve envanter kılavuzu)](https://edefter.gov.tr), [GİB e-Belge portalı (UBL-TR paketi, kod listeleri, kılavuzlar)](https://ebelge.gib.gov.tr) | kodda |
| Müşteri TCKN, telefon, adres kişisel veridir; şifreli saklanır, aydınlatma metni ve VERBİS kaydı gerekir; yurt dışına aktarım şarta bağlıdır. | Kodda olan: kişisel veri envanteri (gerçek kişi cari, çalışan, asistan günlüğü; VERBİS ve aydınlatma metnine girdi), ilgili kişi başvurusu kaydı ve 30 gün süre uyarısı, çalışan ve cari silme talebinde yasal saklama süresi kontrolü ve süre dolunca anonimleştirme, veri ihlali kaydı ve Kurul'a 72 saat uyarısı, yapay zekâya giden veride maskeleme (src/guvenlik/kvkk.ts, guvenlik.ts). Veritabanı dosyası baştan sona şifreli (SQLCipher 4, AES-256; anahtar bilgisayarın güvenli kasasında, 24 karakterlik kurtarma anahtarı; yedekler de şifreli; src/guvenlik/anahtar.ts, veritabani.ts; kullanıcı kararı 2026-12-06). Bulut: sunucu Türkiye'de (Huawei Cloud Türkiye İstanbul, kullanıcı kararı 2026-12-07), veri bilgisayarda şifrelenip gönderilir, sunucu açamaz (src/bulut). Bekleyen: bulut veri işleyen sözleşmesi, aydınlatma metni ve yurt dışı aktarım sözleşmesi (avukat). | Güvenlik, yedek ve KVKK, Asistan, Cari hesaplar |  | [Kişisel Verileri Koruma Kurumu](https://www.kvkk.gov.tr) | planlı (araştırma 10) |
| e-Belge gönderimi GİB izinli özel entegratör üzerinden; entegratörde ISO 27001 ve TÜRKAK şartı aranır. | Kendimiz entegratör olmuyoruz; tek entegratör adaptörü. Kodda: her faturaya bir kez ETTN, göndermeden önce kilit (aynı anda ikinci gönderim yok), bağlantı kopunca belge belirsiz sayılır ve yeniden göndermeden önce entegratöre sorulur, geçici hatada 1, 5, 30, 120, 720 dakika aralıklarla otomatik deneme, kalıcı hatada bildirim (src/ebelge/entegrator.ts). Bekleyen: gerçek entegratör seçimi ve API bağlantısı (araştırma 7). | e-Fatura, e-Arşiv ve diğer e-belgeler, Bağlantılar ve uygulamalar |  | [Sovos: Özel entegratör nedir](https://sovos.com/tr/blog/kdv/ozel-entegrator-nedir/), [Müşavirler Kulübü: Özel entegrasyon kılavuzu ve ISO şartı](https://musavirlerkulubu.com.tr/makale/e-fatura-ozel-entegrasyon-kilavuzu-guncellendi-iso-belgesi-sarti-geldi) | planlı (araştırma 7) |
| Kira, serbest meslek ve benzeri ödemelerde vergi kesintisi yapılır ve muhtasarla beyan edilir. | Ödeme türüne göre stopaj oranı tablodan; muhtasar listesi. | Stopaj ve muhtasar listesi, Gider şablonları |  | [GİB mevzuat sitesi (kanun, tebliğ, sirküler, özelge)](https://www.gib.gov.tr/mevzuat) | kodda (araştırma 8) |
| Şartları oluştuğunda mali tablolar Yİ-ÜFE ile enflasyon düzeltmesine tabi tutulur. | Katsayılar referans veride; düzeltme fişi ayrı. | Enflasyon düzeltmesi |  | [TÜİK (Yİ-ÜFE endeksleri, NACE)](https://www.tuik.gov.tr) | kodda (araştırma 6) |
| Program, mali müşavirin hazırladığı örnek işlem setinden kuruşu kuruşuna geçmeden yayına çıkmaz; ilk yayından önce SMMM kapsamlı inceleme yapar. | Sınav düzeni kodda (src/dogrulama/ornekSet.ts, npm run ornek-set): mali müşavir ornek-set/ klasörüne işlemleri ve elle hesapladığı hesap bakiyeleri, KDV ve bordro sonuçlarını yazar; program bunları boş defterde uygular, tek kuruş farkı gösterir, her test çalışmasında tekrarlanır. Yayın şartı: en az bir mali müşavir onaylı set ve bütün setlerin geçmesi. Şu an yalnız bizim elle hesapladığımız set var, onaylı set bekleniyor. Her kuralın dogrulandi işareti ancak resmî metin ve SMMM onayıyla açılır. | Yürürlük tarihli kural tabloları |  | [Resmî Gazete](https://www.resmigazete.gov.tr), [GİB mevzuat sitesi (kanun, tebliğ, sirküler, özelge)](https://www.gib.gov.tr/mevzuat) | kodda |
| Belirli tutarı (2026: KDV dahil 30.000 TL) aşan tahsilat ve ödemeler banka, ödeme kuruluşu ya da PTT ile yapılır; kira her tutarda. Aykırılıkta tutarın %10'u, sınıfa göre asgari tutardan az olmayan özel usulsüzlük cezası; ödeyen 5 iş günü içinde bildirirse ceza kesilmez. | Kasa fişleri gün, kişi ve yöne göre toplanır; sınır aşılırsa kritik bildirim, tahmini ceza ve bildirim son günü; faturada nakit ödeme seçilince uyarı; dijital denetimde liste. | Nakit sınırı bekçisi (30.000 TL), Dijital denetim | TEVSIK_ZORUNLULUGU | [GİB mevzuat sitesi (kanun, tebliğ, sirküler, özelge)](https://www.gib.gov.tr/mevzuat), [Resmî Gazete](https://www.resmigazete.gov.tr) | kodda |
| En az bir yıl çalışan işçiye yıllık ücretli izin verilir: 1-5 yıl 14, 5-15 yıl 20, 15 yıl ve üstü 26 gün; 18 yaş ve altı ile 50 yaş ve üstüne en az 20 gün. İzne rastlayan hafta tatili ve resmî tatiller izinden sayılmaz; kullanılmayan izin ayrılışta ücret olarak ödenir. | Personel için hizmet yılı başına hak, kullanılan (iş günüyle) ve kalan izin hesaplanır; haktan fazla izinde uyarı; ücretsiz izin ve rapor bordroda eksik gün olur. | İzin ve avans takibi, Bordro | YILLIK_IZIN | [Mevzuat Bilgi Sistemi (kanunların güncel metni)](https://www.mevzuat.gov.tr) | kodda |
| Bildirilen prim günü ya da kazanç sonradan değişirse ek veya iptal aylık prim ve hizmet belgesi verilir; süresi dışında verilen ek belgede sigortalı başına asgari ücretin sekizde biri (işyeri başına en çok iki asgari ücret) idari para cezası uygulanır. | sgkDuzeltmeHazirla fark satırlarını (E/I), tahakkuk nedenini (A, B, D), kanalı (düzeltme muhtasarı ya da e-Bildirge), prim farkını ve tahmini cezayı çıkarır. | Ek ve iptal SGK bildirimi, Bordro | SGK_APHB_CEZA | [Mevzuat Bilgi Sistemi (kanunların güncel metni)](https://www.mevzuat.gov.tr) | kodda |
| İşe giriş bildirgesi işe başlamadan en geç bir gün önce (inşaat, tarım, balıkçılıkta aynı gün), işten ayrılış 10 gün içinde verilir; geç işe girişte bir asgari ücret idari para cezası. | Personel kaydında son gün hesaplanır, 3 gün kala ve geçince bildirim, bordro önizlemede eksik bildirge uyarısı, geç verilende tahmini ceza. | SGK işe giriş ve çıkış bekçisi, Bordro | SGK_BILDIRIM | [Mevzuat Bilgi Sistemi (kanunların güncel metni)](https://www.mevzuat.gov.tr) | kodda |
| e-Tebligat kutuya düştüğü günü izleyen 5. günün sonunda tebliğ sayılır. Vergi/ceza ihbarnamesinde dava, uzlaşma ve VUK 376 indirim başvurusu 30 gün; ödeme emrinde 15 gün; SGK idari para cezasında itiraz ve indirimli ödeme 15 gün. | Kaydedilen her tebligat için tebliğ günü ve son günler çıkarılır (tatilde izleyen iş günü), bildirim kutusuna 7 gün kala uyarı, 2 gün kala kritik. | Tebligat ve itiraz süresi takvimi, Süre ve mevzuat uyarıları | TEBLIGAT_SURELERI | [GİB mevzuat sitesi (kanun, tebliğ, sirküler, özelge)](https://www.gib.gov.tr/mevzuat) | kodda |
| Faturaya 8 gün içinde itiraz edilmezse içeriği kabul edilmiş sayılır; ticari e-Faturada red yanıtı da 8 gün içinde verilir. | Gelen fatura denetlenir; sorun varsa son gün bildirilir, ticari faturada red yanıtı, temel faturada itiraz yazısı taslağı. Yanıtlanmış fatura ikinci kez yanıtlanamaz. | Gelen faturada 8 gün itiraz bekçisi, e-Fatura, e-Arşiv ve diğer e-belgeler | TICARI_FATURA_YANIT | [GİB e-Belge portalı (UBL-TR paketi, kod listeleri, kılavuzlar)](https://ebelge.gib.gov.tr) | kodda |
| Para ve vergi cezaları, gecikme zammı ve faizleri kurum kazancından indirilemez (kanunen kabul edilmeyen gider). | Gider ve ödeme kaydında açıklamadan tanınan kalemler 689'a yazılır, geçici ve yıllık beyanda matraha eklenir; yıl sonu dökümü. | Kanunen kabul edilmeyen giderleri otomatik ayırma, Alış ve gider faturası, Beyanname hazırlığı ve gönderimi | KKEG_KALEMLERI | [Mevzuat Bilgi Sistemi (kanunların güncel metni)](https://www.mevzuat.gov.tr) | kodda |
| En az bir yıl çalışan işçinin sözleşmesi kıdeme hak kazandıran bir nedenle sona erince her tam yıl için 30 günlük giydirilmiş ücret ödenir; tavan çıkış günündeki genelgeyle belirlenir. Yalnız damga vergisi kesilir. | Çıkış nedeni ve süreden hak belirlenir, tavan KIDEM_TAVANI tablosundan, kıst süre ay ve gün oranıyla; deftere 770/372 / 335, 360. | Kıdem ve ihbar tazminatı, fazla mesai | KIDEM_TAVANI | [Mevzuat Bilgi Sistemi (kanunların güncel metni)](https://www.mevzuat.gov.tr) | kodda |
| Belirsiz süreli sözleşmeyi bildirim süresi vermeden fesheden taraf 2, 4, 6 ya da 8 haftalık ücret tutarında ihbar tazminatı öder. | Hizmet süresine göre hafta seçilir; gelir vergisi kümülatif matrahla, damga vergisi kesilir. | Kıdem ve ihbar tazminatı, fazla mesai | IHBAR_SURELERI | [Mevzuat Bilgi Sistemi (kanunların güncel metni)](https://www.mevzuat.gov.tr) | kodda |
| Fazla çalışma %50, fazla sürelerle çalışma %25 zamlı ödenir; yılda 270 saati geçemez; işçinin yazılı onayı gerekir. | Bordroda saat girilince ek ödeme hesaplanır, 270 saati aşınca ve onay için uyarı verilir. | Kıdem ve ihbar tazminatı, fazla mesai, Bordro | FAZLA_MESAI | [Mevzuat Bilgi Sistemi (kanunların güncel metni)](https://www.mevzuat.gov.tr) | kodda |
| Senet reeskontu iç iskontoyla TCMB reeskont faiziyle yapılır; alacak senetlerini reeskont eden borç senetlerini de reeskont etmek zorundadır. | Reeskont alacak ve borç senetlerine birlikte uygulanır; ertesi gün ters kayıtla açılır. | Dönem sonu değerleme ve tahakkuklar |  | [Mevzuat Bilgi Sistemi (kanunların güncel metni)](https://www.mevzuat.gov.tr) | kodda |
| Yıllık kârın %5'i sermayenin %20'sine kadar 1. tertip; ortaklara sermayenin %5'ini aşan dağıtımın %10'u 2. tertip yasal yedek olarak ayrılır. | Kâr dağıtımında yedekler hesaplanıp 540'a yazılır; kâr yetmezse dağıtım yazılmaz. | Kâr dağıtımı ve yasal yedek |  | [Mevzuat Bilgi Sistemi (kanunların güncel metni)](https://www.mevzuat.gov.tr) | kodda |
| Gelir tablosu hesapları dönem sonunda 690 üzerinden kapatılır, net sonuç 590/591'e aktarılır; bilanço hesapları kapanış fişiyle kapatılıp yeni yıl açılış fişiyle açılır. | Yıl sonu kapanışı adım adım fiş yazar, açılış e-Defter'in ilk maddesi olur. | Yıl sonu kapanış ve yeni yıl açılışı |  | [Mevzuat Bilgi Sistemi (kanunların güncel metni)](https://www.mevzuat.gov.tr) | kodda |
| Ortaklara faizsiz ya da emsalin altında faizle borç verilmesi örtülü kazanç dağıtımı sayılabilir; dönem sonunda faiz hesaplanıp fatura edilir. | 131 hesabının günlük bakiyesinden adat ve faiz çıkarılır, faiz faturası kesilir; çeyrek sonunda bakiye varsa hatırlatma, dijital denetimde uyarı. | Ortak borcu adat faizi, Dijital denetim |  | [Mevzuat Bilgi Sistemi (kanunların güncel metni)](https://www.mevzuat.gov.tr) | kodda |
| Dövizli işlemde tahsilat ya da ödemede doğan kur farkı KDV matrahına girer; lehine fark doğan taraf, asıl işlemin oranıyla fatura düzenler. | Tahsilat/ödeme kaydında dövizli faturası olan cariye hatırlatma, farkın oranlara bölünmesi, 646 hesabına kur farkı faturası. | Kur farkı faturası, Dövizli fatura |  | [GİB mevzuat sitesi (kanun, tebliğ, sirküler, özelge)](https://www.gib.gov.tr/mevzuat) | kodda |
| Brüt satış hasılatı eşiği (2025 ve sonrası 3 milyon TL, internetten satışta 500 bin TL) aşılırsa izleyen yılın 1 Temmuz'unda e-Fatura, ertesi yıl başında e-Defter zorunlu; e-Fatura kullanıcısına e-Arşiv düzenlenemez. | Brüt satış izlenir, %90'da uyarı, aşınca geçiş tarihleri; e-Arşiv göndermeden hemen önce alıcı GİB listesinde sorgulanır. | e-Belge türü son kontrolü ve e-Fatura eşiği, e-Fatura, e-Arşiv ve diğer e-belgeler | EBELGE_ESIKLERI | [GİB e-Belge portalı (UBL-TR paketi, kod listeleri, kılavuzlar)](https://ebelge.gib.gov.tr) | kodda |
| Kısmi tevkifat ve ihracattan doğan, indirimle giderilemeyen KDV iade edilir; tutar devreden KDV'yi, ihracatta istisna bedeli × genel oranı aşamaz; talep iade hakkının doğduğu yılı izleyen 2. yılın sonuna kadar yapılır. | Dönem için tevkifat ve ihracat bedeli toplanır, sınırlar uygulanır, talep tutarı ve son günü gösterilir; indirilecek KDV ve satış faturaları listeleri CSV hazırlanır. | KDV iade hazırlığı, KDV hesabı ve listeleri | KDV_IADE | [GİB mevzuat sitesi (kanun, tebliğ, sirküler, özelge)](https://www.gib.gov.tr/mevzuat) | kodda |

## Referans veriler

| Veri | İçerik | Resmî kaynak | Güncelleme | Durum |
| --- | --- | --- | --- | --- |
| Tekdüzen Hesap Planı | 100 Kasa'dan 900'lere ana ve alt hesaplar, işleyiş kuralları | Muhasebe Sistemi Uygulama Genel Tebliği (MSUGT) | Nadiren | kısmi tablo var |
| KDV oranları ve istisnalar | %1, %10, %20 oranları, mal ve hizmet listeleri, istisna kodları | KDV Kanunu, Cumhurbaşkanı kararları, KDV GUT | Yılda birkaç kez | kısmi tablo var |
| Tevkifat tablosu | Kod, iş türü, oran (2/10 ... 9/10), belirlenmiş alıcılar | KDV GUT I/C-2.1.3 | Yılda birkaç kez | kısmi tablo var |
| Stopaj oranları | Kira, serbest meslek, hakediş vb. | GVK 94, KVK 15 ve kararlar | Yıllık | yüklenmedi |
| Had ve tutarlar | Fatura sınırı, demirbaş sınırı, bilanço sınırları, cezalar | VUK genel tebliği (2026 için Sıra 588) | Yıllık, ocak | kısmi tablo var |
| UBL-TR paketi ve kod listeleri | XML şeması, fatura tipleri, senaryolar, istisna ve işlem kodları (555 dahil) | ebelge.gib.gov.tr | Yılda birkaç kez | yüklenmedi |
| e-Defter paketi | XBRL GL şeması, berat kılavuzu, envanter kılavuzu | edefter.gov.tr | Yıllık | yüklenmedi |
| Vergi takvimi | KDV, muhtasar ve prim hizmet, geçici vergi, berat yükleme tarihleri ve uzatmalar | GİB duyuruları ve sirkülerler | Aylık kontrol | yüklenmedi |
| Döviz kurları | TCMB günlük alış, satış, efektif | TCMB XML servisi | Günlük, hafta içi 15:30 (src/kur/tcmb.ts canlı çeker ve saklar) | kısmi tablo var |
| Vergi daireleri, il/ilçe, ülke kodları | Kod listeleri | GİB | Nadiren | yüklenmedi |
| NACE faaliyet kodları | KDV oranı kontrolü için | GİB / TÜİK | Nadiren | yüklenmedi |
| e-Fatura mükellef listesi | Alıcı e-Fatura mükellefi mi (e-Fatura mı e-Arşiv mi) | Entegratör üzerinden GİB sorgusu | Anlık | yüklenmedi |
| Enflasyon düzeltmesi katsayıları | Yİ-ÜFE endeksleri | TÜİK, VUK mükerrer 298 | Aylık | yüklenmedi |
| Asgari ücret, SGK tavan ve taban | Bordro yapılırsa | ÇSGB, SGK | Yılda 1-2 kez | yüklenmedi |
| Saklama süreleri | VUK 5 yıl, TTK ve SGK 10 yıl, amortisman sonrası 5 yıl | VUK 253, TTK 82, 5510 | Nadiren | kısmi tablo var |

## Araştırma kuyruğu

1. KDV oranları (%1, %10, %20) ve mal/hizmet listelerini Resmî Gazete'deki güncel karar metninden indirmek. 2026-12-10: oranlar CBK 7346 (RG 07.07.2023) metniyle karşılaştırıldı ve tuttu; mal/hizmet listeleri (2007/13033 BKK ekleri) açık. 7346 sonrası tek değişiklik CBK 9126 (RG 14.11.2024): özel tıbbi amaçlı gıdaların oranı (liste düzeyi; genel oranlar değişmedi). Kararların hepsi Mevzuat Bilgi Sistemi'nde yalnız PDF. 2026-12-14: I ve II sayılı listeler 5359 s. CBK işlenmiş birleştirilmiş metinden KDV_LISTELERI tablosuna işlendi; kalan: CBK 9126 ve sonraki liste değişikliklerinin metni (devam)
2. Güncel KDV tevkifat tablosu: elimizdeki 2020 tarihli, KDV GUT'un güncel metniyle karşılaştırmak. 2026-12-10: hizmetler (I/C-2.1.3.2, 15 tür) mevzuat.gov.tr birleştirilmiş GUT metniyle tabloya işlendi; kalan teslimler (I/C-2.1.3.3) ve yeni türlerin GİB e-Fatura tevkifat kodları (kod listesi) (devam)
3. Fatura iptal ve itiraz kuralları (e-Fatura, e-Arşiv), e-Arşiv raporlama süreleri, 7 gün sayma yöntemi için GİB görüşü (açık)
4. 01.01.2027 e-belge zorunluluğunun kesin metni ve 2027 e-Defter kapsamı. 2026-12-10: VUK GT 573 ve 589 metni okundu (basit usul ve işletme esasında 3 Bin TL sınırı 31.12.2026'ya kadar, 1.1.2027'den tutarsız e-Arşiv); VUK GT 598 (RG 24.11.2026) 1.1.2027'den e-Arşiv'e dahil olmayanlara GMÖ, taksi mali cihaz ve YN ÖKC üzerinden e-Arşiv yolu açıyor, ÖKC fatura bilgi fişini kaldırıyor. 2027 e-Defter kapsamı açık (devam)
5. VUK 353 ceza basamaklarının doğru eşleşmesi ve 110.000 TL'lik maddenin 352 mi 353 mü olduğu. 2026-12-10: VUK GT 588 eki listeden (RG 31.12.2025) okundu: 110.000 TL VUK 353 bent 6; 352 ve 353 basamakları tabloda (kapandi)
6. Tekdüzen Hesap Planı ve MSUGT tam metni; enflasyon düzeltmesi (VUK mük. 298) 2026 uygulaması. 2026-12-10: MSUGT Sıra No 1 hesap planı Resmî Gazete 26.12.1992/21447 mükerrer arşivinden okundu, plan 258 ana hesaba tamamlandı ve kod kod karşılaştırıldı (test/veri/resmi). Düzeltme: 336 ana metinde boş, diğer çeşitli borçlar 339. Sıra No 12 (RG 5.5.2004) eklemeleri (178, 358, 502, 503, 648, 658, 697, 698) metinle tuttu. Açık: 170, 190, 195, 646, 656 hesaplarını ekleyen 1993-2003 değişiklik tebliğlerinin metni; uzun vadeli diğer alacaklar 1992 metninde 230-232 (yaygın planlarda 231-233) farkı (devam)
7. Özel entegratör seçimi: API'si açık, yazılım firması işbirliği yapan 3 entegratörün fiyat ve teknik kılavuzu. 2026-12-06: 7 entegratör karşılaştırıldı, Nilvera + NES seçildi ve bağlayıcıları yazıldı. 2026-12-09: NES gerçek test ortamında uçtan uca sınandı (sorgu, e-Fatura, e-Arşiv, durum, gelen, kabul). NES ortaklığı vergi levhası istiyor (şirket yok); Nilvera ortaklık formu bekliyor; fiyat paylaşılmadı (devam)
8. Stopaj oranları ve muhtasar ve prim hizmet beyannamesine aktarılacak alanlar. 2026-12-10: CBK 9286 (RG 22.12.2024) kâr payı stopajını %10'dan %15'e çıkardı, tabloya eklendi (ikincil kaynak); 2009/14592 ana metni hâlâ okunmadı (devam)
9. e-Defter XBRL GL teknik kılavuzu ve berat akışı. 2026-12-09: GİB e-Defter Paketi okundu; yevmiye, kebir, envanter belgeleri resmî örnek ve schematron kurallarına göre üretiliyor; berat dosyaları açık (devam)
10. KVKK: muhasebe verisinin yurt dışı yapay zekâ servisine gönderilmesi şartları (açık rıza, maskeleme, yurt dışı aktarım) (açık)
11. Zirve, Mikro ve ETA'nın demo sürümlerini açıp menü ağacını çıkarmak (açık)
12. Mali müşavir programlarının (Luca, Zirve, Logo) içe aktarma formatları (açık)
13. Bordro kapsamda mı: SGK, asgari ücret, AGİ istisnası (açık)
14. VUK 177 ve 178-179: 2026 hizmet (gayrisafi iş hasılatı) sınırı, karma faaliyet hesabı, sınıf değiştirme şartları (kaç yıl üst üste sınırın altında/üstünde) ve çiftçi işletme defteri sınırları; GT 588 metninden. 2026-12-09: 2025 ve 2026 sınırları (GT 577, 588), karma sınırı ve 179-180 sınıf değiştirme kodlandı; çiftçi sınırları ve kanun metni açık (devam)
15. Dövizli işlemde hangi günün ve hangi TCMB kurunun (döviz alış / satış) kullanılacağı: fatura, tahsilat-ödeme ve dönem sonu değerleme için ayrı ayrı (VUK 280, KDVK 24 ve GİB e-Fatura kılavuzu) (açık)
16. VUK 274 stok maliyet yöntemleri (ağırlıklı ortalama, FIFO), yöntem seçimi ve değiştirme şartı; aralıklı ve sürekli envanterin hangi işletmede kullanılacağı (açık)
17. Tevkifat kodları (601-627 vb.) ve KDV istisna kodları (301, 350, 351...) listesini GİB e-Fatura kod listesinden indirmek; 0 KDV'li alışta 350 kodunun doğruluğu (açık)
18. DBS (Defter Beyan Sistemi) toplu yükleme dosya biçimi ve işletme hesabı özeti alanları (açık)
19. Ba-Bs: e-Fatura ve e-Arşiv belgelerinin 2026'da bildirime dahil olup olmadığı ve sınırın KDV hariç mi olduğu. 2026-12-10: VUK GT 565 (RG 25.09.2024/32673) okundu: Ba-Bs Eylül 2024 ve sonraki dönemler için kaldırıldı; program bu dönemler için liste üretmiyor (kapandi)
20. Gecikme zammı aylık oranı (Cumhurbaşkanı kararı) ve gecikme faizi ile farkı; güncel oranı Resmî Gazete'den. 2026-12-10: dört karar (7782, 8484, 10556, 12028) Resmî Gazete'den okundu, tarih ve oranlar tuttu; gecikme faizi farkı SMMM sorusunda (kapandi)
21. 2026 ve 2027 resmî tatil ve dini bayram günleri (arife yarım günü vergi süresini etkiler mi); Diyanet ve 2429 sayılı Kanun. 2026-12-10: 2429 s.K. güncel metni okundu, sabit tatiller tuttu; arife 13.00'ten tatil. 2026 dini bayramları Diyanet dini günler listesiyle tuttu; Diyanet 2027 listesini henüz yayımlamadı (2027 ikincil kaynaktan, yayımlanınca karşılaştırılacak); arife yarım gününün VUK 18 süresine etkisi açık (devam)
22. Serbest meslek kazancında giderlerin ödeme esası (GVK 68) ve işletme defterinde tahakkuk/tahsil ayrımı (açık)
23. Binek otomobil amortismanında kıst amortisman ve sınırın ÖTV-KDV dahil/haric seçimi; finansman gider kısıtlaması oranı (%10) güncelliği. 2026-12-10: 2026 binek oto tutarları GVK GT 332 metniyle tuttu; kıst amortisman ve %10 oranı açık (devam)
24. Asgari kurumlar vergisi (KVK 32/C): matraha eklenecek ve düşülebilecek kalemler, istisnalar. 2026-12-09: GİB Yurt İçi Asgari KV Rehberi (Nisan 2026) ile kodlandı; SMMM son incelemesinde (kapandi)
25. Nakit yemek bedeli istisnasının SGK tarafı, bordroda SGK teşvikleri (5510 dışı) ve eksik gün kodları (açık)
26. e-Defter berat süreleri: kurumlar için geçici vergi dönemli yükleme seçeneği ve Aralık beratı istisnası; e-Defter paket şeması (XBRL GL) doğrulayıcısı. 2026-12-09: berat süreleri Tebliğ 5 kuralıyla kodlandı; berat yapısı ve imza GİB paketine göre kodlandı (YB/KB/EB, vergi detayı, XAdES); GİB Uyumluluk Test Aracı ile tam şema denetimi açık (devam)
27. Enflasyon düzeltmesinde 7571 ertelemesinin geçici vergi dönemlerini de kapsadığı ve uzatma yetkisi; düzeltmeye tabi kalem listesi (VUK GT 555) (açık)
28. Stokta irsaliyeli satışta stok çıkışının irsaliye tarihinde mi fatura tarihinde mi yapılacağı (envanter ve maliyet etkisi). 2026-12-09: iki yöntem de kodda, varsayılan fatura günü; karar SMMM son incelemesinde (devam)
29. e-Defter hazırlayan yazılımlar için GİB uyumluluk/onay şartı var mı; varsa başvuru ve test adımları (e-Defter Uygulama Kılavuzu). 2026-12-09: EVET, zorunlu (edefter.gov.tr Yazılım Uyumluluk Başvurusu sayfası); başvuru kullanıcı sorularında (kapandi)
30. NACE KDV kontrolü: GİB ertelemesinin (27.03.2026) son durumu, resmî NACE → oran eşleşmesi yayımlanacak mı, 555 kodunun UBL-TR içindeki yeri (Kod Listeleri Kılavuzu) ve kontrolün red mi uyarı mı olacağı (açık)

## Rakiplerin yaptıklarının karşılığı

Mihsap'ın Tüm Özellikler sayfasındaki 73 maddesi, sitenin diğer sayfalarından (fiyat tablosu, ana sayfa, entegrasyonlar, DBS, API, SSS) 104 madde ile Logo GO 3, Paraşüt, Luca, Logo İşbaşı ve Evobulut'un 41 çekirdek özelliğinin her biri bizde en az bir hizmete bağlı.

| Rakip | Özellik | Bizdeki hizmet |
| --- | --- | --- |
| Mihsap | Fiş, fatura ve Z raporu işleme | Belge yükleme ve okuma, Onay bekleyen belgeler |
| Mihsap | Dekont ve e-belge tanıma | Belge yükleme ve okuma |
| Mihsap | Çoklu format (PDF, JPG, XML, HTML, Excel ekstre) | Belge yükleme ve okuma |
| Mihsap | Otomatik evrak tasnifi | Belge yükleme ve okuma |
| Mihsap | Envantere uygun e-Fatura (satırları stoğa işleme) | Stok takibi, e-Fatura, e-Arşiv ve diğer e-belgeler |
| Mihsap | Toplu fatura onaylama (bizde fişler dahil) | Onay bekleyen belgeler |
| Mihsap | AI ile diğer belgeleri yorumlama | Diğer belgeler arşivi |
| Mihsap | Kullandıkça öğrenen işleme | Onay bekleyen belgeler |
| Mihsap | QR kodla telefondan belge yükleme | Belge gönderme kanalları |
| Mihsap | Özel e-posta adresiyle belge alma | Belge gönderme kanalları |
| Mihsap | Fatura detaylarını düzenleme | Satış faturası, Alış ve gider faturası |
| Mihsap | Döviz ve TCMB kuru | Dövizli fatura, Virmanlar |
| Mihsap | KDV ve akaryakıt gider ayrımı | Gider şablonları |
| Mihsap | Fatura şablonları | Gider şablonları |
| Mihsap | Mükerrer ve hatalı belge kontrolü | Onay bekleyen belgeler, Dijital denetim |
| Mihsap | Onayı geri alma ve geri dönüşüm kutusu | Çöp kutusu, Ters kayıtla düzeltme |
| Mihsap | Diğer belgeleri yönetme | Diğer belgeler arşivi |
| Mihsap | OCR ve yükleme durumu takibi | Belge işlem durumu |
| Mihsap | Ekstreyi okuyup muhasebeleştirme | Banka hareketleri ve eşleştirme |
| Mihsap | Banka virman ajanı | Virmanlar |
| Mihsap | AI onay: limitli otomatik onay, anomali kontrolü | Yapay zekâ onay ayarları |
| Mihsap | Virman eşleştirme ve döviz kontrolü | Virmanlar |
| Mihsap | Banka komisyonlarını ayırma | Banka hareketleri ve eşleştirme |
| Mihsap | Banka açıklamasına göre hesap eşleştirme kuralları | Banka eşleştirme kuralları |
| Mihsap | Toplu banka muhasebeleştirme | Banka hareketleri ve eşleştirme |
| Mihsap | Banka evrak numarası yönetimi | Kasa, banka hesapları ve fiş serileri |
| Mihsap | Akıllı müşavir asistanı | Asistan |
| Mihsap | AI analizleri ve raporlar | Asistan, Gelir-gider ve nakit akış |
| Mihsap | Mükellef bazlı ve toplu raporlama | Müşavir paneli ve mükellefler |
| Mihsap | İşletme için veriyle sohbet | Asistan |
| Mihsap | Anlık finansal görünüm | Gelir-gider ve nakit akış |
| Mihsap | AI ürün desteği | Asistan |
| Mihsap | MCP bağlantısı | Kendi yapay zekâ uygulamanızla bağlantı (MCP) |
| Mihsap | Mükellef bazlı AI onay ayarları | Yapay zekâ onay ayarları |
| Mihsap | AI fatura onay raporu | Yapay zekâ onay ayarları, Denetim izi |
| Mihsap | Dönem kontrol raporu | Dönem kilidi, Müşavir paneli ve mükellefler |
| Mihsap | Dijital denetim (sıra no, alış-satış, KDV, tevkifat) | Dijital denetim |
| Mihsap | KDV indirim listesi, tevkifatlı satış listesi | KDV hesabı ve listeleri |
| Mihsap | Belge ve banka istatistik paneli | Belge işlem durumu, Müşavir paneli ve mükellefler |
| Mihsap | Tüm muhasebe programlarıyla entegre | Muhasebe programına aktarım |
| Mihsap | Paket programlara otomatik aktarım | Muhasebe programına aktarım |
| Mihsap | GİB e-Arşiv / satış entegrasyonu | e-Fatura, e-Arşiv ve diğer e-belgeler |
| Mihsap | e-Fatura / e-Arşiv entegrasyonu | e-Fatura, e-Arşiv ve diğer e-belgeler |
| Mihsap | Defter Beyan Sistemi entegrasyonu | e-Defter ve Defter Beyan Sistemi, Muhasebe programına aktarım |
| Mihsap | Geliştiriciler için API | Bağlantılar ve uygulamalar |
| Mihsap | Birden fazla entegratörden fatura çekme | e-Fatura, e-Arşiv ve diğer e-belgeler |
| Mihsap | Gece otomatik fatura çekimi | e-Fatura, e-Arşiv ve diğer e-belgeler, Belge gönderme kanalları |
| Mihsap | DBS mükellef ve kayıt türü senkronizasyonu | Muhasebe programına aktarım |
| Mihsap | Excel içe ve dışa aktarım | Excel içe ve dışa aktarım |
| Mihsap | Tek fiş ve yeniden aktarım | Muhasebe programına aktarım |
| Mihsap | Hesap planı çakışma kontrolü | Muhasebe programına aktarım, Tekdüzen hesap planı |
| Mihsap | Sınırsız mükellef | Müşavir paneli ve mükellefler |
| Mihsap | Sınırsız kullanıcı | Kullanıcılar ve roller |
| Mihsap | Mükellefe özel mobil ve web uygulama | Web ve mobil uygulama |
| Mihsap | Mükellef bildirimleri | Bildirimler, Mali Müşavirim |
| Mihsap | Mobil, tablet ve masaüstü erişimi | Web ve mobil uygulama |
| Mihsap | Dijital evrak arşivi (10 yıl) | Diğer belgeler arşivi, Güvenlik, yedek ve KVKK |
| Mihsap | Toplu mükellef ekleme ve senkronizasyon | Müşavir paneli ve mükellefler |
| Mihsap | Mükellefe özel varsayılan hesap ve stok tanımları | Tekdüzen hesap planı, Stok takibi |
| Mihsap | Şube yönetimi | Firma ve şube bilgileri, Müşavir paneli ve mükellefler |
| Mihsap | Çalışan yetkileri | Kullanıcılar ve roller, Müşavir paneli ve mükellefler |
| Mihsap | Firma bilgileri ve TÜRMOB KPS | Firma ve şube bilgileri, Müşavir paneli ve mükellefler |
| Mihsap | İşlem bildirimleri | Bildirimler |
| Mihsap | Hesap ve plan bilgileri | Abonelik ve kontör |
| Mihsap | Aktarımda ve depolamada şifreleme | Güvenlik, yedek ve KVKK |
| Mihsap | Rol bazlı yetkilendirme | Kullanıcılar ve roller |
| Mihsap | Denetim kayıtları | Denetim izi |
| Mihsap | KVKK ve GDPR uyumu | Güvenlik, yedek ve KVKK |
| Mihsap | Yedekleme ve felaket kurtarma | Güvenlik, yedek ve KVKK |
| Mihsap | Yüksek erişilebilirlik ve güvenlik testleri | Güvenlik, yedek ve KVKK |
| Mihsap | Gelir vergisi hesaplama | Vergi hesaplayıcıları |
| Mihsap | Finansman gider kısıtlaması | Vergi hesaplayıcıları |
| Mihsap | Binek otomobil gider kısıtlaması | Vergi hesaplayıcıları, Gider şablonları |
| Mihsap (Fiyat karşılaştırma tablosu) | Fiş, fatura, Z raporu otomatik muhasebeleştirme (OCR/IDP) | Belge yükleme ve okuma, Onay bekleyen belgeler |
| Mihsap (Fiyat karşılaştırma tablosu) | GİB e-Arşiv / satış entegrasyonu | e-Fatura, e-Arşiv ve diğer e-belgeler |
| Mihsap (Fiyat karşılaştırma tablosu) | e-Fatura / e-Arşiv entegrasyonu | e-Fatura, e-Arşiv ve diğer e-belgeler |
| Mihsap (Fiyat karşılaştırma tablosu) | Mükellefe özel mobil ve web uygulama | Web ve mobil uygulama |
| Mihsap (Fiyat karşılaştırma tablosu) | Mükellef bildirim özelliği | Bildirimler |
| Mihsap (Fiyat karşılaştırma tablosu) | Mali müşavir yazılımları entegrasyonu | Muhasebe programına aktarım |
| Mihsap (Fiyat karşılaştırma tablosu) | Sınırsız mükellef ekleme | Müşavir paneli ve mükellefler |
| Mihsap (Fiyat karşılaştırma tablosu) | Sınırsız kullanıcı ekleme | Kullanıcılar ve roller |
| Mihsap (Fiyat karşılaştırma tablosu) | Yapay zekâ banka anlamlandırma | Banka hareketleri ve eşleştirme |
| Mihsap (Fiyat karşılaştırma tablosu) | Banka virman robotiği | Virmanlar |
| Mihsap (Fiyat karşılaştırma tablosu) | Envantere uygun e-Fatura (ayrıntılı stok kayıt) | Stok takibi |
| Mihsap (Fiyat karşılaştırma tablosu) | Toplu fatura onaylama | Onay bekleyen belgeler |
| Mihsap (Fiyat karşılaştırma tablosu) | Yapay zekâ ile diğer mükellef belgeleri | Diğer belgeler arşivi |
| Mihsap (Fiyat karşılaştırma tablosu) | Akıllı müşavir asistanı (aylık soru kotası) | Asistan |
| Mihsap (Fiyat karşılaştırma tablosu) | AI Onay (mükellef ve fatura limitli) | Yapay zekâ onay ayarları |
| Mihsap (Fiyat karşılaştırma tablosu) | MCP bağlantısı | Kendi yapay zekâ uygulamanızla bağlantı (MCP) |
| Mihsap (Fiyat karşılaştırma tablosu) | Evrak sınırı (plan başına kota) | Abonelik ve kontör |
| Mihsap (Fiyat karşılaştırma tablosu) | Dijital evrak arşivleme (2-5 yıl) | Diğer belgeler arşivi, Güvenlik, yedek ve KVKK |
| Mihsap (Fiyat karşılaştırma tablosu) | Paket aşım ücreti (evrak başına) | Abonelik ve kontör |
| Mihsap (Fiyat karşılaştırma tablosu) | DBS entegrasyonu (ek modül) | e-Defter ve Defter Beyan Sistemi |
| Mihsap (Ana sayfa) | Fatura, dekont, e-belge otomatik tanıma | Belge yükleme ve okuma |
| Mihsap (Ana sayfa) | Yapay zekâ ile rapor ve analiz üretimi | Asistan, Gelir-gider ve nakit akış |
| Mihsap (Ana sayfa) | Tek panelden tüm mükellefler | Müşavir paneli ve mükellefler |
| Mihsap (Ana sayfa) | Sadece yüklenen evraklara göre ödeme | Abonelik ve kontör |
| Mihsap (Ana sayfa) | Telefon veya tablet üzerinden yükleme | Belge gönderme kanalları |
| Mihsap (Ana sayfa) | Yüklenen evrakların paket programa otomatik aktarımı | Muhasebe programına aktarım |
| Mihsap (Ana sayfa) | Evrak tasnifi, tek tıkla görüntüleme, temassız arşivleme | Diğer belgeler arşivi, Belge yükleme ve okuma |
| Mihsap (Ana sayfa) | Mükellef bazında, toplu ve ay bazlı raporlama | Müşavir paneli ve mükellefler, Hesap bakiyeleri, gelir tablosu, bilanço |
| Mihsap (Ana sayfa) | Makine öğrenimi ile sürekli gelişim | Onay bekleyen belgeler |
| Mihsap (Ana sayfa) | Uçtan uca şifreleme (TLS 1.3, AES-256, alan bazlı) | Güvenlik, yedek ve KVKK |
| Mihsap (Ana sayfa) | 7/24 kesintisiz erişim | Güvenlik, yedek ve KVKK |
| Mihsap (Ana sayfa) | Bağımsız güvenlik testleri, OWASP ASVS L2 | Güvenlik, yedek ve KVKK |
| Mihsap (Ana sayfa) | 100+ e-Fatura, banka ve muhasebe yazılımı entegrasyonu | e-Fatura, e-Arşiv ve diğer e-belgeler, Banka hareketleri ve eşleştirme, Muhasebe programına aktarım |
| Mihsap (Ana sayfa) | Dashboard ve doğal dilde rapor / sohbet | Asistan, Gelir-gider ve nakit akış |
| Mihsap (Ana sayfa) | Web sitesinde canlı demo (belge okutma) | Ücretsiz deneme ve canlı demo |
| Mihsap (Entegrasyonlar sayfası) | Mevcut muhasebe programını değiştirmeden otomasyon | Muhasebe programına aktarım |
| Mihsap (Entegrasyonlar sayfası) | Masaüstü uygulamasıyla programa doğrudan veri aktarımı | Muhasebe programına aktarım, Bağlantılar ve uygulamalar |
| Mihsap (Entegrasyonlar sayfası) | Mobil uygulama (App Store, Google Play, AppGallery) | Web ve mobil uygulama |
| Mihsap (Entegrasyonlar sayfası) | Masaüstü uygulama (Mac App Store, Microsoft Store) | Bağlantılar ve uygulamalar |
| Mihsap (Entegrasyonlar sayfası) | 3 gün ücretsiz deneme | Ücretsiz deneme ve canlı demo |
| Mihsap (Defter-Beyan Sistemi sayfası) | Tüm entegratörlerden ve mobil / web kanalından faturaları tek yerde toplama | e-Fatura, e-Arşiv ve diğer e-belgeler, Belge gönderme kanalları |
| Mihsap (Defter-Beyan Sistemi sayfası) | Belgeleri mükellefe göre otomatik ayırma | Belge yükleme ve okuma, Müşavir paneli ve mükellefler |
| Mihsap (Defter-Beyan Sistemi sayfası) | Belgeyi matrah, KDV, stopaj, tevkifat satırlarına ayırma | Belge yükleme ve okuma, KDV tevkifatı, Stopaj ve muhtasar listesi |
| Mihsap (Defter-Beyan Sistemi sayfası) | Onaylanan kayıtları DBS'ye gönderme, onaysız gönderim yok | e-Defter ve Defter Beyan Sistemi |
| Mihsap (Defter-Beyan Sistemi sayfası) | AI Onay: demirbaş, yatırım ve özel kalemleri otomatik onaylamaz | Yapay zekâ onay ayarları, Demirbaş ve amortisman |
| Mihsap (Defter-Beyan Sistemi sayfası) | AI Onay: geçmiş kararlardan öğrenme ve anomali kontrolü | Yapay zekâ onay ayarları |
| Mihsap (Defter-Beyan Sistemi sayfası) | DBS defter türleri: işletme, çiftçi işletme, serbest meslek, amortisman, envanter, damga | e-Defter ve Defter Beyan Sistemi, Firma ve şube bilgileri |
| Mihsap (Defter-Beyan Sistemi sayfası) | DBS beyannameleri: yıllık gelir, MUHSGK, KDV, geçici, damga, ÖTV IV, GEKAP | Beyanname hazırlığı ve gönderimi |
| Mihsap (Defter-Beyan Sistemi sayfası) | Fatura, perakende fiş, Z raporu ve günlük hasılatın DBS'ye toplu aktarımı | e-Defter ve Defter Beyan Sistemi, Excel içe ve dışa aktarım |
| Mihsap (Defter-Beyan Sistemi sayfası) | DBS alt kullanıcı ve toplu yetkilendirme | e-Defter ve Defter Beyan Sistemi, Kullanıcılar ve roller |
| Mihsap (Defter-Beyan Sistemi sayfası) | e-SMM ve e-Arşiv faturalarını görüntüleme | e-Fatura, e-Arşiv ve diğer e-belgeler |
| Mihsap (Geliştiriciler / API) | Belge yükle, muhasebe verisini JSON al | Geliştirici API'si |
| Mihsap (Geliştiriciler / API) | Fiş ve fatura OCR servisi | Geliştirici API'si, Belge yükleme ve okuma |
| Mihsap (Geliştiriciler / API) | Banka ekstresi PDF okuma servisi | Geliştirici API'si, Banka hareketleri ve eşleştirme |
| Mihsap (Geliştiriciler / API) | Kimlik doğrulama, örnek koleksiyon ve belge sayfası | Geliştirici API'si |
| Mihsap (QNB Dijital Köprü) | Banka pazar yerinde satış ve banka müşterisine indirim | Ücretsiz deneme ve canlı demo |
| Mihsap (Sık sorulan sorular) | Hangi muhasebe programlarıyla çalışır | Muhasebe programına aktarım |
| Mihsap (Sık sorulan sorular) | Fatura kesilebilir mi | Satış faturası |
| Mihsap (Sık sorulan sorular) | Kimler hesap açabilir | Kullanıcılar ve roller, Müşavir paneli ve mükellefler |
| Mihsap (Sık sorulan sorular) | Faturalar otomatik okunur mu (OCR) | Belge yükleme ve okuma |
| Mihsap (Sık sorulan sorular) | Desteklenen dosya formatları | Belge yükleme ve okuma |
| Mihsap (Sık sorulan sorular) | Dosya boyutu ve yükleme sınırı | Belge yükleme ve okuma, Abonelik ve kontör |
| Mihsap (Sık sorulan sorular) | Telefondan fatura veya Z raporu yükleme | Belge gönderme kanalları |
| Mihsap (Sık sorulan sorular) | Fiş ve faturaları toplu onaylama | Onay bekleyen belgeler |
| Mihsap (Sık sorulan sorular) | Onaylanmış faturayı silme veya geri alma | Ters kayıtla düzeltme, Çöp kutusu |
| Mihsap (Sık sorulan sorular) | İlk akaryakıt faturasında otomatik sınıflandırma | Gider şablonları |
| Mihsap (Sık sorulan sorular) | Varsayılan hesap ayarı geçmiş faturaları değiştirir mi | Tekdüzen hesap planı |
| Mihsap (Sık sorulan sorular) | Yüklenen belgenin nerede olduğunu görme | Belge işlem durumu |
| Mihsap (Sık sorulan sorular) | Banka hareketlerini hesaplara işleme | Banka hareketleri ve eşleştirme |
| Mihsap (Sık sorulan sorular) | Banka virman ajanı ne yapar | Virmanlar |
| Mihsap (Sık sorulan sorular) | Onaylı hareketi olan ekstreyi silme | Banka hareketleri ve eşleştirme, Ters kayıtla düzeltme |
| Mihsap (Sık sorulan sorular) | AI fatura onayı nasıl çalışır | Yapay zekâ onay ayarları |
| Mihsap (Sık sorulan sorular) | Yapay zekâ asistanı ve ürün desteği | Asistan, Destek ve yardım merkezi |
| Mihsap (Sık sorulan sorular) | Ofis takibi için raporlar | Müşavir paneli ve mükellefler |
| Mihsap (Sık sorulan sorular) | e-Fatura entegratörü bağlama | e-Fatura, e-Arşiv ve diğer e-belgeler, Bağlantılar ve uygulamalar |
| Mihsap (Sık sorulan sorular) | Otomatik fatura çekimi ve zamanı | e-Fatura, e-Arşiv ve diğer e-belgeler |
| Mihsap (Sık sorulan sorular) | Entegratör kullanıcı adı veya şifre hatası | Bağlantılar ve uygulamalar, Destek ve yardım merkezi |
| Mihsap (Sık sorulan sorular) | Muhasebe programı bağlantı şifresini güncelleme | Bağlantılar ve uygulamalar |
| Mihsap (Sık sorulan sorular) | Doğrudan aktarım için masaüstü uygulama gerekli mi | Muhasebe programına aktarım, Bağlantılar ve uygulamalar |
| Mihsap (Sık sorulan sorular) | Çakışan veya üst hesabı olmayan hesapları düzeltme | Tekdüzen hesap planı, Muhasebe programına aktarım |
| Mihsap (Sık sorulan sorular) | Programda olup listede olmayan mükellef | Müşavir paneli ve mükellefler |
| Mihsap (Sık sorulan sorular) | Defter-Beyan bağlantısını kurma | e-Defter ve Defter Beyan Sistemi |
| Mihsap (Sık sorulan sorular) | Oluşmayan KDV raporunu düzeltme | KDV hesabı ve listeleri, Dijital denetim |
| Mihsap (Sık sorulan sorular) | Çalışanı belirli mükelleflerle sınırlama | Müşavir paneli ve mükellefler, Kullanıcılar ve roller |
| Mihsap (Sık sorulan sorular) | Kalan kontör ve yenileme tarihi | Abonelik ve kontör |
| Mihsap (Sık sorulan sorular) | Mükellef ayarlarını açma | Müşavir paneli ve mükellefler, Firma ve şube bilgileri |
| Mihsap (Sık sorulan sorular) | Desteklenen tarayıcılar | Bağlantılar ve uygulamalar |
| Mihsap (Sık sorulan sorular) | Destekle iletişim | Destek ve yardım merkezi |
| Mihsap (Sık sorulan sorular) | Veriler güvende mi | Güvenlik, yedek ve KVKK |
| Mihsap (Sık sorulan sorular) | Ücretsiz deneme nasıl işler | Ücretsiz deneme ve canlı demo |
| Mihsap (Sık sorulan sorular) | Web tabanlı muhasebe programı entegrasyonu | Muhasebe programına aktarım |
| Mihsap (Sık sorulan sorular) | Listede görünmeyen mükellefler | Müşavir paneli ve mükellefler |
| Mihsap (Sık sorulan sorular) | Mükellef eklemenin kaç yolu var | Müşavir paneli ve mükellefler, Excel içe ve dışa aktarım |
| Mihsap (Sık sorulan sorular) | Mükellefin faturalarını yükleme | Belge yükleme ve okuma |
| Mihsap (Sık sorulan sorular) | Yüklenen faturalar nereye gider, nasıl işlenir | Onay bekleyen belgeler, Belge işlem durumu |
| Mihsap (Sık sorulan sorular) | Muhasebeleşen belgeleri görme | Yevmiye defteri, Belge işlem durumu |
| Mihsap (Sık sorulan sorular) | Eksik veya yanlış tarihli faturaları bulma | Dijital denetim |
| Mihsap (Sık sorulan sorular) | Yanlış aktarılan faturayı geri alma | Muhasebe programına aktarım, Ters kayıtla düzeltme |
| Mihsap (Sık sorulan sorular) | Banka ekstresi ekleme | Banka hareketleri ve eşleştirme |
| Mihsap (Sık sorulan sorular) | Mükellefin kendi belgesini yüklemesi | Belge gönderme kanalları, Mali Müşavirim |
| Mihsap (Sık sorulan sorular) | Her seferinde aynı hesap kodunu otomatik doldurma | Banka eşleştirme kuralları, Onay bekleyen belgeler |
| Mihsap (Sık sorulan sorular) | Sıralı cari hesap açılışını otomatikleştirme | Cari hesaplar, Tekdüzen hesap planı |
| Mihsap (Sık sorulan sorular) | Muhasebe programı bağlantısını kurma | Muhasebe programına aktarım |
| Mihsap (Sık sorulan sorular) | İşlenmiş belgeleri Excel ile alma | Excel içe ve dışa aktarım |
| Logo GO 3 | Cari hesaplar | Cari hesaplar |
| Logo GO 3 | Stok (seri/lot, çoklu birim) | Stok takibi, Seri numarası ve lot (parti) takibi |
| Logo GO 3 | Fiyat listeleri ve geçerlilik süreli fiyat koşulları | Fiyat listeleri |
| Logo GO 3 | Bütçe yönetimi | Bütçe ve gerçekleşen karşılaştırması |
| Logo Tiger 3 | Yönetimsel raporlama için masraf merkezi ve proje kartları | Masraf merkezi ve proje bazında kâr/zarar |
| Logo GO 3 | Sipariş, irsaliye, fatura döngüsü tek tıkla | Teklif, sipariş ve irsaliye |
| Logo GO 3 | Kasa | Kasa, banka hesapları ve fiş serileri |
| Logo GO 3 | Banka | Banka hareketleri ve eşleştirme, Kasa, banka hesapları ve fiş serileri |
| Logo GO 3 | Kredi kartı | Kredi kartı ve POS |
| Logo GO 3 | Çek ve senet | Çek ve senet |
| Logo GO 3 | Dövizli belge | Dövizli fatura |
| Logo GO 3 | Belgeden otomatik muhasebe fişi, standart hesap planı | Yevmiye defteri, Tekdüzen hesap planı |
| Logo GO 3 | KDV, muhtasar ve Ba-Bs hazırlığı | KDV hesabı ve listeleri, Stopaj ve muhtasar listesi, Ba-Bs ve fatura bilgileri |
| Logo GO 3 | Klavye kısayolları (F2 ile yeni fatura) | Klavye kısayolları ve hızlı giriş |
| Paraşüt | Satışlar ve giderler | Satış faturası, Alış ve gider faturası |
| Paraşüt | Nakit (kasa, banka, çek) | Banka hareketleri ve eşleştirme, Çek ve senet |
| Paraşüt | Stok ve depo | Stok takibi, Çoklu depo ve depolar arası aktarım |
| Paraşüt | Teklif | Teklif, sipariş ve irsaliye |
| Paraşüt | Raporlar | Gelir-gider ve nakit akış, Hesap bakiyeleri, gelir tablosu, bilanço |
| Paraşüt | Fiş okuma | Belge yükleme ve okuma |
| Paraşüt | Soru-cevap raporlama ve yardım asistanı | Asistan |
| Paraşüt | Kullanıcı ekleme ve kişi başı yetki | Kullanıcılar ve roller |
| Paraşüt | Excel'den içe ve dışa aktarım | Excel içe ve dışa aktarım |
| Luca | VKN/TCKN ile otomatik cari kart | Vergi numarasıyla sorgulama, Cari hesaplar |
| Luca | Banka ekstresi aktarımı | Banka hareketleri ve eşleştirme |
| Luca | Bordro | Bordro |
| Luca | Sabit kıymet | Demirbaş ve amortisman |
| Luca | Yevmiye fişi | Yevmiye defteri |
| Luca | Enflasyon muhasebesi | Enflasyon düzeltmesi |
| Luca | GİB e-Beyanname'ye tek tıkla gönderim | Beyanname hazırlığı ve gönderimi |
| Logo İşbaşı | Kasa, banka, cari, stok, teklif, sipariş | Kasa, banka hesapları ve fiş serileri, Cari hesaplar, Stok takibi, Teklif, sipariş ve irsaliye |
| Logo İşbaşı | Sesli komutla fatura | Asistan |
| Evobulut | e-Defter, hesap bakiyeleri, bilanço | e-Defter ve Defter Beyan Sistemi, Hesap bakiyeleri, gelir tablosu, bilanço |
| Luca | Dönem sonu işlemleri: yansıtma, gelir tablosu ve bilanço kapanışı, açılış fişi | Yıl sonu kapanış ve yeni yıl açılışı |
| Luca | Senet reeskontu, gelecek aylara ait gider/gelir dağıtımı | Dönem sonu değerleme ve tahakkuklar |
| Luca | Kıdem ve ihbar tazminatı, fazla mesai | Kıdem ve ihbar tazminatı, fazla mesai |
| Logo GO 3 | Banka kredileri ve ödeme planı | Banka kredileri |
| Logo GO 3 | Üretim: ürün reçetesi ve üretim fişi | Üretim ve reçete |
| Logo GO 3 | İthalat dosyası ve maliyet dağıtımı | İthalat dosyası ve maliyet dağıtımı |
| Logo GO 3 | Cari hesap mutabakatı (e-mutabakat) | Cari hesap mutabakatı |
| Luca | Kâr dağıtımı ve yasal yedek | Kâr dağıtımı ve yasal yedek |

### Entegrasyon hedefleri

- e-Belge sağlayıcıları: Nilvera, Nesbilgi, Kolaysoft, İce Teknoloji, Hızlı Bilişim, Mysoft, EDM, Doğan e-Dönüşüm, İzibiz, Logo İşbaşı, Ödeal, e-Faturam Cepte, QNB eFinans, Dijital Smart, Uyumsoft, Türkkep, Süper Entegratör, Protel, GAİ, Sovos, Sysmond, Türk Fatura, GİB e-Arşiv Portal
- Bankalar: Akbank, Garanti BBVA, Halkbank, İş Bankası, QNB, Vakıfbank, Ziraat Katılım
- Muhasebe programları: Luca, Zirve, Logo, Mikro, ETA, Kalfa, Defter Beyan Sistemi

### Bize özgü

- Kendi defterimiz: fatura, cari, stok, kasa, çek/senet, hesap bakiyeleri; paket programa ihtiyaç yok
- İşletme sahibinin günlük programı (Mihsap yalnız mali müşavir aracı)
- İnternet yokken çalışan masaüstü program
- 7 gün fatura süresi, fatura sınırı, bilanço sınırı gibi yasal uyarıların işletme tarafında verilmesi
- Tahsilat takibi ve hatırlatma
- WhatsApp'tan belge ve soru
- Fişlerde de toplu onay

## Kaynaklar

### Resmî kaynaklar (kuralların asıl yeri)

- [Resmî Gazete](https://www.resmigazete.gov.tr)
- [GİB mevzuat sitesi (kanun, tebliğ, sirküler, özelge)](https://www.gib.gov.tr/mevzuat)
- [GİB e-Belge portalı (UBL-TR paketi, kod listeleri, kılavuzlar)](https://ebelge.gib.gov.tr)
- [e-Defter portalı (XBRL GL şeması, berat ve envanter kılavuzu)](https://edefter.gov.tr)
- [TCMB FAST/EFT katılımcıları ve banka kodları](https://www.tcmb.gov.tr/wps/wcm/connect/fast/katilimcilar) (okundu 2026-12-09)
- [TCMB gösterge niteliğindeki kurlar (XML)](https://www.tcmb.gov.tr/kurlar/today.xml)
- [TÜİK (Yİ-ÜFE endeksleri, NACE)](https://www.tuik.gov.tr)
- [Mevzuat Bilgi Sistemi (kanunların güncel metni)](https://www.mevzuat.gov.tr)
- [Kişisel Verileri Koruma Kurumu](https://www.kvkk.gov.tr)
- [GİB e-Defter Paketi (xsd, schematron, örnek Y/K/E dosyaları; 06.05.2026)](https://www.edefter.gov.tr/dosyalar/paketler/e-Defter_Paketi.zip) (okundu 2026-12-09)
- [GİB e-Defter: Yazılım Uyumluluk Başvurusu](https://www.edefter.gov.tr/edefteryazilimuyumlulukbasvurusu.html) (okundu 2026-12-09)
- [GİB e-Defter duyuruları (kebir yüklenmez 03.01.2025, yükleme tercihi 20.01.2026, envanter 2025-2026, VUK Sirküleri 198 ve 202)](https://www.edefter.gov.tr/duyurular.html) (okundu 2026-12-09)

### Okunan ikincil kaynaklar

- [Sovos: 2026 e-dönüşüm takvimi](https://sovos.com/tr/blog/kdv/sirketler-icin-2026-e-donusum-takvimi-ve-zorunluluklar/) (okundu 2026-11-28)
- [Sovos: Özel entegratör nedir](https://sovos.com/tr/blog/kdv/ozel-entegrator-nedir/) (okundu 2026-11-28)
- [PwC 2026/08: NACE koduna uygun KDV oranı](https://www.pwc.com.tr/tr/hizmetlerimiz/vergi/dolayli-vergi/bultenler/e-donusum-bultenleri/2026/nace-koduna-uygun-kdv-oranlarina-iliskin-e-fatura-duzenlemeleri-hakkinda-duyuru-yayimlanmistir.html) (okundu 2026-11-28)
- [Narcon 2026/24: NACE KDV oran kontrolü ertelendi (GİB 27.03.2026)](https://narcon.com.tr/sirkuler/narcon-2026-24/) (okundu 2026-12-06)
- [PwC 2026/03: UBL-TR 1.2.1 paketi](https://www.pwc.com.tr/tr/hizmetlerimiz/vergi/dolayli-vergi/bultenler/e-donusum-bultenleri/2026/ubl-tr-1-2-1-paketi-guncellenmistir.html) (okundu 2026-11-28)
- [Müşavirler Kulübü: Özel entegrasyon kılavuzu ve ISO şartı](https://musavirlerkulubu.com.tr/makale/e-fatura-ozel-entegrasyon-kilavuzu-guncellendi-iso-belgesi-sarti-geldi) (okundu 2026-11-28)
- [PwC 2025/28: e-Defter envanter kılavuzu](https://www.pwc.com.tr/tr/hizmetlerimiz/vergi/dolayli-vergi/bultenler/e-donusum-bultenleri/2025/e-defter-paketi-ve-e-defter-uygulamasi-envanter-defteri-kilavuzu-yayimlanmistir.html) (okundu 2026-11-28)
- [alomaliye: e-Defter süre uzatması (VUK-198)](https://www.alomaliye.com/2026/05/11/e-defter-olusturma-imzalama-ve-berat-yukleme-sureleri-uzatildi/amp/) (okundu 2026-11-28)
- [alomaliye: e-Defter Genel Tebliği Sıra No: 5 (berat süreleri)](https://www.alomaliye.com/2024/11/08/elektronik-defter-genel-tebligi-sira-no-5/) (okundu 2026-12-09)
- [PwC 2026: e-Defter Paketi ve Yazılım Uyumluluk Kılavuzu güncellendi](https://www.pwc.com.tr/tr/hizmetlerimiz/vergi/dolayli-vergi/bultenler/e-donusum-bultenleri/2026/e-defter-paketi-ve-e-defter-uygulamasi-yazilim-uyumluluk-kilavuzu-guncellenmistir-eenvanter-defterine-iliskin-duyuru-yayimlanmistir.html) (okundu 2026-12-09)
- [GİB Yurt İçi Asgari Kurumlar Vergisi Rehberi (Nisan 2026, alomaliye kopyası)](https://www.alomaliye.com/wp-content/uploads/2026/04/yurtici-asgari-kurumlar-nisan-2026.pdf) (okundu 2026-12-09)
- [alomaliye (A. Çakmakcı): Asgari kurumlar vergisi uygulaması](https://www.alomaliye.com/2025/01/24/asgari-kurumlar-vergisi-uygulamasi-basliyor/) (okundu 2026-12-09)
- [alomaliye: VUK Genel Tebliği Sıra No: 588 metni](https://www.alomaliye.com/2025/12/31/vergi-usul-kanunu-genel-tebligi-sira-no-588/) (okundu 2026-12-09)
- [PwC: Bilanço usulüne göre defter tutma hadleri (2025-2026)](https://www.pwc.com.tr/tr/hizmetlerimiz/vergi/vergi-portali/pratik-bilgiler/hadler-ve-tutarlar/bilanco-usulune-gore-defter-tutma-hadleri.html) (okundu 2026-12-09)
- [alomaliye (A. Kartal): VUK 177-180 işletme-bilanço ayrımı](https://www.alomaliye.com/2025/12/03/vuk-177-179-180-kapsaminda-isletme-bilanco-ayrimi-ve-2026-icin-tahmini-gecis-hadleri/) (okundu 2026-12-09)
- [alomaliye: Berat yükleme dönemi tercihi](https://www.alomaliye.com/2026/01/20/e-defter-ve-berat-dosyalarinin-aylik-veya-gecici-vergi-donemleri-bazinda-yuklenebilmesi/) (okundu 2026-11-28)
- [alomaliye: 2026 DBS defter işlemleri](https://www.alomaliye.com/wp-content/uploads/2025/12/2026-defter-islemleri-dbs.pdf) (okundu 2026-11-28)
- [alomaliye: Güncel KDV oranları (2007/13033 BKK birleştirilmiş metin)](https://www.alomaliye.com/2015/08/30/kdv-oranlari-guncel/) (okundu 2026-12-14)
- [alomaliye: 2 Sıra No.lu Muhasebe Sistemi Uygulama Genel Tebliği (RG 16.12.1993/21790)](https://www.alomaliye.com/2000/12/16/2-seri-no-lu-muhasebe-sistemi-uygulama-genel-tebligi/) (okundu 2026-12-14)
- [alomaliye: KDV GUT Seri 57](https://www.alomaliye.com/2026/01/31/katma-deger-vergisi-genel-uygulama-tebligi-seri-no-57/amp/) (okundu 2026-11-28)
- [PwC 2026/13: KDV GUT değişikliği (Seri 58)](https://www.pwc.com.tr/tr/hizmetlerimiz/vergi/dolayli-vergi/bultenler/kdv-otv-bultenleri/2026/kdv-genel-uygulama-tebliginde-degisiklik1.html) (okundu 2026-11-28)
- [PwC 2026/2: Yeniden değerleme ile maktu tutarlar](https://www.pwc.com.tr/tr/hizmetlerimiz/vergi/dolayli-vergi/bultenler/kdv-otv-bultenleri/2026/yeniden-degerleme-oranina-gore-2026-yili-maktu.html) (okundu 2026-11-28)
- [Yöntem YMM: Kısmi tevkifat tablosu](https://www.yontemymm.com.tr/pratik-bilgiler/kdvde-kismi-tevkifat-tablosu) (okundu 2026-11-28)
- [alomaliye: 7 gün süresi karışıklığı](https://www.alomaliye.com/2026/01/08/vergi-usul-kanunu-kapsaminda-fatura-duzenlenmesinde-7-gun-suresi-karmasasi/amp/) (okundu 2026-11-28)
- [alomaliye: VUK Genel Tebliği 588](https://www.alomaliye.com/2025/12/31/vergi-usul-kanunu-genel-tebligi-sira-no-588-vuk-588/amp/) (okundu 2026-11-28)
- [PwC: Fatura düzenleme sınırı](https://www.pwc.com.tr/tr/hizmetlerimiz/vergi/vergi-portali/pratik-bilgiler/hadler-ve-tutarlar/fatura-duzenleme-siniri.html) (okundu 2026-11-28)
- [muhasebetr: 2026 had ve miktarlar](https://www.muhasebetr.com/appp/had-ve-miktarlar/) (okundu 2026-11-28)
- [TÜRMOB: Defter ve belge saklama süreleri](https://www.turmob.org.tr/BasinOdasi/BasinArsiv/Detay/9682a497-ca2e-487e-abb6-fe3440cdfa69/vuk-a-gore-defter-ve-belgelerin-saklanma-sureleri-ve-ozellikli-durumlar) (okundu 2026-11-28)
- [Nilvera geliştirici belgeleri (REST, OpenAPI)](https://developer.nilvera.com) (okundu 2026-12-06)
- [NES test ortamı Swagger/OpenAPI (e-Fatura, e-Arşiv, e-İrsaliye, e-SMM, e-MM)](https://apitest.nes.com.tr/einvoice/index.html) (okundu 2026-12-09)
- [NES Bilişim geliştirici portalı (REST, OpenAPI)](https://developertest.nes.com.tr/docs) (okundu 2026-12-06)
- [QNB eSolutions e-Fatura entegrasyon rehberi (SOAP)](https://www.qnbesolutions.com.tr/blog/efatura-entegrasyonu) (okundu 2026-12-06)
- [PwC e-Dönüşüm Bülteni 2026/39: yeni e-Arşiv raporlama testi (son gün 07.12.2026)](https://www.pwc.com.tr/tr/hizmetlerimiz/vergi/dolayli-vergi/bultenler/e-donusum-bultenleri/2026/ozel-entegratorler-ve-bilgi-islem-sistemleri-entegrasyonu-yapan-mukellefler-icin-raporlama-test-duyurusu-yayimlanmistir.html) (okundu 2026-12-06)
- [Paraşüt API v4 belgesi (OpenAPI 4.1.0; OAuth 2.0 + PKCE, JSON:API, sayfa en çok 25, 429 sınırı)](https://devhub.parasut.com/api-dokumantasyonu) (okundu 2026-12-14)
- [Mihsap API Postman koleksiyonları (yalnız belge yükleme/okuma; kayıt dışa aktarma ucu yok)](https://mihsap.com/gelistiriciler) (okundu 2026-12-14)
- [RFC 7636: OAuth PKCE (S256, Ek B örneği)](https://www.rfc-editor.org/rfc/rfc7636) (okundu 2026-12-14)
- [Model Context Protocol spesifikasyonu (2025-06-18)](https://modelcontextprotocol.io/specification/2025-06-18) (okundu 2026-12-10)

### Rakip kaynakları

- [Logo GO 3 tanıtım broşürü](https://cdn.logo.com.tr/files/logocomtr/Uploads/Documents/logo-go-3-tan%C4%B1t%C4%B1m-bro%C5%9F%C3%BCr%C3%BC-tr.pdf) (okundu 2026-11-28)
- [Logo Tiger 3 tanıtım broşürü](https://cdn.logo.com.tr/files/logocomtr/Uploads/Documents/logo-tiger-3-tanitim-brosuru-tr.pdf) (okundu 2026-12-10)
- [Paraşüt özellikleri](https://www.parasut.com/kullanim-kilavuzu/parasut-on-muhasebe-programi-ozellikleri) (okundu 2026-11-28)
- [Paraşüt yapay zekâ özellikleri](https://www.parasut.com/yapay-zeka-ozellikleri) (okundu 2026-11-28)
- [Luca, Logo, Mikro, Zirve dönem sonu, bordro ve stok modülleri (genel bilgiyle derlendi; tanıtım sayfalarıyla karşılaştırılacak)](https://www.logo.com.tr)
- [Luca genel broşür](https://www.turmobeimza.com.tr/upload/docs/genel_brosur_luca.pdf) (okundu 2026-11-28)
- [Karekod: 2026 ön muhasebe listesi](https://www.karekod.org/blog/en-iyi-on-muhasebe-programlari/) (okundu 2026-11-28)
- [ikas: Ön muhasebe programları](https://ikas.com/tr/blog/en-iyi-on-muhasebe-programlari) (okundu 2026-11-28)
- [Mihsap: Tüm özellikler](https://mihsap.com/mali-musavirler) (okundu 2026-11-28)
- [Mihsap: Fiyat](https://mihsap.com/fiyat) (okundu 2026-11-28)
- [Mihsap: Müşavir hesapları](https://mihsap.com/musavir-hesaplari) (okundu 2026-11-28)
- [Mihsap: Ana sayfa](https://mihsap.com/) (okundu 2026-11-29)
- [Mihsap: Entegrasyonlar](https://mihsap.com/entegrasyonlar) (okundu 2026-11-29)
- [Mihsap: QNB Dijital Köprü](https://mihsap.com/dijital-kopru) (okundu 2026-11-29)
- [Mihsap: Defter-Beyan Sistemi rehberi](https://mihsap.com/defter-beyan-sistemi) (okundu 2026-11-29)
- [Mihsap: Geliştiriciler / API](https://mihsap.com/gelistiriciler) (okundu 2026-11-29)
- [Mihsap: Sık sorulan sorular](https://mihsap.com/sss) (okundu 2026-11-29)

## Mevzuat listesi

Hiçbiri henüz resmî metinle doğrulanmadı.

| Kısa | Düzenleme | Programda belirlediği |
| --- | --- | --- |
| KVK 32/C | 5520 sayılı Kurumlar Vergisi Kanunu madde 32/C (7524 sayılı Kanunla eklendi) | Yurt içi asgari kurumlar vergisi |
| GVK 120 | GVK madde 120 | Geçici vergi dönemleri, oranı ve mahsubu |
| 6183 m. 51 | 6183 sayılı Amme Alacaklarının Tahsil Usulü Hakkında Kanun madde 51 | Vadesinde ödenmeyen vergiye gecikme zammı |
| GVK 67-68 | GVK madde 67-68 | Serbest meslek kazancının tahsil esasıyla tespiti ve indirilecek giderler |
| TTK 64 | TTK madde 64-88 | Ticari defterler, envanter ve finansal tabloların düzenlenmesi |
| VUK 274 | VUK madde 274-275 | Emtianın maliyet bedeliyle değerlenmesi ve maliyet yöntemleri |
| VUK 186 | VUK madde 185-188 | Envanter çıkarma ve sayım |
| 5464 / 6493 | 6493 sayılı Ödeme ve Menkul Kıymet Mutabakat Sistemleri Kanunu ve 5464 sayılı Banka Kartları ve Kredi Kartları Kanunu | POS, kredi kartı ve ödeme hizmetleri |
| 5941 | 5941 sayılı Çek Kanunu | Çekin karşılıksız çıkması, ibraz süreleri ve karekodlu çek |
| e-SMM | e-Serbest Meslek Makbuzu (VUK GT 509) | Serbest meslek makbuzunun elektronik düzenlenmesi |
| e-İrsaliye | e-İrsaliye (VUK GT 509) | Sevk irsaliyesinin elektronik düzenlenmesi |
| TTK 82 | TTK madde 82 | Ticari defter ve belgelerin 10 yıl saklanması |
| VUK mük. 257 | VUK mükerrer madde 257 | Bilgi işlem ve elektronik kayıt düzeni; vergi incelemesinde verinin sunulması |
| VUK | 213 sayılı Vergi Usul Kanunu | Defter tutma, belge düzeni, değerleme, saklama ve cezalar |
| VUK 177 | VUK madde 177 | Bilanço esasına tabi olma sınırları (işletme defteri mi bilanço mu) |
| VUK 178-180 | VUK madde 178-180 | İkinci sınıf tüccarlar, işletme hesabı esası ve sınıf değiştirme |
| VUK 210 | VUK madde 210 | Serbest meslek kazanç defteri |
| VUK 215, 219 | VUK madde 215 ve 219 | Kayıt nizamı ve kayıt zamanı: yevmiye maddelerinin tarih sırasıyla ve müteselsil numarayla kaydı |
| VUK 229-232 | VUK madde 229-232 | Fatura tanımı, zorunlu bilgileri ve fatura düzenleme sınırı |
| VUK 231/5 | VUK madde 231/5 | Faturanın teslimden itibaren 7 gün içinde düzenlenmesi |
| VUK 253 | VUK madde 253 | Defter ve belgelerin 5 yıl saklanması |
| VUK 323 | VUK madde 323 | Şüpheli alacak karşılığı |
| VUK 353 | VUK madde 353 | Belge düzenini bozan durumlarda özel usulsüzlük cezası |
| VUK mük. 242 | VUK mükerrer madde 242 ve 257 | Elektronik belge, defter ve kayıt düzenleme yetkisi |
| VUK 280 | VUK madde 280 | Dövizli işlemlerin değerlemesi ve kur farkı |
| VUK GT 509 | VUK Genel Tebliği Sıra No 509 | e-Fatura, e-Arşiv, e-İrsaliye, e-SMM, e-Müstahsil zorunlulukları ve uygulama esasları |
| VUK GT 588 | VUK Genel Tebliği Sıra No 588 | 2026 yılı had ve tutarları (fatura sınırı, doğrudan gider, şüpheli alacak vb.) |
| Ba-Bs kaldırıldı | VUK Genel Tebliği Sıra No 565 | Eylül 2024 ve sonraki dönemler için Form Ba ve Bs verilmemesi (RG 25.09.2024/32673) |
| Ba-Bs | VUK Genel Tebliği Sıra No 396 ve değişiklikleri | Mal ve hizmet alış-satış bildirim formları (Ba-Bs); Ağustos 2024 ve önceki dönemler için |
| e-Defter GT | Elektronik Defter Genel Tebliği (Sıra No 1) ve e-Defter uygulama kılavuzları | e-Defter oluşturma, berat yükleme süreleri ve saklama |
| DBS | Defter Beyan Sistemi düzenlemeleri | İşletme defteri ve serbest meslek kazanç defteri tutanların kayıt ve beyan sistemi |
| UBL-TR | GİB UBL-TR 1.2.1 paket ve kılavuzları | e-Fatura ve e-Arşiv XML formatı, doğrulama kuralları, yuvarlama |
| VUK 313 | VUK madde 313-321 | Amortisman ve doğrudan gider yazma sınırı |
| VUK mük. 298 | VUK mükerrer madde 298 | Enflasyon düzeltmesi (Yİ-ÜFE) |
| VUK sirküler | VUK sirkülerleri (ör. VUK-198/2026-4) | Süre uzatmaları ve uygulama açıklamaları |
| NACE kontrolü | GİB duyurusu: NACE koduna uygun KDV oranı ve alıcı sicil kontrolü | e-Faturada faaliyet koduna göre KDV oranı kontrolü (01.04.2026 başlayacaktı, 27.03.2026 duyurusuyla ertelendi), oran kontrolü dışı satış için 555 kodu |
| MUHSGK | Muhtasar ve prim hizmet beyannamesi düzenlemeleri | Stopaj ve SGK prim bildirimlerinin aylık beyanı |
| KVK 15 | KVK madde 15 | Kurumların yaptığı ödemelerde vergi kesintisi |
| TTK çek-bono | TTK kıymetli evrak hükümleri (bono, çek) | Çek ve senedin şekil şartları, ibraz ve vade |
| Vergi takvimi | GİB vergi takvimi ve süre duyuruları | Beyan, ödeme ve berat yükleme tarihleri |
| DVK | 488 sayılı Damga Vergisi Kanunu | Damga vergisi ve beyanı |
| ÖTVK | 4760 sayılı Özel Tüketim Vergisi Kanunu | ÖTV, (IV) sayılı liste beyanı |
| GEKAP | 2872 sayılı Çevre Kanunu ek madde 11 | Geri kazanım katılım payı beyanı |
| VUK GT 532 | VUK Genel Tebliği Sıra No 532 | Defter Beyan Sisteminde kayıt süreleri |
| KDVK | 3065 sayılı Katma Değer Vergisi Kanunu | KDV doğuşu, matrah, indirim ve beyan |
| KDVK 9 | KDVK madde 9 | KDV tevkifatı (sorumlu sıfatıyla beyan) |
| KDVK 28 | KDVK madde 28 ve Cumhurbaşkanı kararları | KDV oranları |
| KDVK 29, 34 | KDVK madde 29 ve 34 | İndirilecek KDV ve indirim için belge şartı, indirim süresi |
| KDV GUT | KDV Genel Uygulama Tebliği | Tevkifat oranları ve iş türleri, iade ve istisna uygulaması |
| GVK | 193 sayılı Gelir Vergisi Kanunu | Ticari kazanç, giderler, gelir vergisi tarifesi |
| GVK 40, 68 | GVK madde 40 ve 68 | İndirilecek giderler; binek otomobil gider kısıtlaması |
| GVK 41 | GVK madde 41 | Kabul edilmeyen giderler; finansman gider kısıtlaması |
| GVK 94 | GVK madde 94 | Vergi kesintisi (stopaj): kira, serbest meslek ödemeleri vb. |
| GVK 103 | GVK madde 103 | Gelir vergisi tarifesi |
| KVK | 5520 sayılı Kurumlar Vergisi Kanunu | Kurum kazancı; KVK 11 kabul edilmeyen indirimler (binek oto, finansman gideri) |
| TTK | 6102 sayılı Türk Ticaret Kanunu | Ticari defterler (md. 64-65) ve 10 yıl saklama (md. 82) |
| 5510 | 5510 sayılı Sosyal Sigortalar ve Genel Sağlık Sigortası Kanunu | Bildirge ve belgelerin 10 yıl saklanması |
| KVKK | 6698 sayılı Kişisel Verilerin Korunması Kanunu | Kişisel verinin işlenmesi, saklanması, yurt dışına aktarımı |
| MSUGT | Muhasebe Sistemi Uygulama Genel Tebliği (Tekdüzen Hesap Planı) | Hesap planı ve hesapların işleyişi |
| TCMB kuru | TCMB gösterge niteliğindeki döviz kurları | Dövizli işlemlerde ve değerlemede kullanılan kur |
| Özel entegratör | GİB özel entegrasyon izni kılavuzu | e-Belge entegratörlerinin teknik ve güvenlik şartları |
| VUK mük. 355 | VUK mükerrer madde 355 ve VUK Genel Tebliği Sıra No 459 (GT 575 ile değişik) | Tahsilat ve ödemelerin banka ya da PTT ile belgelendirilmesi; 30.000 TL sınırı ve özel usulsüzlük cezası |
| 4447 geç. 10 (6111) | 4447 sayılı İşsizlik Sigortası Kanunu geçici madde 10 (6111 sayılı Kanunla) | Genç, kadın ve mesleki belge sahibi istihdamında işveren hissesinin Fondan karşılanması, süreler |
| 4857 m. 30 | 4857 sayılı İş Kanunu madde 30 | Engelli çalıştırma zorunluluğu ve engelli sigortalının işveren hissesinin alt sınır üzerinden Hazineden karşılanması (14857) |
| 5510 geç. 112 | 5510 sayılı Kanun geçici madde 109 ve 112 | Asgari ücret desteği: prim gün sayısı başına günlük destek (2025: 33,33 TL, 2026: 42,33 TL) |
| VUK 281, 285 | VUK madde 281 ve 285 | Alacak ve borç senetlerinin reeskontu (iç iskonto, TCMB reeskont faizi) |
| 1475 m. 14 | 1475 sayılı İş Kanunu madde 14 (4857 geçici madde 6 ile yürürlükte) | Kıdem tazminatı hakkı, tutarı ve tavanı |
| 4857 m. 17 | 4857 sayılı İş Kanunu madde 17 | Bildirim (ihbar) süreleri ve ihbar tazminatı |
| 4857 m. 41 | 4857 sayılı İş Kanunu madde 41 ve 47, Fazla Çalışma Yönetmeliği | Fazla çalışma ve fazla sürelerle çalışma ücreti, yıllık 270 saat sınırı, genel tatil ücreti |
| GVK 25/7 | GVK madde 25/7 | Kıdem tazminatının gelir vergisinden istisnası |
| TTK 519 | TTK madde 519 ve 608-610 | Yasal yedek akçeler (1. ve 2. tertip) ve kâr payı dağıtımı |
| 4857 m. 53 | 4857 sayılı İş Kanunu madde 53-59 ve ek madde 2 | Yıllık ücretli izin hakkı ve süresi, izin günlerinin sayımı, ayrılışta kullanılmayan izin ücreti, mazeret izinleri |
| 4857 m. 32 | 4857 sayılı İş Kanunu madde 32 ve 34 | Ücretin ödenmesi; avans ve ücretten yapılan kesintiler, ücret ödemenin gecikmesi |
| 5510 m. 102/1-m | 5510 sayılı Kanun madde 86 ve 102/1-m | Aylık prim ve hizmet belgesinin ek ve iptal bildirimi; süresinde verilmeyen asıl ve ek belgenin idari para cezası |
| 5510 m. 8-9 | 5510 sayılı Kanun madde 8, 9 ve 102 | İşe giriş ve işten ayrılış bildirgesi süreleri, geç bildirimin idari para cezası |
| VUK 107/A | VUK madde 107/A, İYUK madde 7, VUK ek madde 1 ve 376, 6183 madde 58 | Elektronik tebligatın tebliğ sayıldığı gün; dava, uzlaşma, ceza indirimi ve ödeme emri süreleri |
| TTK 21/2 | TTK madde 21/2 | Faturaya 8 gün içinde itiraz edilmezse içeriği kabul edilmiş sayılır |
| KVK 11 | KVK madde 11/1-d ve GVK madde 41 | Para ve vergi cezaları, gecikme zammı ve faizlerinin gider yazılamaması (KKEG) |
| KVK 13 | KVK madde 13 (transfer fiyatlandırması yoluyla örtülü kazanç dağıtımı) | Ortaklara faizsiz borç verilmesinin örtülü kazanç sayılması; emsal faiz (adat) hesabı |
| KDVK 24/c | KDVK madde 24/c ve KDV Genel Uygulama Tebliği (kur farkı) | Dövizli işlemde tahsilatta doğan kur farkının KDV matrahına girmesi ve kur farkı faturası |
