import { DefterHatasi, type Fis, type Kullanici } from '../cekirdek/defter.ts';
import { tlYaz } from '../cekirdek/para.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { csvYaz } from '../genel/excel.ts';
import { faturaOku } from '../belge/fatura.ts';

/**
 * Muhasebe programına aktarım (hizmet: musavir.aktarim). Mali müşavir kendi programını (Luca, Zirve, Logo, Mikro, ETA) kullanmaya
 * devam eder; Denk fişleri o programın içe aktarma dosyasına çevirir. Aktarılan fiş işaretlenir, tekrar aktarılmaz; hata olursa
 * işaret kaldırılıp yeniden gönderilir. Hesap kodları hedef programın planına eşleme tablosuyla çevrilir.
 *
 * Sütun düzenleri hedef programların genel "Excel'den fiş aktarma" şablonlarına göre yazıldı ve doğrulanmadı (araştırma 12):
 * gerçek şablon dosyalarıyla karşılaştırılıp gerekirse bu tablo düzeltilecek. Bu yüzden her dosyanın ilk satırı başlıktır;
 * kullanıcı hedef programın aktarma ekranında sütunları elle de eşleyebilir.
 */
export type HedefProgram = 'luca' | 'zirve' | 'logo' | 'mikro' | 'eta' | 'genel';
interface Sablon { baslik: string[]; satir: (f: Fis, s: Fis['satirlar'][number], hesap: string, sira: number) => unknown[]; tarih: (t: string) => string }

const gga = (t: string) => `${t.slice(8, 10)}.${t.slice(5, 7)}.${t.slice(0, 4)}`;
const tutar = (k: bigint) => (k ? tlYaz(k).replace(/\./g, '') : '0,00');

export const AKTARIM_SABLONLARI: Record<HedefProgram, Sablon> = {
  luca: { baslik: ['Fiş No', 'Fiş Tarihi', 'Fiş Açıklama', 'Hesap Kodu', 'Evrak No', 'Evrak Tarihi', 'Detay Açıklama', 'Borç', 'Alacak'], tarih: gga,
    satir: (f, s, h) => [f.yevmiyeNo, gga(f.tarih), f.aciklama, h, f.kaynakBelge ?? '', gga(f.tarih), s.aciklama ?? f.aciklama, tutar(s.borc), tutar(s.alacak)] },
  zirve: { baslik: ['Tarih', 'Fiş No', 'Hesap Kodu', 'Açıklama', 'Belge No', 'Borç', 'Alacak'], tarih: gga,
    satir: (f, s, h) => [gga(f.tarih), f.yevmiyeNo, h, s.aciklama ?? f.aciklama, f.kaynakBelge ?? '', tutar(s.borc), tutar(s.alacak)] },
  logo: { baslik: ['FIS_NO', 'TARIH', 'HESAP_KODU', 'ACIKLAMA', 'BELGE_NO', 'BORC', 'ALACAK', 'SATIR_NO'], tarih: gga,
    satir: (f, s, h, i) => [f.yevmiyeNo, gga(f.tarih), h, s.aciklama ?? f.aciklama, f.kaynakBelge ?? '', tutar(s.borc), tutar(s.alacak), i] },
  mikro: { baslik: ['Fiş Tarihi', 'Fiş Sıra', 'Hesap Kodu', 'Açıklama', 'Belge No', 'Borç', 'Alacak'], tarih: gga,
    satir: (f, s, h) => [gga(f.tarih), f.yevmiyeNo, h, s.aciklama ?? f.aciklama, f.kaynakBelge ?? '', tutar(s.borc), tutar(s.alacak)] },
  eta: { baslik: ['Tarih', 'Yevmiye No', 'Hesap', 'Açıklama', 'Evrak', 'Borç', 'Alacak'], tarih: gga,
    satir: (f, s, h) => [gga(f.tarih), f.yevmiyeNo, h, s.aciklama ?? f.aciklama, f.kaynakBelge ?? '', tutar(s.borc), tutar(s.alacak)] },
  genel: { baslik: ['Yevmiye No', 'Tarih', 'Fiş Açıklama', 'Hesap', 'Satır Açıklama', 'Belge', 'Borç', 'Alacak'], tarih: t => t,
    satir: (f, s, h) => [f.yevmiyeNo, f.tarih, f.aciklama, h, s.aciklama ?? '', f.kaynakBelge ?? '', tutar(s.borc), tutar(s.alacak)] },
};

