# Denk: Sorulacaklar ve onay bekleyenler

Bu dosya `src/bilgi/sorular.ts` içeriğinden üretilir (`npm run katalog`).

## Onayınızı bekleyenler


## Sizin kararınız

- **Yurt dışındaki yapay zekâya veri aktarımının yasal dayanağı: 2024 KVKK 9 değişikliğinden sonra sürekli aktarımda açık rıza yetmiyor; standart sözleşme (5 iş günü içinde Kurum'a bildirim), aydınlatma metni ve kullanıcılarla veri işleme sözleşmesi KVKK avukatıyla hazırlanacak.** Şimdiki varsayım: Satışa kadar gönderim kapalı; işletme sahibinin onayı ve maskeleme (TCKN, IBAN, e-posta, telefon) kilit olarak duruyor ama tek başına yasal dayanak sayılmıyor.
- **e-Müstahsil makbuzunda 05.11.2026'dan beri çiftçinin telefonuna SMS kodu gönderilmesi zorunlu. SMS hangi hizmetle gönderilsin (entegratörün SMS hizmeti mi, ayrı bir SMS firması mı)?** Şimdiki varsayım: Program kodu, telefonu ve SMS hizmetinin adı ile VKN'sini belgeye yazıyor; SMS'in kendisini göndermiyor. Önerim entegratörün SMS hizmeti (NES ve Nilvera'da SMS ayarları var).
- **Z raporu ve ÖKC (yeni nesil yazar kasa) bağlantısı için hangi markalarla başlansın?** Şimdiki varsayım: Z raporu belge kuyruğundan elle/okuyucuyla giriliyor.
- **WhatsApp Business ve belge e-posta adresi (belge.denk.app) için hesap ve alan adı açılsın mı?** Şimdiki varsayım: Kanal etiketleri kuyrukta var; gerçek WhatsApp/e-posta bağlantısı yapılmadı (tek "demoda" kalan hizmet).
- **Bordro programda kalsın mı (SGK bildirgesi, teşvikler, e-Bildirge dahil genişletilsin mi)?** Şimdiki varsayım: Hesap motoru, tahakkuk fişi ve muhtasar kaydı yazıldı; SGK bildirge dosyası ve teşvikler yok.
- **Deneme süresi kaç gün, belge kotası ne olsun? Paket fiyatları (en sona bırakıldı).** Şimdiki varsayım: Abonelik iskeleti fiyatsız; süre parametre; süre bitince veri silinmiyor, yalnız yeni kayıt kapanıyor.
- **Geliştirici API'si yalnız bilgisayarın içinde (127.0.0.1) açık. İnternete açılsın mı?** Şimdiki varsayım: Dışarı açılmadı.
- **Ürün adı "Denk" kesinleşsin mi? TÜRKPATENT sorgusu yapılmadı.** Şimdiki varsayım: Ad tek yerden (src/urun.ts) değişiyor.

## Erişim ve hesap gerekenler

