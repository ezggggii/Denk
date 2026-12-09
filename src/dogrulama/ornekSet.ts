import { Defter, DefterHatasi, type FisSatiri, type Kullanici } from '../cekirdek/defter.ts';
import { tlOku, tlYaz, type Kurus } from '../cekirdek/para.ts';
import { bakiyeleriCikar } from '../cekirdek/bakiyeler.ts';
import { SqliteDepo } from '../depo/sqlite.ts';
import { firmaKaydet, type Firma } from '../kartlar/firma.ts';
import { cariAc } from '../kartlar/cari.ts';
import { satisFaturasiKes, alisFaturasiKaydet, type FaturaKalemi } from '../belge/fatura.ts';
import { personelEkle, bordroKaydet, bordrolar } from '../bordro/bordro.ts';
import { kdvBeyani, kdvMahsupKaydet } from '../vergi/kdv.ts';

/**
 * Mali müşavirin örnek işlem seti (yükümlülük: kayit-dogrulama; hizmet: defter.kural-motoru).
 *
 * Mali müşavir bir JSON dosyasına (ya da bizim JSON'a çevirdiğimiz bir Excel'e) gerçekçi işlemleri ve kendi elle hesapladığı
 * sonuçları yazar: hesap bakiyeleri, KDV beyanı, bordro. Program bu işlemleri boş bir defterde baştan uygular ve her sonucu
 * kuruşu kuruşuna karşılaştırır. Tek kuruş fark "geçmedi" demektir.
 *
 * Yayın şartı: en az bir set mali müşavir onaylı (onay alanı dolu) olmalı ve bütün setler geçmeli. Onaysız setler (bizim
 * hesapladıklarımız) testleri çalıştırır ama yayın şartını karşılamaz.
 *
 * Tutarlar Türkçe yazılır: "1.234,56". Hesap bakiyesi sonuna B (borç) ya da A (alacak) eklenir: "1.200,00 B". Sıfır bakiye "0".
 */
export interface OrnekKalem {
  aciklama: string; miktar: string; birim?: string; birimFiyat: string; kdvOrani: number;
  iskonto?: string; istisnaKodu?: string; tevkifatIsTuru?: string; hesap?: string;
}
export type OrnekIslem =
  | { tur: 'satis-faturasi'; cari: string; tarih: string; kalemler: OrnekKalem[]; teslimTarihi?: string }
  | { tur: 'alis-faturasi'; cari: string; no: string; tarih: string; kalemler: OrnekKalem[] }
  | { tur: 'fis'; tarih: string; aciklama: string; satirlar: { hesap: string; borc?: string; alacak?: string }[] }
  | { tur: 'bordro'; donem: string }
  | { tur: 'kdv-mahsup'; donem: string };

export interface OrnekSet {
  ad: string;
  hazirlayan: string;
  /** Mali müşavir onayı. Boşsa set bizim hesabımızdır ve yayın şartını karşılamaz. */
  onay?: { smmm: string; tarih: string } | null;
  /** Programın "bugün" sayacağı gün (ileri tarih kontrolü için son işlemden sonra olmalı) */
  bugun: string;
  firma?: Partial<Omit<Firma, 'kimlikTuru'>>;
  cariler?: { ref: string; tur: 'musteri' | 'tedarikci'; unvan: string; vergiNo: string }[];
  personeller?: { ref: string; ad: string; tckn: string; giris: string; brut: string; imalat?: boolean; engelli?: boolean }[];
  islemler: OrnekIslem[];
  beklenen: {
    bakiyeler?: { bas?: string; bit: string; hesaplar: Record<string, string> };
    kdv?: { donem: string; hesaplanan?: string; indirilecek?: string; odenecek?: string; sonrakiDevreden?: string; ikiNoluKdv?: string }[];
    bordro?: { donem: string; personel: string; net?: string; gv?: string; damga?: string; sgkIsci?: string; issizlikIsci?: string; isverenMaliyeti?: string }[];
  };
}

export interface Fark { alan: string; beklenen: string; bulunan: string }
export interface OrnekSonucu { ad: string; onayli: boolean; gecti: boolean; farklar: Fark[]; hatalar: string[]; kontrolSayisi: number }

const sahip: Kullanici = { id: 'ornek-sahip', ad: 'Örnek set', rol: 'sahip' };
const musavir: Kullanici = { id: 'ornek-mm', ad: 'Örnek set', rol: 'mali-musavir' };

