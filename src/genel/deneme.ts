import { Defter, DefterHatasi, type Kullanici } from '../cekirdek/defter.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { firmaKaydet, firmaOku } from '../kartlar/firma.ts';
import { cariAc } from '../kartlar/cari.ts';
import { nakitHesapAc } from '../kartlar/nakit.ts';
import { stokKartiAc } from '../stok/stok.ts';
import { satisFaturasiKes, alisFaturasiKaydet } from '../belge/fatura.ts';
import { sablonlaKaydet } from '../belge/sablon.ts';
import { belgeEkle } from '../belge/kuyruk.ts';
import { mesajGonder, talepAc } from '../musavir/talep.ts';
import { calisanAta, calisanEkle, mukellefEkle, type Mukellef } from '../musavir/panel.ts';
import { SqliteDepo } from '../depo/sqlite.ts';
import { ekstreYukle } from '../banka/hareket.ts';
import { bulteniSakla } from '../kur/tcmb.ts';
import { baglantiKaydet } from './baglanti.ts';
import { paketAnahtari } from '../pazaryeri/pazaryeri.ts';

/**
 * Ücretsiz deneme ve canlı demo (hizmet: genel.deneme). Örnek işletme "Lezzet Durağı Kafe" ile dolu bir veritabanı kurar:
 * kullanıcı programı boş ekranla değil, gerçeğe benzer verilerle dener. Örnek verideki kimlik numaraları kontrol hanesi
 * geçerli ama uydurmadır; deneme veritabanı gerçek defterle karıştırılmasın diye firma unvanı "(DENEME)" ile işaretlenir.
 *
 * Deneme süresi ve belge kotası fiyatlandırmayla birlikte belirlenecek (karar bekliyor); burada süre parametredir.
 */
const SISTEM: Kullanici = { id: 'deneme', ad: 'Deneme verisi', rol: 'sahip' };
const MM: Kullanici = { id: 'deneme-mm', ad: 'Deneme verisi', rol: 'mali-musavir' };

