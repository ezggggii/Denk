# Nizam: Ne yapar, neden var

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
- Her işlemi çift taraflı yevmiye kaydına çevirmek; kebir, mizan, gelir tablosu ve bilanço çıkarmak
- KDV ve diğer beyannameler için hesap ve listeleri hazırlamak (KDV, muhtasar, Ba-Bs)
- e-Defter ve Defter Beyan Sistemi ile uyumlu kayıt tutmak
- Kullanıcı yetkileri, yedekleme ve geçmişe dönük denetim izi sağlamak

## Nizam bunlara ek olarak ne yapar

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

Toplam 43 hizmet: 24 temel muhasebe işlevi, 19 Nizam farkı.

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
- **Nasıl çalışır:** Silme yerine iptal; mizanda ikisi birbirini sıfırlar, denetimde ikisi de görünür.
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
- **Kurallar:** Ana hesaplar Tekdüzen Hesap Planına uygun olmalı; Alt hesap ana hesabın altında açılır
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

### Faturalar

#### Satış faturası

- **Amaç:** Satışı yasal fatura olarak düzenlemek ve muhasebeye işlemek.
- **Kim kullanır:** işletme sahibi, çalışan
- **Ne için:** Müşteriye fatura kesmek; Satışı cariye ve stoğa yansıtmak
- **Otomasyon:** KDV'yi satır bazında hesaplar; 120 / 600 / 391 fişini üretir; Stoğu düşer; Alıcı e-Fatura mükellefiyse e-Fatura, değilse e-Arşiv seçer
- **Yapay zekâ:** Önceki faturalardan müşteri, ürün ve fiyatı doldurur; doldurduğu alanları işaretler.
- **Kurallar:** Fatura teslimden itibaren 7 gün içinde düzenlenir; Geçerli KDV oranı dışında oran kabul edilmez; Fatura sınırının üstündeki satışta fatura zorunlu
- **Mevzuat:** VUK 229-232, VUK 231/5, KDVK 28, VUK GT 509, UBL-TR
- **Nasıl çalışır:** Tek form, e-belge türü alıcıya göre seçilir; kâğıt fatura modülü yok.
- **Yeri:** Faturalar > Yeni fatura (F2) · Faz 1 · çalışıyor

#### Alış ve gider faturası

- **Amaç:** Alınan faturayı gider veya stok olarak kaydedip KDV'sini indirime almak.
- **Kim kullanır:** işletme sahibi, çalışan, mali müşavir
- **Ne için:** Tedarikçi faturasını işlemek; İndirilecek KDV'yi doğru hesaba almak
- **Otomasyon:** Gider veya stok / 191 / 320 fişini üretir; Gelen e-Faturayı kendisi çeker
- **Yapay zekâ:** Faturanın içeriğine göre gider hesabını önerir; benzer faturalardan öğrenir.
- **Kurallar:** KDV indirimi için belge şartı; İndirim hakkı süresi; Binek oto ve finansman gideri kısıtlamaları
- **Mevzuat:** KDVK 29, 34, GVK 40, 68, GVK 41, KVK
- **Nasıl çalışır:** Gider hesabı önerisi kural + geçmiş + yapay zekâ sırasıyla; emin değilse sorar.
- **Yeri:** Faturalar ve e-Belgeler > Gelen · Faz 1 · çalışıyor

#### KDV tevkifatı

- **Amaç:** Tevkifata tabi işlerde KDV'nin doğru kısmını ayırmak ve sorumlu sıfatıyla beyanını sağlamak.
- **Kim kullanır:** işletme sahibi, mali müşavir
- **Ne için:** Tevkifatlı satış faturası kesmek; Tevkifatlı alışı 2 No.lu KDV'ye yansıtmak
- **Otomasyon:** İş türüne göre tevkifat oranını tablodan bulur; Tevkifat tutarını ayrı hesapta izler
- **Yapay zekâ:** Fatura içeriğinden tevkifata tabi olabilecek işi fark eder ve uyarır.
- **Kurallar:** Oran iş türüne göre KDV GUT tablosundan; Tevkifat sınırının altındaki işlemde uygulanmaz
- **Mevzuat:** KDVK 9, KDV GUT
- **Nasıl çalışır:** Tevkifat tablosu kural motorunda; iş türü kodu faturada saklanır.
- **Yeri:** Faturalar > Yeni fatura > Tevkifat · Faz 2 · demoda, kodu yazılacak