- **Özel entegratör seçildi (kullanıcı, 2026-12-06): birincil Nilvera, yedek NES Bilişim. İkisinden yazılım ortaklığı teklifi (bayi fiyatı, SLA, arşiv dışa aktarma, e-Defter dosya kabulü) ve test ortamı API anahtarı alınacak.** Şimdiki varsayım: İki bağlayıcı yazıldı (src/ebelge/nilvera.ts, nes.ts). NES 2026-12-09 gerçek test ortamında uçtan uca sınandı ve düzeltildi (e-Arşiv SEND_TYPE, mükerrer 422-15, alıcı posta kutusu seçimi). Nilvera gerçek test hesabı yok. Arayüzde yapılacak: alıcının birden çok posta kutusu varsa kullanıcıya seçtirip cari kartta saklamak; entegratör test hesaplarının VKN'leri (1234567801 gibi) kontrol hanesini tutmadığı için test modunda bu denetimi esnetmek. Karşılaştırma: https://claude.ai/artifact/1CMtuHQsG34k1Tcu64ATNr
- **e-Defter için GİB yazılım uyumluluk onayı ZORUNLU. Başvuru kullanıcının kendi adıyla (şahıs) yapılacak (kullanıcı kararı 2026-12-09). Dilekçe ve tanıtım raporu taslakları hazırlanıyor; taahhütname GİB kılavuzu (V.1.7) ekindeki resmî metinle doldurulacak. Gönderim kullanıcı onayıyla.** Şimdiki varsayım: Kod onay olmadan e-Defter göndermiyor (EDEFTER_UYUMLULUK.onayli = false). Başvuru belgeleri hazırlanabilir; onaydan sonra uygtest.edefter.gov.tr test senaryoları (yevmiye, kebir, envanter) tamamlanacak. Her yeni sürümde test tekrarlanır. e-Defter satışa çıkana kadar müşteriler e-Defteri entegratör ya da mevcut programla yükleyebilir.
- **e-Defter için mali mühür (ya da e-imza) ve GİB e-Defter test ortamı erişimi nasıl sağlanacak? Mali mühür şirket (VKN) adına Kamu SM'den alınır; test için GİB test sertifikası gerekir.** Şimdiki varsayım: İmza ve berat kodlandı (2026-12-09, src/edefter/imza.ts): XAdES-BES zarflı imza, c14n, YB/KB/EB beratı, GİB kurallarının yerel denetimi; GİB'in gerçek imzalı örnek beratı doğrulayıcımızdan geçiyor. Eksik: mali mühür kartına bağlantı (PKCS#11, masaüstü kabuğunda) ve GİB test ortamında yükleme; ikisi de mühür ve uyumluluk onayı bekliyor.
- **e-İrsaliye, e-SMM ve e-Müstahsil gönderimi NES test ortamında denenecek. Önceki denemede kullanılan NES test API anahtarı bu çalışma ortamında artık yok; yeniden tanımlanması gerekiyor (yalnız ortam değişkeni, repoya yazılmaz). NES test hesabında e-İrsaliye, e-SMM, e-MM modülleri açık mı, NES'e sorulmalı.** Şimdiki varsayım: Belgeler GİB kurallarına göre üretiliyor ve yerelde denetleniyor (e-İrsaliye: GİB şematronunun irsaliye kuralları birebir; e-MM: GİB kılavuzu V1.1). e-SMM'nin kesin yapısı için GİB ayrı kılavuz yayımlamadı; entegratörlerin kabul ettiği yapı yazıldı, test ortamında doğrulanacak. SGK prim kesintisinin GİB kod listesinde kodu yok, "SGK_PRIM" yazılıyor.
- **Bulut sağlayıcı seçildi (kullanıcı, 2026-12-07): Huawei Cloud Türkiye, İstanbul, RDS for PostgreSQL. Hesap ne zaman açılsın, veri işleyen sözleşmesi (KVKK) avukata ne zaman gönderilsin?** Şimdiki varsayım: Bulut katmanı yazıldı (src/bulut: uçtan uca şifreli eşitleme, müşavir daveti, anlık görüntü, kurtarma; yerel PostgreSQL 16 ile sınandı). Şimdilik hesap ve ödeme yok; hesap, eşitleme ya da müşavir erişimi canlıya çıkarken açılacak (2 çekirdek/4 GB/40 GB yedekli ≈ 110 USD/ay + destek; saatlik ödeme mümkün). Ankara bölgesine günlük yedek; yalnız standart PostgreSQL, taşınabilir.

## SMMM incelemesine gidecekler (süreci bekletmez)

- **Müstahsil makbuzunda kesinti oranları (hayvansal %2, borsada %1; bitkisel %4, borsada %2; orman hizmeti %2; diğer zirai hizmet %4) güncel mi? Mera fonu, borsa tescil ücreti ve SGK prim kesintisi hangi oranlarla ve hangi hesaplara (360, 336, 361) yazılmalı?** Şimdiki varsayım: Oranlar GİB Zirai Kazançlar Rehberi 2026'dan (2009/14592 BKK). Diğer üç kesinti kullanıcı tutar olarak giriyor; gelir vergisi kesintisi ve mera fonu 360, borsa tescil ücreti 336, SGK prim kesintisi 361'e yazılıyor; alınan mal varsayılan 153.
- **Serbest meslek kazanç defterinde giderler ödeme esasıyla mı yazılmalı?** Şimdiki varsayım: Tahsil esası uygulanıyor, ödenmemiş giderler için uyarı veriliyor (araştırma 22).
- **KDV'si %0 alış faturası onaylanırken istisna kodu 350 (diğer) varsayılabilir mi?** Şimdiki varsayım: Kod 350 yazılıyor ve uyarı veriliyor (araştırma 17).
- **UBL tevkifat kodları (601-627) eşleşmesi doğru mu?** Şimdiki varsayım: İkincil kaynaktan; doğrulanmadı (araştırma 17).
- **Ba-Bs'ye e-Fatura ve e-Arşiv belgeleri dahil mi, sınır KDV hariç mi?** Şimdiki varsayım: Hepsi dahil, KDV hariç toplam üzerinden (araştırma 19).
- **Gecikme zammı: oran geçmişi (%3,5, 21.05.2024'ten %4,5, 13.11.2025'ten %3,7, 27.11.2026'dan %3,2) ve ay içinde oran değişince o ayın tamamına eski oran, gün kesirlerine günün oranı uygulaması doğru mu?** Şimdiki varsayım: Tablo 2026-12-06'da ikincil kaynaklardan düzeltildi (önceki kayıt %4,5'i 15.05.2024'ten süresiz sayıyordu); resmî metinle doğrulanmadı (araştırma 20).
- **2026-2027 resmî tatil ve bayram günleri, arife yarım günleri vergi süresini kaydırır mı?** Şimdiki varsayım: Tam gün tatiller kaydırıyor, arifeler kaydırmıyor (araştırma 21).
- **İrsaliyeli satışta stok çıkışı irsaliye (fiili sevk) gününde mi yapılmalı? Önerimiz teslim günü; onaylanırsa varsayılan "irsaliye" yapılacak.** Şimdiki varsayım: İki yöntem de kodda (Ayarlar > Stok çıkış günü, stok.ts irsaliyeStokGunu). Varsayılan şimdilik "fatura" (eski davranış); "irsaliye" seçilince stok ve sürekli envanterde satılan mal maliyeti sevk gününde düşer, fatura tekrar düşürmez, faturalanmamış irsaliye iptal edilebilir (araştırma 28).
- **Döviz değerlemesinde ve dövizli faturada hangi TCMB kuru (alış/efektif) ve hangi gün kullanılmalı?** Şimdiki varsayım: Döviz alış kuru, işlem gününden önceki iş günü bülteni (araştırma 15).
- **Binek otomobilde kıst amortisman ve gider sınırının ÖTV-KDV dahil/haric uygulaması doğru mu?** Şimdiki varsayım: Binekte alış ayından itibaren kıst; sınır aşan oran KKEG (araştırma 23).
- **Finansman gider kısıtlaması %10 oranı ve hesaplama yöntemi güncel mi?** Şimdiki varsayım: %10, yabancı kaynağın öz kaynağı aşan kısmına isabet eden gider üzerinden.
- **Asgari kurumlar vergisi: düşülebilen istisna listesi, ilk üç yıl muafiyeti ve teşvik indirimi doğru uygulanıyor mu?** Şimdiki varsayım: GİB Yurt İçi Asgari KV Rehberi (Nisan 2026) ve KV GT 23'e göre: matrah ticari kâr + KKEG − yalnız izinli 12 istisna/indirim (iştirak kazancı, Ar-Ge, serbest bölge, teknokent vb.); geçmiş yıl zararı düşülmez; ilk üç hesap dönemi (devirle kurulanlar hariç) kapsam dışı; 02.08.2024 öncesi teşvik belgesi ve indirimli oran nedeniyle alınmayan vergi asgari vergiden düşülür (mali müşavir girer). Geçici vergi dönemlerine de uygulanır; geçici taslakta istisna girişi henüz yok (araştırma 24 kapandı).
- **Defter sınıfı değiştirme: sınır %20'den fazla aşılırsa ya da iki yıl üst üste aşılırsa ertesi yıl bilanço; %20'den fazla altında kalınırsa ya da üç yıl üst üste altında kalınırsa işletme esasına dönüş hakkı. Doğru mu?** Şimdiki varsayım: Kodda böyle (firma.ts defterTuruUyarisi). 2025 (GT 577) ve 2026 (GT 588) sınırları girildi: 2026 alış 2,5 M, satış 3,5 M, hizmet 1,2 M, karma 2,5 M TL. Kanun metni ikincil kaynaklardan; çiftçi işletme defteri sınırları hâlâ boş (araştırma 14).
- **Geçici vergiden mahsup edilecek peşin vergiler (193) ile ödenen geçici vergilerin ayrımı doğru mu?** Şimdiki varsayım: Ayrım hesapla yapılıyor: 193.01 ödenen geçici vergi (mahsup beyan kayıtlarından), 193.02 kesinti yoluyla ödenen vergi (mahsup edilir); alt hesabı belirtilmemiş 193 mahsup edilmez, uyarılır.
- **Nakit yemek bedeli istisnasını aşan kısım SGK primine de tabi mi; bordro hesapları örnek bordrolarla tutuyor mu?** Şimdiki varsayım: 2026 asgari ücret neti 28.075,50 TL testte tutuyor; aşan yemek bedeli hem SGK hem vergiye ekleniyor (araştırma 25).
- **e-Defter XBRL GL belgeleri GİB Uyumluluk Test Aracından geçecek mi?** Şimdiki varsayım: GİB e-Defter Paketi (06.05.2026) 2026-12-09'da kullanıcının izniyle okundu; yevmiye, kebir ve envanter belgeleri örnek dosyalara ve schematron kurallarına göre yeniden yazıldı, imza dışı kurallar yerelde denetleniyor (edefterDogrula). Berat (YB, KB, EB) dosyaları ve mali mühür imzası bağlayıcıda, henüz yazılmadı. Berat süreleri 2026-12-09'da Tebliğ 5 kuralına göre düzeltildi: aylıkta dördüncü ayın 10'u (gelir) ya da 14'ü (kurum), geçici vergi tercihinde dönem sonunu izleyen üçüncü ay, Aralıkta yıllık beyan ayını izleyen ay. Kebir dosyası GİB'e yüklenmiyor (2025). Resmî e-Defter Paketi (şemalar, schematron) indirilip karşılaştırılacak (araştırma 9 ve 26).
- **Luca, Zirve, Logo, Mikro, ETA fiş aktarma şablonları gerçek dosyalarla tutuyor mu?** Şimdiki varsayım: Genel şablonlara göre yazıldı (araştırma 12); ilk aktarımda birkaç fişle denenecek.
- **DBS (Defter Beyan Sistemi) toplu yükleme biçimi.** Şimdiki varsayım: Okunur döküm üretiliyor; resmî biçim araştırma 18.
- **Program, mali müşavirin hazırlayacağı örnek işlem setinden kuruşu kuruşuna geçmeli (yayın öncesi şart).** Şimdiki varsayım: Sınav düzeni hazır (ornek-set/BENI-OKU.md). Mali müşavirden 3-5 gerçekçi ay bekleniyor: satış, alış, iade, tevkifat, bordro, KDV mahsubu ve elle hesaplanmış sonuçlar. Şimdilik yalnız bizim elle hesapladığımız basit set var.

## Doğrulanmamış kural değerleri

Resmî metin sütunu doluysa değer Resmî Gazete metniyle karşılaştırılıp tutmuştur; yalnız SMMM onayı bekler.

| Tablo | Geçerlilik | Kaynak | Resmî metin |
|---|---|---|---|
| KDV indirim hakkı süresi | 2026-01-01 | KDVK 29/3 (7104 sayılı Kanunla değişik metin, doğrulanacak) | 2026-12-10: mevzuat.gov.tr güncel metin KDVK 29/3: vergiyi doğuran olayın vuku bulduğu takvim yılını takip eden takvim yılı aşılmamak şartıyla |
| KDV oranları | 2023-07-10 | CBK 7346 (RG 07.07.2023/32241), 2007/13033 sayılı BKK 1. madde | 2026-12-10: RG 07.07.2023/32241, CBK 7346: %18→%20, %8→%10; yayımını izleyen üçüncü gün (10.07.2023) yürürlük. %1 oranı 2007/13033 sayılı BKK'da değişmedi (BKK tam metni ayrıca okunacak) |
| VUK tutarları | 2026-01-01 | VUK GT 588 (RG 31.12.2025/33124 5. mük.) | 2026-12-10: RG 31.12.2025/33124 5. mük., VUK GT 588 eki liste: md. 232 fatura 12.000 TL, md. 313 doğrudan gider 12.000 TL, md. 323 şüpheli alacak 25.000 TL |
| Fatura düzenleme süresi | 2026-01-01 | VUK 231/5 (alomaliye 08.01.2026) | 2026-12-10: mevzuat.gov.tr güncel metin VUK 231/5: fatura teslim veya hizmetten itibaren azami yedi gün içinde; süresinde düzenlenmeyen fatura hiç düzenlenmemiş sayılır |
| Bilanço esası sınırları | 2025-01-01 | VUK 177, VUK GT 577 (PwC had ve tutarlar tablosu, okundu 2026-12-09) |  |
| Bilanço esası sınırları | 2026-01-01 | VUK 177, VUK GT 588 (RG 31.12.2025/33124 5. mük.) | 2026-12-10: RG 31.12.2025/33124 5. mük., VUK GT 588 eki liste md. 177: alış 2.500.000, satış 3.500.000, iş hasılatı 1.200.000, hasılatın beş katı + satış 2.500.000 TL |
| Saklama süreleri | 2026-01-01 | VUK 253, TTK 82, 5510 (TÜRMOB) | 2026-12-10: mevzuat.gov.tr güncel metin VUK 253 (izleyen yıldan başlayarak beş yıl) ve TTK 82/5 (on yıl). SGK 10 yıl ve amortisman sonrası süre henüz karşılaştırılmadı |
| e-Belge eşikleri | 2026-01-01 | VUK GT 509 IV.2.4.3 (GT 573 ve 589 değişiklikleriyle); e-İrsaliye eşiği Sovos 2026 takvimi | 2026-12-10: Kâğıt fatura sınırı: RG 12.11.2024/32720 VUK GT 573 md. 2 (2025'te vergiler dahil 3 Bin TL, 2026'dan itibaren tutarına bakılmaksızın e-Arşiv) ve RG 31.12.2025/33124 5. mük. VUK GT 589 (basit usul ve işletme esası için 2025 kuralı 31.12.2026'ya kadar, 1.1.2027'den tutarsız). e-İrsaliye eşiği resmî metinle henüz karşılaştırılmadı |
| e-Belge eşikleri | 2027-01-01 | VUK GT 509 IV.2.4.3 (GT 589 ile basit usul ve işletme esası 1.1.2027'den tutarsız); VUK GT 598 | 2026-12-10: RG 31.12.2025/33124 5. mük. VUK GT 589 md. 1; RG 24.11.2026/33440 VUK GT 598 md. 2, 7, 15 (1.1.2027 yürürlük) |
| KDV tevkifat oranları | 2026-01-01 | KDV GUT I/C-2.1.3 (vergimerkezi.com.tr 25.11.2026 tablosu: 2025 ve 2026'da değişmedi), okundu 2026-12-06 | 2026-12-10: RG 16.02.2021/31397 KDV GUT Seri 35 md. 2 (yapım 4/10; I/C-2.1.3.1/a alıcılarında KDV dahil 5 milyon TL ve üzeri) ve md. 6 (temizlik, çevre ve bahçe bakım 7/10→9/10). İşgücü 9/10 ile 2021 sonrası değişiklikler birleştirilmiş GUT metniyle ayrıca karşılaştırılacak |
| Cezalar | 2026-01-01 | VUK 353/6, VUK GT 588 (RG 31.12.2025/33124 5. mük.) | 2026-12-10: RG 31.12.2025/33124 5. mük., VUK GT 588 eki liste md. 353 bent 6: muhasebe standartları, tek düzen hesap planı ve mali tablolara uymayanlara 110.000 TL (353, 352 değil) |
| Stopaj oranları | 2025-01-01 | GVK 94 ve 2009/14592 sayılı BKK (güncel hali doğrulanacak) |  |
| Müstahsil stopaj oranları | 2025-01-01 | GVK 94/11, 2009/14592 sayılı BKK; GİB Zirai Kazançlar Rehberi 2026 |  |
| Gelir vergisi tarifesi | 2025-01-01 | GVK GT 324 (2025 tarifesi) |  |
| Gelir vergisi tarifesi | 2026-01-01 | GVK GT 332 md. 3/3, RG 31.12.2025/33124 5. mük. | 2026-12-10: RG 31.12.2025/33124 5. mük., GVK GT 332 md. 3/3: 190.000 / 400.000 / 1.000.000 (ücrette 1.500.000) / 5.300.000 TL; %15, 20, 27, 35, 40 |
| Kurumlar vergisi oranı | 2023-01-01 | KVK 32 (7456 sayılı Kanunla %25) | 2026-12-10: mevzuat.gov.tr güncel metin KVK 32/1: kurum kazancı üzerinden %25 (banka, finans ve sigorta kurumları için ayrı oran) |
| Binek otomobil kısıtlaması | 2025-01-01 | GVK GT 324 (PwC binek oto tablosu) |  |
| Binek otomobil kısıtlaması | 2026-01-01 | GVK GT 332 md. 3/2-e ve ğ (RG 31.12.2025/33124 5. mük.); %70 oranı GVK 40/5 | 2026-12-10: RG 31.12.2025/33124 5. mük., GVK GT 332 md. 3/2-e: aylık kira 46.000 TL, ÖTV+KDV gideri 1.200.000 TL, amortisman 1.380.000 TL (vergiler hariç) / 2.600.000 TL (vergiler maliyette ya da ikinci el). %70 gider oranı mevzuat.gov.tr GVK 40/5 güncel metniyle tuttu |
| Ba-Bs sınırı | 2019-01-01 | VUK GT 396 ve değişiklikleri |  |
| Vergi takvimi kuralları | 2025-01-01 | GİB vergi takvimi (ikincil); geçici vergi 4. dönem kaldırıldı (7338), doğrulanacak |  |
| Amortisman | 2025-01-01 | VUK 313-321, VUK GT 333/339/365/389 amortisman listesi (seçilmiş kalemler) |  |
| Gecikme zammı | 2023-11-14 | CBK 7782 (RG 14.11.2023) | 2026-12-10: RG 14.11.2023 içindekiler: 6183 s.K. 51/1 gecikme zammı her ay için %3,5 (CBK 7782) |
| Gecikme zammı | 2024-05-21 | CBK 8484 (RG 21.05.2024) | 2026-12-10: RG 21.05.2024 içindekiler: 6183 s.K. 51/1 gecikme zammı her ay için %4,5 (CBK 8484) |
| Gecikme zammı | 2025-11-13 | CBK 10556 (RG 13.11.2025/33076) | 2026-12-10: RG 13.11.2025/33076 içindekiler: 6183 s.K. 51/1 gecikme zammı her ay için %3,7 (CBK 10556) |
| Gecikme zammı | 2026-11-27 | CBK 12028 (RG 27.11.2026/33443) | 2026-12-10: RG 27.11.2026/33443 içindekiler: 6183 s.K. 51/1 gecikme zammı her ay için %3,2 (CBK 12028); kararın tam metni okundu, ayrı yürürlük maddesi yok (yayım günü) |
| Bordro parametreleri | 2026-01-01 | Asgari Ücret Tespit Komisyonu 2026 kararı (brüt 33.030 TL); 5510 s.K. 81-82; 7566 (tavan 9 kat); 7577 (yemek 300 TL) — Kolay İK 2026 bordro parametreleri, okundu 2026-12-01 | 2026-12-10: Asgari ücret: RG 26.12.2025/33119 Asgari Ücret Tespit Komisyonu Kararı 2025/1 (günlük 1.101 TL × 30 = 33.030 TL, 1.1.2026 yürürlük). Yemek 300 TL ve yol 158 TL: RG 31.12.2025/33124 5. mük. GVK GT 332 md. 3/2-c, ç. SGK prim oranları, Hazine indirimi, damga ve tavan resmî metinle henüz karşılaştırılmadı |
| Enflasyon düzeltmesi uygulaması | 2024-01-01 | VUK mük. 298/A; 2024 geçici vergi dönemleri hariç (7491) |  |
| Enflasyon düzeltmesi uygulaması | 2025-01-01 | 7571 sayılı Kanun, VUK geçici 37 (RG 25.12.2025); Cumhurbaşkanı 3 döneme kadar uzatabilir |  |
| Asgari kurumlar vergisi | 2025-01-01 | 7524 sayılı Kanun ile KVK 32/C; KV Genel Tebliği (Seri No: 23); GİB Yurt İçi Asgari Kurumlar Vergisi Rehberi (Nisan 2026) bölüm 1.2, 2.6, 3.1-3.3 (alomaliye kopyası, okundu 2026-12-09) |  |
| Geçici vergi oranları | 2023-01-01 | GVK 120, KVK 32 | 2026-12-10: mevzuat.gov.tr güncel metin GVK 120/1: tarifenin ilk gelir dilimi oranında (%15); KVK 32/8: cari dönemin kurumlar vergisi oranında |
| NACE KDV oranı kontrolü | 2026-01-01 | GİB e-Belge duyuruları 16.03.2026 ve 27.03.2026 (erteleme; Narcon 2026/24 üzerinden) |  |

## Açık araştırma maddeleri

1. KDV oranları (%1, %10, %20) ve mal/hizmet listelerini Resmî Gazete'deki güncel karar metninden indirmek. 2026-12-10: oranlar CBK 7346 (RG 07.07.2023) metniyle karşılaştırıldı ve tuttu; mal/hizmet listeleri (2007/13033 BKK ekleri) açık
2. Güncel KDV tevkifat tablosu: elimizdeki 2020 tarihli, KDV GUT'un güncel metniyle karşılaştırmak
3. Fatura iptal ve itiraz kuralları (e-Fatura, e-Arşiv), e-Arşiv raporlama süreleri, 7 gün sayma yöntemi için GİB görüşü
4. 01.01.2027 e-belge zorunluluğunun kesin metni ve 2027 e-Defter kapsamı. 2026-12-10: VUK GT 573 ve 589 metni okundu (basit usul ve işletme esasında 3 Bin TL sınırı 31.12.2026'ya kadar, 1.1.2027'den tutarsız e-Arşiv); VUK GT 598 (RG 24.11.2026) 1.1.2027'den e-Arşiv'e dahil olmayanlara GMÖ, taksi mali cihaz ve YN ÖKC üzerinden e-Arşiv yolu açıyor, ÖKC fatura bilgi fişini kaldırıyor. 2027 e-Defter kapsamı açık
6. Tekdüzen Hesap Planı ve MSUGT tam metni; enflasyon düzeltmesi (VUK mük. 298) 2026 uygulaması
7. Özel entegratör seçimi: API'si açık, yazılım firması işbirliği yapan 3 entegratörün fiyat ve teknik kılavuzu. 2026-12-06: 7 entegratör karşılaştırıldı, Nilvera + NES seçildi ve bağlayıcıları yazıldı. 2026-12-09: NES gerçek test ortamında uçtan uca sınandı (sorgu, e-Fatura, e-Arşiv, durum, gelen, kabul). NES ortaklığı vergi levhası istiyor (şirket yok); Nilvera ortaklık formu bekliyor; fiyat paylaşılmadı
8. Stopaj oranları ve muhtasar ve prim hizmet beyannamesine aktarılacak alanlar
9. e-Defter XBRL GL teknik kılavuzu ve berat akışı. 2026-12-09: GİB e-Defter Paketi okundu; yevmiye, kebir, envanter belgeleri resmî örnek ve schematron kurallarına göre üretiliyor; berat dosyaları açık
10. KVKK: muhasebe verisinin yurt dışı yapay zekâ servisine gönderilmesi şartları (açık rıza, maskeleme, yurt dışı aktarım)
11. Zirve, Mikro ve ETA'nın demo sürümlerini açıp menü ağacını çıkarmak
12. Mali müşavir programlarının (Luca, Zirve, Logo) içe aktarma formatları
13. Bordro kapsamda mı: SGK, asgari ücret, AGİ istisnası
14. VUK 177 ve 178-179: 2026 hizmet (gayrisafi iş hasılatı) sınırı, karma faaliyet hesabı, sınıf değiştirme şartları (kaç yıl üst üste sınırın altında/üstünde) ve çiftçi işletme defteri sınırları; GT 588 metninden. 2026-12-09: 2025 ve 2026 sınırları (GT 577, 588), karma sınırı ve 179-180 sınıf değiştirme kodlandı; çiftçi sınırları ve kanun metni açık
15. Dövizli işlemde hangi günün ve hangi TCMB kurunun (döviz alış / satış) kullanılacağı: fatura, tahsilat-ödeme ve dönem sonu değerleme için ayrı ayrı (VUK 280, KDVK 24 ve GİB e-Fatura kılavuzu)
16. VUK 274 stok maliyet yöntemleri (ağırlıklı ortalama, FIFO), yöntem seçimi ve değiştirme şartı; aralıklı ve sürekli envanterin hangi işletmede kullanılacağı
17. Tevkifat kodları (601-627 vb.) ve KDV istisna kodları (301, 350, 351...) listesini GİB e-Fatura kod listesinden indirmek; 0 KDV'li alışta 350 kodunun doğruluğu
18. DBS (Defter Beyan Sistemi) toplu yükleme dosya biçimi ve işletme hesabı özeti alanları
19. Ba-Bs: e-Fatura ve e-Arşiv belgelerinin 2026'da bildirime dahil olup olmadığı ve sınırın KDV hariç mi olduğu
21. 2026 ve 2027 resmî tatil ve dini bayram günleri (arife yarım günü vergi süresini etkiler mi); Diyanet ve 2429 sayılı Kanun. 2026-12-10: 2429 s.K. güncel metni okundu, sabit tatiller tuttu; arife 13.00'ten tatil. Dini bayram tarihleri Diyanet'in resmî sayfasından henüz okunamadı; arife yarım gününün VUK 18 süresine etkisi açık
22. Serbest meslek kazancında giderlerin ödeme esası (GVK 68) ve işletme defterinde tahakkuk/tahsil ayrımı
23. Binek otomobil amortismanında kıst amortisman ve sınırın ÖTV-KDV dahil/haric seçimi; finansman gider kısıtlaması oranı (%10) güncelliği. 2026-12-10: 2026 binek oto tutarları GVK GT 332 metniyle tuttu; kıst amortisman ve %10 oranı açık
25. Nakit yemek bedeli istisnasının SGK tarafı, bordroda SGK teşvikleri (5510 dışı) ve eksik gün kodları
26. e-Defter berat süreleri: kurumlar için geçici vergi dönemli yükleme seçeneği ve Aralık beratı istisnası; e-Defter paket şeması (XBRL GL) doğrulayıcısı. 2026-12-09: berat süreleri Tebliğ 5 kuralıyla kodlandı; berat yapısı ve imza GİB paketine göre kodlandı (YB/KB/EB, vergi detayı, XAdES); GİB Uyumluluk Test Aracı ile tam şema denetimi açık
27. Enflasyon düzeltmesinde 7571 ertelemesinin geçici vergi dönemlerini de kapsadığı ve uzatma yetkisi; düzeltmeye tabi kalem listesi (VUK GT 555)
28. Stokta irsaliyeli satışta stok çıkışının irsaliye tarihinde mi fatura tarihinde mi yapılacağı (envanter ve maliyet etkisi). 2026-12-09: iki yöntem de kodda, varsayılan fatura günü; karar SMMM son incelemesinde
30. NACE KDV kontrolü: GİB ertelemesinin (27.03.2026) son durumu, resmî NACE → oran eşleşmesi yayımlanacak mı, 555 kodunun UBL-TR içindeki yeri (Kod Listeleri Kılavuzu) ve kontrolün red mi uyarı mı olacağı
