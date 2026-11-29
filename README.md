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
| `kurallar.ts` | Yürürlük tarihli kural tabloları (KDV oranları, VUK tutarları) |
| `defter.ts` | Yevmiye defteri: borç = alacak, ters kayıt, dönem kilidi, rol yetkileri, zincirleme özetli denetim izi |
| `belgeler.ts` | Satış ve alış faturasından yevmiye fişi üretimi |
| `mizan.ts` | Mizan raporu (ana hesap ve alt hesap düzeyinde) |
| `../urun.ts` | Ürün adı ve marka bilgileri tek yerde (ad değişebilir) |

Bilgi katmanı (`src/bilgi`): programın kendi amacını ve her hizmetini bilmesi.

| Dosya | Ne yapar |
| --- | --- |
| `amac.ts` | Misyon, kime hizmet ettiği, normal bir muhasebe programının işleri, bizim farklarımız, hedefler, ilkeler |
| `hizmetler.ts` | Hizmet kataloğu: her hizmetin amacı, kim ne için kullanır, neyi otomatikleştirir, yapay zekânın rolü, kurallar, mevzuat, strateji, ekranı ve fazı |
| `mevzuat.ts` | Dayanılan kanun, madde ve tebliğler (henüz doğrulanmadı) |
| `yukumlulukler.ts` | Programın uymak zorunda olduğu yasal kurallar; her biri hizmete, mevzuata, kaynağa, kural tablosuna ve araştırma maddesine bağlı |
| `kaynaklar.ts` | Resmî kaynaklar ve rehberde okunan 24 sayfa |
| `referans.ts` | Sisteme yüklenecek 15 referans veri ve resmî kaynağı |
| `arastirma.ts` | Kesinleşmesi gereken 13 konu (araştırma kuyruğu) |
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
- Veritabanı: bilgisayarda SQLite, bulutta PostgreSQL; ikisi de `Depo` arayüzünü uygular