const KART = 'aktarim';
interface AktarimIsareti { anahtar: string; hedef: HedefProgram; yevmiyeNo: number; zaman: string; kim: string; paket: string }
const anahtar = (h: HedefProgram, no: number) => `${h}:${String(no).padStart(9, '0')}`;
export const aktarilanlar = (depo: TamDepo, hedef: HedefProgram) => depo.kartlar<AktarimIsareti>(KART).filter(a => a.hedef === hedef);

export interface AktarimPaketi { hedef: HedefProgram; dosya: string; fisler: number[]; atlanan: number[]; eksikHesaplar: string[]; uyarilar: string[] }

/**
 * Aktarım dosyası hazırlar. `hesapEsleme`: Denk hesabı → hedef hesap (yoksa aynı kod). `hedefHesaplar` verilirse hedef planda
 * bulunmayan hesaplar önceden raporlanır ve dosya üretilmez. `gunlukBirlestir`: aynı günün satış faturalarını tek fişte toplar.
 */
export function aktarimHazirla(depo: TamDepo, hedef: HedefProgram, bas: string, bit: string, o: { hesapEsleme?: ReadonlyMap<string, string>; hedefHesaplar?: ReadonlySet<string>; gunlukBirlestir?: boolean } = {}): AktarimPaketi {
  const sab = AKTARIM_SABLONLARI[hedef];
  const yapilan = new Set(aktarilanlar(depo, hedef).map(a => a.yevmiyeNo));
  const tum = depo.fisler().filter(f => f.tarih >= bas && f.tarih <= bit);
  const atlanan = tum.filter(f => yapilan.has(f.yevmiyeNo)).map(f => f.yevmiyeNo);
  let fisler = tum.filter(f => !yapilan.has(f.yevmiyeNo));
  const esle = (h: string) => o.hesapEsleme?.get(h) ?? o.hesapEsleme?.get(h.slice(0, 3)) ?? h;
  const eksik = o.hedefHesaplar ? [...new Set(fisler.flatMap(f => f.satirlar.map(s => esle(s.hesap))).filter(h => !o.hedefHesaplar!.has(h)))].sort() : [];
  const uyarilar: string[] = ['Sütun düzeni hedef programın şablonuyla doğrulanmadı; ilk aktarımda birkaç fişle deneyin.'];
  if (eksik.length) return { hedef, dosya: '', fisler: [], atlanan, eksikHesaplar: eksik, uyarilar: [...uyarilar, `Hedef planda olmayan hesaplar: ${eksik.join(', ')}`] };
  const satirlar: unknown[][] = [sab.baslik];
  if (o.gunlukBirlestir) {
    const satis = fisler.filter(f => !!f.kaynakBelge && faturaOku(depo, f.kaynakBelge)?.tur === 'satis' && !f.tersKayitOlduguFis);
    const diger = fisler.filter(f => !satis.includes(f));
    const gunler = new Map<string, Fis[]>();
    for (const f of satis) gunler.set(f.tarih, [...(gunler.get(f.tarih) ?? []), f]);
    for (const [gun, fs] of gunler) {
      const top = new Map<string, { b: bigint; a: bigint }>();
      for (const f of fs) for (const s of f.satirlar) { const x = top.get(s.hesap) ?? { b: 0n, a: 0n }; x.b += s.borc; x.a += s.alacak; top.set(s.hesap, x); }
      const birlesik = { ...fs[0]!, aciklama: `${gga(gun)} satış faturaları (${fs.length} adet)`, kaynakBelge: `${fs[0]!.kaynakBelge}-${fs.at(-1)!.kaynakBelge}` } as Fis;
      let i = 0;
      for (const [h, x] of top) satirlar.push(sab.satir(birlesik, { hesap: h, borc: x.b, alacak: x.a, aciklama: birlesik.aciklama }, esle(h), ++i));
    }
    for (const f of diger) f.satirlar.forEach((s, i) => satirlar.push(sab.satir(f, s, esle(s.hesap), i + 1)));
    fisler = [...satis, ...diger];
  } else for (const f of fisler) f.satirlar.forEach((s, i) => satirlar.push(sab.satir(f, s, esle(s.hesap), i + 1)));
  return { hedef, dosya: csvYaz(satirlar), fisler: fisler.map(f => f.yevmiyeNo).sort((a, b) => a - b), atlanan, eksikHesaplar: [], uyarilar };
}

