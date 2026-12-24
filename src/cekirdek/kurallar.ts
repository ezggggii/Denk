import { DefterHatasi } from './defter.ts';

/**
 * Yürürlük tarihli kural tablosu. Hiçbir oran veya sınır koda gömülmez;
 * bir kural her zaman "hangi tarihte geçerliydi?" sorusuyla okunur.
 */
export interface Kural<T> {
  /** ISO tarih, bu günden itibaren geçerli (dahil). */
  baslangic: string;
  /** ISO tarih, bu güne kadar geçerli (dahil). Yoksa hâlâ geçerli. */
  bitis?: string;
  deger: T;
  /** Resmî kaynak: Resmî Gazete, karar no, tebliğ. */
  kaynak: string;
  /** Bilgi katmanındaki mevzuat kimliği (src/bilgi/mevzuat.ts). */
  mevzuat?: string;
  /** Resmî metinle karşılaştırılıp danışman SMMM tarafından onaylandı mı? */
  dogrulandi: boolean;
  /**
   * Değer resmî metnin kendisiyle (Resmî Gazete) karşılaştırıldı ve tuttu: hangi metin, ne zaman okundu.
   * SMMM onayı ayrıdır; bu alan dolu olsa da dogrulandi ancak SMMM incelemesinden sonra açılır.
   */
  resmiMetin?: { kaynak: string; okundu: string };
}

export class KuralTablosu<T> {
  readonly ad: string;
  private readonly kurallar: Kural<T>[];

  /** Tablodaki tüm kurallar (bilgi katmanı ve testler için). */
  tumu(): readonly Kural<T>[] { return this.kurallar; }

  constructor(ad: string, kurallar: Kural<T>[]) {
    this.ad = ad;
    this.kurallar = [...kurallar].sort((a, b) => a.baslangic.localeCompare(b.baslangic));
    for (let i = 1; i < this.kurallar.length; i++) {
      const once = this.kurallar[i - 1], simdi = this.kurallar[i];
      if (!once.bitis || once.bitis >= simdi.baslangic) {
        throw new Error(`${ad}: ${once.baslangic} ve ${simdi.baslangic} kuralları çakışıyor`);
      }
    }
  }

  /** Verilen tarihte geçerli kuralı döndürür; yoksa hata verir (sessizce varsayılan kullanılmaz). */
  gecerli(tarih: string): Kural<T> {
    const k = this.kurallar.find(r => r.baslangic <= tarih && (!r.bitis || tarih <= r.bitis));
    // DefterHatasi: HTTP katmanı bunu 500 değil kullanıcı hatası olarak döndürsün.
    if (!k) throw new DefterHatasi('KURAL', `${this.ad}: ${tarih} için geçerli kural yok`);
    return k;
  }
}

/**
 * Genel KDV oranları (yüzde).
 * DURUM: Bilgi amaçlı derlendi, resmî karar metniyle doğrulanacak (araştırma kuyruğu madde 1).
 */
export const KDV_ORANLARI = new KuralTablosu<readonly bigint[]>('KDV oranları', [
  // 2026-12-14: önceki oranlar eklendi (geçmiş dönem faturası ve 2023 öncesi karşılaştırma için)
  { baslangic: '2008-01-01', bitis: '2023-07-09', deger: [1n, 8n, 18n], kaynak: '2007/13033 sayılı BKK 1. madde (RG 30.12.2007/26742), CBK 7346 öncesi metin', mevzuat: 'KDVK-28', dogrulandi: false },
  { baslangic: '2023-07-10', deger: [1n, 10n, 20n], kaynak: 'CBK 7346 (RG 07.07.2023/32241), 2007/13033 sayılı BKK 1. madde', mevzuat: 'KDVK-28', dogrulandi: false,
    resmiMetin: { kaynak: 'RG 07.07.2023/32241, CBK 7346: %18→%20, %8→%10; yayımını izleyen üçüncü gün (10.07.2023) yürürlük. %1 oranı 2007/13033 sayılı BKK\'da değişmedi (BKK tam metni ayrıca okunacak)', okundu: '2026-12-10' } },
]);

/**
 * VUK had ve tutarları (kuruş).
 * Kaynak: VUK Genel Tebliği Sıra No 588 (RG 31.12.2025); ikincil kaynaktan okundu, resmî metinle doğrulanacak.
 */
export const VUK_TUTARLARI = new KuralTablosu<{ faturaSiniri: bigint; dogrudanGiderSiniri: bigint; supheliAlacakSiniri: bigint }>('VUK tutarları', [
  // 2026-12-11: 2025 satırı eklendi. Yoksa Ocak 2026'da girilen Aralık 2025 tarihli alış faturası "geçerli kural yok" hatası veriyordu.
  { baslangic: '2025-01-01', bitis: '2025-12-31', deger: { faturaSiniri: 990_000n, dogrudanGiderSiniri: 990_000n, supheliAlacakSiniri: 2_000_000n }, kaynak: 'VUK GT 577 (RG 30.12.2024/32768 2. mük.); KPMG Vergi bülteni üzerinden okundu 2026-12-11', mevzuat: 'VUK-GT-588', dogrulandi: false },
  { baslangic: '2026-01-01', bitis: '2026-12-31', deger: { faturaSiniri: 1_200_000n, dogrudanGiderSiniri: 1_200_000n, supheliAlacakSiniri: 2_500_000n }, kaynak: 'VUK GT 588 (RG 31.12.2025/33124 5. mük.)', mevzuat: 'VUK-GT-588', dogrulandi: false,
    resmiMetin: { kaynak: 'RG 31.12.2025/33124 5. mük., VUK GT 588 eki liste: md. 232 fatura 12.000 TL, md. 313 doğrudan gider 12.000 TL, md. 323 şüpheli alacak 25.000 TL', okundu: '2026-12-10' } },
]);

/** Verilen tarihte KDV oranının geçerli olup olmadığını kontrol eder. */
/**
 * İndirimli KDV oranlı mal ve hizmet listeleri (2007/13033 s. BKK ekli I ve II sayılı listeler). I sayılı listedekiler
 * KDV_ORANLARI'nın ilk (%1), II sayılı listedekiler ikinci (%10) oranına tabidir; listede olmayan genel orana (%20).
 * Her sıra kısaltılmış özetle, varsa GTİP (gümrük tarife) önekleri (noktasız) ve aramada kullanılacak anahtar kelimelerle
 * tutulur. GTİP'li sıralarda hariç tutulan pozisyonlar `haric`te; GTİP'siz sıralarda eşleşme yalnız öneridir, kesin karar
 * kullanıcının (ve SMMM'nin). Metin 5359 s. CBK (01.04.2022) işlenmiş birleştirilmiş metinden okundu; 7346 s. CBK yalnız
 * oranları değiştirdi. Sonraki liste değişiklikleri (ör. CBK 9126, RG 14.11.2024) SORULACAKLAR'da.
 */