#### Dövizli fatura

- **Amaç:** Dövizli işlemi TL karşılığıyla doğru kaydetmek ve kur farkını izlemek.
- **Kim kullanır:** işletme sahibi, mali müşavir
- **Ne için:** İhracat veya dövizli satış; Dövizli alışı TL'ye çevirmek
- **Otomasyon:** İşlem günü TCMB kurunu çeker ve saklar; Dönem sonu değerleme fişini önerir
- **Kurallar:** İşlem günü kuru ve TL karşılığı saklanır; Değerleme ayrı fişle yapılır
- **Mevzuat:** VUK 280, TCMB kuru
- **Nasıl çalışır:** Kur bir kez alınır, değiştirilemez; fark değerleme fişiyle oluşur.
- **Yeri:** Faturalar > Yeni fatura > Para birimi · Faz 2 · planlı

### Giderler ve Fişler

#### Belge yükleme ve okuma (fark)

- **Amaç:** Fiş, fatura, Z raporu, dekont ve ekstreyi elle yazmadan kayda çevirmek.
- **Kim kullanır:** işletme sahibi, çalışan, müşavir ofis çalışanı
- **Ne için:** Akaryakıt veya market fişini telefonla çekip atmak; Mali müşavire belge göndermek
- **Otomasyon:** Belge türünü kendisi tanır; Tarih, VKN, tutar, KDV oranlarını okur; JPG, PNG, PDF, XML, HTML ve Excel kabul eder
- **Yapay zekâ:** Görüntüden alanları okur, her alana güven skoru verir; düşük güvende kullanıcıya sorar.
- **Kurallar:** Okunan KDV oranı geçerli oranlardan biri olmalı; Doğrudan gider sınırı üstündeki demirbaş gider yazılmaz
- **Mevzuat:** VUK 229-232, KDVK 29, 34, VUK GT 588
- **Nasıl çalışır:** Önce yapılandırılmış veri (XML, QR), yoksa görüntü okuma; sonuç her zaman onaya düşer.
- **Yeri:** Giderler ve Fişler > Belge yükle · Faz 2 · demoda, kodu yazılacak

#### Belge gönderme kanalları (fark)

- **Amaç:** Belgenin işletmeden programa hangi yoldan olursa olsun kaybolmadan gelmesi.
- **Kim kullanır:** işletme sahibi, çalışan
- **Ne için:** Telefondan QR ile yüklemek; Belgeyi özel e-posta adresine iletmek; WhatsApp'tan atmak; Bilgisayardaki bir klasörü izletmek
- **Otomasyon:** Her kanaldan gelen belgeyi aynı onay kuyruğuna düşürür; Gece gelen e-Faturaları çeker
- **Kurallar:** Belge orijinaliyle saklanır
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
- **Yeri:** Giderler ve Fişler > Onay bekleyen · Faz 2 · demoda, kodu yazılacak

#### Belge işlem durumu (fark)

- **Amaç:** Hangi belgenin okunduğunu, okunamadığını ve hangi kanaldan geldiğini göstermek.
- **Kim kullanır:** işletme sahibi, müşavir ofis çalışanı
- **Ne için:** Okunamayan belgeyi yeniden çekmek; Kanal kullanımını görmek
- **Otomasyon:** Kanal ve durum bazında sayar; Okunamayanı sahibine geri bildirir
- **Nasıl çalışır:** Belge yaşam döngüsü: geldi, okundu, onaylandı, kaydedildi.
- **Yeri:** Giderler ve Fişler > İşlem durumu · Faz 2 · demoda, kodu yazılacak

#### Diğer belgeler arşivi (fark)

- **Amaç:** Sözleşme, bildirge, vergi levhası gibi kayıt gerektirmeyen belgeleri saklamak ve paylaşmak.
- **Kim kullanır:** işletme sahibi, mali müşavir
- **Ne için:** Kira sözleşmesini müşavirle paylaşmak; Belgenin özetini okumak
- **Otomasyon:** Belgeyi sınıflandırır; Saklama süresini hesaplar
- **Yapay zekâ:** Belgenin kısa özetini çıkarır, önemli tarihleri yakalar.
- **Kurallar:** VUK belgeleri 5 yıl, TTK ve SGK belgeleri 10 yıl saklanır
- **Mevzuat:** VUK 253, TTK, 5510
- **Nasıl çalışır:** Belge türüne göre saklama süresi kural tablosundan.
- **Yeri:** Giderler ve Fişler > Diğer belgeler · Faz 3 · demoda, kodu yazılacak

