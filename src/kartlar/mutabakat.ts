import { DefterHatasi, type Kullanici } from '../cekirdek/defter.ts';
import { tlYaz, type Kurus } from '../cekirdek/para.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { cariBakiyesi, cariler, cariOku } from './cari.ts';
import { firmaOku } from './firma.ts';

/**
 * Cari hesap mutabakatı (hizmet: cari.mutabakat; Logo, Luca, Mikro "e-mutabakat / mutabakat mektubu" karşılığı).
 * Belirli bir tarihteki bakiye karşı tarafa mektupla sorulur; karşı taraf "mutabıkız" ya da "değiliz, bizdeki bakiye şu"
 * der. Fark varsa program farkı ve o tarihten sonraki hareketleri gösterir. Ba-Bs formları kaldırıldığı için (VUK GT 565)
 * dönem sonu doğrulamanın asıl yolu budur; bağımsız denetimde de istenir. Mektup e-posta/WhatsApp taslağı olarak açılır;
 * program kendiliğinden göndermez.
 */
export type MutabakatDurumu = 'hazir' | 'mutabik' | 'mutabik-degil';
export interface Mutabakat {
  no: string; cariKodu: string; unvan: string; tarih: string;
  /** Bizim kayıtlarımızda net bakiye: artı karşı taraf bize borçlu, eksi biz borçluyuz. */
  bakiye: Kurus;
  metin: string; durum: MutabakatDurumu; olusturan: string;
  yanit?: { tarih: string; karsiBakiye?: Kurus; fark?: Kurus; aciklama?: string; giren: string };
}
const KART = 'mutabakat';
export const mutabakatlar = (depo: TamDepo, cariKodu?: string) => depo.kartlar<Mutabakat>(KART).filter(m => !cariKodu || m.cariKodu === cariKodu);

const gunAy = (t: string) => `${t.slice(8, 10)}.${t.slice(5, 7)}.${t.slice(0, 4)}`;

export function mutabakatMetni(firmaUnvan: string, cariUnvan: string, tarih: string, bakiye: Kurus, cevapGunu = 15): string {
  const yon = bakiye > 0n ? 'firmamız lehine (borcunuz)' : bakiye < 0n ? 'firmanız lehine (alacağınız)' : 'sıfır';
  const tutar = bakiye === 0n ? '' : ` ${tlYaz(bakiye < 0n ? -bakiye : bakiye)} TL`;
  return [
    `Sayın ${cariUnvan},`,
    '',
    `Kayıtlarımıza göre ${gunAy(tarih)} tarihi itibarıyla cari hesabınız${tutar} ${yon} bakiye vermektedir.`,
    `Kayıtlarınızla mutabık olup olmadığınızı ${cevapGunu} gün içinde bildirmenizi; mutabık değilseniz kendi kayıtlarınızdaki bakiyeyi ve hesap ekstrenizi göndermenizi rica ederiz.`,
    '',
    'Saygılarımızla,',
    firmaUnvan,
  ].join('\n');
}

/** Bir cari için mutabakat mektubu hazırlar. */
export function mutabakatHazirla(depo: TamDepo, cariKodu: string, tarih: string, kim: Kullanici, cevapGunu = 15): Mutabakat {
  if (kim.rol === 'salt-okunur' || kim.rol === 'asistan') throw new DefterHatasi('YETKI', `${kim.rol} mutabakat hazırlayamaz`);
  const c = cariOku(depo, cariKodu);
  if (!c) throw new DefterHatasi('BULUNAMADI', `Cari yok: ${cariKodu}`);
  const bakiye = cariBakiyesi(depo.fisler(), c, tarih).net;
  const firma = firmaOku(depo);
  const no = `MT${String(depo.seriSonraki('mutabakat')).padStart(6, '0')}`;
  const m: Mutabakat = { no, cariKodu, unvan: c.unvan, tarih, bakiye, metin: mutabakatMetni(firma?.unvan ?? '', c.unvan, tarih, bakiye, cevapGunu), durum: 'hazir', olusturan: kim.ad };
  depo.kartYaz(KART, no, m);
  return m;
}

/** Bakiyesi olan bütün cariler için (dönem sonu toplu mutabakat). */
export function topluMutabakat(depo: TamDepo, tarih: string, kim: Kullanici, enAz: Kurus = 1n): Mutabakat[] {
  return cariler(depo).filter(c => { const n = cariBakiyesi(depo.fisler(), c, tarih).net; return (n < 0n ? -n : n) >= enAz; }).map(c => mutabakatHazirla(depo, c.kod, tarih, kim));
}

/**
 * Karşı tarafın yanıtını işler. `karsiBakiye` karşı tarafın kendi defterindeki bakiye, bizim yönümüzden yazılır (bize borçluysa artı).
 * Fark = bizdeki − karşıdaki; sıfır değilse mutabık değil.
 */
export function mutabakatYanitla(depo: TamDepo, no: string, g: { tarih: string; mutabik: boolean; karsiBakiye?: Kurus; aciklama?: string }, kim: Kullanici): Mutabakat {
  const m = depo.kart<Mutabakat>(KART, no);
  if (!m) throw new DefterHatasi('BULUNAMADI', `Mutabakat yok: ${no}`);
  if (!g.mutabik && g.karsiBakiye === undefined) throw new DefterHatasi('ALAN', 'Mutabık değilse karşı tarafın bakiyesi girilmeli');
  const fark = g.mutabik ? 0n : m.bakiye - g.karsiBakiye!;
  const durum: MutabakatDurumu = g.mutabik || fark === 0n ? 'mutabik' : 'mutabik-degil';
  const y: Mutabakat = { ...m, durum, yanit: { tarih: g.tarih, ...(g.karsiBakiye !== undefined ? { karsiBakiye: g.karsiBakiye } : {}), ...(fark ? { fark } : {}), ...(g.aciklama ? { aciklama: g.aciklama } : {}), giren: kim.ad } };
  depo.kartYaz(KART, no, y);
  return y;
}