export interface KdvListeSirasi { liste: 'I' | 'II'; sira: string; ozet: string; gtip?: readonly string[]; haric?: readonly string[]; anahtar: readonly string[] }
export const KDV_LISTELERI = new KuralTablosu<readonly KdvListeSirasi[]>('İndirimli KDV oranlı mal ve hizmet listeleri', [
  { baslangic: '2022-04-01', deger: [
    // (I) sayılı liste, A) Gıda maddeleri (GTİP fasıllarına göre)
    { liste: 'I', sira: 'A-1a', ozet: 'Canlı büyükbaş, küçükbaş ve kümes hayvanları; tavşan, geyik, keklik, bıldırcın vb.', gtip: ['0101', '0102', '0103', '0104', '0105'], anahtar: ['canlı hayvan', 'koyun', 'keçi', 'sığır', 'dana', 'tavuk', 'civciv', 'bıldırcın'] },
    { liste: 'I', sira: 'A-1b', ozet: 'Kümes hayvanı eti ve sakatatı (02.07), kümes hayvanı yağı (0209.90)', gtip: ['0207', '020990'], anahtar: ['tavuk eti', 'piliç', 'hindi', 'but', 'göğüs', 'kanat'] },
    { liste: 'I', sira: 'A-1c', ozet: 'Balıklar, kabuklular, yumuşakçalar (süs balıkları hariç)', gtip: ['03'], haric: ['030110'], anahtar: ['balık', 'hamsi', 'levrek', 'çipura', 'somon', 'karides', 'midye', 'kalamar'] },
    { liste: 'I', sira: 'A-2', ozet: 'Süt ve süt ürünleri, yumurta, bal (4. fasıl; bazı yumurta sarısı pozisyonları hariç)', gtip: ['04'], haric: ['0408112', '0408192', '0408912', '0408992'], anahtar: ['süt', 'yoğurt', 'peynir', 'ayran', 'tereyağı', 'kaymak', 'yumurta', 'bal'] },
    { liste: 'I', sira: 'A-3', ozet: 'Hayvan bağırsakları, mesaneleri ve mideleri (0504)', gtip: ['0504'], anahtar: ['işkembe', 'bağırsak'] },
    { liste: 'I', sira: 'A-4', ozet: 'Canlı bitkilerden yalnız sayılanlar (fide, fidan, aşılı çelik vb.; 6. fasılın belirli pozisyonları)', gtip: ['06012010', '060210', '060220', '06029010', '06029020', '06029030'], anahtar: ['fide', 'fidan'] },
    { liste: 'I', sira: 'A-5', ozet: 'Sebzeler (7. fasıl)', gtip: ['07'], anahtar: ['sebze', 'domates', 'patates', 'soğan', 'biber', 'salatalık', 'fasulye', 'nohut', 'mercimek'] },
    { liste: 'I', sira: 'A-6', ozet: 'Meyveler ve sert kabuklu meyveler (8. fasıl)', gtip: ['08'], anahtar: ['meyve', 'elma', 'portakal', 'muz', 'üzüm', 'fındık', 'ceviz', 'kayısı', 'incir'] },
    { liste: 'I', sira: 'A-7', ozet: 'Kahve, çay, baharat (9. fasıl)', gtip: ['09'], anahtar: ['kahve', 'çay', 'baharat', 'karabiber', 'pul biber'] },
    { liste: 'I', sira: 'A-8', ozet: 'Hububat (10. fasıl)', gtip: ['10'], anahtar: ['buğday', 'arpa', 'mısır', 'pirinç', 'çeltik', 'yulaf'] },
    { liste: 'I', sira: 'A-9', ozet: 'Değirmencilik ürünleri, un, nişasta (11. fasıl)', gtip: ['11'], anahtar: ['un', 'irmik', 'bulgur', 'nişasta'] },
    { liste: 'I', sira: 'A-10', ozet: 'Yağlı tohum ve meyvelerden yalnız sebze-meyve tohumları, nane, şeker kamışı, pamuk tohumu, yağlı tohum unları (12. fasıl)', gtip: ['12'], anahtar: ['nane', 'tohum'] },
    { liste: 'I', sira: 'A-11', ozet: 'İnsan gıdası olarak kullanılmaya elverişli yağlar ve bunların ham yağları (15. fasıl)', gtip: ['15'], anahtar: ['ayçiçek yağı', 'zeytinyağı', 'margarin', 'sıvı yağ'] },
    { liste: 'I', sira: 'A-12', ozet: 'Et, balık müstahzarları (sucuk, salam, konserve; 16. fasıl)', gtip: ['16'], anahtar: ['sucuk', 'salam', 'sosis', 'pastırma', 'ton balığı', 'konserve et'] },
    { liste: 'I', sira: 'A-13', ozet: 'Şeker ve şeker mamulleri (17. fasıl; 1704.90.30 hariç)', gtip: ['17'], haric: ['17049030'], anahtar: ['şeker', 'lokum', 'şekerleme', 'pekmez'] },
    { liste: 'I', sira: 'A-14', ozet: 'Kakao ve kakao müstahzarları, çikolata (18. fasıl)', gtip: ['18'], anahtar: ['kakao', 'çikolata'] },
    { liste: 'I', sira: 'A-15', ozet: 'Hububat, un, nişasta veya süt müstahzarları; pastacılık ürünleri, ekmek, makarna (19. fasıl)', gtip: ['19'], anahtar: ['ekmek', 'makarna', 'bisküvi', 'kek', 'pasta', 'simit', 'mama'] },
    { liste: 'I', sira: 'A-16', ozet: 'Sebze, meyve ve bitki müstahzarları (salça, turşu, reçel, meyve suyu; 20. fasıl)', gtip: ['20'], anahtar: ['salça', 'turşu', 'reçel', 'meyve suyu', 'konserve sebze'] },
    { liste: 'I', sira: 'A-17', ozet: 'Yenilen çeşitli gıda müstahzarları (21. fasıl)', gtip: ['21'], anahtar: ['maya', 'sos', 'ketçap', 'mayonez', 'hazır çorba'] },
    { liste: 'I', sira: 'A-18', ozet: '22. fasıldan yalnız sular, sayılan alkolsüz içecekler, üzüm şırası ve sirke', gtip: ['2201', '22021000001', '220290', '220430', '22090091', '22090099'], anahtar: ['su', 'maden suyu', 'sirke', 'şıra'] },
    { liste: 'I', sira: 'A-19', ozet: 'Sayılan küspeler (2306.90 belirli pozisyonlar)', gtip: ['2306901100', '2306901900'], anahtar: ['küspe'] },
    { liste: 'I', sira: 'A-20', ozet: 'Sofra tuzu (2501.00.91)', gtip: ['25010091'], anahtar: ['tuz', 'sofra tuzu'] },
    // (I) sayılı liste, B) Diğer mal ve hizmetler
    { liste: 'I', sira: 'B-2', ozet: 'Mazı, palamut, kanola, kitre; meyan kökü, ıhlamur, kekik, adaçayı, kimyon, susam, anason, kapari, harnup ve sayılan diğer bitkiler', anahtar: ['ıhlamur', 'kekik', 'adaçayı', 'kimyon', 'susam', 'anason', 'sumak', 'defne', 'harnup', 'kanola'] },
    { liste: 'I', sira: 'B-3', ozet: 'Hububat, kuru baklagil, patates, kuru soğan, sarımsak, zeytin, zeytinyağı, canlı hayvan, kırmızı et (2. fasıl; kümes hariç), tavuk yumurtası', gtip: ['02'], haric: ['0207', '020990'], anahtar: ['kırmızı et', 'dana eti', 'kuzu eti', 'kıyma', 'kuru fasulye', 'zeytin'] },
    { liste: 'I', sira: 'B-5', ozet: 'Bakanlıkça sertifikalandırılan tohumluk ve fidanlar', anahtar: ['sertifikalı tohum', 'tohumluk'] },
    { liste: 'I', sira: 'B-7', ozet: 'Suni döllenme için dondurulmuş hayvan spermaları', anahtar: ['sperma'] },
    { liste: 'I', sira: 'B-8', ozet: 'Gazete ve dergiler (elektronik satış, tablet ve poşetle satılanlar hariç)', anahtar: ['gazete', 'dergi'] },
    { liste: 'I', sira: 'B-9', ozet: 'Kullanılmış (ÖTV\'ye tabi olmayan) binek otomobili ve sayılan taşıtlar', anahtar: ['ikinci el araç', 'kullanılmış otomobil'] },
    { liste: 'I', sira: 'B-10', ozet: 'Penetrasyon asfalt (2713.20.00.00.11)', gtip: ['27132000001'], anahtar: ['asfalt'] },
    { liste: 'I', sira: 'B-11', ozet: '6306 s.K. kapsamında dönüşüm projelerindeki konutların net 150 m²\'ye kadar kısmı (ruhsat tarihine ve şartlara bağlı)', anahtar: ['kentsel dönüşüm', 'riskli yapı'] },
    { liste: 'I', sira: 'B-12', ozet: 'Konut yapı kooperatifleri ve Darülaceze\'ye yapılan inşaat taahhüt işleri', anahtar: ['yapı kooperatifi', 'inşaat taahhüt'] },
    { liste: 'I', sira: 'B-13', ozet: 'Sosyal güvenlik kuruluşları ve belediyelere net 150 m²\'ye kadar konut inşaat taahhüt işleri', anahtar: ['belediye konut', 'inşaat taahhüt'] },
    { liste: 'I', sira: 'B-14', ozet: 'Cenaze hizmetleri', anahtar: ['cenaze'] },
    { liste: 'I', sira: 'B-15', ozet: 'KDVK 13/a ile istisna araçların kiralanması', anahtar: ['gemi kiralama', 'uçak kiralama'] },
    { liste: 'I', sira: 'B-16', ozet: 'Teşvik belgeli makine ve teçhizatın finansal kiralama yoluyla teslimi (KDVK 13/d)', anahtar: ['finansal kiralama', 'leasing'] },
    { liste: 'I', sira: 'B-17', ozet: 'Sayılan makine ve teçhizat (84. ve 85. fasıl belirli pozisyonlar; kazanlar, tarım, tekstil, metal işleme makineleri vb.)', gtip: ['8402', '8403', '8404', '8406', '8410', '8411', '8417', '8419', '8420', '8421', '8424', '8426', '8427', '8428', '8429', '8430', '8432', '8433', '8434', '8435', '8436', '8437', '8438', '8439', '8440', '8441', '8442', '8445', '8446', '8447', '8451', '8453', '8454', '8455', '8456', '8457', '8458', '8459', '8460', '8461', '8462', '8463', '8464', '8465', '8468', '8474', '8477', '8501', '8504', '8514'], anahtar: ['makine', 'tezgah', 'traktör', 'forklift', 'jeneratör'] },
    { liste: 'I', sira: 'B-18', ozet: 'Kur\'an-ı Kerim (meal ve tefsir dahil), Tevrat, Zebur ve İncil', anahtar: ['kuran', 'kur\'an', 'tevrat', 'incil'] },
    { liste: 'I', sira: 'B-20', ozet: 'Belediye şirketlerinin belediyelere sunduğu personel çalıştırmaya dayalı hizmetler (4734 md. 62/1-e)', anahtar: ['belediye şirketi', 'personel hizmeti'] },
    { liste: 'I', sira: 'B-21', ozet: 'Yenilenmiş ürün garantili, yenilenmiş cep telefonu teslimleri', anahtar: ['yenilenmiş telefon'] },
    // (II) sayılı liste
    { liste: 'II', sira: '1', ozet: 'Kütlü ve elyaf pamuk, linter, tiftik, yün ve yapağı', anahtar: ['pamuk', 'yün', 'tiftik'] },
    { liste: 'II', sira: '2', ozet: 'Ham post ve deriler (41.01, 41.02 ve sayılanlar)', gtip: ['4101', '4102'], anahtar: ['ham deri', 'post'] },
    { liste: 'II', sira: '3', ozet: 'İplikler ve iplik imali için filament ve lifler', anahtar: ['iplik', 'elyaf'] },
    { liste: 'II', sira: '4', ozet: 'Her nevi mensucat (kumaş, örme dahil)', anahtar: ['kumaş', 'mensucat'] },
    { liste: 'II', sira: '5', ozet: 'Mensucattan hazır giyim ve ev tekstili (konfeksiyon), vatka, keçe, dantela', anahtar: ['giyim', 'tişört', 'gömlek', 'pantolon', 'elbise', 'nevresim', 'havlu', 'perde'] },
    { liste: 'II', sira: '6', ozet: 'İşlenmiş post, deri ve köseleler ve bunlardan mamul giyim eşyası', anahtar: ['deri ceket', 'işlenmiş deri'] },
    { liste: 'II', sira: '7', ozet: 'Ayakkabı, terlik, çizme ve benzerleri', anahtar: ['ayakkabı', 'terlik', 'çizme', 'bot'] },
    { liste: 'II', sira: '8', ozet: 'Çanta, bavul, valiz ve benzerleri', anahtar: ['çanta', 'bavul', 'valiz'] },
    { liste: 'II', sira: '9', ozet: 'Halılar ve diğer yer kaplamaları', anahtar: ['halı', 'kilim', 'yer kaplaması'] },
    { liste: 'II', sira: '10', ozet: 'Fason yapılan tekstil, konfeksiyon, deri ve saya işleri', anahtar: ['fason'] },
    { liste: 'II', sira: '11', ozet: '3100 s.K. kapsamındaki ödeme kaydedici cihazlar (yazar kasa)', anahtar: ['yazar kasa', 'ökc', 'ödeme kaydedici'] },
    { liste: 'II', sira: '12', ozet: 'Sayılan ticari taşıtlar (otobüs, minibüs vb.) ve kiralama', anahtar: ['otobüs', 'minibüs'] },
    { liste: 'II', sira: '13', ozet: 'Gazete kağıdı ve sayılan baskı ve yazı kağıtları', gtip: ['4801'], anahtar: ['gazete kağıdı'] },
    { liste: 'II', sira: '14', ozet: 'Kitap ve benzeri yayınlar (elektronik ortamda satış ve bazı istisnalar hariç)', anahtar: ['kitap', 'roman', 'ders kitabı'] },
    { liste: 'II', sira: '15', ozet: 'Üniversite, özel okul, kurs, kreş ve özel eğitim kurumlarının eğitim-öğretim hizmetleri', anahtar: ['eğitim', 'okul ücreti', 'kurs', 'kreş', 'dershane'] },
    { liste: 'II', sira: '16', ozet: 'Sinema, tiyatro, opera, operet, bale, müze giriş ücretleri', anahtar: ['sinema bileti', 'tiyatro', 'müze'] },
    { liste: 'II', sira: '17', ozet: 'İnsan gıdası mamalar; antiserum, immunglobulin, kan ve kan ürünleri, aşılar', anahtar: ['bebek maması', 'aşı', 'kan ürünü'] },
    { liste: 'II', sira: '18', ozet: 'Sağlık Bakanlığınca ruhsatlandırılan beşeri tıbbi ürünler (ilaç)', anahtar: ['ilaç', 'tablet', 'şurup'] },
    { liste: 'II', sira: '19', ozet: 'Tıbbi ürünlerin hammaddesi olan sayılan mallar', anahtar: ['ilaç hammaddesi'] },
    { liste: 'II', sira: '20', ozet: 'Veteriner tıbbi ürünleri', anahtar: ['veteriner ilacı'] },
    { liste: 'II', sira: '21', ozet: 'İnsan ve hayvan sağlığına yönelik koruyucu, teşhis ve tedavi hizmetleri (hastane, muayenehane, veteriner)', anahtar: ['muayene', 'tedavi', 'hastane', 'diş hekimi', 'veteriner hizmeti'] },
    { liste: 'II', sira: '22', ozet: 'Tıbbi cihazlar ve kiralanması', gtip: ['3001', '3005', '3006', '9018', '9019', '9021'], anahtar: ['tıbbi cihaz', 'ortopedik', 'protez'] },
    { liste: 'II', sira: '24', ozet: 'Lokanta, kafe, pastane vb. yeme-içme hizmetleri (gazino, bar, diskotek hariç; alkollü içecek hariç)', anahtar: ['yemek', 'lokanta', 'restoran', 'kafe', 'yeme içme', 'catering'] },
    { liste: 'II', sira: '25', ozet: 'Otel, motel, pansiyon, tatil köyü vb. tesislerde geceleme hizmetleri', anahtar: ['konaklama', 'otel', 'pansiyon', 'geceleme'] },
    { liste: 'II', sira: '26', ozet: 'Yaşlı, engelli ve düşkünler için bakım ve huzurevleri, yetimhaneler', anahtar: ['huzurevi', 'bakımevi'] },
    { liste: 'II', sira: '27', ozet: 'Belediyelerin atık su hizmetleri', anahtar: ['atık su'] },
    { liste: 'II', sira: '28', ozet: 'Süt sağma ve sütçülük makineleri (84.34)', gtip: ['8434'], anahtar: ['süt sağma'] },
    { liste: 'II', sira: '29', ozet: 'Sayılan iş ve dikiş makineleri (ekskavatör, beko loder, dikiş ve örgü makineleri, torna)', gtip: ['84295210', '8429529000011', '84295900101', '8447', '845210', '84522100', '84522900', '8458', '8459'], anahtar: ['ekskavatör', 'beko loder', 'dikiş makinesi'] },
    { liste: 'II', sira: '30', ozet: 'Yap-işlet-devret projeleri kapsamındaki işler (3996 s.K.)', anahtar: ['yap işlet devret'] },
    { liste: 'II', sira: '31', ozet: 'Konut ısınması için dökme LPG', gtip: ['27111900001'], anahtar: ['lpg', 'dökme gaz'] },
    { liste: 'II', sira: '32', ozet: 'Adli yardım kapsamındaki avukatlık hizmetleri', anahtar: ['adli yardım'] },
    { liste: 'II', sira: '34', ozet: 'Konut aboneliklerine ait elektrik ve doğal gaz teslimi (sayılan aboneler)', anahtar: ['elektrik faturası', 'doğal gaz'] },
    { liste: 'II', sira: '35', ozet: 'Konutların net 150 m²\'ye kadar kısmı (ruhsat tarihi ve arsa değerine bağlı şartlarla)', anahtar: ['konut satışı', 'daire'] },
    { liste: 'II', sira: '36', ozet: 'Arsa ve arazi teslimleri', anahtar: ['arsa', 'arazi', 'tarla'] },
    { liste: 'II', sira: '37', ozet: 'Sabun, şampuan, deterjan, dezenfektan, ağız ve diş sağlığı ürünleri, tuvalet kağıdı, peçete, bebek bezi, kadın pedi vb. (sayılanlar)', gtip: ['3306', '3401', '3402'], anahtar: ['sabun', 'şampuan', 'deterjan', 'diş macunu', 'tuvalet kağıdı', 'peçete', 'bebek bezi', 'ped'] },
    { liste: 'II', sira: '38', ozet: 'Sayılan tarım makineleri ve diğer makineler (84.04, 84.33, 84.42 vb.)', gtip: ['8404', '8433', '8442'], anahtar: ['biçerdöver', 'tarım makinesi'] },
  ],
    kaynak: '2007/13033 s. BKK ekli I ve II sayılı listeler, 5359 s. CBK (RG 30.03.2022) işlenmiş birleştirilmiş metin; oranlar CBK 7346', mevzuat: 'KDVK-28', dogrulandi: false,
    resmiMetin: { kaynak: 'BKK 2007/13033 (RG 30.12.2007/26742) ekli listeler, alomaliye.com "Güncel KDV Oranları" birleştirilmiş metni (5359 s. CBK işlenmiş): sıra başlıkları ve GTİP pozisyonları karşılaştırıldı; özetler kısaltılmıştır, sıraların ayrıntılı şartları metinde', okundu: '2026-12-14' } },
]);

