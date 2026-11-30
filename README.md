# Nizam

Türkiye için yapay zekâ destekli muhasebe programı. ("Nizam" şimdilik kullanılan addır; değişirse yalnızca `src/urun.ts` ve bu dosya güncellenir.)

- Kararlar ve tüm özellik listesi: demo reposundaki [GEREKSINIMLER.md](https://github.com/ezggggii/mizan-demo/blob/main/GEREKSINIMLER.md)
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
| `mizan.ts` | Mizan raporu (ana hesap ve alt hesap düzeyinde) |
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

Stok (`src/stok/stok.ts`): stok kartı, 4 ondalık hassasiyetli miktar, ağırlıklı ortalama maliyet, eksi stok engeli (geçmiş tarihli çıkış dahil), kritik seviye uyarısı, aralıklı ya da sürekli envanter (sürekli envanterde 621/153 maliyet fişi). Faturayla otomatik stok hareketi henüz bağlanmadı.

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
| `arastirma.ts` | Kesinleşmesi gereken 15 konu (araştırma kuyruğu) |
| `rakipler.ts` | Mihsap'ın 73 maddesi ve Logo, Paraşüt, Luca çekirdeğinin bizdeki karşılığı |
| `index.ts` | Soruyu ilgili hizmete eşleştirme, asistan bağlamı, "ne yaparsın" cevabı, katalog belgesi |

Okunur hali: [docs/HIZMETLER.md](docs/HIZMETLER.md) (`npm run katalog` ile üretilir). Yeni bir özellik önce kataloğa yazılır; testler eksik alanı, tanımsız mevzuatı ve güncel olmayan belgeyi yakalar.

Hesap planı, KDV oranları ve 2026 tutarları **henüz resmî metinle doğrulanmadı** (`dogrulandi: false`). Danışman SMMM onayı olmadan üretime çıkmaz.

## Çalıştırma

Node.js 22.18 veya üstü gerekir (TypeScript doğrudan çalışır).

```
npm install
npm test          # testler
npm run typecheck # tip kontrolü
```

## Teknoloji

- Dil: TypeScript, her katmanda
- Masaüstü: Tauri (sonraki adım)
- Veritabanı: bilgisayarda SQLite (Node'un yerleşik `node:sqlite` modülü, ek bağımlılık yok), bulutta PostgreSQL; ikisi de `Depo` ve `KartDepo` arayüzlerini uygular