#### Gider şablonları (fark)

- **Amaç:** Tekrarlayan giderleri doğru hesap ve kısıtlamalarla tek tıkla kaydetmek.
- **Kim kullanır:** işletme sahibi, mali müşavir
- **Ne için:** Akaryakıt; Mutfak malzemesi; Kira; Elektrik ve su faturaları
- **Otomasyon:** Şablon hesabı, KDV'yi ve stopajı uygular; Binek otomobil gider kısıtlamasını hesaplar
- **Kurallar:** Binek otomobil giderlerinde kısıtlama; Kira ödemesinde stopaj
- **Mevzuat:** GVK 40, 68, GVK 94, KVK
- **Nasıl çalışır:** Şablon = hazır hesap + kural seti; mali müşavir firmaya özel şablon açabilir.
- **Yeri:** Giderler ve Fişler > Şablonlar · Faz 2 · demoda, kodu yazılacak

#### Çöp kutusu

- **Amaç:** Yanlışlıkla silinen taslağı geri almak.
- **Kim kullanır:** işletme sahibi, çalışan
- **Ne için:** Silinen taslak belgeyi geri getirmek
- **Otomasyon:** Süresi dolan taslakları temizler
- **Kurallar:** Yalnız taslaklar silinebilir; kesinleşmiş kayıt çöpe gitmez
- **Mevzuat:** VUK
- **Nasıl çalışır:** Taslak ile kesin kayıt ayrı tutulur.
- **Yeri:** Giderler ve Fişler > Çöp kutusu · Faz 2 · demoda, kodu yazılacak

### Cari Hesaplar

#### Cari hesaplar

- **Amaç:** Müşteri ve tedarikçi bazında alacak ve borcu izlemek.
- **Kim kullanır:** işletme sahibi, çalışan, mali müşavir
- **Ne için:** Kime ne borçlu olduğunu görmek; Ekstre göndermek; Excel'den cari aktarmak
- **Otomasyon:** VKN'den unvan ve adresi doldurur; Fatura ve tahsilatla bakiyeyi günceller
- **Kurallar:** Her cari bir alt hesaba bağlıdır (120 / 320)
- **Mevzuat:** MSUGT, KVKK
- **Nasıl çalışır:** Cari kart = alt hesap; bakiye her zaman defterden hesaplanır, ayrı tutulmaz.
- **Yeri:** Cari Hesaplar · Faz 1 · demoda, kodu yazılacak

#### Tahsilat takibi ve hatırlatma (fark)

- **Amaç:** Geciken alacağı bulup tahsil edilmesini kolaylaştırmak.
- **Kim kullanır:** işletme sahibi
- **Ne için:** Vadesi geçen faturaları görmek; Müşteriye nazik hatırlatma göndermek
- **Otomasyon:** Vadesi geçeni listeler; Yaşlandırma raporu çıkarır
- **Yapay zekâ:** Hatırlatma mesajı taslağı yazar; gönderim kullanıcı onayıyla.
- **Kurallar:** Şüpheli alacak sınırı ve şartları
- **Mevzuat:** VUK 323, VUK GT 588
- **Nasıl çalışır:** Vade + ödeme geçmişi; mesaj asla onaysız gönderilmez.
- **Yeri:** Ana Sayfa > Geciken tahsilat · Faz 3 · demoda, kodu yazılacak

### Kasa ve Banka

#### Banka hareketleri ve eşleştirme (fark)