export function denemeVerisiKur(depo: TamDepo, simdi = new Date('2026-11-30T09:00:00Z')): { cariler: number; faturalar: number; belgeler: number } {
  if (depo.fisler().length || firmaOku(depo)) throw new DefterHatasi('DENEME', 'Deneme verisi yalnız boş veritabanına kurulur');
  const defter = new Defter(depo, () => simdi);
  return depo.islemde(() => {
    firmaKaydet(depo, { vergiNo: '1234567890', unvan: 'Lezzet Durağı Gıda Ltd. Şti. (DENEME)', vergiDairesi: 'Kadıköy', hukukiYapi: 'limited', faaliyet: 'alim-satim', defterTuru: 'bilanco', nace: '56.10.03', adres: 'Moda Cd. 1', il: 'İstanbul', ilce: 'Kadıköy', telefon: '0216 555 00 00', eFatura: true, eArsiv: true, eDefter: true, eIrsaliye: false, subeler: [{ kod: 'MRK', ad: 'Moda' }] }, SISTEM, simdi);
    const kasa = nakitHesapAc(depo, { tur: 'kasa', ad: 'Merkez kasa' }, SISTEM, simdi);
    const banka = nakitHesapAc(depo, { tur: 'banka', ad: 'İş yeri hesabı', iban: 'TR330006100519786457841326' }, SISTEM, simdi);
    const sirket = cariAc(depo, { tur: 'musteri', unvan: 'Yıldız Yazılım A.Ş.', vergiNo: '9876543217', eFatura: true, vadeGun: 30 }, SISTEM, simdi);
    const kisi = cariAc(depo, { tur: 'musteri', unvan: 'Ayşe Demir', vergiNo: '10000000146' }, SISTEM, simdi);
    const toptanci = cariAc(depo, { tur: 'tedarikci', unvan: 'Anadolu Gıda Toptan Ltd.', vergiNo: '4567890128' }, SISTEM, simdi);
    stokKartiAc(depo, { ad: 'Filtre kahve (kg)', birim: 'KGM', kdvOrani: 1n, kritikSeviye: 20_000n }, SISTEM);
    defter.kaydet({ tarih: '2026-01-02', aciklama: 'Açılış: sermaye', satirlar: [{ hesap: banka.hesap, borc: 50_000_000n, alacak: 0n }, { hesap: '500', borc: 0n, alacak: 50_000_000n }] }, SISTEM);
    defter.kaydet({ tarih: '2026-01-02', aciklama: 'Kasaya para', satirlar: [{ hesap: kasa.hesap, borc: 1_000_000n, alacak: 0n }, { hesap: banka.hesap, borc: 0n, alacak: 1_000_000n }] }, SISTEM);
    let faturalar = 0;
    for (const [ay, tutar] of [['09', 1_250_000n], ['10', 1_480_000n], ['11', 1_390_000n]] as const) {
      satisFaturasiKes(depo, defter, { cariKodu: sirket.kod, tarih: `2026-${ay}-05`, vadeTarihi: `2026-${ay}-28`, kalemler: [{ aciklama: 'Ofis kahvaltı ikramı', miktar: '1', birim: 'C62', birimFiyat: tutar, kdvOrani: 10n }] }, SISTEM, simdi);
      satisFaturasiKes(depo, defter, { cariKodu: kisi.kod, tarih: `2026-${ay}-12`, kalemler: [{ aciklama: 'Doğum günü pastası', miktar: '1', birim: 'C62', birimFiyat: 180_000n, kdvOrani: 10n }] }, SISTEM, simdi);
      alisFaturasiKaydet(depo, defter, { no: `AGT2026${ay}0001`, cariKodu: toptanci.kod, tarih: `2026-${ay}-03`, kalemler: [{ aciklama: 'Mutfak malzemesi', miktar: '1', birim: 'C62', birimFiyat: 420_000n, kdvOrani: 1n, hesap: '770' }] }, SISTEM, simdi);
      sablonlaKaydet(depo, defter, { sablon: 'KIRA', tarih: `2026-${ay}-01`, tutar: 4_000_000n, karsiHesap: banka.hesap, belgeNo: `${ay}. ay kira`, alici: { ad: 'Hasan Kaya', vkn: '10000000146', adres: 'Bahariye Cd. 10 Kadıköy İstanbul' } } as any, MM);
      sablonlaKaydet(depo, defter, { sablon: 'ELEKTRIK', tarih: `2026-${ay}-20`, tutar: 360_000n, karsiHesap: banka.hesap, belgeNo: `EL-${ay}` } as any, SISTEM);
      faturalar += 3;
    }
    belgeEkle(depo, { kanal: 'whatsapp', dosyaAdi: 'market-fisi.jpg' }, simdi);
    belgeEkle(depo, { kanal: 'mobil', dosyaAdi: 'akaryakit.jpg' }, simdi);
    // Okunmuş, onay bekleyen bir fiş: ekranlarda "Kontrol et ve onayla" akışı boş kalmasın.
    belgeEkle(depo, { kanal: 'eposta', dosyaAdi: 'kirtasiye-fisi.pdf', okunan: { tur: 'perakende-fis', unvan: 'Moda Kırtasiye', no: '0042', tarih: '2026-11-28', kdvGruplari: [{ oran: 20n, matrah: 125_000n, kdv: 25_000n }], toplam: 150_000n, guven: 94, odeme: 'nakit' } }, simdi);
    // Onay bekleyen iki banka hareketi: müşteri ödemesi (vergi numarasından eşleşir) ve hesap işletim ücreti.
    ekstreYukle(depo, banka.kod, [['Tarih', 'Açıklama', 'Tutar'], ['28.11.2026', 'GELEN EFT YILDIZ YAZILIM AS 9876543217 EYLUL FATURA', '13.750,00'], ['29.11.2026', 'HESAP ISLETIM UCRETI', '-150,00']], { tarih: 0, aciklama: 1, tutar: 2 }, SISTEM, true, simdi);
    talepAc(depo, { tur: 'eksik-belge', baslik: 'Kasım kira faturası eksik', ayrinti: 'Kasım ayı dükkân kirasının makbuzunu veya faturasını yükler misiniz?', donem: '2026-11', sonTarih: '2026-12-20' }, MM, simdi);
    mesajGonder(depo, 'Merhaba, kasım KDV beyannamesini 26 Aralık\'tan önce vereceğim. Eksik belge kalırsa haber veririm.', MM, simdi);
    // Ana sayfa döviz köşesi için iki örnek TCMB bülteni (rakamlar gerçek kur değildir).
    const bulten = (tarih: string, no: string, usd: [string, string], eur: [string, string]) => bulteniSakla(depo, { tarih, bultenNo: no, kaynak: 'deneme', alinmaZamani: simdi.toISOString(),
      kurlar: { USD: { kod: 'USD', ad: 'ABD DOLARI', birim: 1, dovizAlis: usd[0], dovizSatis: usd[1] }, EUR: { kod: 'EUR', ad: 'EURO', birim: 1, dovizAlis: eur[0], dovizSatis: eur[1] } } });
    bulten('2026-11-26', '2026/229', ['42.3105', '42.3868'], ['49.0112', '49.0995']);
    bulten('2026-11-27', '2026/230', ['42.3517', '42.4280'], ['48.9230', '49.0112']);
    // Pazaryeri ekranı boş kalmasın: Trendyol bağlantısı (anahtarsız, test ortamı) ve fatura bekleyen siparişler (uydurma).
    baglantiKaydet(depo, { kod: 'trendyol', tur: 'pazaryeri', ad: 'Trendyol', acik: true, ayarlar: { saglayici: 'trendyol', saticiId: '123456', ortam: 'test' }, gizliAnahtar: 'denk-trendyol-test' }, SISTEM, simdi);
    const siparis = (pz: 'trendyol' | 'hepsiburada', id: number, gun: string, ad: string, soyad: string, satirlar: { productName: string; quantity: number; lineGrossAmount: number; vatRate: number; barcode?: string }[]) => {
      const ham = { shipmentPackageId: id, orderNumber: `${pz === 'trendyol' ? 'TY' : 'HB'}${id}`, orderDate: Date.parse(`${gun}T10:00:00Z`), status: pz === 'trendyol' ? 'Picking' : 'Open', customerFirstName: ad, customerLastName: soyad,
        currencyCode: 'TRY', invoiceAddress: { fullName: `${ad} ${soyad}`, fullAddress: 'Moda Cd. 1 Kadıköy İstanbul', city: 'İstanbul', district: 'Kadıköy', countryCode: 'TR' }, lines: satirlar.map((x, i) => ({ lineId: i + 1, lineUnitPrice: x.lineGrossAmount / x.quantity, ...x })) };
      const anahtar = paketAnahtari(pz, id);
      depo.kartYaz('pazaryeri-paket', anahtar, { pazaryeri: pz, paketId: anahtar, siparisNo: ham.orderNumber, tarih: gun, trendyolDurumu: ham.status, durum: 'bekliyor',
        tutar: BigInt(Math.round(satirlar.reduce((a, x) => a + x.lineGrossAmount, 0) * 100)), ham, cekildi: simdi.toISOString() });
    };
    siparis('trendyol', 7001, '2026-11-29', 'Elif', 'Şahin', [{ productName: 'Filtre kahve 1 kg', quantity: 2, lineGrossAmount: 1_010, vatRate: 1 }]);
    siparis('trendyol', 7002, '2026-11-29', 'Can', 'Öztürk', [{ productName: 'Filtre kahve 1 kg', quantity: 1, lineGrossAmount: 505, vatRate: 1 }, { productName: 'Kahve kupası', quantity: 2, lineGrossAmount: 360, vatRate: 20 }]);
    siparis('hepsiburada', 8801, '2026-11-30', 'Zeynep', 'Arslan', [{ productName: 'Kahve kupası', quantity: 1, lineGrossAmount: 180, vatRate: 20 }]);
    return { cariler: 3, faturalar, belgeler: 3 };
  });
}