export function kdvOraniGecerliMi(tarih: string, oran: bigint): boolean {
  return oran === 0n || KDV_ORANLARI.gecerli(tarih).deger.includes(oran);
}

// ───────────────────────────────────────────────────────────────────────────
// Muhasebe Altyapı Rehberi "Yasal çerçeve" bölümünden gelen kurallar.
// Tablolar 2026 başından itibaren tanımlı; daha eski tarihli kayıt için önce o yılın değerleri yüklenmeli
// (geçerli kural yoksa tablo hata verir, sessizce bugünkü değeri kullanmaz).
// Hepsi ikincil kaynaktan; resmî metinle ve SMMM ile teyit edilene kadar dogrulandi: false.
// ───────────────────────────────────────────────────────────────────────────

const Y2026 = '2026-01-01';
const Y2025 = '2025-01-01';

/** Fatura düzenleme süresi (gün). Sayma yöntemi tartışmalı (araştırma kuyruğu madde 3). */
export const FATURA_SURESI = new KuralTablosu<{ gun: number; uyariGunu: number }>('Fatura düzenleme süresi', [
  // 7 günlük süre yıllardır değişmedi; geçmiş yıl kaydı da kontrol edilebilsin diye 2025 başından tanımlı.
  { baslangic: Y2025, deger: { gun: 7, uyariGunu: 5 }, kaynak: 'VUK 231/5 (alomaliye 08.01.2026)', mevzuat: 'VUK-231-5', dogrulandi: false,
    resmiMetin: { kaynak: 'mevzuat.gov.tr güncel metin VUK 231/5: fatura teslim veya hizmetten itibaren azami yedi gün içinde; süresinde düzenlenmeyen fatura hiç düzenlenmemiş sayılır', okundu: '2026-12-10' } },
]);

/**
 * VUK 177 bilanço esası sınırları (kuruş). 177/1: yıllık alış VEYA yıllık satış (alım-satım, imalat); 177/2: gayrisafi iş
 * hasılatı (hizmet); 177/3: karma faaliyette iş hasılatının 5 katı ile yıllık satışın toplamı (karma sınırı alış sınırına eşit).
 * Sınıf değiştirme kuralları (VUK 179-180) firma.ts defterSinifi içinde.
 */
export const BILANCO_SINIRLARI = new KuralTablosu<{ alis: bigint; satis: bigint; hizmet: bigint | null; karma: bigint | null }>('Bilanço esası sınırları', [
  { baslangic: '2025-01-01', bitis: '2025-12-31', deger: { alis: 200_000_000n, satis: 280_000_000n, hizmet: 99_000_000n, karma: 200_000_000n }, kaynak: 'VUK 177, VUK GT 577 (PwC had ve tutarlar tablosu, okundu 2026-12-09)', mevzuat: 'VUK-177', dogrulandi: false },
  { baslangic: Y2026, bitis: '2026-12-31', deger: { alis: 250_000_000n, satis: 350_000_000n, hizmet: 120_000_000n, karma: 250_000_000n }, kaynak: 'VUK 177, VUK GT 588 (RG 31.12.2025/33124 5. mük.)', mevzuat: 'VUK-177', dogrulandi: false,
    resmiMetin: { kaynak: 'RG 31.12.2025/33124 5. mük., VUK GT 588 eki liste md. 177: alış 2.500.000, satış 3.500.000, iş hasılatı 1.200.000, hasılatın beş katı + satış 2.500.000 TL', okundu: '2026-12-10' } },
]);

/** Saklama süreleri (yıl). Amortismana tabi varlık belgesi: itfadan sonra ayrıca 5 yıl. */
export const SAKLAMA_SURELERI = new KuralTablosu<{ vuk: number; ttk: number; sgk: number; amortismanSonrasi: number }>('Saklama süreleri', [
  { baslangic: Y2026, deger: { vuk: 5, ttk: 10, sgk: 10, amortismanSonrasi: 5 }, kaynak: 'VUK 253, TTK 82, 5510 (TÜRMOB)', mevzuat: 'VUK-253', dogrulandi: false,
    resmiMetin: { kaynak: 'mevzuat.gov.tr güncel metin VUK 253 (izleyen yıldan başlayarak beş yıl) ve TTK 82/5 (on yıl). SGK 10 yıl ve amortisman sonrası süre henüz karşılaştırılmadı', okundu: '2026-12-10' } },
]);

/**
 * e-Belge eşikleri (kuruş). Kâğıt fatura istisnası yalnız basit usul ve işletme esası için, 31.12.2026'ya kadar.
 * e-İrsaliye: bir yılın brüt satış hasılatı eIrsaliyeHasilat ve üstüyse izleyen yılın eIrsaliyeGecisAyi'nci ayı başından zorunlu.
 * e-Fatura: bir yılın brüt satış hasılatı eFaturaHasilat (internetten satışta eTicaretHasilat) ve üstüyse izleyen yılın
 * eFaturaGecisAyi'nci ayı başından; e-Fatura'ya geçen izleyen yılbaşından e-Defter'e geçer. 3 milyon ve 500 bin TL sınırları
 * ikincil kaynaktan (alomaliye 25.06.2024, Faturaport 2026); GT 509 birleştirilmiş metniyle doğrulanacak.
 */
export const EBELGE_ESIKLERI = new KuralTablosu<{ kagitFaturaIstisnasi: bigint | null; eIrsaliyeHasilat: bigint; eIrsaliyeGecisAyi: number; eFaturaHasilat: bigint; eTicaretHasilat: bigint; eFaturaGecisAyi: number }>('e-Belge eşikleri', [
  { baslangic: Y2026, bitis: '2026-12-31', deger: { kagitFaturaIstisnasi: 300_000n, eIrsaliyeHasilat: 1_000_000_000n, eIrsaliyeGecisAyi: 7, eFaturaHasilat: 300_000_000n, eTicaretHasilat: 50_000_000n, eFaturaGecisAyi: 7 }, kaynak: 'VUK GT 509 IV.2.4.3 (GT 573 ve 589 değişiklikleriyle); e-İrsaliye IV.3.5-6', mevzuat: 'VUK-GT-509', dogrulandi: false,
    resmiMetin: { kaynak: 'Kâğıt fatura sınırı: RG 12.11.2024/32720 VUK GT 573 md. 2 (2025\'te vergiler dahil 3 Bin TL, 2026\'dan itibaren tutarına bakılmaksızın e-Arşiv) ve RG 31.12.2025/33124 5. mük. VUK GT 589 (basit usul ve işletme esası için 2025 kuralı 31.12.2026\'ya kadar, 1.1.2027\'den tutarsız). e-İrsaliye: mevzuat.gov.tr birleştirilmiş VUK GT 509 IV.3.5-7 (2021 ve sonrası hesap dönemlerinde brüt satış hasılatı 10 Milyon TL ve üzeri olanlar müteakip hesap döneminin 7. ayı başından; ÖTV, maden, demir-çelik, şeker, gübre, hal ve inşaat demiri izleme kapsamındakiler için ayrı başlangıç; GİB yazılı bildirimle de zorunlu tutabilir) tuttu', okundu: '2026-12-10' } },
  // 01.01.2027'den itibaren tutardan bağımsız e-belge bekleniyor; kesin metin araştırma kuyruğu madde 4.
  // 01.01.2027: e-Arşiv'e dahil olmayanlar faturayı GİB portalı, Güvenli Mobil Ödeme (GT 507), Taksi Mali Cihaz (GT 591) ya da
  // e-Belge izinli YN ÖKC (GT 593) üzerinden e-Arşiv olarak düzenleyebilir; ÖKC fatura bilgi fişi kalkar (VUK GT 598, RG 24.11.2026/33440).
  { baslangic: '2027-01-01', deger: { kagitFaturaIstisnasi: null, eIrsaliyeHasilat: 1_000_000_000n, eIrsaliyeGecisAyi: 7, eFaturaHasilat: 300_000_000n, eTicaretHasilat: 50_000_000n, eFaturaGecisAyi: 7 }, kaynak: 'VUK GT 509 IV.2.4.3 (GT 589 ile basit usul ve işletme esası 1.1.2027\'den tutarsız); VUK GT 598', mevzuat: 'VUK-GT-509', dogrulandi: false,
    resmiMetin: { kaynak: 'RG 31.12.2025/33124 5. mük. VUK GT 589 md. 1; RG 24.11.2026/33440 VUK GT 598 md. 2, 7, 15 (1.1.2027 yürürlük)', okundu: '2026-12-10' } },
]);

/**
 * KDV kısmi tevkifat oranları (pay/10), KDV GUT I/C-2.1.3.2 hizmetleri. Anahtarlar ubl.ts TEVKIFAT_KODLARI ile aynı.
 * 2026-12-14: teslimler (I/C-2.1.3.3: hurda, metal, demir-çelik, ağaç vb.; 2.1.3.4.1 diğer teslimler) ve ayrı çevre-bahçe kodu eklendi.
 */