- **Amaç:** Banka hareketlerini fatura ve cariyle eşleştirip toplu muhasebeleştirmek.
- **Kim kullanır:** işletme sahibi, mali müşavir, müşavir ofis çalışanı
- **Ne için:** Ekstreyi yükleyip ayın bankasını kapatmak; Kayıt gerektirmeyen hareketi yok saymak
- **Otomasyon:** Ekstre veya açık bankacılıktan hareket çeker; Tutar, tarih ve açıklamayla eşleştirir; Banka masrafını ana tutardan ayırır
- **Yapay zekâ:** Eşleşmeyen hareketin açıklamasından hesap önerir.
- **Kurallar:** Masraf ve komisyon ayrı satır; Eşleşme insan onayıyla kesinleşir
- **Mevzuat:** MSUGT, KDVK 29, 34
- **Nasıl çalışır:** Kural (açıklama eşleştirme) > geçmiş > yapay zekâ; toplu onay.
- **Yeri:** Kasa ve Banka > Hareketler · Faz 2 · demoda, kodu yazılacak

#### Virmanlar

- **Amaç:** Kendi hesaplar arası para transferini iki ucuyla doğru kaydetmek.
- **Kim kullanır:** işletme sahibi, mali müşavir
- **Ne için:** Bankadan kasaya para çekmek; Döviz hesabına transfer
- **Otomasyon:** İki ucu eşleştirir; Dövizli virmanda TCMB kuru ve kur farkını hesaplar
- **Kurallar:** Virman gelir veya gider değildir
- **Mevzuat:** VUK 280, TCMB kuru
- **Nasıl çalışır:** İki hareket tek fişte, ara hesap kullanmadan.
- **Yeri:** Kasa ve Banka > Virmanlar · Faz 2 · demoda, kodu yazılacak

#### Banka eşleştirme kuralları (fark)

- **Amaç:** Tekrarlayan banka hareketlerini kullanıcının tanımladığı kurala göre otomatik hesaba atmak.
- **Kim kullanır:** mali müşavir, işletme sahibi
- **Ne için:** "POS komisyonu" geçen her hareketi 780'e atmak
- **Otomasyon:** Açıklamaya göre hesabı seçer
- **Mevzuat:** MSUGT
- **Nasıl çalışır:** Kullanıcı kuralı her zaman yapay zekâ önerisinden önce gelir.
- **Yeri:** Kasa ve Banka > Kurallar · Faz 2 · demoda, kodu yazılacak

#### Kasa, banka hesapları ve fiş serileri

- **Amaç:** Kasa, banka ve döviz hesaplarını ve belge numaralarını yönetmek.
- **Kim kullanır:** işletme sahibi, mali müşavir
- **Ne için:** Yeni banka hesabı açmak; Fiş serisi ve numarasını belirlemek
- **Otomasyon:** Hesaba alt hesap açar; Numarayı sırayla verir
- **Kurallar:** Belge numarası atlamaz ve tekrar etmez
- **Mevzuat:** VUK 229-232, MSUGT
- **Nasıl çalışır:** Numara bulutta kesinleşir, çevrimdışında geçici numara verilir.
- **Yeri:** Kasa ve Banka > Hesaplar · Faz 1 · demoda, kodu yazılacak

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
- **Yeri:** Stok · Faz 2 · demoda, kodu yazılacak

### Raporlar

#### Mizan, gelir tablosu, bilanço

- **Amaç:** İşletmenin mali durumunu resmî tablolar halinde göstermek.
- **Kim kullanır:** mali müşavir, işletme sahibi
- **Ne için:** Ay sonunda mizan almak; Yıl sonu bilanço ve gelir tablosu; Bankaya mali tablo vermek
- **Otomasyon:** Defterden anında hesaplar; Mizanın dengede olup olmadığını kontrol eder
- **Kurallar:** Ters kayıtlar dahil tüm fişler toplanır
- **Mevzuat:** MSUGT, VUK 177
- **Nasıl çalışır:** Raporlar ayrı veri tutmaz, her zaman defterden üretilir.
- **Yeri:** Raporlar > Muhasebe · Faz 1 · çalışıyor

#### Gelir-gider ve nakit akış

- **Amaç:** İşletme sahibine ne kazandığını ve parasının nereye gittiğini sade göstermek.
- **Kim kullanır:** işletme sahibi
- **Ne için:** Bu ay ne kadar sattım; Nakit ne zaman sıkışır
- **Otomasyon:** Aylık satış, gider, tahsil edilecek, tahmini KDV kartları; 30 günlük nakit tahmini
- **Yapay zekâ:** Vadeler ve geçmişe bakarak nakit tahmini ve yorum üretir.
- **Nasıl çalışır:** Ana Sayfada en çok sorulan dört sayı; ayrıntı raporlarda.
- **Yeri:** Ana Sayfa ve Raporlar · Faz 3 · demoda, kodu yazılacak