/**
 * Deneme mali müşavir ofisi (geliştirme: `--deneme --ofis`). Üç mükellef: deneme kafesi (verilen depo), fişleri ve kapanmış
 * ayları olan bir toptancı, dosyası bu bilgisayarda olmayan bir yazılım şirketi (panelde hata satırı nasıl görünür).
 */
export function denemeOfisiKur(kafe: TamDepo, simdi = new Date('2026-11-30T09:00:00Z')): { depo: TamDepo; ac: (m: Mukellef) => TamDepo } {
  const ofis = new SqliteDepo(':memory:');
  const toptanci = new SqliteDepo(':memory:');
  const defter = new Defter(toptanci, () => simdi);
  toptanci.islemde(() => {
    firmaKaydet(toptanci, { vergiNo: '4567890128', unvan: 'Anadolu Gıda Toptan Ltd. (DENEME)', vergiDairesi: 'Ümraniye', hukukiYapi: 'limited', faaliyet: 'alim-satim', defterTuru: 'bilanco', nace: '46.39.01', adres: 'Sanayi Cd. 5', il: 'İstanbul', ilce: 'Ümraniye', eFatura: true, eArsiv: true, eDefter: true, eIrsaliye: true, subeler: [] }, SISTEM, simdi);
    const banka = nakitHesapAc(toptanci, { tur: 'banka', ad: 'Ticari hesap', iban: 'TR330006100519786457841326' }, SISTEM, simdi);
    defter.kaydet({ tarih: '2026-01-02', aciklama: 'Açılış: sermaye', satirlar: [{ hesap: banka.hesap, borc: 100_000_000n, alacak: 0n }, { hesap: '500', borc: 0n, alacak: 100_000_000n }] }, SISTEM);
    for (let ay = 1; ay <= 11; ay++) {
      const donem = `2026-${String(ay).padStart(2, '0')}`;
      defter.kaydet({ tarih: `${donem}-15`, aciklama: 'Kira ödemesi', satirlar: [{ hesap: '770', borc: 2_000_000n, alacak: 0n }, { hesap: banka.hesap, borc: 0n, alacak: 2_000_000n }] }, SISTEM);
      if (ay <= 9) toptanci.donemKilitle(donem);
    }
  });
  const kim = { id: 'deneme-mm', ad: 'Deneme Mali Müşavir', rol: 'mali-musavir' as const };
  calisanEkle(ofis, { id: 'deneme-mm', ad: 'Deneme Mali Müşavir', rol: 'mali-musavir' }, kim);
  calisanEkle(ofis, { id: 'stajyer', ad: 'Deneme Stajyer', rol: 'musavir-calisani' }, kim);
  mukellefEkle(ofis, { vkn: '1234567890', unvan: 'Lezzet Durağı Gıda Ltd. Şti. (DENEME)', dosya: 'lezzet.denk' }, kim, simdi);
  mukellefEkle(ofis, { vkn: '4567890128', unvan: 'Anadolu Gıda Toptan Ltd. (DENEME)', dosya: 'anadolu.denk' }, kim, simdi);
  mukellefEkle(ofis, { vkn: '9876543217', unvan: 'Yıldız Yazılım A.Ş. (DENEME)', dosya: 'yildiz.denk' }, kim, simdi);
  calisanAta(ofis, '4567890128', 'stajyer', kim);
  const dosyalar = new Map<string, TamDepo>([['lezzet.denk', kafe], ['anadolu.denk', toptanci]]);
  return {
    depo: ofis,
    ac: m => { const d = dosyalar.get(m.dosya); if (!d) throw new DefterHatasi('DOSYA', `${m.dosya} bu bilgisayarda yok; mükellef dosyası eşitlenmemiş`); return d; },
  };
}