export const TEVKIFAT_ORANLARI = new KuralTablosu<ReadonlyMap<string, number>>('KDV tevkifat oranları', [
  // Düzeltme 2026-12-06: önceki 7/10 ve 3/10 değerleri 2020 tarihli tablodan alınmıştı; 1.3.2021'den beri temizlik 9/10, yapım 4/10.
  // Yapım işlerinde belirlenmiş alıcı dışındaki alıcılar için tevkifat yalnız KDV dahil 5 milyon TL ve üzeri işlerde (kullanıcı seçer).
  // Güvenlik ve koruma hizmetleri GUT'ta işgücü temini kapsamında (9/10). Taşımacılık: yük 2/10, servis 5/10.
  // 2026-12-11: başlangıç 2025'e çekildi (2025'te bu oranlarda değişiklik bilinmiyor; SMMM teyidi listede). 2026 başlangıçlı tablo,
  // 2025 tarihli her alış ve satış faturasını "geçerli kural yok" hatasıyla durduruyordu.
  { baslangic: Y2025, deger: new Map([
      ['yapim', 4], ['etut-plan', 9], ['makine-bakim', 7], ['yemek', 5], ['organizasyon', 5], ['isgucu', 9], ['ozel-guvenlik', 9],
      ['yapi-denetim', 9], ['fason-tekstil', 7], ['turistik-magaza', 9], ['spor-kulubu', 9], ['temizlik', 9],
      ['yuk-tasimaciligi', 2], ['servis-tasimaciligi', 5], ['baski-basim', 7], ['diger-hizmet', 5], ['ticari-reklam', 3], ['cevre-bahce', 9],
      ['hurda-kulce', 7], ['metal-kulce', 7], ['metal-urun', 7], ['hurda-istisnadan-vazgecen', 7], ['hurda-hammadde', 9], ['pamuk-deri', 9],
      ['agac-orman', 5], ['diger-teslim', 2], ['demir-celik', 5],
    ]), kaynak: 'KDV GUT I/C-2.1.3.2.1-15 (mevzuat.gov.tr birleştirilmiş metin, Tebliğ no 19631)', mevzuat: 'KDV-GUT', dogrulandi: false,
    resmiMetin: { kaynak: 'mevzuat.gov.tr KDV Genel Uygulama Tebliği güncel birleştirilmiş metni (RG 26.04.2014/28983 ve değişiklikleri) I/C-2.1.3.2.1-15: yapım 4/10, etüt-proje-danışmanlık 9/10, makine bakım-onarım 7/10, yemek ve organizasyon 5/10, işgücü temini ve özel güvenlik 9/10, yapı denetim 9/10, fason tekstil-ayakkabı 7/10, turistik mağaza 9/10, spor kulübü 9/10, temizlik-çevre-bahçe 9/10, yük taşıma 2/10, servis taşıma 5/10, baskı-basım 7/10, diğer hizmetler 5/10, ticari reklam 3/10. Seri 35 (RG 16.02.2021/31397) değişiklikleri işlenmiş. 2026-12-14: GİB UBL-TR Kod Listeleri V1.43 (27.07.2026) Tevkifat Kodları Listesi 601-627 ile kod ve oran olarak karşılaştırıldı, hepsi tuttu (teslimler: hurda külçe, metal külçe, bakır-çinko-alüminyum ürünleri, istisnadan vazgeçenin hurdası 7/10; hurdadan hammadde, pamuk-yün-deri 9/10; ağaç-orman ve demir-çelik 5/10; diğer teslimler 2/10)', okundu: '2026-12-14' } },
]);

/** Cezalar (kuruş). 110.000 TL'nin 352 mi 353 mü olduğu araştırma kuyruğu madde 5. */
export const CEZALAR = new KuralTablosu<{ hesapPlaniUyumsuzlugu: bigint }>('Cezalar', [
  { baslangic: '2025-01-01', bitis: '2025-12-31', deger: { hesapPlaniUyumsuzlugu: 9_000_000n }, kaynak: 'VUK 353/6, VUK GT 577 (RG 30.12.2024/32768 2. mük.); KPMG Vergi bülteni üzerinden okundu 2026-12-11', mevzuat: 'VUK-353', dogrulandi: false },
  { baslangic: Y2026, bitis: '2026-12-31', deger: { hesapPlaniUyumsuzlugu: 11_000_000n }, kaynak: 'VUK 353/6, VUK GT 588 (RG 31.12.2025/33124 5. mük.)', mevzuat: 'VUK-353', dogrulandi: false,
    resmiMetin: { kaynak: 'RG 31.12.2025/33124 5. mük., VUK GT 588 eki liste md. 353 bent 6: muhasebe standartları, tek düzen hesap planı ve mali tablolara uymayanlara 110.000 TL (353, 352 değil)', okundu: '2026-12-10' } },
]);

/** Tüm kural tabloları, adlarıyla. Bilgi katmanı yükümlülükleri bu adlarla tablolara bağlar. */
/** KDVK 29/3: indirim hakkı, vergiyi doğuran olayın olduğu takvim yılını izleyen yılın sonuna kadar kullanılabilir. */
export const KDV_INDIRIM_SURESI = new KuralTablosu<{ izleyenYil: number }>('KDV indirim hakkı süresi', [
  // 2026-12-11: tablo 2026'dan başlıyordu; 2025 tarihli alış faturası kaydedilemiyordu. 7104 sayılı Kanunla (RG 06.04.2018) "izleyen
  // takvim yılı" kuralı 1.1.2018'den itibaren; öncesinde "ilgili takvim yılı aşılmamak şartıyla" (izleyenYil 0). Yürürlük günü SMMM listesinde.
  { baslangic: '1985-01-01', bitis: '2017-12-31', deger: { izleyenYil: 0 }, kaynak: 'KDVK 29/3 (7104 öncesi metin)', mevzuat: 'KDVK-29-34', dogrulandi: false },
  { baslangic: '2018-01-01', deger: { izleyenYil: 1 }, kaynak: 'KDVK 29/3 (7104 sayılı Kanunla değişik metin, doğrulanacak)', mevzuat: 'KDVK-29-34', dogrulandi: false,
    resmiMetin: { kaynak: 'mevzuat.gov.tr güncel metin KDVK 29/3: vergiyi doğuran olayın vuku bulduğu takvim yılını takip eden takvim yılı aşılmamak şartıyla', okundu: '2026-12-10' } },
]);

// ───────────────────────────────────────────────────────────────────────────
// Faz 2-5 kural tabloları. Hepsi ikincil kaynaktan; dogrulandi: false. SMMM ve resmî metin onayıyla açılır.
// Kaynağı belirsiz değer null bırakılır; null değeri kullanan hesap "doğrulanamadı" der, tahmin yürütmez.
// ───────────────────────────────────────────────────────────────────────────


/**
 * Gelir vergisi stopaj oranları (yüzde), GVK 94 ve 2009/14592 sayılı BKK eki Karar md. 1. Anahtar: ödeme türü (src/vergi/stopaj.ts
 * STOPAJ_TURLERI her anahtarın bendini, muhtasar ödeme tür kodunu ve kimden kesildiğini söyler).
 * 2026-12-14: ana karar metni (BKK 2009/14592, RG 03.02.2009/27130, alomaliye birleştirilmiş metni) bent bent okundu ve sonraki
 * değişikliklerle karşılaştırıldı: yıllara yaygın inşaat 1/3 CBK 3491 ile 1.3.2021'den %5 (birleştirilmiş metin eski %3'ü
 * gösteriyor, değişiklik kararı esas alındı); kâr payı 1/6 CBK 9286 ile 22.12.2024'ten %15; CBK 7343 (07.07.2023) yalnız kendi
 * payını iktisap eden şirketlerin dağıtılmış sayılan kâr payını değiştirdi. e-ticaret ödemeleri (GVK 94/19, 7524 s.K., 1.1.2025)
 * CBK 9284 ile %1 (GVK GT 330, RG 30.12.2024/32768 2. mük.). Ücret stopajı tarifeyle (GVK 103) hesaplanır, burada yok.
 */
const STOPAJ_RESMI = { kaynak: 'BKK 2009/14592 eki Karar md. 1 (RG 03.02.2009/27130; alomaliye.com birleştirilmiş metni, bentler 2-a/b, 3, 4, 5-a/b, 6, 10-a/b, 12, 13-a/b/c/d); 1/3 için CBK 3491 (RG 04.02.2021/31385) md. 1: %5, 1.3.2021; 1/6 için CBK 9286 (RG 22.12.2024/32760): %15; e-ticaret için GVK GT 330 md. 4/6: CBK 9284 ile %1', okundu: '2026-12-14' };
export const STOPAJ_ORANLARI = new KuralTablosu<ReadonlyMap<string, number>>('Stopaj oranları', [
  { baslangic: Y2025, deger: new Map([
      ['serbest-meslek', 20], ['telif', 17], ['kira-isyeri', 20], ['vakif-dernek-kira', 20], ['yillara-yaygin-insaat', 5],
      ['dar-mukellef-telif', 20], ['kar-payi', 15], ['bilet-komisyonu', 20], ['kapi-kapi-satis', 20], ['ptt-acente', 20],
      // zirai-urun: eski kayıtlar için genel oran; müstahsil makbuzu MUSTAHSIL_STOPAJ tablosunu kullanır
      ['zirai-urun', 2],
      ['esnaf-muafiyeti', 2], ['esnaf-hurda', 2], ['esnaf-mal', 5], ['esnaf-hizmet', 10],
      ['e-ticaret', 1],
    ]),
    kaynak: 'GVK 94 ve 2009/14592 sayılı BKK eki Karar md. 1 (değişiklikleriyle: CBK 3491, 4936, 9286); e-ticaret CBK 9284', mevzuat: 'GVK-94', dogrulandi: false,
    resmiMetin: STOPAJ_RESMI },
]);

/**
 * Müstahsil (çiftçi) alımlarında gelir vergisi kesintisi, yüzde (GVK 94/11, 2009/14592 sayılı BKK 1/11).
 * Ürün türüne ve malın ticaret borsasında tescil edilip edilmediğine göre değişir.
 * Kaynak: GİB Zirai Kazançlar Rehberi 2026 (alomaliye.com kopyası, okundu 2026-12-09).
 */
export type MustahsilKalemTuru = 'hayvansal' | 'bitkisel' | 'orman-hizmeti' | 'zirai-hizmet';
export const MUSTAHSIL_STOPAJ = new KuralTablosu<ReadonlyMap<MustahsilKalemTuru, { normal: number; borsa: number | null }>>('Müstahsil stopaj oranları', [
  { baslangic: Y2025, deger: new Map<MustahsilKalemTuru, { normal: number; borsa: number | null }>([
    ['hayvansal', { normal: 2, borsa: 1 }], ['bitkisel', { normal: 4, borsa: 2 }],
    ['orman-hizmeti', { normal: 2, borsa: null }], ['zirai-hizmet', { normal: 4, borsa: null }],
  ]), kaynak: 'GVK 94/11, 2009/14592 sayılı BKK; GİB Zirai Kazançlar Rehberi 2026', mevzuat: 'GVK-94', dogrulandi: false },
]);

/** Gelir vergisi tarifesi (GVK 103). Dilim sınırı kuruş, son dilimde null. Ücret gelirlerinde 3. dilim farklıdır. */
export interface TarifeDilimi { sinir: bigint | null; oran: number }
export const GELIR_VERGISI_TARIFESI = new KuralTablosu<{ ucretDisi: readonly TarifeDilimi[]; ucret: readonly TarifeDilimi[] }>('Gelir vergisi tarifesi', [
  { baslangic: Y2025, bitis: '2025-12-31', deger: {
    ucretDisi: [{ sinir: 15_800_000n, oran: 15 }, { sinir: 33_000_000n, oran: 20 }, { sinir: 80_000_000n, oran: 27 }, { sinir: 430_000_000n, oran: 35 }, { sinir: null, oran: 40 }],
    ucret: [{ sinir: 15_800_000n, oran: 15 }, { sinir: 33_000_000n, oran: 20 }, { sinir: 120_000_000n, oran: 27 }, { sinir: 430_000_000n, oran: 35 }, { sinir: null, oran: 40 }],
  }, kaynak: 'GVK GT 324 (2025 tarifesi)', mevzuat: 'GVK-103', dogrulandi: false },
  { baslangic: Y2026, bitis: '2026-12-31', deger: {
    ucretDisi: [{ sinir: 19_000_000n, oran: 15 }, { sinir: 40_000_000n, oran: 20 }, { sinir: 100_000_000n, oran: 27 }, { sinir: 530_000_000n, oran: 35 }, { sinir: null, oran: 40 }],
    ucret: [{ sinir: 19_000_000n, oran: 15 }, { sinir: 40_000_000n, oran: 20 }, { sinir: 150_000_000n, oran: 27 }, { sinir: 530_000_000n, oran: 35 }, { sinir: null, oran: 40 }],
  }, kaynak: 'GVK GT 332 md. 3/3, RG 31.12.2025/33124 5. mük.', mevzuat: 'GVK-103', dogrulandi: false,
    resmiMetin: { kaynak: 'RG 31.12.2025/33124 5. mük., GVK GT 332 md. 3/3: 190.000 / 400.000 / 1.000.000 (ücrette 1.500.000) / 5.300.000 TL; %15, 20, 27, 35, 40', okundu: '2026-12-10' } },
]);