#### Dijital denetim (fark)

- **Amaç:** Beyannameden önce cezaya yol açabilecek hataları yakalamak.
- **Kim kullanır:** mali müşavir, müşavir ofis çalışanı
- **Ne için:** Ay kapanmadan kontrol; Eksik veya hatalı belgeyi bulmak
- **Otomasyon:** Sıra no atlaması; Alış-satış ve KDV oranı uyumu; Tevkifat kontrolü; 7 gün fatura süresi; Mükerrer belge
- **Yapay zekâ:** Bulduğu her sorunu sade dille açıklar ve çözüm önerir.
- **Kurallar:** Fatura 7 gün içinde; NACE koduna göre KDV oranı kontrolü
- **Mevzuat:** VUK 231/5, VUK 353, KDVK 9, KDVK 28
- **Nasıl çalışır:** Kontroller kural tablosundan çalışır; her kontrolün mevzuat kaynağı gösterilir.
- **Yeri:** Raporlar > Dijital denetim · Faz 3 · demoda, kodu yazılacak

### Vergi

#### KDV hesabı ve listeleri

- **Amaç:** KDV beyannamesine esas tutarları ve listeleri hazırlamak.
- **Kim kullanır:** mali müşavir, işletme sahibi
- **Ne için:** Bu ay ne kadar KDV ödeneceğini görmek; KDV indirim listesi; Tevkifatlı satış listesi
- **Otomasyon:** 391 ve 191 hesaplarından aylık KDV'yi hesaplar; İndirim listesini çıkarır
- **Kurallar:** İndirilecek KDV belge ve süre şartına bağlı
- **Mevzuat:** KDVK, KDVK 29, 34, KDVK 9, KDV GUT
- **Nasıl çalışır:** Liste formatları GİB'in beklediği alanlarla.
- **Yeri:** Raporlar > Vergi · Faz 3 · demoda, kodu yazılacak

#### Ba-Bs ve fatura bilgileri

- **Amaç:** Ba-Bs bildirimlerini ve fatura bilgileri listesini hazırlamak.
- **Kim kullanır:** mali müşavir
- **Ne için:** Ay sonu Ba-Bs hazırlığı; Karşı tarafla mutabakat
- **Otomasyon:** Cari ve fatura bazında sınırı aşanları toplar
- **Kurallar:** Bildirim sınırı ve kapsamı tebliğe göre
- **Mevzuat:** Ba-Bs
- **Nasıl çalışır:** Sınır kural tablosunda; e-belgeyle bildirimi kalkan işlemler ayrıca işaretlenir.
- **Yeri:** Raporlar > Vergi > Ba-Bs özeti · Faz 3 · demoda, kodu yazılacak

#### Vergi hesaplayıcıları (fark)

- **Amaç:** Sık sorulan vergi hesaplarını kurala uygun ve kaynağıyla yapmak.
- **Kim kullanır:** mali müşavir, işletme sahibi
- **Ne için:** Gelir vergisi hesabı; Finansman gider kısıtlaması; Binek otomobil gider kısıtlaması
- **Otomasyon:** Yılın tarifesini ve sınırlarını kural tablosundan alır
- **Kurallar:** Tarife ve sınırlar ilgili yılın değeriyle
- **Mevzuat:** GVK 103, GVK 41, GVK 40, 68, KVK
- **Nasıl çalışır:** Hesaplayıcı defterle aynı kural motorunu kullanır.
- **Yeri:** Raporlar > Hesaplayıcılar · Faz 3 · demoda, kodu yazılacak

#### e-Defter ve Defter Beyan Sistemi

- **Amaç:** Yasal defterleri GİB'e uygun biçimde oluşturmak ve süresinde beratlamak.
- **Kim kullanır:** mali müşavir
- **Ne için:** Aylık e-Defter berat yüklemesi; İşletme defteri tutanlarda DBS kaydı
- **Otomasyon:** Berat takvimini izler ve uyarır; Berat sonrası dönemi kilitlemeyi önerir
- **Kurallar:** Berat yükleme süreleri ve uzatmalar; Defter türü (işletme / bilanço) sınırlara göre
- **Mevzuat:** e-Defter GT, DBS, VUK 177
- **Nasıl çalışır:** Doğrudan veya mali müşavirin programı üzerinden; çift yükleme engellenir.
- **Yeri:** Mali Müşavirim ve Müşavir Paneli > Dönem kontrol · Faz 4 · planlı