// ── Abonelik iskeleti (ayar.abonelik): paketler ve kullanım ölçümü. Fiyatlar ve kotalar kullanıcı kararıyla en son girilecek. ──
export type Paket = 'deneme' | 'esnaf' | 'kobi' | 'musavir';
export interface PaketTanimi { paket: Paket; ad: string; kime: string; fiyatAylik: null; belgeKotasi: number | null; kullaniciSiniri: number | null; mukellefSiniri: number | null }
export const PAKETLER: readonly PaketTanimi[] = [
  { paket: 'deneme', ad: 'Deneme', kime: 'Satın almadan önce deneyen herkes', fiyatAylik: null, belgeKotasi: null, kullaniciSiniri: null, mukellefSiniri: null },
  { paket: 'esnaf', ad: 'Esnaf', kime: 'Şahıs işletmesi, basit ve işletme defteri', fiyatAylik: null, belgeKotasi: null, kullaniciSiniri: null, mukellefSiniri: null },
  { paket: 'kobi', ad: 'KOBİ', kime: 'Bilanço esasında şirket', fiyatAylik: null, belgeKotasi: null, kullaniciSiniri: null, mukellefSiniri: null },
  { paket: 'musavir', ad: 'Mali Müşavir', kime: 'Mali müşavir ofisi, sınırsız mükellef', fiyatAylik: null, belgeKotasi: null, kullaniciSiniri: null, mukellefSiniri: null },
];

