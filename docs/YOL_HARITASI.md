# Denk: Yol haritası ve ana iş listesi

Son güncelleme: 11 Aralık 2026 (gece). Bu dosya projenin ana takip listesidir. İşler buradaki numara sırasıyla ilerler; biten iş işaretlenir, yeni iş doğru yere eklenir.

İşaretler: ✅ bitti · 🟡 kısmen var · ⛔ yok · 👤 sizin yapmanız ya da karar vermeniz gereken iş · 🤖 benim (Claude) yapacağım iş

---

## 1. Şimdiye kadar tamamlananlar (sırayla)

| Tarih | İş |
|---|---|
| 24 Kas | Rakip ve pazar araştırması (Mihsap, Robom, Paraşüt, Logo, Luca, Zirve, Mikro, BizimHesap, KolayBi', NOP, DefterAsist), interaktif pano |
| 28 Kas | Arayüz demosu (Lezzet Durağı Kafe örneği), GitHub + Netlify yayını; Mihsap'ın 70 özelliği ve 3 hesaplayıcısı demoya eklendi |
| 29 Kas | Muhasebe Altyapı Rehberi; programın "kendi amacını bilen" bilgi katmanı (amaç, 62 hizmet, mevzuat, kaynaklar, araştırma kuyruğu, rakip karşılıkları) |
| 30 Kas | **Faz 1:** çift taraflı defter çekirdeği, yerel veritabanı, firma, cari, kasa ve banka kartları |
| 1 Ara | Canlı TCMB döviz kuru (PR 1) |
| 1 Ara | **Faz 2:** satış/alış faturası, serbest meslek makbuzu, gider şablonları, belge onay kuyruğu (mükerrer kontrolü, öğrenme, otomatik onay, çöp kutusu), UBL-TR e-Fatura dosyası, virman, çek-senet, POS ve kredi kartı, dönem sonu döviz değerlemesi, teklif-sipariş-irsaliye, Excel içe/dışa aktarım, bildirimler, kısayollar, şifreli yedek, KVKK maskeleme |
| 1 Ara | **Faz 3:** KDV beyanı ve mahsup, muhtasar/stopaj, Ba-Bs, vergi takvimi, hesaplayıcılar (gelir vergisi, finansman gideri, binek oto), sabit kıymet ve amortisman, bilanço ve gelir tablosu, tahsilat ve yaşlandırma, nakit akışı tahmini, dijital denetim, belge arşivi ve saklama süresi, asistan, süre ve mevzuat uyarıları, müşavir paneli, talep ve mesajlar, destek merkezi |
| 1 Ara | **Faz 4:** e-Defter (yevmiye ve kebir dosyaları, ön kontrol), geçici ve yıllık beyan taslakları, enflasyon düzeltmesi motoru, müşavir programlarına (Luca, Zirve, Logo, Mikro, ETA) aktarım |
| 1 Ara | **Faz 5:** bordro (asgari ücret istisnası, kümülatif vergi, tahakkuk ve muhtasar kaydı), yerel geliştirici API'si, deneme verisi, abonelik iskeleti (fiyatsız) |
| 2 Ara | Bilgi katmanı genişletildi, "Sorulacaklar" listesi (PR 2) |
| 6 Ara | Asistan resmî Anthropic bağlantısıyla; masaüstü program başladı (Tauri kabuğu, yerel motor, ilk 6 ekran); kullanıcı girişi ve iki adımlı giriş; KVKK modülü (envanter, başvuru, veri ihlali 72 saat); mali müşavir örnek işlem seti sınavı; e-Belge çift gönderim koruması; motor tek dosya kurulum paketi; gecikme zammı ve tevkifat düzeltmeleri (PR 3) |
| 7 Ara | Veritabanı şifrelemesi (AES-256, kurtarma anahtarı, şifreli yedek); Nilvera (birincil) ve NES (yedek) e-Belge bağlantıları (PR 4) |
| 7 Ara | Bulut seçimi Huawei Cloud Türkiye (PR 5); bulut katmanı: uçtan uca şifreli eşitleme, müşavir daveti, kurtarma (PR 6) |
| 9 Ara | Bulut programa bağlandı; ürün adı **Denk** (PR 7) |
| 9 Ara | e-Defter GİB uyumluluk şartı ve berat süreleri, defter sınıfı değiştirme (VUK 177-180), asgari kurumlar vergisi istisnaları, irsaliye gününde stok çıkışı seçeneği (PR 8) |
| 9 Ara | Nilvera ve NES'e iş ortaklığı e-postaları gönderildi; NES test ortamı açıldı ve **gerçek testte 10/10 adım geçti** |
| 9 Ara | GİB e-Defter uyumluluk başvuru taslağı (dilekçe, tanıtım raporu) hazırlandı; sabah durum raporu kuruldu |
| 9 Ara | e-Defter yevmiye, kebir, envanter dosyaları GİB'in resmî paketine göre, yerel kural denetimi ([PR 9](https://github.com/ezggggii/denk/pull/9), birleşti) |
| 9 Ara | e-Defter imzası ve beratı: yevmiye, büyük defter ve envanter mali mühürle imzalanıyor (XAdES), YB/KB/EB beratları GİB paketine göre üretilip denetleniyor; doğrulayıcımız GİB'in gerçek imzalı örnek beratını doğruluyor (iş 2) |
| 9 Ara | NES gerçek testinde bulunan hataların düzeltmesi: e-Arşiv gönderim şekli, mükerrer kodu, alıcı posta kutusu seçimi, Türkiye saati ([PR 10](https://github.com/ezggggii/denk/pull/10), birleşti) |
| 9 Ara | e-İrsaliye, e-Serbest Meslek Makbuzu ve e-Müstahsil Makbuzu üretimi (GİB kurallarıyla denetleniyor), müstahsil makbuzu kesintileri ve yevmiye kaydı, NES ve Nilvera'ya gönderim (iş 3). NES test ortamında canlı denendi: e-İrsaliye ve e-SMM kabul edildi ve teslim oldu; e-MM'de yalnız SMS sağlayıcı kodu bekleniyor |
| 10 Ara | **Önemli düzeltme:** Ba-Bs formları Eylül 2024'ten beri verilmiyor (VUK GT 565, Resmî Gazete 25.09.2024). Program artık bu dönemler için Ba-Bs listesi çıkarmıyor ve vergi takviminden Ba-Bs gününü kaldırdı; eski dönemler için liste duruyor. Bordro prim oranları, imalat indirimi ve damga vergisi kanun metniyle tuttu; KDV tevkifat tablosu 3 türden 17 hizmet türüne çıktı; e-İrsaliye zorunluluğu tebliğe göre düzeltildi (eşiği aşan firma izleyen yılın 1 Temmuz'undan zorunlu, önceden uyarılıyor) (iş 11) |
| 10 Ara | Otomatik güncelleme ve dört işletim sistemi için kurulum paketi üreten sürüm iş akışı; imza ve sertifikalar eklenince imzalı dağıtım (iş 12) |
| 10 Ara | Kural tablolarının çoğu Resmî Gazete ve Mevzuat Bilgi Sistemi metniyle karşılaştırıldı, hepsi tuttu; 2027'de yürürlüğe girecek yeni e-belge tebliği (VUK GT 598) bulundu (iş 11, devam) |
| 10 Ara | Claude gibi yapay zekâ uygulamaları Denk verisini yalnız okuyarak sorgulayabiliyor (MCP; varsayılan kapalı, sahip KVKK onayıyla açar); vergi numarasından e-Fatura kaydı ve unvan bulunuyor (iş 10) |
| 10 Ara | Çoklu depo ve aktarım, seri numarası ve lot takibi, fiyat listeleri, masraf merkezi ve bütçe (iş 8) |
| 10 Ara | Banka ekstresi PDF, Excel, CSV, MT940 ve camt.053 olarak yüklenebiliyor: sütunlar ve banka kendiliğinden bulunuyor, her satırın bakiyesi kontrol ediliyor, yanlış hesaba yükleme engelleniyor (iş 6) |
| 10 Ara | Fiş ve fatura fotoğrafı, PDF ve taranmış PDF bilgisayarda okunup onay kuyruğuna düşüyor: önce GİB karekodu, sonra PDF metni, en son Türkçe OCR; belge internete gönderilmiyor, her okumaya güven puanı veriliyor (iş 5) |
| 10 Ara | Gelen e-Faturalar her gece kendiliğinden çekilip onay kuyruğuna düşüyor (kaçırılan gece açılışta, hatada artan aralıkla tekrar); alıcının birden çok posta kutusu varsa seçim cari kartta saklanıyor; deneme firmasında GİB test VKN'leri kabul ediliyor (iş 4) |
| 10 Ara | Eksik ekranlar açıldı (iş 19): Faturalar, Stok, Vergi & Beyanname, Belge onayı, Personel & Bordro, Mali Tablolar, Mali Müşavirim (talepler, mesajlar, Luca/Zirve/Logo/Mikro/ETA aktarımı), cari ayrıntısı ve e-Fatura posta kutusu seçimi; müşavir ofisi için Mükellefler paneli (dönem kontrol tablosu, çalışan atama) |
| 10 Ara | Ekranlar gözden geçirildi (iş 20): menü alışılmış gruplamaya göre düzenlendi; Kasa & Banka'dan tahsilat, ödeme, virman, banka ekstresi yükleme ve hareket onayı; Hesap Bakiyeleri'nde alt hesaplar ve hesap hareketleri; Ayarlar'da firma bilgileri, kullanıcılar ve e-Belge entegratör bağlantısı |
| 10 Ara | Mali müşavir ofisi gerçek kullanıma hazır: mükellefin defteri davet koduyla ve mükellefin onayıyla müşavirin bilgisayarına şifreli gelir, tablodan deftere geçilir, müşavirin kaydı mükellefe döner (iş 19 kalanı) |
| 10 Ara | Mali mühür kartı bağlantısı: masaüstü program karttaki sertifikayı görür, PIN'le kartta imza attırır ve imzayı doğrular; e-Defter imzası bunu kullanır (iş 2 kalanı) |
| 10 Ara | Bilgisayar kapalıyken çalışma (iş 31): isteğe bağlı "bulut çalışanı" firmaya müşavir bilgisayarı gibi davetle katılır ve gelen e-Fatura gece çekimini, gönderilemeyen e-Belgelerin yeniden gönderimini, TCMB kurunu ve süre hatırlatmalarını yapar; sonuçlar eşitlemeyle bilgisayara gelir. Entegratör API anahtarı yalnız çalışanın açabileceği biçimde mühürlenip gider. Bilgisayar açıkken aynı işleri yapmaz, çalışana ulaşılamazsa yedek olarak yapar. Cihazda kalması zorunlu işler listelendi |
| 11 Ara | Bulut güvenliği: sunucu (ya da onu ele geçiren) firma anahtarını değiştiremez (anahtar zinciri, davet kodunda doğrulama etiketi); bilgisayar kurtarılınca kaybolan eski bilgisayarın erişimi kapanır ve yeni anahtara geçilir, onaylı müşavir çalışmaya devam eder |
| 11 Ara | Geri alma yolları: yanlış onaylanan banka hareketi, çek/senedin yanlış adımı ve kasa/banka fişi ters kayıtla geri alınır (hiçbir fiş silinmez); başka biçimde indirilen ekstrede olası tekrar uyarısı; nakit akışında ödenmiş alış faturaları düşülüyor; büyük ayların e-Defteri parçalara bölünüyor; motor çökerse masaüstü program onu yeniden başlatıyor |
| 11 Ara | Planlı ve tekrarlayan satış faturası (aylık kira, abonelik; günü gelince kesilir, istenirse gece kendiliğinden kesilip gönderilir); tahsilat hatırlatması e-posta ve WhatsApp'ta taslak olarak açılıyor; gece 00:00-03:00 arası program artık doğru günü gösteriyor |
| 11 Ara | Bulut çalışanı tamamlandı (iş 31): bilgisayar kapalıyken planlı faturaları kendi fatura serisiyle (BLF/BLA) kesip gönderiyor; buluttaki kayıtlar ayrı numara aralığında tutulduğu için internetsiz bilgisayarla numara çakışmıyor; kapanan ayların e-Defter ön kontrolü bulutta yapılıp imza günü yaklaşınca hatırlatılıyor; çalışan da yedek anlık görüntü bırakıyor |
| 11 Ara | Belge onayında masraf merkezi seçimi ve satıcı başına öğrenme; fişteki ödeme şekli (nakit/kart) okunuyor, kartla ödenen fiş kasadan düşülmüyor (tek firma kartı varsa ona, yoksa seçilen hesap öğreniliyor); son kullanma tarihi yaklaşan ya da geçen lot için uyarı |
| 11 Ara | Trendyol bağlantısı: siparişler çekilip faturaya dönüşüyor (stoktan düşer, alacak Trendyol carisine geçer), iptal/iade uyarısı, ödeme başına satış-komisyon-kesinti-net ve bankaya gelen ödemenin kaydı; anahtarlar bilgisayarın kasasında. Gerçek hesapla denenmedi |
| 11 Ara | KDV beyannamesi e-Beyanname dosyası: Vergi ekranında "Dosyayı hazırla" ile GİB'e yüklenecek paket iniyor (mali müşavir yükleyip onaylar); dosya GİB'in kendi şemasıyla denetleniyor |
| 11 Ara | Geçici vergi beyannamesi dosyası (şahıs ve şirket, bilanço ve gelir tablosu ekleriyle); Z raporunda nakit/kart ayrımı; belge e-postası; WhatsApp'tan belge alma (çekirdek ve bulut sunucusu, mühürlü gelen kutusu) |
| 12 Ara | Muhtasar ve prim hizmet beyannamesi dosyası (vergi kesintileri ve sigortalı başına SGK bildirimi); SGK işe giriş ve işten çıkış bildirgesi dosyası; personel çıkışı ve SGK bilgileri |
| 11 Ara | Cariye göre otomatik tevkifat: cari kartında varsayılan iş türü ve belirlenmiş alıcı işareti; o cariye kesilen satış faturasında kaleme kendiliğinden gelir, kalemde değiştirilir ya da kaldırılır; fatura sınırı altında yine uygulanmaz |
| 11 Ara | Akıllı otomasyonlar (iş 32): 30.000 TL nakit sınırı bekçisi (ceza tahmini ve 5 iş günlük bildirim son günü), cari ve ürün kartından varsayılanlar (istisna kodu, para birimi, senaryo, stopaj; öneriler), kur farkı hesabı ve faturası, gelen faturada 8 günlük itiraz bekçisi, e-Arşiv göndermeden önce alıcı sorgusu ve e-Fatura eşiği izleme, SGK işe giriş/çıkış bildirgesi bekçisi, vergiden düşülemeyen giderlerin (ceza, gecikme zammı) 689'a ayrılması, ortak borcu (131) adat faizi ve faturası, e-tebligat ve itiraz süreleri takvimi. Hepsi uyarı kutusuna bağlı ve elle hesaplanmış testli |
| 11 Ara | KDV iade hazırlığı (iş 33): tevkifat ve ihracattan iade edilebilir tutar, devreden ve genel oran sınırı, 2 yıllık son gün, indirilecek KDV ve satış faturaları listeleri (CSV) |
| 11 Ara | Hepsiburada, n11 ve Amazon sipariş bağlantıları (iş 17): her biri ortak biçime çevrilip Trendyol'la aynı yoldan faturalanıyor; anahtarlar kasada. Amazon resmî modelden; Hepsiburada ve n11 uç adresleri resmî belgeyle karşılaştırılacak. Gerçek hesapla denenmedi |
| 11 Ara | Web ve mobil uygulama altyapısı (iş 16, R3): masaüstüyle aynı motor ve ekranlar, telefona kurulabilir uygulama, firma kodu ve parolayla giriş, webde yazılan kaydın masaüstüne gelmesi. Kullanıcı "yürürlüğe geçir" diyene kadar kapalı |
| 14 Ara | SGK teşvik hesabı (iş 13, R10): her çalışan için hazine indirimi, 6111 (genç, kadın, mesleki belgeli) ve 14857 (engelli) teşviklerinin uygunluğu ve işverene aylık etkisi; en uygunu öneriliyor, bilgi eksikse soruluyor. Seçilen teşvik bordroda işveren maliyetinden düşülüyor, şartı tutmayan teşvik uygulanmayıp uyarılıyor. Çalışan sayısı artışı geçmiş bordrolardan bulunuyor. Asgari ücret desteği (2025 ve 2026 tutarları) tahmini. Kanun metinleri Mevzuat Bilgi Sistemi'nden okundu |
| 14 Ara | Teslimlerde KDV tevkifatı (hurda, metal, demir-çelik, ağaç, pamuk-deri, diğer teslimler) ve ayrı çevre-bahçe kodu; 601-627 tevkifat kodlarının hepsi GİB'in güncel kod listesiyle (Temmuz 2026) karşılaştırıldı ve tuttu (iş 11) |

Rakamlarla bugün: 62 hizmet (61'i çalışan kodda, 1'i yalnız demoda), yaklaşık 170 otomatik test, yaklaşık 60 mevzuat kaydı, 31 araştırma maddesi (2'si kapandı, 4'ü sürüyor, 25'i açık).

---

## 2. Program şu an neler yapabiliyor (kısaca)

- **Defter:** Her işlemi çift taraflı kayda çevirir; yevmiye, kebir, hesap bakiyeleri, bilanço, gelir tablosu çıkarır. Kayıt silinmez, ters kayıtla düzeltilir; dönem kilitlenir; her değişikliğin kim tarafından yapıldığı saklanır. Bilanço, işletme hesabı ve serbest meslek defterini tutar.
- **Fatura ve belge:** Satış/alış faturası, iade, tevkifatlı ve dövizli fatura, serbest meslek makbuzu keser; UBL-TR e-Fatura dosyası üretir. Gelen XML ya da karekodlu belgeyi okur, mükerreri yakalar, hangi hesaba gideceğini önerir, düzeltmelerden öğrenir.
- **e-Belge:** Nilvera ve NES üzerinden e-Fatura ve e-Arşiv gönderir, gelen faturayı alır, aynı faturayı iki kez göndermez (NES gerçek testte doğrulandı).
- **Cari, kasa, banka, stok:** Cari ekstre, yaşlandırma, tahsilat hatırlatma; banka ekstresi (CSV) okuyup cariyle eşleştirme, masraf ayırma; virman, çek-senet, POS, kredi kartı; stok kartı, ortalama maliyet, teklif-sipariş-irsaliye.
- **Vergi:** KDV, muhtasar, Ba-Bs hazırlığı; geçici ve yıllık beyan taslağı, asgari kurumlar vergisi; vergi takvimi ve süre uyarıları; enflasyon düzeltmesi; amortisman; hesaplayıcılar. Tüm oran ve sınırlar tarihli kural tablolarında.
- **e-Defter:** Yevmiye, kebir ve envanter dosyalarını hazırlar ve kontrol eder. GİB onayı alınana kadar gönderim kodda kapalı.
- **Bordro:** Brütten nete hesap, asgari ücret istisnası, tahakkuk fişi ve muhtasara aktarım.
- **Müşavir:** Mükellef paneli, belge isteme ve mesajlaşma, AI onay limitleri, Luca/Zirve/Logo/Mikro/ETA'ya fiş aktarımı.
- **Güvenlik ve bulut:** Şifreli veritabanı ve yedek, giriş ve iki adımlı doğrulama, kullanıcı yetkileri, KVKK modülü; isteğe bağlı uçtan uca şifreli bulut eşitlemesi (sunucu veriyi okuyamaz).
- **Asistan:** "Bu ay ne kadar KDV öderim" gibi soruları veriden cevaplar, uyarı verir. KVKK nedeniyle yurt dışındaki yapay zekâya veri gönderimi satışa kadar kapalı; yerel cevaplar çalışıyor.
- **Masaüstü:** Tauri kabuğu; Ana Sayfa, Belgeler, Mali Müşavirim, Faturalar, Cari Hesaplar, Stok, Kasa & Banka, Hesap Bakiyeleri, Mali Tablolar, Vergi & Beyanname, Personel & Bordro, Ayarlar ekranları ve Asistan paneli. Mali müşavir ofisi için Mükellefler ekranı: mükellef defterleri bulut davetiyle gelir, tablodan deftere geçilir. Windows, Mac ve Linux için kurulum paketi otomatik deneniyor.

---

## 3. Rakiplerin yapıp Denk'in hâlâ yapamadığı işler

Bilgi katmanında (`src/bilgi/rakipler.ts`) rakiplerin 200'den fazla özelliğinin her biri bir Denk hizmetine bağlı ve testler bağsız özellik bırakmıyor. **Ama "bağlı" olması "tamamen çalışıyor" demek değil.** Kodu tek tek kontrol ettim; aşağıdakiler rakipte var, bizde eksik ya da yarım.

| # | Özellik | Kimde var | Denk'te durum | Ne eksik |
|---|---|---|---|---|
| R1 | Fiş/fatura **fotoğrafını** okuyup alanları doldurma (OCR) | Mihsap, Paraşüt, Robom, DefterAsist | ✅ | Fotoğraf (JPG, PNG), PDF (metinli ya da taranmış) ve XML okunuyor. Önce GİB karekodu, sonra PDF metni, en son bilgisayarda çalışan Türkçe OCR; belge dışarı gönderilmiyor. Okuma doğruluğu gerçek fişlerle ölçülmeli (el yazısı, buruşuk termal fiş zayıf kalabilir). |
| R2 | Telefondan QR ile, e-postayla, WhatsApp'tan belge gönderme | Mihsap | 🟡 | E-posta ve WhatsApp bağlantısı yazıldı (iş 14); hesaplar açılınca canlı deneme. |
| R3 | Mükellef için mobil ve web uygulama | Mihsap, Paraşüt, BizimHesap, Logo İşbaşı | 🟡 | Altyapı hazır (masaüstüyle aynı motor ve ekranlar, telefona kurulabilir); yürürlüğe geçir deyince açılır. Telefon ekranları arayüz çalışmasında. |
| R4 | Banka ekstresini **PDF**'ten okuma, bankalardan otomatik hareket çekme | Mihsap, Paraşüt, Luca | 🟡 | PDF, Excel, CSV, MT940 ve camt.053 ekstre okunuyor; banka IBAN'dan tanınıyor, bakiye satır satır kontrol ediliyor. Kalan: gerçek banka ekstreleriyle deneme ve açık bankacılık (lisanslı aracı ister). |
| R5 | Gelen e-Faturaları gece kendiliğinden çekme | Mihsap | ✅ | Her gece 02:30'da çekilip onay kuyruğuna düşüyor; bilgisayar kapalıysa açılışta yapılıyor. |
| R6 | GİB'e **e-Beyanname gönderme** (tek tıkla) | Luca, Zirve, Logo | 🟡 | KDV1, geçici vergi ve muhtasar ve prim hizmet dosyaları yazıldı (11-12 Aralık, GİB şemasıyla doğrulanıyor); doğrudan gönderim yok. |
| R7 | Defter Beyan Sistemi (DBS) bağlantısı | Mihsap, Luca | 🟡 | Okunur döküm var; resmî toplu yükleme biçimi araştırılmadı (araştırma 18). |
| R8 | e-Defter **berat alma ve mali mühürle imzalama** | Tüm e-Defter yazılımları | 🟡 | İmza ve berat yazıldı, GİB'in gerçek imzalı örneğiyle sınandı. Mühür kartına bağlantı (PKCS#11) yazıldı ve yazılım kartıyla denendi. GİB'e gerçek yükleme, mali mühür ve uyumluluk onayı gelince. |
| R9 | e-İrsaliye ve e-Müstahsil makbuzu düzenleme | Logo, Paraşüt, Luca, entegratörler | ✅ | Üç belge de üretiliyor ve denetleniyor; e-İrsaliye ve e-SMM NES test ortamında teslim oldu, e-MM SMS sağlayıcı kodunu bekliyor. |
| R10 | SGK e-Bildirge (APHB) dosyası, teşvikler, izin ve avans takibi | Luca, Logo, Mikro | 🟡 | 12 Aralık: aylık prim ve hizmet bildirimi muhtasar ve prim hizmet dosyasının içinde, SGK işe giriş/çıkış toplu yükleme dosyası yazıldı. 14 Aralık: teşvik uygunluk hesabı ve önerisi (05510, 06111, 14857, asgari ücret desteği). İzin ve avans takibi yok. |
| R11 | Çoklu depo, seri/lot takibi, fiyat listeleri | Logo GO 3, Mikro, Paraşüt | ✅ | Depolar ve aktarım, seri numarası ve lot (son kullanma tarihli, FEFO), cariye ve miktara göre fiyat listeleri. Ekranları arayüz işinde. |
| R12 | Masraf merkezi / proje bazlı raporlama, bütçe | Logo, Mikro | ✅ | Fiş satırı yüzdeyle merkezlere dağıtılır (yasal defter değişmez), kuralla otomatik atama, merkez kâr/zarar raporu, aylık bütçe ve sapma. |
| R13 | Paket programa aktarımın gerçek dosyalarla denenmesi | Mihsap | 🟡 | Luca/Zirve/Logo/Mikro/ETA şablonları genel bilgilerle yazıldı; gerçek programda denenmedi. |
| R14 | MCP bağlantısı (Claude gibi yapay zekâ araçlarının programa bağlanması) | Mihsap | ✅ | Salt okunur MCP sunucusu: varsayılan kapalı, sahip KVKK onayıyla açar, her okuma denetim kaydında (iş 10). |
| R15 | Z raporu ve yazar kasa (ÖKC) bağlantısı | Mihsap, Luca | 🟡 | Z raporu elle ya da kuyruktan giriliyor; cihaz bağlantısı yok (marka kararı sizde). |
| R16 | TÜRMOB KPS / GİB'den vergi numarası sorgulama | Mihsap, Luca | 🟡 | Kontrol hanesi + entegratörden e-Fatura kaydı ve unvan (iş 10). e-Fatura'ya kayıtlı olmayanın unvanı için resmî açık servis yok (GİB ekranı robot doğrulaması istiyor; TÜRMOB KPS yalnız meslek mensubuna). |
| R17 | Pazaryeri (Trendyol, Hepsiburada) ve e-ticaret bağlantısı | Paraşüt, BizimHesap | 🟡 | Trendyol yazıldı (11 Aralık): sipariş çekme, faturalama (alıcı carisi, stoktan düşme, alacağın Trendyol carisine aktarılması), iptal/iade uyarısı, hakediş (komisyon, kesinti, net ödeme) ve fatura bağlantısı bildirimi. Gerçek hesapla denenmedi; Hepsiburada sırada. |
| R18 | Müşteriye ödeme linki / sanal POS ile tahsilat | Paraşüt, KolayBi' | ⛔ | Yok. |
| R19 | Uygulama mağazalarından kurulum, otomatik güncelleme, imzalı kurulum dosyası | Mihsap, Paraşüt | 🟡 | Otomatik güncelleme (imzalı, kullanıcı onaylı) ve sürüm iş akışı yazıldı (iş 12); imza anahtarı, herkese açık güncelleme yeri, Apple ve Windows sertifikaları sizin kararınız (docs/DAGITIM.md). |
| R20 | Fatura, Stok, Vergi ve Bordro **ekranları** | Hepsi | ✅ | Ekranlar açıldı (iş 19, 20); birlikte inceleme 21. maddede. |

**Rakiplerde olmayıp bizde olanlar:** kendi defterimiz (paket programa ihtiyaç yok), işletme sahibinin günlük programı ile müşavir aracının tek yerde olması, internetsiz çalışan masaüstü, 7 gün fatura süresi ve defter sınıfı gibi yasal uyarılar, tahsilat takibi, fişlerde de toplu onay, sunucunun bile okuyamadığı şifreli bulut.

---

## 4. Kalan işler, öncelik sırasıyla

### A. Hemen

1. ✅ PR 9 ve PR 10 birleştirildi (9 Aralık).

### B. Altyapıyı bitirmek (önce bu)

2. ✅ e-Defter berat ve mali mühür imzası (9 Aralık). 10 Aralık gece: mali mühür kartına bağlantı yazıldı (masaüstü kabuğunda PKCS#11; AKİS ve SafeNet kitaplıkları kendiliğinden aranır, listede olmayanın yolu seçilir). Kart, sertifikalar ve geçerlilik Ayarlar > Mali mühür'de görünür; "Dene" kartta imza attırıp sertifikayla doğrular. PIN saklanmaz; yanlış anahtar ya da süresi geçmiş sertifikayla imza atılmaz. Yazılım kartı (SoftHSM) ile uçtan uca denendi. Kalan: gerçek mali mühürle deneme (şirket ve mühür gelince) ve GİB test ortamında yükleme (uyumluluk onayı gelince).
3. ✅ e-İrsaliye, e-Müstahsil, e-SMM belgelerinin üretimi ve gönderimi (9 Aralık, R9). NES canlı denemesinde e-İrsaliye ve e-SMM geçti. Kalan: e-Müstahsilde SMS sağlayıcısının geçerli kod listesi (NES'e soruldu) ve SMS hizmeti seçimi.
4. ✅ Gelen e-Fatura için gece otomatik çekim zamanlayıcısı (R5); posta kutusu seçimi ve deneme firması (test VKN) ayarı (10 Aralık).
5. ✅ Belge fotoğrafı ve PDF okuma (R1): bilgisayarda çalışan Türkçe OCR, karekod ve PDF okuma; kurulum paketinde Node'suz denendi (10 Aralık).
6. ✅ Banka ekstresi okuma (R4): PDF, Excel, CSV, MT940, camt.053; banka tanıma, bakiye kontrolü, aynı hareketin iki kez girmemesi (10 Aralık). Kalan: gerçek ekstrelerle deneme.
7. 🟡 e-Beyanname dosyası (KDV, muhtasar, geçici vergi) üretimi (R6). 11 Aralık: GİB kılavuzu indirildi; KDV1 dosyası (KDV1_45) yazıldı: vergi dairesi kodu, tevkifat kodları, fatura bazında tevkifat eki, ZIP paketi, Vergi ekranında indirme. Testler dosyayı GİB şemasıyla doğruluyor; gerçek siteye henüz yüklenmedi. 11 Aralık gece: geçici vergi dosyası da yazıldı (GGECICI_25 gerçek kişi, KGECICI_39 kurum; bilanço esası): önceki dönem ve stopaj mahsubu, kurumda yurt içi asgari geçici vergi, damga vergisi, ayrıntılı bilanço ve gelir tablosu GİB kodlarıyla; Vergi ekranında ikinci kart. İşletme defteri ve serbest meslek için henüz yok. Pilot 5 ilde geçici vergi 2026/3. dönemden beri yeni e-Beyan'da. 12 Aralık: muhtasar ve prim hizmet dosyası (MUHSGK_22) yazıldı: bordro ve stopaj kayıtlarından, sigortalı başına SGK satırıyla; Vergi ekranında üçüncü kart. İstanbul'da KDV yeni e-Beyan sisteminde; doğrudan gönderim şirket ve GİB onayı istiyor.
8. ✅ Stok genişletme: çoklu depo, seri/lot, fiyat listeleri (R11); masraf merkezi ve bütçe (R12) (10 Aralık).
9. ⏸️ DBS toplu yükleme biçimi (R7) ve paket program aktarımının gerçek dosyalarla denenmesi (R13). Bekliyor (10 Aralık): GİB'in DBS örnek Excel dosyası yalnız DBS'ye giriş yapınca indiriliyor (Mükellef > Muhasebe Bilgileri > Toplu Gider Belgesi Ekle); paket program aktarımı için de bir muhasebeciden gerçek dışa aktarım dosyası gerekiyor. Dosyalar gelince yapılır.
10. ✅ MCP sunucusu (R14), vergi numarası sorgulama (R16) (10 Aralık). Kalan: yurt dışı veri aktarımı için avukat görüşü; GİB'in e-Fatura listesinde olmayanların unvanı elle yazılıyor.
11. 🟡 Araştırma kuyruğundaki açık maddeleri resmî metinle kapatmak. 10 Aralık: Resmî Gazete ve Mevzuat Bilgi Sistemi metinleri bilgisayarınızdaki tarayıcıyla okunmaya başlandı. Gecikme zammı, KDV oranları, 2026 gelir vergisi tarifesi, binek oto sınırları, VUK tutarları ve cezaları, kâğıt fatura sınırı, asgari ücret, tevkifat (temizlik, yapım), kurumlar ve geçici vergi oranları, fatura süresi, saklama süreleri ve sabit tatiller resmî metinle tuttu (her satırda hangi metinle karşılaştırıldığı yazılı; "doğrulandı" işareti yine mali müşavir onayıyla açılır). Yeni bulgu: 1 Ocak 2027'den geçerli VUK GT 598. Ba-Bs'nin Eylül 2024'ten beri kaldırıldığı bulundu ve düzeltildi; bordro prim oranları (5510 ve 4447 sayılı kanunlar), imalat indirimi (2026 sonuna kadar 5 puan) ve damga vergisi tuttu; tevkifat tablosu KDV Genel Uygulama Tebliği'nin güncel metninden 17 hizmet türüyle tamamlandı. e-İrsaliye eşiği ve geçiş günü tebliğle tuttu, hesap düzeltildi. 2026 dini bayramları Diyanet takvimiyle tuttu; kâr payı stopajının 22.12.2024'ten beri %15 olduğu (CBK 9286) bulunup eklendi; KDV oran kararlarında 7346'dan sonra yalnız özel tıbbi gıdalara ilişkin bir değişiklik (CBK 9126) var. Tekdüzen hesap planı 1992 tarihli Resmî Gazete metninden okunup 258 ana hesaba tamamlandı; "diğer çeşitli borçlar" hesabının kodu 336 değil 339 olduğu bulunup düzeltildi. 14 Aralık: GİB UBL-TR Kod Listeleri V1.43 okundu; 601-627 tevkifat kodlarının hepsi kod ve oran olarak tuttu, teslimlerde tevkifat (hurda, metal, demir-çelik, ağaç, pamuk-deri, diğer teslimler) ve ayrı çevre-bahçe kodu eklendi. Kalan: KDV mal listeleri, stopaj ana kararı (2009/14592; metinler yalnız PDF), 2027 bayramları (Diyanet yayımlayınca), hesap planına sonradan eklenen 5 hesabın (170, 190, 195, 646, 656) değişiklik tebliği, KVKK.
12. ✅ Dağıtım (R19) (10 Aralık): programa imzalı otomatik güncelleme eklendi (yeni sürüm başlık çubuğunda görünür, iki basışla kurulur, motor önce veritabanını kapatır); etiketle Windows, iki Mac ve Linux paketlerini üretip taslak sürüm açan iş akışı; Windows ve Apple imzası sırlar eklenince kendiliğinden devreye girer. Kalan sizde: imza anahtarı, herkese açık güncelleme yeri, Apple (yıllık 99 USD) ve Windows sertifikası (docs/DAGITIM.md).

31. 🟡 **Bilgisayar kapalıyken çalışma** (kullanıcı isteği, 10 Aralık). Yapıldı: bulut çalışanı (src/bulut/calisan.ts), masaüstünde aç/kapat ve iş seçimi (Ayarlar > Bulut uç noktaları; ekranı arayüz çalışmasında), iş listesi ve cihazda kalanlar (src/bulut/gorevler.ts). Bulutta yapılanlar: gelen e-Fatura gece çekimi ve e-Belge durumları, e-Belge yeniden gönderimi, planlı faturaların kesilip gönderilmesi (çalışanın kendi serisiyle, varsayılan BLF/BLA), TCMB kuru, süre hatırlatmaları, kapanan ayların e-Defter ön kontrolü ve imza hatırlatması, anlık görüntü. Numara çakışması çözüldü: bulutta yazılan fişler ayrı yevmiye aralığında (1.000.000.000 üstü, ayrı zincir), iç seriler ayrı ofsetle. **Zorunlu olarak bilgisayarda kalanlar:** mali mühürle imza (kart takılı olmalı), ıslak imzalı belgeler, yeni cihaz onayı ve erişim kaldırma, kurtarma anahtarı, bulut çalışanını açıp anahtarı ona verme, yapay zekâ uygulamasına (MCP) veri verme, belge fotoğrafı okuma (KVKK gereği yerelde). Kalan: hatırlatmaların kendiliğinden e-posta/WhatsApp ile gitmesi (şimdilik taslak; kanal ve izin kararı SORULACAKLAR otomatik-mesaj), açık bankacılık (banka sözleşmesi), Ayarlar > Bulut ekranı (arayüz çalışması), canlıya çıkış iş 27 ile.

32. ✅ **Akıllı otomasyonlar** (kullanıcı isteği 11 Aralık, liste: https://claude.ai/artifact/FE9ra9vzcT9QCNvDNPoRna maddeler 1-9). Kalan: ekranlar (arayüz çalışmasında; motor uçları /api/otomasyon, /api/tebligat, /api/kur-farki, /api/adat hazır), adat oranı ve KKEG listesi SMMM incelemesinde.
33. ✅ **KDV iade hazırlığı** (liste madde 10). Kalan: diğer iade hakkı doğuran istisnalar, yüklenilen KDV dağıtımı, İVD liste şablonuyla karşılaştırma.
34. 👤 Açık bankacılık, vadeli fatura finansmanı (Figopara), ikas/Shopify (liste maddeleri 12-14): şirket ve iş ortaklığı gerekiyor.

### Hatırlatmalar (yapılacaklar listesi, 11 Aralık)
- [ ] R1: belgelerin bilgisayar dışında (bulutta) okunabilmesi; şimdi KVKK gereği yalnız bilgisayarda okunuyor. Yurt dışındaki yapay zekâya gönderim için KVKK avukatı görüşü şart (iş 25).
- [ ] R1: belge okuma doğruluğunun gerçek belgelerle ölçülmesi.
- [ ] R4: gerçek banka ekstreleriyle deneme; bankalardan otomatik hareket çekme (açık bankacılık, şirket sonrası, iş 34).
- [x] R6: geçici vergi e-Beyanname dosyası (11 Aralık gece).
- [x] R6: muhtasar e-Beyanname dosyası (12 Aralık).
- [ ] R6: GİB'e doğrudan gönderim (şirket ve GİB onayı gerekiyor).
- [ ] R7: Defter Beyan Sistemi toplu yükleme (araştırma 18). 11 Aralık: GİB kılavuzu okundu; yükleme Excel ile (gider belgeleri, perakende fiş, basit usul gün sonu hasılatı), örnek Excel yalnız DBS'ye girince iniyor (Mükellef > Muhasebe Bilgileri > Toplu Gider Belgesi Ekle). Sütunların tamamı kılavuzda yok; örnek dosya bir DBS girişiyle (müşavir ya da sizin) alınınca yazılacak.
- [ ] R8: mali mühürün gerçek kartla denenmesi ve GİB'e deneme yüklemesi.
- [ ] R9: e-Müstahsil SMS sağlayıcı kodu (NES'e soruldu, zorunluluk 30.06.2027'ye ertelendi) ve SMS hizmeti seçimi.
- [ ] R19: imza anahtarı, güncelleme yeri, Apple ve Windows sertifikaları (şirketle birlikte).

### C. Sizin kararınızı bekleyen altyapı işleri (karar gelince yaparım)

13. 🟡 SGK e-Bildirge ve teşvikler (R10). KARAR (11 Aralık 22:46): eklensin, gereken her şey onaylı. 12 Aralık (bilgisayarınızdaki tarayıcıyla SGK kılavuzu okundu): aylık prim ve hizmet bildirimi muhtasar ve prim hizmet dosyasının içinde (sigortalı başına gün, eksik gün nedeni, giriş/çıkış, meslek kodu, belge türü, kanun no); SGK toplu işe giriş ve işten ayrılış XML'i ve bildirim son günleri; Bordro ekranında SGK bilgileri, işten çıkış ve bildirge indirme; firma kartında SGK işyeri sicil numarası. 14 Aralık: teşvik uygunluk hesabı ve önerisi (6111, 14857, asgari ücret desteği; Bordro > Teşvik önerisi). Kalan: diğer teşvikler (7103 süresi doldu; Ar-Ge, bölgesel 5225 vb. mali müşavirle), ek/iptal bildirge, izin ve avans takibi, ilk gerçek yüklemede SGK şemasıyla doğrulama.
14. 👤🤖 Belge kanalları (R2). KARAR (11 Aralık): hesap ve alan adı şimdi kurulacak, kanal çalışır hale getirilecek. Hesapları siz açıyorsunuz (adımlar konuşmada), bağlantıyı ben yazıyorum. Yazılanlar (11 Aralık gece): belge e-postası (posta kutusu IMAP ile okunur, ekler onay kuyruğuna; Belgeler ekranında bağlantı) ve WhatsApp kanalının çekirdeği (Meta webhook doğrulama, imza, belge/fotoğraf ayrıştırma, indirme). WhatsApp bulut tarafı da yazıldı: webhook bulut sunucusunda, gönderen numara firmaya eşleniyor (numaralar yalnız özet olarak), belge firmanın cihaz anahtarlarına mühürlenip gelen kutusuyla cihaza iletiliyor (sunucu belgeyi açık saklamaz), Belgeler ekranında numara kaydı. Kalan: Meta/WhatsApp Business hesabı ve numara (siz), sırların canlı sunucuya girilmesi (iş 27), hesaplar açılınca gerçek deneme.
15. 🟡 Z raporu / yazar kasa (R15). 11 Aralık gece: 1. aşama yapıldı (Z raporunda nakit/kart ayrımı, kartlı satış POS alacağına). KARAR (11 Aralık): marka araştırması yapılsın, bize en uygun olan seçilsin. Araştırma sonucu (11 Aralık gece): Z raporunun elektronik paylaşımı için ortak resmî yol yok (GİB YN ÖKC fiş ve e-Belge formatları kılavuzu, 1.7.2026; Z raporu yazdırılan rapor, günlük/aylık satış raporları yalnız GİB'e gidiyor). Öneri: 1) şimdi markadan bağımsız yol: Z raporu fotoğrafı/PDF'i okunup satış fişine dönüşür, bankanın POS ekstresiyle eşleşir; 1.1.2027'den YN ÖKC'den kesilen e-Arşiv faturalar e-belge olarak gelir. 2) Cihaz bağlantısı için ilk markalar Hugin (Cloud Link) ve Pavo (bulut/REST): internet üzerinden bağlanıyor, bilgisayarsız ve bulut çalışanıyla uyumlu. Ingenico, Beko ve PAX çoğunlukla kablolu GMP3 (kasadaki bilgisayara bağlı satış programı işi). Marka geliştirici anlaşmaları şirket sonrası. Pazar payı verisi açık kaynakta bulunamadı.
16. 🟡 Mobil ve web uygulama (R3). KARAR (11 Aralık): şimdi başlanıyor. Altyapı ortak (masaüstündeki her düzeltme mobil ve webde de geçerli); arayüz ayrıca ayrıntılı konuşulacak ve siz "yürürlüğe geçir" deyince açılacak. 11 Aralık gece: altyapı kuruldu. Web ve mobil ayrı program değil: bulut çalışanındaki firma kopyasında masaüstündeki motorun ve ekranların aynısı açılıyor (kopya kod yok). Telefona uygulama olarak kurulabiliyor; firma kodu ve kendi parolasıyla giriliyor; webde yazılan kayıt masaüstüne kendiliğinden geliyor; belge fotoğrafı Türkiye'deki sunucuda okunuyor. Kurulum, kurtarma anahtarı, kullanıcı ve API anahtarı yönetimi, mali mühür masaüstünde kalıyor. Şu an KAPALI (src/web/yururluk.ts); siz "yürürlüğe geçir" deyince açılır. Kalan: telefon ekranlarının tasarımı (21. madde), Ayarlar'da web erişimi ekranı, canlı sunucu (27), mağaza paketleri (R19).
17. 🟡 Pazaryeri ve ödeme linki (R17, R18). Karar (11 Aralık): pazaryeri şimdi, Trendyol ile; ödeme linki şirket kurulunca. Trendyol, Hepsiburada, n11 ve Amazon kodu yazıldı, test verisiyle sınandı. Kalan: Hepsiburada ve n11 resmî belgesiyle karşılaştırma (belge siteleri yalnız tarayıcıda açılıyor), gerçek hesaplarla deneme, hakediş Trendyol dışında, ikas/Shopify (iş ortaklığı ister).
18. 👤 Geliştirici API'si internete açılsın mı?

### D. Arayüz (altyapı bitince derinlemesine)

19. ✅ Eksik ekranlar: Faturalar, Stok, Vergi & Beyanname, Personel & Bordro, Müşavir paneli, Belge onay, Raporlar, e-Belge posta kutusu seçimi. 10 Aralık: Faturalar (satış ve alış listesi, ayrıntı, iptal, yeni fatura) , Stok (kartlar, eldeki miktar ve maliyet, kritik seviye, hareketler, yeni kart) , Vergi & Beyanname (aylık KDV ve muhtasar taslağı, geçici vergi, yılın vergi takvimi) , Belge onayı (yükleme, okunan alanlar, gider hesabı seçimi, onaylayıp deftere yazma) , Personel & Bordro (personel ekleme, maskeli kimlik no, aylık bordro önizleme ve kesinleştirme, netten brüt) ekranları açıldı; Mali Tablolar ekranı (gelir tablosu, bilanço, alacak yaşlandırma, 30 günlük nakit, dijital denetim uyarıları) eklendi; Mali Müşavirim ekranı (müşavir talepleri ve yanıtlar, belge ekleme, mesajlar, Luca/Zirve/Logo/Mikro/ETA aktarım dosyası ve aktarıldı işareti) eklendi; Cari Hesaplar ekranına cari ayrıntısı, yeni cari, vergi numarası sorgusu ve e-Fatura posta kutusu seçimi eklendi; tutar ve vergi hesabı motorda. Ekranlar 21. maddede birlikte incelenecek; tasarım değişebilir. Müşavir ofisi için Mükellefler ekranı (ofis kipi) eklendi: mükellef × ay dönem kontrol tablosu (kapanan ay, fiş sayısı, KDV), bekleyen belge, açık talep ve kritik bulgu toplamları, mükellef ekleme, Excel'den alma, çalışan ekleme ve atama; çalışan yalnız atananları görür. Şimdilik yalnız deneme verisiyle açılır (`--deneme --ofis`). 10 Aralık gece: gerçek ofis kipi tamamlandı. Mükellef kendi Denk'inde "mali müşavir" daveti oluşturur, müşavir kodu Mükellefler ekranında "Davetle bağla" ile girer, mükellef parmak izini onaylayınca defter müşavirin bilgisayarına gelir (her mükellef ayrı, şifreli dosya; anahtarı bilgisayarın kasasında). Tablodaki "Defteri aç" ile o mükellefin defterine geçilir, üstte "Mükellef defteri: …  Ofise dön" şeridi görünür; müşavirin yazdığı kayıt mükellefe kendiliğinden döner. Ofis kullanıcıları ofisin kendi veritabanında kalır. Müşavir mükellef adına e-Belge gönderebilir (kullanıcı kararı 10 Aralık): yalnız mükellef kendi programında izin verdiyse ve mükellefin kendi entegratör hesabı ve API anahtarıyla; ofisin kendi anahtarı mükellef adına kullanılmaz, mükellef izni kaldırınca gönderim durur. Gelen e-Fatura gece çekimi mükellefin kendi bilgisayarında kalır. Masaüstü programında ilk kurulumda "Kendi işletmemin muhasebesi / Mali müşavir ofisi" seçilir (sonradan değişmez); ofis kipinde program Mükellefler ekranıyla açılır. Kalan: gerçek bulut sunucusunda deneme (Huawei hesabı açılınca, iş 27).
20. ✅ Var olan ekranların gözden geçirilmesi (10 Aralık): menü Paraşüt/Logo/Luca gruplamasına göre (Genel, Satış ve alış, Finans, Muhasebe, Personel, Sistem); Kasa & Banka'ya hesap hareketleri, tahsilat/ödeme, virman, yeni hesap, banka ekstresi yükleme ve hareket onayı; Hesap Bakiyeleri'ne tarih aralığı, alt hesaplar ve muavin; Ana Sayfa kutuları ilgili ekrana gider; Ayarlar sekmeli: firma bilgileri (ilk kurulum dahil), kullanıcılar, entegratör bağlantısı (API anahtarı anahtar zincirinde), bulut, yapay zekâ bağlantısı, kurtarma anahtarı. Açık tema varsayılan, koyu mod düğmeyle (denendi).
21. 👤 Ekranları birlikte tek tek inceleyip değişiklikleri vermeniz.

### E. Resmî başvurular ve şirket

22. 👤 **GİB e-Defter uyumluluk başvurusu** (şahsi adınızla). Belgeler hazır; eksikler: TC kimlik no, adres, telefon, GİB kılavuzundaki taahhütname ve ıslak imza. Bilgileri verince belgeleri tamamlarım, göndermeden önce size gösteririm.
23. 👤 **Nilvera iş ortaklığı formu:** Firma unvanı istiyor. Şirket kurulana kadar beklesin mi, şahsi adınızla mı doldurulsun? Önerim: şirketi beklemek; o zamana kadar NES test ortamıyla devam.
24. 👤 **Şirket kurulumu.** NES ve Nilvera ortaklığı, mali mühür ve satış için vergi levhası gerekiyor. Şahıs mı limited mi kararı bir muhasebeciyle konuşulmalı.
25. 👤 KVKK avukatı: yurt dışı yapay zekâ aktarımı, aydınlatma metni, veri işleyen sözleşmeleri (NES'in sözleşmesi yok). Satıştan önce şart.
26. 👤 Ürün adı "Denk" için TÜRKPATENT sorgusu ve alan adı.
27. 👤 Huawei Cloud hesabı: bulut eşitleme ve bulut çalışanı (iş 31, ayrı sunucu) canlıya çıkarken.

### F. En son

28. 👤🤖 **SMMM son incelemesi:** altyapı ve arayüz bitince tek seferde. Liste hazır (docs/SORULACAKLAR.md, 17 madde) ve örnek işlem setinden kuruşu kuruşuna geçiş şartı.
29. 👤 **Fiyatlandırma:** paketler, deneme süresi, belge kotası.
30. 👤 **Pazarlama:** site ve erken erişim listesi, video, SMMM denemesi, reklam. Şimdilik istemediniz; sırası gelince açılacak.

---

## Nasıl ilerleyeceğiz

- Her iş numarasıyla anılır. "Sıradaki" dediğinizde ilk açık 🤖 işten başlarım.
- Her iş bitince bu dosyada ✅ olur, ne yapıldığı bir satırla 1. bölüme eklenir.
- 👤 işler için sizden yalnız gereken bilgi ya da karar istenir; bunları beklerken 🤖 işler durmaz.