### e-Belgeler

#### e-Fatura, e-Arşiv ve diğer e-belgeler

- **Amaç:** Elektronik belgeleri entegratör üzerinden göndermek ve almak.
- **Kim kullanır:** işletme sahibi, çalışan, mali müşavir
- **Ne için:** e-Fatura göndermek; Gelen faturaları toplu kabul etmek; Kontör takibi
- **Otomasyon:** Her gece son 10 günün faturalarını çeker (GİB portalı e-Arşiv dahil); Gönderimi tekrar dener, çift göndermez
- **Kurallar:** UBL-TR formatı ve GİB doğrulama kuralları; e-Belge zorunluluk kapsamı
- **Mevzuat:** VUK GT 509, VUK mük. 242, UBL-TR, Özel entegratör
- **Nasıl çalışır:** Tek entegratör adaptörü; birden fazla entegratörden çekim; her belge GİB şemasıyla doğrulanır.
- **Yeri:** e-Belgeler · Faz 2 · demoda, kodu yazılacak

### Mali Müşavir

#### Mali Müşavirim (fark)

- **Amaç:** İşletmenin, mali müşavirinin istediklerini görmesi ve hızlı yanıtlaması.
- **Kim kullanır:** işletme sahibi
- **Ne için:** Eksik belge isteğini görmek; Aktarım durumunu takip etmek; Müşavire mesaj atmak
- **Otomasyon:** Eksik belge isteğini bildirime çevirir
- **Mevzuat:** KVKK
- **Nasıl çalışır:** İşletme ile müşavir aynı veriyi görür; e-posta ve telefon trafiği azalır.
- **Yeri:** Mali Müşavirim · Faz 3 · demoda, kodu yazılacak

#### Müşavir paneli ve mükellefler (fark)

- **Amaç:** Mali müşavirin tüm mükelleflerini tek ekrandan yönetmesi.
- **Kim kullanır:** mali müşavir, müşavir ofis çalışanı
- **Ne için:** Mükellef eklemek; Mükellef × ay durumunu görmek; Toplu rapor almak; Ofis çalışanına mükellef atamak
- **Otomasyon:** Excel'den toplu mükellef ekler; TÜRMOB KPS ile bilgileri günceller; Hangi mükellefin hangi ayı eksik gösterir
- **Kurallar:** Mükellef sayısı sınırsız; Çalışan yalnız atandığı mükellefi görür
- **Mevzuat:** KVKK
- **Nasıl çalışır:** Ofis = çalışanlar + atamalar + şubeler; yetki rol bazlı.
- **Yeri:** Müşavir Paneli > Mükellefler, Dönem kontrol, Ofis · Faz 3 · demoda, kodu yazılacak

#### Muhasebe programına aktarım (fark)

- **Amaç:** Kayıtları mali müşavirin kullandığı programa hatasız aktarmak.
- **Kim kullanır:** mali müşavir, müşavir ofis çalışanı
- **Ne için:** Luca, Zirve, Logo, Mikro, ETA veya DBS'ye aktarmak; Hatalı aktarımı yeniden göndermek
- **Otomasyon:** Aynı günün faturalarını tek fişte birleştirebilir; Hesap planı çakışmasını önceden kontrol eder; Aktarılanı işaretler, tekrar aktarmaz
- **Kurallar:** Hedef programın hesap planıyla uyum
- **Mevzuat:** MSUGT, DBS
- **Nasıl çalışır:** Her hedef program için ayrı adaptör; aktarım denetim izine yazılır.
- **Yeri:** Müşavir Paneli > Aktarım · Faz 4 · demoda, kodu yazılacak

#### Yapay zekâ onay ayarları (fark)

