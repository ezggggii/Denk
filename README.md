# Denk

Türkiye için yapay zekâ destekli muhasebe programı. ("Denk" şimdilik kullanılan addır; değişirse yalnızca `src/urun.ts` ve bu dosya güncellenir.)

- **Ana iş listesi (tamamlananlar, eksikler, rakip karşılaştırması, sıradaki işler):** [docs/YOL_HARITASI.md](docs/YOL_HARITASI.md)
- Kararlar ve tüm özellik listesi: demo reposundaki [GEREKSINIMLER.md](https://github.com/ezggggii/denk-demo/blob/main/GEREKSINIMLER.md)
- Mevzuat, mimari ve yol haritası: [Muhasebe Altyapı Rehberi](https://claude.ai/artifact/KcSY1ErR68HxGMHW7JiHuC)
- Arayüz demosu: https://darling-unicorn-dc9e45.netlify.app

## Durum

Faz 1, defter çekirdeği (`src/cekirdek`):

| Dosya | Ne yapar |
| --- | --- |
| `para.ts` | Tutarlar kuruş cinsinden `bigint`; Türkçe tutar okuma/yazma, yarım kuruş yuvarlama, KDV ayırma |
| `hesapPlani.ts` | Tekdüzen Hesap Planı ana hesapları ve alt hesap çözümleme |
| `kurallar.ts` | Yürürlük tarihli kural tabloları (KDV oranları, VUK tutarları, bilanço sınırları...) |
| `defter.ts` | Yevmiye defteri: borç = alacak, ters kayıt, dönem kilidi, rol yetkileri, zincirleme özetli denetim izi, dövizli satır (döviz tutarı ve kur) |
| `ekstre.ts` | Hesap ekstresi (devir, yürüyen bakiye) ve tarih itibarıyla bakiye; bakiye her zaman defterden hesaplanır |
| `belgeler.ts` | Satış ve alış faturasından yevmiye fişi üretimi |
| `bakiyeler.ts` | Hesap bakiyeleri raporu (ana hesap ve alt hesap düzeyinde) |
| `../urun.ts` | Ürün adı ve marka bilgileri tek yerde (ad değişebilir) |

Yerel veritabanı (`src/depo/sqlite.ts`): bilgisayarda SQLite dosyası. Defter kuralları veritabanında da korunur: fiş, satır ve denetim kaydı silinemez ve değiştirilemez, dengesiz fiş yarım kalmaz, belge numarası atlamaz ve geri gitmez, tutarlar kuruş hassasiyetinde 64 bit tam sayı. Aynı arayüzün bellek sürümü testlerde kullanılır.

Kartlar (`src/kartlar`):

| Dosya | Ne yapar |
| --- | --- |
| `kimlik.ts` | VKN, TCKN ve IBAN kontrol hanesi doğrulaması |
| `firma.ts` | Firma kartı: hukuki yapıya göre yasal defter türü, e-Defter şartları, NACE, şubeler; bilanço sınırı uyarısı (VUK 177); değişiklikler denetim izine |
| `cari.ts` | Cari kart: 120/320 altında otomatik alt hesap, tekrar eden vergi numarası engeli, bakiye ve ekstre defterden, silme yok pasife alma var, KVKK işareti |
| `nakit.ts` | Kasa ve banka hesapları: IBAN zorunlu, döviz hesabı, hesap ve yıl bazında atlamayan tahsil/tediye serileri, kasa eksiye düşmez |

Faturalar (`src/belge/fatura.ts`): satış faturası GİB biçiminde numaralanır (NZF2026000000001), alıcı e-Fatura kullanıcısıysa e-Fatura değilse e-Arşiv; KDV satır bazında, iskonto, ondalık miktar, %0'da istisna kodu, kısmi tevkifat (sınır altında uygulanmaz), dövizli fatura, 7 gün uyarısı, tarih sırası. Alış faturası mükerrer kayıt engeli ve KDV indirim süresi kontrolüyle. Kesinleşmiş fatura veritabanında değiştirilemez; iptal ters kayıtla, numara yeniden kullanılmaz.

Banka (`src/banka/hareket.ts`): ekstre (CSV) yükleme, tekrar eden hareket engeli, kural ve cari (vergi numarası, unvan, açık bakiye) ile karşı hesap önerisi, tek tek ya da toplu onay, masrafın ayrı satıra yazılması, gerekçeli yok sayma, ekstre-defter mutabakatı. Onaylanmış hareket veritabanında değiştirilemez ve silinemez.

Stok (`src/stok/stok.ts`): stok kartı, 4 ondalık hassasiyetli miktar, ağırlıklı ortalama maliyet, eksi stok engeli (geçmiş tarihli çıkış dahil), kritik seviye uyarısı, aralıklı ya da sürekli envanter (sürekli envanterde 621/153 maliyet fişi). Stoklu fatura kalemi stok hareketini kendisi yazar, fatura iptali geri alır.

Döviz kurları (`src/kur/tcmb.ts`): TCMB'nin günlük bülteninden canlı kur. Her bülten veritabanında saklanır, internet yokken saklı kurla çalışılır. İşlem kuru, işlem gününden önceki son bültenden alınır; tatil ve hafta sonu atlanır. Doğru kur henüz yayımlanmadıysa eski kura düşülmez. 100 birimlik kurlar (JPY) yuvarlamadan 1 birime çevrilir, bülten numarası fiş satırına yazılır.

Bilgi katmanı (`src/bilgi`): programın kendi amacını ve her hizmetini bilmesi.

| Dosya | Ne yapar |
| --- | --- |
| `amac.ts` | Misyon, kime hizmet ettiği, normal bir muhasebe programının işleri, bizim farklarımız, hedefler, ilkeler |
| `hizmetler.ts` | Hizmet kataloğu: her hizmetin amacı, kim ne için kullanır, neyi otomatikleştirir, yapay zekânın rolü, kurallar, mevzuat, strateji, ekranı ve fazı |
| `mevzuat.ts` | Dayanılan kanun, madde ve tebliğler (henüz doğrulanmadı) |
| `yukumlulukler.ts` | Programın uymak zorunda olduğu yasal kurallar; her biri hizmete, mevzuata, kaynağa, kural tablosuna ve araştırma maddesine bağlı |
| `kaynaklar.ts` | Resmî kaynaklar ve rehberde okunan 24 sayfa |
| `referans.ts` | Sisteme yüklenecek 15 referans veri ve resmî kaynağı |
| `arastirma.ts` | Kesinleşmesi gereken 28 konu (araştırma kuyruğu) |
| `sorular.ts` | Kullanıcıya sorulacaklar, onay bekleyenler ve SMMM incelemesine gidecek varsayımlar ([docs/SORULACAKLAR.md](docs/SORULACAKLAR.md)) |
| `rakipler.ts` | Mihsap'ın 73 maddesi ve Logo, Paraşüt, Luca çekirdeğinin bizdeki karşılığı |
| `index.ts` | Soruyu ilgili hizmete eşleştirme, asistan bağlamı, "ne yaparsın" cevabı, katalog belgesi |

Okunur hali: [docs/HIZMETLER.md](docs/HIZMETLER.md) (`npm run katalog` ile üretilir). Yeni bir özellik önce kataloğa yazılır; testler eksik alanı, tanımsız mevzuatı ve güncel olmayan belgeyi yakalar.

Faz 2-5 (tamamı testli, `npm test`):

| Alan | Dosyalar | Ne yapar |
| --- | --- | --- |
| Belgeler | `belge/kuyruk.ts`, `belge/sablon.ts`, `belge/smm.ts`, `belge/arsiv.ts` | Belge kuyruğu (UBL/karekod okuma, mükerrer kontrolü, hesap önerisi öğrenme, onay, otomatik onay limiti, çöp kutusu); gider şablonları (binek oto %70 ve KKEG, kira stopajı); serbest meslek makbuzu; diğer belgeler arşivi ve saklama süresi |
| e-Belge | `ebelge/ubl.ts`, `ebelge/entegrator.ts`, `ebelge/xml.ts` | UBL-TR 1.2 fatura üretme ve okuma, ETTN, entegratör arayüzü ve test entegratörü, gelen fatura, ticari fatura yanıtı (8 gün) |
| Satış | `satis/siparis.ts` | Teklif, sipariş, irsaliye, kısmi aktarım, irsaliyeden fatura, faturalanmamış irsaliye uyarısı |
| Banka | `banka/virman.ts`, `banka/cekSenet.ts`, `banka/krediKarti.ts`, `kur/degerleme.ts` | Kur farklı virman, çek-senet yaşam döngüsü, POS ve firma kredi kartı, dönem sonu döviz değerlemesi |
| Defter | `defter/isletme.ts`, `defter/sabitKiymet.ts`, `defter/enflasyon.ts` | İşletme ve serbest meslek kazanç defteri, demirbaş ve amortisman (normal, azalan, binek kıst ve sınırı), enflasyon düzeltmesi (7571 ertelemesine uyar) |
| Vergi | `vergi/kdv.ts`, `vergi/muhtasar.ts`, `vergi/babs.ts`, `vergi/takvim.ts`, `vergi/hesaplayici.ts`, `vergi/beyanname.ts` | KDV beyanı ve mahsup fişi, stopaj ve muhtasar, Ba-Bs, vergi takvimi (tatil kaydırma, süre uzatma), gelir/kurumlar vergisi, finansman gideri, gecikme zammı, kira brüt-net; geçici ve yıllık beyan taslakları (asgari KV dahil) |
| e-Defter | `edefter/edefter.ts` | Ön kontroller, XBRL GL yevmiye ve kebir, mali mühür ve berat akışı (arayüzle), berat son günü |
| Raporlar | `rapor/maliTablolar.ts`, `rapor/ozet.ts`, `rapor/denetim.ts`, `kartlar/tahsilat.ts` | Gelir tablosu, bilanço, aylık özet, nakit akışı tahmini, dijital denetim (15 kontrol), açık faturalar, yaşlandırma, hatırlatma taslağı, şüpheli alacak |
| Asistan | `asistan/asistan.ts`, `asistan/uyarilar.ts` | Yerel cevaplar (KDV, alacak, takvim, nasıl yapılır), maskeli yapay zekâ arayüzü ve KVKK onayı, süre ve mevzuat uyarıları, kural değişikliği önerisi ve müşavir onayı |
| Mali müşavir | `musavir/panel.ts`, `musavir/talep.ts`, `musavir/aktarim.ts` | Çok mükellefli panel ve dönem tablosu, ofis çalışanı ataması, talepler ve mesajlar, Luca/Zirve/Logo/Mikro/ETA aktarım dosyası |
| Genel | `genel/*.ts`, `guvenlik/guvenlik.ts`, `bordro/bordro.ts` | Excel (CSV) içe/dışa aktarım, bildirimler, kısayollar, bağlantılar, destek ve SSS, yerel API, deneme verisi ve abonelik iskeleti; şifreli yedek, KVKK maskeleme ve başvuru; bordro (asgari ücret istisnası, kümülatif vergi, tahakkuk) |

Bilgisayar kapalıyken çalışma (`src/bulut/gorevler.ts`, `calisan.ts`, `calisanBaglanti.ts`, `scripts/bulut-calisan.ts`): isteğe bağlı bulut çalışanı firmaya davetle katılan bir cihazdır; gelen e-Fatura gece çekimi, e-Belge yeniden gönderimi, TCMB kuru ve süre hatırlatmalarını yapar. Hangi işin nerede çalıştığı ve hangilerinin zorunlu olarak bilgisayarda kaldığı `gorevler.ts`'de tek listede.

Dışarıya bağlanan parçalar (yapay zekâ, özel entegratör, mali mühür, GİB, TÜRMOB, bulut) arayüzle soyutlandı ve testte sahte bağlayıcıyla çalışıyor; gerçek bağlayıcılar erişim ve karar bekliyor: [docs/SORULACAKLAR.md](docs/SORULACAKLAR.md).

Hesap planı, KDV oranları ve 2026 tutarları **henüz resmî metinle doğrulanmadı** (`dogrulandi: false`). Danışman SMMM onayı olmadan üretime çıkmaz.

## Çalıştırma

Node.js 22.18 veya üstü gerekir (TypeScript doğrudan çalışır).

```
npm install
npm test          # testler
npm run typecheck # tip kontrolü
npm run katalog   # docs/HIZMETLER.md ve docs/SORULACAKLAR.md
```

## Teknoloji

- Dil: TypeScript, her katmanda
- Masaüstü: Tauri (sonraki adım)
- Yapay zekâ: resmî Anthropic SDK'sı (`@anthropic-ai/sdk`, tek çalışma bağımlılığı), `src/asistan/anthropic.ts`. Anahtar ortamdan okunur, koda yazılmaz.
- Veritabanı: bilgisayarda SQLite (Node'un yerleşik `node:sqlite` modülü, ek bağımlılık yok), bulutta PostgreSQL; ikisi de `Depo` ve `KartDepo` arayüzlerini uygular

## Masaüstü arayüz (başladı, 2026-12-03)

- `masaustu/arayuz/`: ekranlar (düz HTML, CSS ve JavaScript, derleme adımı yok). Hazır olanlar: Ana Sayfa, Cari Hesaplar, Belgeler, Kasa ve Banka, Hesap Bakiyeleri, Asistan paneli. Diğer menüler "sırada" yazar.
- `src/arayuz/motor.ts`: ekranların konuştuğu yerel motor. Yalnız 127.0.0.1'de dinler, her açılışta yeni bir oturum belirteci üretir, yerel olmayan Host başlığını ve Tauri dışındaki kökenleri reddeder. İş kuralları burada tekrar yazılmaz; çekirdek modüller çağrılır. Kullanıcı girişi (parola, iki adımlı kod) ve kayıt yazan uç noktalar (çift istek korumalı) vardır.
- `masaustu/src-tauri/`: Tauri 2 kabuğu. Pencereyi açar, motoru yan süreç olarak başlatır, kapanınca durdurur. Veritabanı kullanıcının uygulama veri klasöründe durur.
- Veritabanı şifreli (SQLCipher 4, AES-256). Anahtar bilgisayarın güvenli kasasında (Windows Kimlik Bilgisi Yöneticisi, macOS Anahtar Zinciri, Linux Secret Service); ilk kurulumda 24 karakterlik kurtarma anahtarı bir kez gösterilir. Eski şifresiz dosya ilk açılışta şifrelenir. Ayrıntı: `src/guvenlik/anahtar.ts`, `src/guvenlik/veritabani.ts`.
- Dağıtım paketi: `npm run paketle` motoru Node gerektirmeyen tek dosyaya çevirir (`masaustu/src-tauri/binaries/`); `node scripts/paket-dene.ts <dosya>` dener.
- Tarayıcıda denemek için: `npm run arayuz` (Lezzet Durağı Kafe deneme verisiyle http://127.0.0.1:5174).
- Masaüstü pencere için: `npm run masaustu` (Rust ve Tauri'nin işletim sistemi paketleri gerekir: https://tauri.app/start/prerequisites/).
- Sonraki adım: motoru tek dosyalık çalıştırılabilir hâle getirip Tauri "sidecar" olarak paketlemek; müşterinin bilgisayarında Node kurulu olması beklenmez.