/** Hedef program dosyayı kabul ettikten sonra fişleri aktarıldı olarak işaretler. */
export function aktarildiIsaretle(depo: TamDepo, p: Pick<AktarimPaketi, 'hedef' | 'fisler'>, kim: Kullanici, zaman = new Date()) {
  if (kim.rol !== 'mali-musavir' && kim.rol !== 'sahip') throw new DefterHatasi('YETKI', 'Aktarımı mali müşavir işaretler');
  const paket = `${p.hedef}-${zaman.toISOString()}`;
  depo.islemde(() => {
    for (const no of p.fisler) depo.kartYaz<AktarimIsareti>(KART, anahtar(p.hedef, no), { anahtar: anahtar(p.hedef, no), hedef: p.hedef, yevmiyeNo: no, zaman: zaman.toISOString(), kim: `${kim.ad} (${kim.rol})`, paket });
    depo.denetimEkle({ zaman: zaman.toISOString(), kim: `${kim.ad} (${kim.rol})`, islem: `${p.hedef} aktarımı`, ayrinti: `${p.fisler.length} fiş` });
  });
}

/**
 * Yalnız önizlemede dosyaya giren fişleri (yevmiye numaraları) işaretler. Aralığı yeniden hazırlayıp işaretlemek, dosya
 * indirildikten sonra eklenen fişleri de işaretler; onlar hiç aktarılmamış olur. Her numara var, aralıkta ve işaretsiz olmalı.
 */
export function secilenleriIsaretle(depo: TamDepo, hedef: HedefProgram, nolar: readonly number[], bas: string, bit: string, kim: Kullanici, zaman = new Date()) {
  if (kim.rol !== 'mali-musavir' && kim.rol !== 'sahip') throw new DefterHatasi('YETKI', 'Aktarımı mali müşavir işaretler');
  const liste = [...new Set(nolar)];
  if (!liste.length) throw new DefterHatasi('GIRDI', 'İşaretlenecek fiş yok');
  const fisler = new Map(depo.fisler().map(f => [f.yevmiyeNo, f]));
  const yapilan = new Set(aktarilanlar(depo, hedef).map(a => a.yevmiyeNo));
  for (const no of liste) {
    const f = fisler.get(no);
    if (!f) throw new DefterHatasi('GIRDI', `${no} numaralı fiş yok`);
    if (f.tarih < bas || f.tarih > bit) throw new DefterHatasi('GIRDI', `${no} numaralı fiş seçilen tarih aralığında değil`);
    if (yapilan.has(no)) throw new DefterHatasi('GIRDI', `${no} numaralı fiş zaten aktarıldı olarak işaretli`);
  }
  const p = { hedef, fisler: liste.sort((a, b) => a - b) };
  aktarildiIsaretle(depo, p, kim, zaman);
  return p;
}

/** Hatalı aktarımı geri alır: işaret kalkar, fişler bir sonraki pakette yeniden gelir. */
export function aktarimGeriAl(depo: TamDepo, hedef: HedefProgram, nolar: number[], kim: Kullanici) {
  if (kim.rol !== 'mali-musavir') throw new DefterHatasi('YETKI', 'Aktarımı mali müşavir geri alır');
  depo.islemde(() => { for (const no of nolar) depo.kartSil(KART, anahtar(hedef, no)); });
}
