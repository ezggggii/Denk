# Mali müşavir için örnek işlem seti

Bu klasördeki her dosya bir "sınav"dır. İçinde bir işletmenin bir dönemde yaptığı işlemler ve mali müşavirin **elle hesapladığı**
sonuçlar vardır. Program bu işlemleri boş bir defterde baştan uygular ve kendi bulduğu sonucu sizinkiyle kuruşu kuruşuna
karşılaştırır. Tek kuruş fark varsa sınav geçilmemiş sayılır ve program yayına çıkmaz.

Çalıştırmak için: `npm run ornek-set`

## Sizden istenen

Gerçek hayattan 3-5 ay. Mümkünse şunları içersin: farklı KDV oranları, iskonto, iade, tevkifatlı fatura (temizlik, işgücü gibi),
istisna (ihracat), dövizli fatura, bordro (asgari ücretli ve üstü, eksik gün), KDV mahsubu ve devreden KDV, kasa ve banka hareketleri.

Excel ile göndermeniz yeterlidir; biz bu biçime çeviririz. Sonuçları sizin elle (ya da kullandığınız programla) hesaplamanız
önemlidir, çünkü amaç programı bağımsız bir hesapla sınamaktır.

## Dosya biçimi (kısaca)

- `onay`: Seti onaylayan mali müşavirin adı ve tarih. Boşsa set bizim hesabımızdır ve yayın şartını karşılamaz.
- `cariler`, `personeller`: işlemlerde adıyla (`ref`) anılan müşteri, tedarikçi ve çalışanlar.
- `islemler`: sırayla `satis-faturasi`, `alis-faturasi`, `fis` (serbest yevmiye kaydı), `bordro`, `kdv-mahsup`.
- `beklenen`: elle hesaplanan sonuçlar.
  - `bakiyeler`: hesap kodu ve bakiyesi; sonunda B (borç) ya da A (alacak): `"1.200,00 B"`. Sıfır için `"0"`. Alt hesaplar ana hesaba toplanır.
  - `kdv`: dönem, hesaplanan, indirilecek, ödenecek, sonraki döneme devreden, 2 No.lu KDV.
  - `bordro`: dönem, çalışan, net, gelir vergisi, damga, SGK işçi, işsizlik işçi, işveren maliyeti.

Tutarlar Türkçe yazılır: `"1.234,56"`. Örnek: `01-bizim-basit-ay.json`.