/** Kurumlar vergisi oranı (yüzde), KVK 32. */
export const KURUMLAR_VERGISI_ORANI = new KuralTablosu<{ genel: number }>('Kurumlar vergisi oranı', [
  { baslangic: '2023-01-01', deger: { genel: 25 }, kaynak: 'KVK 32 (7456 sayılı Kanunla %25)', mevzuat: 'KVK', dogrulandi: false,
    resmiMetin: { kaynak: 'mevzuat.gov.tr güncel metin KVK 32/1: kurum kazancı üzerinden %25 (banka, finans ve sigorta kurumları için ayrı oran)', okundu: '2026-12-10' } },
]);

/**
 * Binek otomobil gider ve amortisman kısıtlaması (GVK 40/5, KVK 11). Tutarlar kuruş.
 * giderOrani: giderlerin indirilebilir kısmı (yüzde); kalan kanunen kabul edilmeyen gider.
 */
export const BINEK_OTO = new KuralTablosu<{ giderOrani: number; aylikKira: bigint; otvKdvGider: bigint; amortismanOtvKdvHaric: bigint; amortismanOtvKdvDahil: bigint }>('Binek otomobil kısıtlaması', [
  { baslangic: Y2025, bitis: '2025-12-31', deger: { giderOrani: 70, aylikKira: 3_700_000n, otvKdvGider: 99_000_000n, amortismanOtvKdvHaric: 110_000_000n, amortismanOtvKdvDahil: 210_000_000n }, kaynak: 'GVK GT 324 (PwC binek oto tablosu)', mevzuat: 'GVK-40', dogrulandi: false },
  { baslangic: Y2026, bitis: '2026-12-31', deger: { giderOrani: 70, aylikKira: 4_600_000n, otvKdvGider: 120_000_000n, amortismanOtvKdvHaric: 138_000_000n, amortismanOtvKdvDahil: 260_000_000n }, kaynak: 'GVK GT 332 md. 3/2-e ve ğ (RG 31.12.2025/33124 5. mük.); %70 oranı GVK 40/5', mevzuat: 'GVK-40', dogrulandi: false,
    resmiMetin: { kaynak: 'RG 31.12.2025/33124 5. mük., GVK GT 332 md. 3/2-e: aylık kira 46.000 TL, ÖTV+KDV gideri 1.200.000 TL, amortisman 1.380.000 TL (vergiler hariç) / 2.600.000 TL (vergiler maliyette ya da ikinci el). %70 gider oranı mevzuat.gov.tr GVK 40/5 güncel metniyle tuttu', okundu: '2026-12-10' } },
]);

/**
 * Ba-Bs bildirim sınırı (KDV hariç, kuruş), VUK GT 396. Form Ba ve Bs, Eylül 2024 ve sonraki dönemler için
 * VUK GT 565 ile kaldırıldı (kaldirildi: true); bilgi artık e-Belgelerden alınıyor. Eski dönemler için tablo duruyor.
 */
export const BA_BS_SINIRI = new KuralTablosu<{ sinir: bigint; eBelgelerDahil: boolean | null; kaldirildi: boolean }>('Ba-Bs sınırı', [
  { baslangic: '2019-01-01', bitis: '2024-08-31', deger: { sinir: 500_000n, eBelgelerDahil: null, kaldirildi: false }, kaynak: 'VUK GT 396 ve değişiklikleri', mevzuat: 'VUK-GT-396', dogrulandi: false },
  { baslangic: '2024-09-01', deger: { sinir: 0n, eBelgelerDahil: null, kaldirildi: true }, kaynak: 'VUK GT 565 (RG 25.09.2024/32673): Eylül 2024 ve sonrası dönemler için Form Ba ve Bs verilmez; GT 362, 381 ve 396 bu dönemler için yürürlükten kalktı', mevzuat: 'VUK-GT-565', dogrulandi: false,
    resmiMetin: { kaynak: 'RG 25.09.2024/32673, VUK GT 565 tam metni (Resmî Gazete sayfası, okundu)', okundu: '2026-12-10' } },
]);

/**
 * Beyan ve ödeme günleri (VERGI-TAKVIMI). gun: ayın günü; 0 = ayın son günü. ayOfset: dönemi izleyen kaçıncı ay.
 * Son gün resmî tatile denk gelirse izleyen ilk iş gününe kayar (VUK 18).
 */
export interface TakvimKurali { ad: string; donem: 'aylik' | 'ceyrek' | 'yillik'; ayOfset: number; gun: number; kimler: readonly ('bilanco' | 'isletme' | 'serbest-meslek' | 'kurum' | 'gercek-kisi' | 'isveren' | 'e-defter' | 'hepsi')[]; mevzuat: string }
export const VERGI_TAKVIMI_KURALLARI = new KuralTablosu<readonly TakvimKurali[]>('Vergi takvimi kuralları', [
  { baslangic: Y2025, deger: [
    { ad: 'KDV beyannamesi ve ödemesi', donem: 'aylik', ayOfset: 1, gun: 28, kimler: ['hepsi'], mevzuat: 'KDVK' },
    { ad: 'Muhtasar ve prim hizmet beyannamesi', donem: 'aylik', ayOfset: 1, gun: 26, kimler: ['isveren'], mevzuat: 'MUHSGK' },
    { ad: 'Geçici vergi beyannamesi', donem: 'ceyrek', ayOfset: 2, gun: 17, kimler: ['bilanco', 'isletme', 'serbest-meslek', 'kurum'], mevzuat: 'GVK' },
    { ad: 'Yıllık gelir vergisi beyannamesi', donem: 'yillik', ayOfset: 3, gun: 31, kimler: ['gercek-kisi'], mevzuat: 'GVK' },
    { ad: 'Kurumlar vergisi beyannamesi', donem: 'yillik', ayOfset: 4, gun: 30, kimler: ['kurum'], mevzuat: 'KVK' },
    { ad: 'Defter Beyan Sistemi kayıtları', donem: 'aylik', ayOfset: 1, gun: 26, kimler: ['isletme', 'serbest-meslek'], mevzuat: 'DBS' },
  ], kaynak: 'GİB vergi takvimi (ikincil); geçici vergi 4. dönem kaldırıldı (7338); Ba-Bs Eylül 2024\'ten itibaren kaldırıldı (VUK GT 565), doğrulanacak', mevzuat: 'VERGI-TAKVIMI', dogrulandi: false },
]);

/** Amortisman (VUK 313-321). Faydalı ömür (yıl) GİB listesinden; burada sık kullanılanlar. */
export const AMORTISMAN = new KuralTablosu<{ azalanKatsayi: number; azalanAzamiOran: number; omurler: ReadonlyMap<string, number> }>('Amortisman', [
  { baslangic: Y2025, deger: { azalanKatsayi: 2, azalanAzamiOran: 50, omurler: new Map([
    ['bilgisayar', 4], ['binek-oto', 5], ['kamyonet', 4], ['mobilya', 5], ['buro-makinesi', 5], ['klima', 5], ['mutfak-ekipmani', 5],
    ['telefon', 5], ['yazilim', 3], ['bina', 50], ['ozel-maliyet', 5], ['makine', 10], ['pos-cihazi', 4] ]) },
    kaynak: 'VUK 313-321, VUK GT 333/339/365/389 amortisman listesi (seçilmiş kalemler)', mevzuat: 'VUK-313', dogrulandi: false },
]);

/** Gecikme zammı aylık oranı (yüzde, ondalık metin), 6183 sayılı Kanun 51. madde. */
export const GECIKME_ZAMMI = new KuralTablosu<{ aylik: string }>('Gecikme zammı', [
  { baslangic: '2023-11-14', bitis: '2024-05-20', deger: { aylik: '3.5' }, kaynak: 'CBK 7782 (RG 14.11.2023)', mevzuat: 'AATUHK-51', dogrulandi: false,
    resmiMetin: { kaynak: 'RG 14.11.2023 içindekiler: 6183 s.K. 51/1 gecikme zammı her ay için %3,5 (CBK 7782)', okundu: '2026-12-10' } },
  { baslangic: '2024-05-21', bitis: '2025-11-12', deger: { aylik: '4.5' }, kaynak: 'CBK 8484 (RG 21.05.2024)', mevzuat: 'AATUHK-51', dogrulandi: false,
    resmiMetin: { kaynak: 'RG 21.05.2024 içindekiler: 6183 s.K. 51/1 gecikme zammı her ay için %4,5 (CBK 8484)', okundu: '2026-12-10' } },
  { baslangic: '2025-11-13', bitis: '2026-11-26', deger: { aylik: '3.7' }, kaynak: 'CBK 10556 (RG 13.11.2025/33076)', mevzuat: 'AATUHK-51', dogrulandi: false,
    resmiMetin: { kaynak: 'RG 13.11.2025/33076 içindekiler: 6183 s.K. 51/1 gecikme zammı her ay için %3,7 (CBK 10556)', okundu: '2026-12-10' } },
  { baslangic: '2026-11-27', deger: { aylik: '3.2' }, kaynak: 'CBK 12028 (RG 27.11.2026/33443)', mevzuat: 'AATUHK-51', dogrulandi: false,
    resmiMetin: { kaynak: 'RG 27.11.2026/33443 içindekiler: 6183 s.K. 51/1 gecikme zammı her ay için %3,2 (CBK 12028); kararın tam metni okundu, ayrı yürürlük maddesi yok (yayım günü)', okundu: '2026-12-10' } },
]);

/** Bordro parametreleri (kuruş, yüzde). Asgari ücret ve SGK. */
export const BORDRO = new KuralTablosu<{
  asgariBrut: bigint; sgkIsci: number; issizlikIsci: number; sgkIsveren: number; issizlikIsveren: number;
  hazineIndirimi: number; imalatIndirimi: number; damgaBinde: string; tavanKat: number; yemekGunluk: bigint; yolGunluk: bigint;
  /** Nakit yemek bedelinde SGK prime esas kazanç istisnası (günlük); gelir vergisi istisnasından (yemekGunluk) ayrıdır. */
  sgkYemekGunluk: bigint;
}>('Bordro parametreleri', [
  { baslangic: Y2026, bitis: '2026-04-16', deger: { asgariBrut: 3_303_000n, sgkIsci: 14, issizlikIsci: 1, sgkIsveren: 21.75, issizlikIsveren: 2, hazineIndirimi: 2, imalatIndirimi: 5, damgaBinde: '7.59', tavanKat: 9, yemekGunluk: 30_000n, yolGunluk: 15_800n, sgkYemekGunluk: 15_800n },
    kaynak: 'Asgari Ücret Tespit Komisyonu 2026 kararı (brüt 33.030 TL); 5510 s.K. 81-82; 7566 (tavan 9 kat); 7577 (yemek 300 TL) — Kolay İK 2026 bordro parametreleri, okundu 2026-12-01', mevzuat: 'SGK-5510', dogrulandi: false,
    resmiMetin: { kaynak: 'Asgari ücret: RG 26.12.2025/33119 Asgari Ücret Tespit Komisyonu Kararı 2025/1 (günlük 1.101 TL × 30 = 33.030 TL, 1.1.2026 yürürlük). Yemek 300 TL ve yol 158 TL: RG 31.12.2025/33124 5. mük. GVK GT 332 md. 3/2-c, ç. mevzuat.gov.tr güncel metin 5510 md. 81 (MYÖ işçi %9 + işveren %12, kısa vade işveren %2,25, GSS işçi %5 + işveren %7,5; Hazine 2 puan), md. 82 (tavan 9 kat) ve 4447 md. 49 (işsizlik işçi %1, işveren %2) tuttu. Hazine indirimi 7566 sayılı Kanunla 1.1.2026\'dan 4 puandan 2 puana indi; imalat sektöründe 5 puan (5510 geçici md. 108, 31.12.2026\'ya kadar, Cumhurbaşkanı 2027 sonuna uzatabilir). Damga vergisi ücret binde 7,59: 488 sayılı DVK (1) sayılı tablo IV-1-b. Hepsi tuttu', okundu: '2026-12-10' } },
  // 2026-12-11: nakit yemek bedelinin SGK istisnası gelir vergisinden ayrı. 16.04.2026'ya kadar günlük 158 TL (SGK Genelgesi 2026/2,
  // PwC 23.01.2026 köşe yazısı); 17.04.2026'dan itibaren 5510 md. 80/b-9 ile günlük 300 TL (SGK Genelgesi 2026/12, alomaliye 08.05.2026).
  // İkincil kaynaktan; resmî genelge metni okunmadı (SMMM listesinde).
  { baslangic: '2026-04-17', bitis: '2026-12-31', deger: { asgariBrut: 3_303_000n, sgkIsci: 14, issizlikIsci: 1, sgkIsveren: 21.75, issizlikIsveren: 2, hazineIndirimi: 2, imalatIndirimi: 5, damgaBinde: '7.59', tavanKat: 9, yemekGunluk: 30_000n, yolGunluk: 15_800n, sgkYemekGunluk: 30_000n },
    kaynak: 'Asgari Ücret Tespit Komisyonu 2026 kararı (brüt 33.030 TL); 5510 s.K. 81-82; 7566 (tavan 9 kat); 7577 (yemek 300 TL) — Kolay İK 2026 bordro parametreleri, okundu 2026-12-01', mevzuat: 'SGK-5510', dogrulandi: false,
    resmiMetin: { kaynak: 'Asgari ücret: RG 26.12.2025/33119 Asgari Ücret Tespit Komisyonu Kararı 2025/1 (günlük 1.101 TL × 30 = 33.030 TL, 1.1.2026 yürürlük). Yemek 300 TL ve yol 158 TL: RG 31.12.2025/33124 5. mük. GVK GT 332 md. 3/2-c, ç. mevzuat.gov.tr güncel metin 5510 md. 81 (MYÖ işçi %9 + işveren %12, kısa vade işveren %2,25, GSS işçi %5 + işveren %7,5; Hazine 2 puan), md. 82 (tavan 9 kat) ve 4447 md. 49 (işsizlik işçi %1, işveren %2) tuttu. Hazine indirimi 7566 sayılı Kanunla 1.1.2026\'dan 4 puandan 2 puana indi; imalat sektöründe 5 puan (5510 geçici md. 108, 31.12.2026\'ya kadar, Cumhurbaşkanı 2027 sonuna uzatabilir). Damga vergisi ücret binde 7,59: 488 sayılı DVK (1) sayılı tablo IV-1-b. Hepsi tuttu', okundu: '2026-12-10' } },
]);