export interface Abonelik { paket: Paket; baslangic: string; bitis: string | null }
const ABO = 'abonelik';
export const abonelik = (depo: TamDepo) => depo.kart<Abonelik>(ABO, ABO);

/** Deneme başlatır; süre (gün) fiyatlandırma kararıyla birlikte belirlenecek, şimdilik parametre. */
export function denemeBaslat(depo: TamDepo, bugun: string, gun: number): Abonelik {
  if (abonelik(depo)) throw new DefterHatasi('ABONELIK', 'Abonelik zaten var');
  if (gun <= 0) throw new DefterHatasi('SURE', 'Deneme süresi pozitif olmalı');
  const a: Abonelik = { paket: 'deneme', baslangic: bugun, bitis: new Date(Date.parse(bugun) + gun * 86_400_000).toISOString().slice(0, 10) };
  depo.kartYaz(ABO, ABO, a);
  return a;
}

/** Abonelik durumu: süre biterken uyarır; süre bitse de veri silinmez ve okunabilir kalır (yasal saklama). */
export function abonelikDurumu(depo: TamDepo, bugun: string): { durum: 'yok' | 'aktif' | 'bitiyor' | 'bitti'; kalanGun?: number; yazmaAcik: boolean } {
  const a = abonelik(depo);
  if (!a) return { durum: 'yok', yazmaAcik: true };
  if (!a.bitis) return { durum: 'aktif', yazmaAcik: true };
  const kalan = Math.round((Date.parse(a.bitis) - Date.parse(bugun)) / 86_400_000);
  if (kalan < 0) return { durum: 'bitti', kalanGun: kalan, yazmaAcik: false };
  return { durum: kalan <= 3 ? 'bitiyor' : 'aktif', kalanGun: kalan, yazmaAcik: true };
}

/** Kullanım ölçümü (kota ve fiyat kararı için veri): ay bazında belge, fatura ve fiş sayısı. */
export function kullanim(depo: TamDepo, ay: string) {
  return {
    ay,
    fis: depo.fisler().filter(f => f.tarih.startsWith(ay)).length,
    fatura: depo.kartlar<{ tarih: string }>('fatura').filter(f => f.tarih.startsWith(ay)).length,
    belge: depo.kartlar<{ geldi: string }>('kuyruk').filter(b => b.geldi.startsWith(ay)).length,
  };
}