- **Amaç:** Mali müşavirin, asistanın hangi kayıtları kendi başına onaylayabileceğini sınırlaması.
- **Kim kullanır:** mali müşavir
- **Ne için:** Mükellef bazında alış ve satış limiti koymak; Anormal tutarda durdurmak
- **Otomasyon:** Limit içindeki ve güveni yüksek belgeyi otomatik onaylar; Anormal tutarı insana yönlendirir
- **Yapay zekâ:** Kendi güvenini ölçer; eşik altındaysa onaya bırakır.
- **Kurallar:** Varsayılan: otomatik onay kapalı; Her otomatik onay AI onay raporunda görünür
- **Mevzuat:** VUK
- **Nasıl çalışır:** Limit + güven skoru + anormallik kontrolü üçü birden sağlanmalı.
- **Yeri:** Müşavir Paneli > AI onay ayarları · Faz 3 · demoda, kodu yazılacak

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
- **Yeri:** Sağ panel (her ekranda) · Faz 3 · demoda, kodu yazılacak

#### Süre ve mevzuat uyarıları (fark)

- **Amaç:** Yasal süreleri ve kural değişikliklerini kullanıcı cezaya düşmeden haber vermek.
- **Kim kullanır:** işletme sahibi, mali müşavir
- **Ne için:** Fatura süresi dolmak üzere; Beyan ve berat tarihi yaklaşıyor; Yeni tebliğ çıktı
- **Otomasyon:** Resmî Gazete ve GİB duyurularını takip eder; Süreleri kural tablosundan hesaplar; Bildirim zilinde gösterir
- **Yapay zekâ:** Yeni düzenlemenin işletmeyi etkileyip etkilemediğini özetler; kural tablosuna geçmeden önce insan onayı ister.
- **Kurallar:** Yeni kural doğrulanmadan uygulanmaz
- **Mevzuat:** VUK 231/5, e-Defter GT, VUK GT 509
- **Nasıl çalışır:** İzleme otomatik, kural değişikliği onaylı.
- **Yeri:** Bildirimler ve Ayarlar > Asistan · Faz 3 · demoda, kodu yazılacak

### Ayarlar ve Güvenlik

#### Firma ve şube bilgileri

- **Amaç:** Firmanın vergi kimliğini, defter türünü ve e-belge durumunu doğru tanımlamak.
- **Kim kullanır:** işletme sahibi, mali müşavir
- **Ne için:** İlk kurulum; Şube eklemek; NACE kodu ve defter türünü girmek
- **Otomasyon:** VKN ile bilgileri doldurur (GİB / TÜRMOB KPS); Ciroya göre defter türü sınırına yaklaşınca uyarır
- **Kurallar:** Defter türü bilanço esası sınırlarına göre; NACE koduna göre KDV oranı kontrolü
- **Mevzuat:** VUK 177, VUK GT 509
- **Nasıl çalışır:** Firma bilgisi tüm kuralların girdisidir; değişiklik denetim izine yazılır.
- **Yeri:** Ayarlar > Firma, Şubeler · Faz 1 · demoda, kodu yazılacak

#### Kullanıcılar ve roller

- **Amaç:** Herkesin yalnızca işi kadar yetkiyle çalışması.
- **Kim kullanır:** işletme sahibi, mali müşavir
- **Ne için:** Kasiyer eklemek; Mali müşaviri davet etmek; Salt okunur kullanıcı
- **Otomasyon:** Rol dışı işlemi engeller
- **Kurallar:** Roller: işletme sahibi, çalışan, mali müşavir, salt okunur; Kullanıcı sayısı sınırsız
- **Mevzuat:** KVKK
- **Nasıl çalışır:** Yetki kontrolü defter çekirdeğinde, arayüzde değil.
- **Yeri:** Ayarlar > Kullanıcılar · Faz 1 · çalışıyor

#### Güvenlik, yedek ve KVKK

- **Amaç:** Verinin kaybolmamasını, çalınmamasını ve yasal sürece uygun saklanmasını sağlamak.
- **Kim kullanır:** işletme sahibi, mali müşavir
- **Ne için:** Yedekten geri dönmek; İki adımlı giriş; Kişisel veri talebine cevap vermek
- **Otomasyon:** Saatlik yerel, gecelik bulut yedeği; Aylık geri yükleme testi; Saklama süresi dolmadan silmeyi engeller
- **Kurallar:** Kişisel veri şifreli ve Türkiye'de; Saklama: VUK 5 yıl, TTK ve SGK 10 yıl
- **Mevzuat:** KVKK, VUK 253, TTK, 5510
- **Nasıl çalışır:** Yedek her gün doğrulanır; geri yükleme testi başarısızsa uyarı.
- **Yeri:** Ayarlar > Güvenlik · Faz 2 · demoda, kodu yazılacak