/**
 * Enflasyon düzeltmesi uygulaması (VUK mük. 298). 7571 sayılı Kanunla 2025, 2026 ve 2027 hesap dönemlerinde
 * şartlar oluşsa da yapılmaz (istisnaları araştırma 6).
 */
/** Yurt içi asgari kurumlar vergisi: indirim ve istisnalar düşülmeden önceki kurum kazancı üzerinden (7524 sayılı Kanun, KVK 32/C). */
export interface AsgariKvKurali {
  oran: number;
  /** Asgari matrahtan düşülebilen istisna ve indirimler (kod → ad). Listede olmayan hiçbir istisna düşülmez. */
  dusulebilir: ReadonlyMap<string, string>;
  /** Faaliyete başlanan yıl dahil kaç hesap dönemi kapsam dışı. */
  ilkDonemMuafiyeti: number;
  /** Bu tarihten önce alınmış yatırım teşvik belgesinde 32/A ile alınmayan vergi asgari vergiden indirilir. */
  tesvikBelgesiSonTarih: string;
}
export const ASGARI_KURUMLAR_VERGISI = new KuralTablosu<AsgariKvKurali>('Asgari kurumlar vergisi', [
  { baslangic: Y2025, deger: { oran: 10, ilkDonemMuafiyeti: 3, tesvikBelgesiSonTarih: '2024-08-02', dusulebilir: new Map([
    ['KVK-5/1-a', 'İştirak kazançları'], ['KVK-5/1-ç', 'Emisyon primi kazancı'], ['KVK-5/1-d', 'Yatırım fonu ve ortaklığı portföy kazancı (taşınmaz hariç)'],
    ['KVK-5/1-i', 'Risturn kazancı'], ['KVK-5/1-j', 'Sat-kirala-geri al kazancı'], ['KVK-5/1-k', 'Varlık kiralama kazancı'],
    ['4490-12', 'Türk Uluslararası Gemi Sicili kazancı'], ['3218-GEC', 'Serbest bölge kazancı'], ['4691-GEC2', 'Teknoloji geliştirme bölgesi kazancı'],
    ['5746-3', 'Ar-Ge ve tasarım indirimi'], ['KVK-10/1-g', 'Girişim sermayesi fonu indirimi'], ['KVK-10/1-h', 'Korumalı işyeri indirimi'],
  ]) }, kaynak: '7524 sayılı Kanun ile KVK 32/C; KV Genel Tebliği (Seri No: 23); GİB Yurt İçi Asgari Kurumlar Vergisi Rehberi (Nisan 2026) bölüm 1.2, 2.6, 3.1-3.3 (alomaliye kopyası, okundu 2026-12-09)', mevzuat: 'KVK-32-C', dogrulandi: false },
]);

/** Geçici vergi oranları: gerçek kişilerde tarifenin ilk dilimi (GVK 120), kurumlarda kurumlar vergisi oranı (KVK 32). */
export const GECICI_VERGI = new KuralTablosu<{ gercekKisi: number; kurum: number }>('Geçici vergi oranları', [
  { baslangic: '2023-01-01', deger: { gercekKisi: 15, kurum: 25 }, kaynak: 'GVK 120, KVK 32', mevzuat: 'GVK-120', dogrulandi: false,
    resmiMetin: { kaynak: 'mevzuat.gov.tr güncel metin GVK 120/1: tarifenin ilk gelir dilimi oranında (%15); KVK 32/8: cari dönemin kurumlar vergisi oranında', okundu: '2026-12-10' } },
]);

/**
 * Geçici vergi beyannamesinde maktu damga vergisi (488 sayılı DVK (1) sayılı tablo IV): beyanname + her ek (gelir tablosu,
 * bilanço, işletme hesabı özeti, serbest meslek). Yıl, beyannamenin verildiği yıldır (BDP "sistem yılı"). Gelir ve kurumlar
 * geçici vergide tutarlar aynı. Yeniden değerleme oranıyla her yıl değişir.
 */
export const GECICI_VERGI_DAMGA = new KuralTablosu<{ beyanname: bigint; gelirTablosu: bigint; bilanco: bigint; ek: bigint }>('Geçici vergi beyannamesi damga vergisi', [
  { baslangic: Y2025, bitis: '2025-12-31', deger: { beyanname: 66_500n, gelirTablosu: 24_740n, bilanco: 51_820n, ek: 24_740n }, kaynak: 'GİB e-Beyanname Uygulama Hazırlama Kılavuzu GELIRVERGISI_Kodlar.xml damgaVergisiBilgileri yil=2025: GGECICI ve KGECICI 665,00; _EK_GT 247,40; _EK_BIL 518,20; _EK_IHO 247,40 (okundu 2026-12-11)', mevzuat: 'DAMGA', dogrulandi: false },
  { baslangic: Y2026, bitis: '2026-12-31', deger: { beyanname: 79_100n, gelirTablosu: 29_420n, bilanco: 61_630n, ek: 29_420n }, kaynak: 'GİB e-Beyanname Uygulama Hazırlama Kılavuzu GELIRVERGISI_Kodlar.xml damgaVergisiBilgileri yil=2026: GGECICI ve KGECICI 791,00; _EK_GT 294,20; _EK_BIL 616,30; _EK_IHO 294,20 (okundu 2026-12-11). Resmî Gazete DVK tarifesiyle karşılaştırılmadı', mevzuat: 'DAMGA', dogrulandi: false },
]);

export const ENFLASYON_UYGULAMASI = new KuralTablosu<{ uygulanir: boolean }>('Enflasyon düzeltmesi uygulaması', [
  { baslangic: '2024-01-01', bitis: '2024-12-31', deger: { uygulanir: true }, kaynak: 'VUK mük. 298/A; 2024 geçici vergi dönemleri hariç (7491)', mevzuat: 'VUK-MUK-298', dogrulandi: false },
  { baslangic: Y2025, bitis: '2027-12-31', deger: { uygulanir: false }, kaynak: '7571 sayılı Kanun, VUK geçici 37 (RG 25.12.2025); Cumhurbaşkanı 3 döneme kadar uzatabilir', mevzuat: 'VUK-MUK-298', dogrulandi: false },
]);

/**
 * e-Faturada satıcının NACE (faaliyet) koduna göre KDV oranı kontrolü.
 * GİB 16.03.2026 duyurusuyla 01.04.2026'da başlayacaktı; 27.03.2026 duyurusuyla "ikinci bir duyuruya kadar" ertelendi
 * (Narcon sirküler 2026/24 üzerinden okundu). GİB resmî bir NACE → oran tablosu yayımlamadı; oranı mal ve hizmet listeleri
 * (2007/13033 s. BKK ekli I ve II sayılı listeler) belirler. Bu yüzden eşleşme listesi boş başlar: mali müşavir ya da GİB
 * listesi geldikçe doldurulur, uydurma eşleşme konmaz. Kontrol hiçbir zaman faturayı engellemez, kesmeden önce uyarır.
 */
export const NACE_KDV_KONTROLU = new KuralTablosu<{ yururlukte: boolean; eslesmeler: readonly { nace: string; oranlar: readonly bigint[] }[] }>('NACE KDV oranı kontrolü', [
  { baslangic: Y2026, deger: { yururlukte: false, eslesmeler: [] }, kaynak: 'GİB e-Belge duyuruları 16.03.2026 ve 27.03.2026 (erteleme; Narcon 2026/24 üzerinden)', mevzuat: 'NACE-KDV', dogrulandi: false },
]);

/**
 * Tahsilat ve ödemelerin banka, ödeme kuruluşu ya da PTT ile belgelendirilmesi (tevsik) zorunluluğu, VUK GT 459 (GT 575 ile
 * değişik). Sınır KDV dahil, aynı gün aynı kişiyle yapılan işlemlerin toplamına ve taksitli işlemde toplam bedele bakılır;
 * nihai tüketiciye satış da kapsamda. Konut ve iş yeri kirası tutara bakılmaksızın bankadan ödenir. Ceza (VUK mük. 355):
 * her işlem için tutarın orani'ı, en az sınıfına göre asgari tutar; yıllık üst sınır var. Ödemeyi yapan, ödemeyi izleyen
 * bildirimIsGunu iş günü içinde kendiliğinden haber verirse ödeyen adına ceza kesilmez. Kuruş.
 */
export interface TevsikKurali { sinir: bigint; oran: number; asgari: { birinci: bigint; ikinci: bigint; diger: bigint }; yillikUst: bigint; bildirimIsGunu: number }
export const TEVSIK_ZORUNLULUGU = new KuralTablosu<TevsikKurali>('Tahsilat ve ödemelerde tevsik zorunluluğu', [
  // GT 575 (RG 30.11.2024/32738) sınırı 7.000 TL'den 30.000 TL'ye çıkardı; yürürlük 1.1.2025 olarak alındı (tebliğ metniyle doğrulanacak).
  { baslangic: Y2025, bitis: '2025-12-31', deger: { sinir: 3_000_000n, oran: 10, asgari: { birinci: 2_800_000n, ikinci: 1_400_000n, diger: 700_000n }, yillikUst: 2_800_000_000n, bildirimIsGunu: 5 },
    kaynak: 'VUK GT 459 (GT 575, RG 30.11.2024/32738); VUK mük. 355, VUK GT 577 (KPMG 2025 ceza tutarları, okundu 2026-12-11)', mevzuat: 'VUK-MUK-355', dogrulandi: false },
  { baslangic: Y2026, bitis: '2026-12-31', deger: { sinir: 3_000_000n, oran: 10, asgari: { birinci: 3_500_000n, ikinci: 1_700_000n, diger: 870_000n }, yillikUst: 3_500_000_000n, bildirimIsGunu: 5 },
    kaynak: 'VUK GT 459 (GT 575); VUK mük. 355, VUK GT 588 (KPMG 2026 ceza tutarları ve MuhasebeNews 2026 nakit sınırı, okundu 2026-12-11)', mevzuat: 'VUK-MUK-355', dogrulandi: false },
]);