const VARSAYILAN_FIRMA: Omit<Firma, 'kimlikTuru'> = {
  vergiNo: '1234567890', unvan: 'Örnek Ticaret Ltd. Şti.', vergiDairesi: 'Örnek', hukukiYapi: 'limited', faaliyet: 'alim-satim',
  defterTuru: 'bilanco', eFatura: true, eArsiv: true, eDefter: true, eIrsaliye: false, subeler: [], adres: 'Örnek Cd. 1', il: 'İstanbul', ilce: 'Kadıköy',
} as Omit<Firma, 'kimlikTuru'>;

/** "1.200,00 B" → +120000, "1.200,00 A" → -120000, "0" → 0 */
function bakiyeOku(s: string): Kurus {
  const m = /^(.*?)\s*([BA])?$/i.exec(s.trim())!;
  const t = tlOku(m[1]!);
  return m[2]?.toUpperCase() === 'A' ? -t : t;
}
const bakiyeYaz = (k: Kurus) => (k === 0n ? '0' : `${tlYaz(k < 0n ? -k : k)} ${k < 0n ? 'A' : 'B'}`);

const kalemCevir = (k: OrnekKalem): FaturaKalemi => ({
  aciklama: k.aciklama, miktar: k.miktar, birim: k.birim ?? 'C62', birimFiyat: tlOku(k.birimFiyat), kdvOrani: BigInt(k.kdvOrani),
  ...(k.iskonto ? { iskonto: k.iskonto } : {}), ...(k.istisnaKodu ? { istisnaKodu: k.istisnaKodu } : {}),
  ...(k.tevkifatIsTuru ? { tevkifatIsTuru: k.tevkifatIsTuru } : {}), ...(k.hesap ? { hesap: k.hesap } : {}),
});