#### Bağlantılar ve uygulamalar (fark)

- **Amaç:** Programı entegratör, banka, muhasebe programı ve diğer araçlarla bağlamak; her cihazdan erişmek.
- **Kim kullanır:** işletme sahibi, mali müşavir
- **Ne için:** Entegratör bağlamak; Banka bağlamak; API anahtarı almak; Telefona uygulamayı kurmak
- **Otomasyon:** Bağlantı koptuğunda uyarır; Masaüstü çevrimdışı çalışır, bağlanınca eşitler
- **Kurallar:** Belge numarası ve yevmiye sırası bulutta kesinleşir
- **Mevzuat:** Özel entegratör, KVKK
- **Nasıl çalışır:** Masaüstü ana ürün (yerel veritabanı), bulut eşitleme; mobil ve web ek kanal.
- **Yeri:** Ayarlar > Bağlantılar, Uygulamalar · Faz 2 · demoda, kodu yazılacak

#### Abonelik ve kontör

- **Amaç:** Planı, kontör bakiyesini ve yenilemeyi göstermek.
- **Kim kullanır:** işletme sahibi, mali müşavir
- **Ne için:** Kontör almak; Plan değiştirmek
- **Otomasyon:** Kontör azalınca uyarır
- **Nasıl çalışır:** Fiyat modeli henüz belirlenmedi (en sona bırakıldı).
- **Yeri:** Ayarlar > Abonelik · Faz 5 · demoda, kodu yazılacak

## Mevzuat listesi

Hiçbiri henüz resmî metinle doğrulanmadı.

| Kısa | Düzenleme | Programda belirlediği |
| --- | --- | --- |
| VUK | 213 sayılı Vergi Usul Kanunu | Defter tutma, belge düzeni, değerleme, saklama ve cezalar |
| VUK 177 | VUK madde 177 | Bilanço esasına tabi olma sınırları (işletme defteri mi bilanço mu) |
| VUK 229-232 | VUK madde 229-232 | Fatura tanımı, zorunlu bilgileri ve fatura düzenleme sınırı |
| VUK 231/5 | VUK madde 231/5 | Faturanın teslimden itibaren 7 gün içinde düzenlenmesi |
| VUK 253 | VUK madde 253 | Defter ve belgelerin 5 yıl saklanması |
| VUK 323 | VUK madde 323 | Şüpheli alacak karşılığı |
| VUK 353 | VUK madde 353 | Belge düzenini bozan durumlarda özel usulsüzlük cezası |
| VUK mük. 242 | VUK mükerrer madde 242 ve 257 | Elektronik belge, defter ve kayıt düzenleme yetkisi |
| VUK 280 | VUK madde 280 | Dövizli işlemlerin değerlemesi ve kur farkı |
| VUK GT 509 | VUK Genel Tebliği Sıra No 509 | e-Fatura, e-Arşiv, e-İrsaliye, e-SMM, e-Müstahsil zorunlulukları ve uygulama esasları |
| VUK GT 588 | VUK Genel Tebliği Sıra No 588 | 2026 yılı had ve tutarları (fatura sınırı, doğrudan gider, şüpheli alacak vb.) |
| Ba-Bs | VUK Genel Tebliği Sıra No 396 ve değişiklikleri | Mal ve hizmet alış-satış bildirim formları (Ba-Bs) |
| e-Defter GT | Elektronik Defter Genel Tebliği (Sıra No 1) ve e-Defter uygulama kılavuzları | e-Defter oluşturma, berat yükleme süreleri ve saklama |
| DBS | Defter Beyan Sistemi düzenlemeleri | İşletme defteri ve serbest meslek kazanç defteri tutanların kayıt ve beyan sistemi |
| UBL-TR | GİB UBL-TR 1.2.1 paket ve kılavuzları | e-Fatura ve e-Arşiv XML formatı, doğrulama kuralları, yuvarlama |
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