/**
 * SGK bildirim süreleri (5510 md. 8 ve 9) ve geç bildirim cezası (md. 102/1-a: sigortalı başına asgari ücret katı).
 * İşe giriş bildirgesi işe başlamadan en geç iseGirisOnceGun gün önce; inşaat, tarım ve balıkçılıkta en geç başladığı gün.
 * İşten ayrılış bildirgesi ayrılışı izleyen ayrilisGun gün içinde. Ceza 30 gün içinde kendiliğinden verilip 15 günde ödenirse dörtte bire iner.
 */
export const SGK_BILDIRIM = new KuralTablosu<{ iseGirisOnceGun: number; ayniGunSektorler: readonly string[]; ayrilisGun: number; iseGirisCezaKat: number }>('SGK bildirim süreleri', [
  // 2026-12-14: başlangıç 5510'un yürürlüğüne (01.10.2008) çekildi; eski yıllarda işe girmiş personelin bordrosu "geçerli kural yok" hatası veriyordu.
  { baslangic: '2008-10-01', deger: { iseGirisOnceGun: 1, ayniGunSektorler: ['insaat', 'tarim', 'balikcilik'], ayrilisGun: 10, iseGirisCezaKat: 1 },
    kaynak: '5510 md. 8/1, 9/1, 102/1-a (ekonomim: işverenin bildirim yükümlülükleri; alomaliye 2026 SGK idari para cezaları, okundu 2026-12-11)', mevzuat: 'SGK-5510-8', dogrulandi: false },
]);

/**
 * Aylık prim ve hizmet belgesinin süresinde verilmemesi idari para cezası (5510 md. 102/1-m). Asıl belgede sigortalı başına aylık
 * asgari ücretin 1/asilBolen'i, ek belgede 1/ekBolen'i; her iki durumda işyeri başına ustKat asgari ücreti geçmez. Kurumca
 * tebliğden sonra 15 gün içinde peşin ödenirse pesinPay/pesinPayda'sı ödenir (md. 102, ikinci paragraf: 15 gün içinde ödenirse
 * dörtte üçü). md. 102 son paragrafındaki dörtte bir indirim (a, b, g, h, j bentleri) m bendini kapsamaz.
 */
export const SGK_APHB_CEZA = new KuralTablosu<{ asilBolen: number; ekBolen: number; ustKat: number; pesinPay: number; pesinPayda: number }>('SGK prim belgesi gecikme cezası', [
  { baslangic: '2008-10-01', deger: { asilBolen: 5, ekBolen: 8, ustKat: 2, pesinPay: 3, pesinPayda: 4 },
    kaynak: '5510 s.K. md. 102/1-m ve ikinci paragraf', mevzuat: 'SGK-5510-102', dogrulandi: false,
    resmiMetin: { kaynak: 'mevzuat.gov.tr güncel metin 5510 md. 102/1-m: asıl belgede sigortalı başına asgari ücretin beşte biri, ek belgede sekizde biri, işyeri başına iki asgari ücreti geçmez; tebliğden itibaren 15 gün içinde ödenirse dörtte üçü', okundu: '2026-12-14' } },
]);

/**
 * Yıllık ücretli izin (4857 s.K. md. 53, 56). Bir yıl çalışan izne hak kazanır; süre hak doğduğu andaki kıdeme göre:
 * kidemBesYilaKadar (1-5 yıl, 5 dahil), kidemOnbesYilaKadar (5'ten fazla 15'ten az), kidemOnbesVeUstu (15 ve fazla). 18 ve daha
 * küçük ya da 50 ve daha büyük yaştakilere gencYasliAsgari'den az olamaz; yer altı işlerinde yeraltiEk gün fazla. Gün iş günüdür:
 * izne rastlayan ulusal bayram, hafta tatili ve genel tatil izinden sayılmaz (md. 56). Sözleşmeyle artırılabilir.
 */
export const YILLIK_IZIN = new KuralTablosu<{ kidemBesYilaKadar: number; kidemOnbesYilaKadar: number; kidemOnbesVeUstu: number; gencYasliAsgari: number; gencYas: number; yasliYas: number; yeraltiEk: number }>('Yıllık ücretli izin', [
  // 4857 yürürlüğünden (10.06.2003) 6552'ye kadar yer altı eki yoktu; eski hizmet yıllarının hakkı da hesaplanabilsin diye.
  { baslangic: '2003-06-10', bitis: '2014-09-10', deger: { kidemBesYilaKadar: 14, kidemOnbesYilaKadar: 20, kidemOnbesVeUstu: 26, gencYasliAsgari: 20, gencYas: 18, yasliYas: 50, yeraltiEk: 0 },
    kaynak: '4857 s.K. md. 53 (6552 öncesi metin)', mevzuat: 'IS-4857-53', dogrulandi: false },
  { baslangic: '2014-09-11', deger: { kidemBesYilaKadar: 14, kidemOnbesYilaKadar: 20, kidemOnbesVeUstu: 26, gencYasliAsgari: 20, gencYas: 18, yasliYas: 50, yeraltiEk: 4 },
    kaynak: '4857 s.K. md. 53 (yer altı eki 6552 s.K. md. 5) ve md. 56', mevzuat: 'IS-4857-53', dogrulandi: false,
    resmiMetin: { kaynak: 'mevzuat.gov.tr güncel metin 4857 md. 53: en az bir yıl çalışana; 1-5 yıl (5 dahil) 14, 5\'ten fazla 15\'ten az 20, 15 (dahil) ve fazla 26 gün; yer altında dörder gün fazla; 18 ve küçük, 50 ve yukarı yaşta 20 günden az olamaz', okundu: '2026-12-14' } },
]);

/**
 * Kıdem tazminatı tavanı (1475 s.K. md. 14): her tam hizmet yılı için ödenecek 30 günlük giydirilmiş brüt ücret bu tutarı
 * aşamaz. Tavan en yüksek devlet memuruna bir hizmet yılı için ödenecek emeklilik ikramiyesidir; Hazine ve Maliye Bakanlığı
 * genelgesiyle her altı ayda bir ilan edilir. Hangi tavanın uygulanacağı iş sözleşmesinin sona erdiği güne göre belirlenir.
 */
export const KIDEM_TAVANI = new KuralTablosu<{ tavan: bigint }>('Kıdem tazminatı tavanı', [
  { baslangic: '2025-01-01', bitis: '2025-06-30', deger: { tavan: 4_665_543n }, kaynak: 'Hazine ve Maliye Bakanlığı genelgesi (Ocak 2025); PwC Pratik bilgiler "Kıdem tazminatı tavanı" tablosu, okundu 2026-12-17', mevzuat: 'IS-1475-14', dogrulandi: false },
  { baslangic: '2025-07-01', bitis: '2025-12-31', deger: { tavan: 5_391_968n }, kaynak: 'Hazine ve Maliye Bakanlığı genelgesi (Temmuz 2025); PwC Pratik bilgiler tablosu, okundu 2026-12-17', mevzuat: 'IS-1475-14', dogrulandi: false },
  { baslangic: '2026-01-01', bitis: '2026-06-30', deger: { tavan: 6_494_877n }, kaynak: 'Hazine ve Maliye Bakanlığı genelgesi (Ocak 2026); PwC Vergi Bülteni 2026/05 ve Pratik bilgiler tablosu, okundu 2026-12-17', mevzuat: 'IS-1475-14', dogrulandi: false },
  { baslangic: '2026-07-01', bitis: '2026-12-31', deger: { tavan: 7_372_987n }, kaynak: 'Hazine ve Maliye Bakanlığı Genelgesi Sıra No 5 (02.07.2026, 27998389-010.06.02-4870801): "1/7/2026 tarihinden itibaren ... yıllık tavan tutarı 73.729,87 TL" (alomaliye 06.07.2026 genelge metni), okundu 2026-12-17', mevzuat: 'IS-1475-14', dogrulandi: false },
]);

/**
 * İhbar süreleri (4857 s.K. md. 17): belirsiz süreli sözleşmeyi bildirim süresi vermeden fesheden taraf bu sürenin ücreti
 * kadar ihbar tazminatı öder. Sınırlar ay olarak (hizmet süresi bu aydan AZ ise hafta karşılığı geçerli); son dilim sınırsız.
 */
export const IHBAR_SURELERI = new KuralTablosu<readonly { ayKadar: number | null; hafta: number }[]>('İhbar süreleri', [
  { baslangic: '2003-06-10', deger: [{ ayKadar: 6, hafta: 2 }, { ayKadar: 18, hafta: 4 }, { ayKadar: 36, hafta: 6 }, { ayKadar: null, hafta: 8 }],
    kaynak: '4857 s.K. md. 17/2: altı aydan az 2 hafta; altı aydan bir buçuk yıla kadar 4 hafta; bir buçuk yıldan üç yıla kadar 6 hafta; üç yıldan fazla 8 hafta', mevzuat: 'IS-4857-17', dogrulandi: false },
]);

/**
 * Fazla çalışma (4857 s.K. md. 41, 47; Fazla Çalışma Yönetmeliği). Fazla çalışmanın her saati normal saat ücretinin
 * %50 fazlasıyla, haftalık 45 saati aşmayan fazla sürelerle çalışma %25 fazlasıyla ödenir; yılda en çok 270 saat.
 * Genel tatilde çalışana ayrıca bir günlük ücret ödenir (md. 47). Aylık ücretlide saat ücreti = aylık brüt / 225
 * (30 gün × 7,5 saat, Yargıtay uygulaması).
 */
export const FAZLA_MESAI = new KuralTablosu<{ fazlaCalismaZammi: number; fazlaSureZammi: number; yillikAzami: number; aylikSaat: number }>('Fazla çalışma', [
  { baslangic: '2003-06-10', deger: { fazlaCalismaZammi: 50, fazlaSureZammi: 25, yillikAzami: 270, aylikSaat: 225 },
    kaynak: '4857 s.K. md. 41/2-3 (yüzde elli, yüzde yirmibeş), 41/8 (yılda 270 saat), md. 47 (genel tatil); 225 saat bölen Yargıtay içtihadı', mevzuat: 'IS-4857-41', dogrulandi: false },
]);

/**
 * Tebligat ve itiraz süreleri (gün). e-Tebligat kutuya düştüğü günü izleyen 5. günün sonunda tebliğ edilmiş sayılır (VUK 107/A).
 * Tebliğden sonra: vergi mahkemesinde dava 30 gün (İYUK 7), tarhiyat sonrası uzlaşma başvurusu 30 gün (VUK ek md. 1),
 * cezada indirim için ödeme 30 gün (VUK 376), ödeme emrine dava ya da ödeme 15 gün (6183 md. 58), SGK idari para cezasında
 * itiraz ve indirimli ödeme 15 gün (5510 md. 102).
 */
export const TEBLIGAT_SURELERI = new KuralTablosu<{ eTebligatGun: number; davaGun: number; uzlasmaGun: number; indirimGun: number; odemeEmriGun: number; sgkGun: number }>('Tebligat ve itiraz süreleri', [
  { baslangic: '2016-01-01', deger: { eTebligatGun: 5, davaGun: 30, uzlasmaGun: 30, indirimGun: 30, odemeEmriGun: 15, sgkGun: 15 },
    kaynak: 'VUK 107/A ve VUK GT 596 (Faturaport özeti, okundu 2026-12-11); İYUK 7; VUK ek md. 1 ve 376; 6183 md. 58; 5510 md. 102', mevzuat: 'VUK-107-A', dogrulandi: false },
]);

/**
 * Ticari e-Faturaya kabul ya da red yanıtı süresi (gün). Süre geçince fatura kabul edilmiş sayılır; temel faturada ret sistemden
 * değil, noter, KEP ya da iadeli taahhütlü mektupla itirazla yapılır (TTK 21/2: 8 gün).
 */
export const TICARI_FATURA_YANIT = new KuralTablosu<{ gun: number }>('Ticari fatura yanıt süresi', [
  { baslangic: '2014-01-01', deger: { gun: 8 }, kaynak: 'TTK 21/2; GİB e-Fatura uygulaması iptal, ihtar ve itiraz bildirim kılavuzu (Paraşüt ve alomaliye özetleri, okundu 2026-12-11)', mevzuat: 'TTK-21', dogrulandi: false },
]);

