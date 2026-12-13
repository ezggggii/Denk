# Denk: dağıtım, imza ve otomatik güncelleme

Bu dosya programın kullanıcıların bilgisayarına nasıl ulaştığını anlatır. Kod hazır; aşağıdaki "Sizin yapmanız gerekenler"
bölümü tamamlanınca imzalı kurulum ve otomatik güncelleme çalışır.

## Nasıl çalışır

1. `v0.2.0` gibi bir etiket gönderilince `.github/workflows/yayin.yml` dört bilgisayarda (Windows, macOS Apple Silicon,
   macOS Intel, Linux) kurulum paketlerini üretir: Windows `.exe` (NSIS) ve `.msi`, macOS `.dmg`, Linux `.AppImage` ve `.deb`.
2. Her pakette Node gerektirmeyen motor, şifreli SQLite eklentisi ve belge okuma modülleri vardır; motor paketleme
   sonrasında her işletim sisteminde ayrıca denenir.
3. Paketler **taslak** bir GitHub sürümüne konur. Kendiliğinden hiçbir şey yayımlanmaz.
4. İmza anahtarı tanımlıysa her güncelleme paketi imzalanır ve `latest.json` üretilir. Program açılışta bu dosyayı
   denetler; yeni sürüm varsa başlık çubuğunda "Yeni sürüm" düğmesi çıkar. Kullanıcı iki kez basarsa paket indirilir,
   imzası doğrulanır, motor veritabanını düzgünce kapatır, kurulum yapılır ve program yeniden açılır. Veritabanı uygulama
   veri klasöründe durduğu için güncellemeden etkilenmez.
5. İmza anahtarı ya da güncelleme adresi olmadan derlenen sürüm güncelleme denetlemez; imzasız bir güncelleme hiçbir
   koşulda dağıtılmaz.

## Sizin yapmanız gerekenler (karar ve hesap gerektirir)

| Adım | Neden | Maliyet |
|---|---|---|
| Güncelleme imza anahtarı üretmek (`npx @tauri-apps/cli signer generate`) ve özel yarısını depo sırrı `TAURI_SIGNING_PRIVATE_KEY` olarak eklemek; açık yarısını depo değişkeni `DENK_GUNCELLEME_ANAHTARI` yapmak | Güncellemenin gerçekten bizden geldiğini program doğrular | Ücretsiz |
| Güncelleme dosyalarının duracağı **herkese açık** bir yer seçmek ve adresini `DENK_GUNCELLEME_ADRESI` yapmak | Program deposu gizli; kullanıcının bilgisayarı gizli depodan dosya indiremez | Ayrı herkese açık bir sürüm deposu (ücretsiz) ya da Huawei Cloud OBS (düşük) |
| Apple Developer Program üyeliği; sertifika ve noter onayı sırları | İmzasız Mac programını macOS "tanınmayan geliştirici" diye açmaz | Yıllık 99 USD |
| Windows kod imzalama sertifikası (`WINDOWS_CERTIFICATE`, `WINDOWS_CERTIFICATE_PASSWORD`) | İmzasız kurulumda Windows SmartScreen uyarı gösterir | Sertifika sağlayıcısına göre yıllık ücret |
| Mağazalar (Microsoft Store, Mac App Store) | İsteğe bağlı ek kanal | Hesap ücreti |

Şirket kurulunca sertifikalar şirket adına alınmalı; şahıs adına alınan sertifika sonra devredilemez.