/** Seti boş bir defterde uygular ve beklenen sonuçlarla karşılaştırır. Hiçbir gerçek veriye dokunmaz. */
export function ornekSetiCalistir(set: OrnekSet): OrnekSonucu {
  const depo = new SqliteDepo(':memory:');
  const simdi = new Date(`${set.bugun}T12:00:00Z`);
  const defter = new Defter(depo, () => simdi);
  const farklar: Fark[] = [], hatalar: string[] = [];
  let kontrolSayisi = 0;
  const karsilastir = (alan: string, beklenen: string | undefined, bulunan: Kurus, oku: (s: string) => Kurus = tlOku, yaz: (k: Kurus) => string = tlYaz) => {
    if (beklenen === undefined) return;
    kontrolSayisi++;
    let b: Kurus;
    try { b = oku(beklenen); } catch { hatalar.push(`${alan}: beklenen tutar okunamadı ("${beklenen}")`); return; }
    if (b !== bulunan) farklar.push({ alan, beklenen: yaz(b), bulunan: yaz(bulunan) });
  };

  const cariKod = new Map<string, string>(), personelKod = new Map<string, string>();
  try {
    firmaKaydet(depo, { ...VARSAYILAN_FIRMA, ...set.firma } as Omit<Firma, 'kimlikTuru'>, sahip, simdi);
    for (const c of set.cariler ?? []) cariKod.set(c.ref, cariAc(depo, { tur: c.tur, unvan: c.unvan, vergiNo: c.vergiNo }, sahip, simdi).kod);
    for (const p of set.personeller ?? []) personelKod.set(p.ref, personelEkle(depo, { ad: p.ad, tckn: p.tckn, giris: p.giris, brut: tlOku(p.brut), ...(p.imalat ? { imalat: true } : {}), ...(p.engelli ? { engelli: true } : {}) }, musavir).kod);
  } catch (e) {
    hatalar.push(`Hazırlık: ${(e as Error).message}`);
    return { ad: set.ad, onayli: !!set.onay, gecti: false, farklar, hatalar, kontrolSayisi };
  }
  const cari = (ref: string) => { const k = cariKod.get(ref); if (!k) throw new DefterHatasi('BULUNAMADI', `Setde "${ref}" adlı cari tanımlı değil`); return k; };

  set.islemler.forEach((i, n) => {
    try {
      switch (i.tur) {
        case 'satis-faturasi':
          satisFaturasiKes(depo, defter, { cariKodu: cari(i.cari), tarih: i.tarih, ...(i.teslimTarihi ? { teslimTarihi: i.teslimTarihi } : {}), kalemler: i.kalemler.map(kalemCevir) }, sahip, simdi); break;
        case 'alis-faturasi':
          alisFaturasiKaydet(depo, defter, { cariKodu: cari(i.cari), no: i.no, tarih: i.tarih, kalemler: i.kalemler.map(kalemCevir) }, sahip, simdi); break;
        case 'fis':
          defter.kaydet({ tarih: i.tarih, aciklama: i.aciklama, satirlar: i.satirlar.map((s): FisSatiri => ({ hesap: s.hesap, borc: s.borc ? tlOku(s.borc) : 0n, alacak: s.alacak ? tlOku(s.alacak) : 0n })) }, sahip); break;
        case 'bordro':
          bordroKaydet(depo, defter, i.donem, musavir); break;
        case 'kdv-mahsup':
          kdvMahsupKaydet(depo, defter, i.donem, musavir); break;
      }
    } catch (e) {
      hatalar.push(`İşlem ${n + 1} (${i.tur}): ${(e as Error).message}`);
    }
  });

  const b = set.beklenen;
  if (b.bakiyeler) {
    const m = bakiyeleriCikar(depo.fisler(), b.bakiyeler.bas ?? '0000-01-01', b.bakiyeler.bit, 6);
    const bakiye = (hesap: string) => m.satirlar.filter(s => s.hesap === hesap || s.hesap.startsWith(`${hesap}.`)).reduce((t, s) => t + s.borc - s.alacak, 0n);
    for (const [hesap, beklenen] of Object.entries(b.bakiyeler.hesaplar)) karsilastir(`Bakiye ${hesap}`, beklenen, bakiye(hesap), bakiyeOku, bakiyeYaz);
    kontrolSayisi++;
    if (!m.dengede) farklar.push({ alan: 'Bakiye dengesi', beklenen: 'borç = alacak', bulunan: `${tlYaz(m.toplam.borc)} / ${tlYaz(m.toplam.alacak)}` });
  }
  for (const k of b.kdv ?? []) {
    const d = kdvBeyani(depo, k.donem);
    karsilastir(`KDV ${k.donem} hesaplanan`, k.hesaplanan, d.hesaplananToplam);
    karsilastir(`KDV ${k.donem} indirilecek`, k.indirilecek, d.indirilecekToplam);
    karsilastir(`KDV ${k.donem} ödenecek`, k.odenecek, d.odenecek);
    karsilastir(`KDV ${k.donem} sonraki döneme devreden`, k.sonrakiDevreden, d.sonrakiDevreden);
    karsilastir(`KDV ${k.donem} 2 No.lu KDV`, k.ikiNoluKdv, d.ikiNoluKdv);
  }
  for (const k of b.bordro ?? []) {
    const kod = personelKod.get(k.personel);
    const satir = bordrolar(depo).find(x => x.donem === k.donem)?.satirlar.find(x => x.personel === kod)?.s;
    if (!satir) { hatalar.push(`Bordro ${k.donem} ${k.personel}: bordro satırı bulunamadı`); continue; }
    const on = `Bordro ${k.donem} ${k.personel}`;
    karsilastir(`${on} net`, k.net, satir.net);
    karsilastir(`${on} gelir vergisi`, k.gv, satir.gv);
    karsilastir(`${on} damga vergisi`, k.damga, satir.damga);
    karsilastir(`${on} SGK işçi`, k.sgkIsci, satir.sgkIsci);
    karsilastir(`${on} işsizlik işçi`, k.issizlikIsci, satir.issizlikIsci);
    karsilastir(`${on} işveren maliyeti`, k.isverenMaliyeti, satir.isverenMaliyeti);
  }
  if (kontrolSayisi === 0) hatalar.push('Sette beklenen sonuç yok');
  return { ad: set.ad, onayli: !!set.onay, gecti: farklar.length === 0 && hatalar.length === 0, farklar, hatalar, kontrolSayisi };
}

/** Yayın şartı: en az bir onaylı set var ve bütün setler geçiyor. */
export function yayinSarti(sonuclar: readonly OrnekSonucu[]): { hazir: boolean; neden: string } {
  const gecmeyen = sonuclar.filter(s => !s.gecti);
  if (gecmeyen.length) return { hazir: false, neden: `${gecmeyen.length} set geçmedi: ${gecmeyen.map(s => s.ad).join(', ')}` };
  if (!sonuclar.some(s => s.onayli)) return { hazir: false, neden: 'Mali müşavir onaylı örnek işlem seti henüz yok' };
  return { hazir: true, neden: `${sonuclar.length} set geçti, ${sonuclar.filter(s => s.onayli).length} tanesi mali müşavir onaylı` };
}