/**
 * Kanunen kabul edilmeyen giderler (KKEG) için açıklamadan tanınan kalemler. Gider kaydında eşleşen kalem 689'a yazılır ve
 * geçici ile yıllık beyanda matraha eklenir. desen: büyük-küçük harf duyarsız düzenli ifade.
 */
export const KKEG_KALEMLERI = new KuralTablosu<readonly { tur: string; ad: string; desen: string; mevzuat: string }[]>('KKEG kalemleri', [
  { baslangic: Y2025, deger: [
    { tur: 'para-cezasi', ad: 'Para cezası (trafik, idari para cezası, belediye, SGK)', desen: '(trafik|idari para|belediye|sgk|zabıta|otoyol|köprü)\\s*(ceza|cezası)|para cezası|ceza ihbarnamesi', mevzuat: 'KVK-11' },
    { tur: 'vergi-cezasi', ad: 'Vergi cezası (vergi ziyaı, usulsüzlük, özel usulsüzlük)', desen: 'vergi ziyaı|usulsüzlük cezası|vergi cezası', mevzuat: 'KVK-11' },
    { tur: 'gecikme', ad: 'Vergi ve SGK gecikme zammı ve faizi', desen: 'gecikme (zammı|faizi|cezası)', mevzuat: 'KVK-11' },
  ], kaynak: 'KVK 11/1-d; GVK 41 (para cezaları, vergi cezaları, gecikme zammı ve faizleri)', mevzuat: 'KVK-11', dogrulandi: false },
]);

/**
 * KDV iadesi (hizmet: vergi.kdv-iade). genelOran: ihracatta iade edilebilecek KDV, istisna bedeline genel oran uygulanarak
 * bulunan tutarı aşamaz. talepSuresiYil: iade talebi, iade hakkı doğan takvim yılını izleyen 2. yılın sonuna kadar.
 * iadeKodlari: iade hakkı doğuran tam istisna kodları (yalnız program tarafından tanınanlar; diğerleri elle).
 */
export const KDV_IADE = new KuralTablosu<{ genelOran: bigint; talepSuresiYil: number; iadeKodlari: readonly string[] }>('KDV iadesi', [
  { baslangic: Y2025, deger: { genelOran: 20n, talepSuresiYil: 2, iadeKodlari: ['301', '302'] },
    kaynak: 'KDVK 29/2 ve 32; KDV GUT IV/A (iade edilecek KDV, devreden KDV ve istisna bedeli × genel oran ile sınırlı); talep süresi GUT IV/A-1 (faturaport özeti, okundu 2026-12-11)', mevzuat: 'KDVK-29-34', dogrulandi: false },
]);

/**
 * SGK prim teşvikleri (hizmet: bordro.tesvik). Metinler 2026-12-14'te mevzuat.gov.tr güncel metninden (kullanıcının tarayıcısıyla) ve
 * SGK "Sigorta Primi Teşvikleri 2026" rehberinden okundu. Tutarlar kuruş, oranlar yüzde.
 *
 * 6111 (4447 geçici md. 10): özel sektörde işe alınan, işe alındığı tarihten önceki 6 ayda prim ve hizmet belgesinde kayıtlı
 *  olmayan ve aynı 6 ayın sigortalı sayısı ortalamasına ilave olan kişi için, 5510 md. 81'deki primlerin işveren hissesi
 *  (81/ı indirimi uygulandıktan sonra kalan kısım) İşsizlik Sigortası Fonundan karşılanır. Süre (ay):
 *  a) 18-29 yaş erkek ve 18 yaşından büyük kadın: mesleki yeterlik belgesi 48, mesleki-teknik eğitim / İŞKUR kursu 36, diğer 24;
 *  b) 29 yaşından büyük erkek, (a)'daki belgelerden biriyle 24; c) (a) ve (b) İŞKUR kayıtlı işsizse +6;
 *  d) diğer 18 yaşından büyükler İŞKUR kayıtlı işsizse 6. Aynı kişi için bir kez; 31.12.2028'e kadar (7495, Cumhurbaşkanı 2029'a uzatabilir).
 * 14857 (4857 md. 30): özel sektörde engelli sigortalı için prime esas kazanç alt sınırı üzerinden işveren hissesinin tamamı Hazineden;
 *  81/ı önce uygulanır (5510 md. 81/ı: "diğer ... sigorta prim desteklerinin aynı dönem için birlikte uygulanması halinde, bu destek
 *  öncelikle uygulanır").
 */
export const SGK_TESVIK_6111 = new KuralTablosu<{
  kadinVeGencErkekYasUst: number; altYas: number;
  sure: { yeterlik: number; teknik: number; belgesiz: number; yasliErkekBelgeli: number; iskurEk: number; yalnizIskur: number };
}>('6111 genç, kadın ve mesleki belge sahibi istihdamı', [
  { baslangic: '2011-03-01', bitis: '2028-12-31', deger: { kadinVeGencErkekYasUst: 29, altYas: 18, sure: { yeterlik: 48, teknik: 36, belgesiz: 24, yasliErkekBelgeli: 24, iskurEk: 6, yalnizIskur: 6 } },
    kaynak: '4447 sayılı Kanun geçici md. 10 (6111/74; son fıkra 7495/2 ile 31.12.2028); SGK Sigorta Primi Teşvikleri 2026 rehberi', mevzuat: 'ISKUR-4447-G10', dogrulandi: false,
    resmiMetin: { kaynak: 'mevzuat.gov.tr 4447 sayılı Kanun güncel metni, geçici md. 10 tam metin: süreler 48/36/24/24, İŞKUR +6 ve yalnız İŞKUR 6 ay, bir kez yararlanma, 81/ı sonrası kalan işveren hissesi, Fondan karşılanan tutar gider yazılmaz, 31.12.2028 (7495). Tuttu', okundu: '2026-12-14' } },
]);

/**
 * Bordro ekleri (kullanıcı 24 Ara "eksikleri bul"): engellilik indirimi (GVK 31), emekli çalışan SGDP (5510 md. 30), BES otomatik
 * katılım (4632 ek md. 2); fazla çalışma FAZLA_MESAI tablosunda. Tutarlar ikincil kaynaktan (alomaliye, okundu 2026-12-24); resmî metinle
 * karşılaştırılmadı (SMMM listesinde). Engellilik indirimi aylık, ücret gelir vergisi matrahından düşülür; %40 altı indirim yok.
 */
export const BORDRO_EKLERI = new KuralTablosu<{
  /** Aylık engellilik indirimi (kuruş), derece 1 (%80+), 2 (%60-79), 3 (%40-59). */
  engellilik: Readonly<Record<1 | 2 | 3, bigint>>;
  /** SGDP: işçi %7,5; işveren %22,5 + kısa vade %2,25 = %24,75. İşsizlik primi ve hazine indirimi yok. */
  sgdpIsci: number; sgdpIsveren: number;
  /** BES otomatik katılım: prime esas kazancın %3'ü, netten kesilir (vergi matrahından düşülmez). */
  besOran: number;
}>('Bordro ekleri', [
  { baslangic: Y2026, deger: { engellilik: { 1: 1_200_000n, 2: 700_000n, 3: 300_000n }, sgdpIsci: 7.5, sgdpIsveren: 24.75, besOran: 3 },
    kaynak: 'GVK 31 ve 332 Seri No.lu GVGT (RG 31.12.2025/33124 5. mük.): 12.000 / 7.000 / 3.000 TL; 5510 md. 30 SGDP %7,5 + %24,75; 4632 ek md. 2 %3 — alomaliye 2026 engellilik indirimi ve SGK primleri rehberi, okundu 2026-12-24',
    mevzuat: 'GVK', dogrulandi: false },
]);

/** 14857 engelli istihdamı: alt sınır üzerinden işveren hissesinin 81/ı sonrası kalan kısmı Hazineden. */
export const SGK_TESVIK_ENGELLI = new KuralTablosu<{ altSinirUzerinden: boolean }>('14857 engelli istihdamı', [
  { baslangic: '2008-07-01', deger: { altSinirUzerinden: true },
    kaynak: '4857 sayılı İş Kanunu md. 30 (5763 ile); SGK Sigorta Primi Teşvikleri 2026 rehberi (kanun no 14857)', mevzuat: 'IS-4857-30', dogrulandi: false,
    resmiMetin: { kaynak: 'mevzuat.gov.tr 4857 sayılı Kanun md. 30 güncel metni: özel sektör işverenlerinin engelli sigortalıları için prime esas kazanç alt sınırı üzerinden işveren hisselerinin tamamı Hazinece karşılanır; Hazinece karşılanan tutar gider yazılmaz. Tuttu', okundu: '2026-12-14' } },
]);

/**
 * Asgari ücret desteği (5510 geçici md. 109 / 2025, geçici md. 112 / 2026). Cari ayda bildirilen toplam prim günü, bir önceki yılın
 * aynı ayında günlük prime esas kazancı sınırın altında bildirilenlerin günü ile sınırlı; yıl içinde ilk kez kapsama alınan işyerinde
 * bütün günler. Destek günlük tutar × gün, SGK primlerinden mahsup edilir. Önceki yılın en az sigortalı bildirilen ayının altında
 * bildirim yapılan ayda uygulanmaz. Tutarı SGK hesaplar; program tahmin eder.
 */
export const ASGARI_UCRET_DESTEGI = new KuralTablosu<{ gunluk: bigint; pekSiniri: bigint; tisSiniri: bigint }>('Asgari ücret desteği', [
  { baslangic: Y2025, bitis: '2025-12-31', deger: { gunluk: 3_333n, pekSiniri: 100_000n, tisSiniri: 200_000n },
    kaynak: '5510 geçici md. 109 (7539/5)', mevzuat: 'SGK-5510-G112', dogrulandi: false,
    resmiMetin: { kaynak: 'mevzuat.gov.tr 5510 güncel metni, geçici md. 109: günlük 33,33 TL, 2024 aynı ayında günlük PEK 1.000 TL (TİS 2.000 TL) ve altı. Tuttu', okundu: '2026-12-14' } },
  { baslangic: Y2026, bitis: '2026-12-31', deger: { gunluk: 4_233n, pekSiniri: 130_000n, tisSiniri: 260_000n },
    kaynak: '5510 geçici md. 112 (7573/8, RG 2026); SGK Sigorta Primi Teşvikleri 2026 rehberi', mevzuat: 'SGK-5510-G112', dogrulandi: false,
    resmiMetin: { kaynak: 'mevzuat.gov.tr 5510 güncel metni, geçici md. 112: özel sektör, günlük 42,33 TL, 2025 aynı ayında günlük PEK 1.300 TL (TİS 2.600 TL, yer altı linyit/taşkömürü 3.467 TL) ve altı, 2026 yılında ilk kez kapsama alınan işyerinde bütün günler, 2025\'in en az bildirimli ayının altında bildirimde uygulanmaz. Tuttu', okundu: '2026-12-14' } },
]);

export const KURAL_TABLOLARI = {
  KDV_INDIRIM_SURESI, KDV_ORANLARI, KDV_LISTELERI, VUK_TUTARLARI, FATURA_SURESI, BILANCO_SINIRLARI, SAKLAMA_SURELERI, EBELGE_ESIKLERI, TEVKIFAT_ORANLARI, CEZALAR,
  STOPAJ_ORANLARI, MUSTAHSIL_STOPAJ, GELIR_VERGISI_TARIFESI, KURUMLAR_VERGISI_ORANI, BINEK_OTO, BA_BS_SINIRI, VERGI_TAKVIMI_KURALLARI, AMORTISMAN, GECIKME_ZAMMI, BORDRO, ENFLASYON_UYGULAMASI,
  ASGARI_KURUMLAR_VERGISI, GECICI_VERGI, GECICI_VERGI_DAMGA, NACE_KDV_KONTROLU,
  TEVSIK_ZORUNLULUGU, SGK_BILDIRIM, TEBLIGAT_SURELERI, TICARI_FATURA_YANIT, KKEG_KALEMLERI, KDV_IADE,
  SGK_TESVIK_6111, SGK_TESVIK_ENGELLI, ASGARI_UCRET_DESTEGI, YILLIK_IZIN, SGK_APHB_CEZA, BORDRO_EKLERI,
  KIDEM_TAVANI, IHBAR_SURELERI, FAZLA_MESAI,
} as const;
export type KuralTablosuAdi = keyof typeof KURAL_TABLOLARI;
