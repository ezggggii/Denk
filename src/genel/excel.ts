import { DefterHatasi, type Kullanici } from '../cekirdek/defter.ts';
import { tlOku, tlYaz } from '../cekirdek/para.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { csvOku, sadelestir } from '../banka/hareket.ts';
import { cariAc, cariler, cariBakiyesi, type CariGirdisi, type CariTuru } from '../kartlar/cari.ts';
import { stokKartiAc, stoklar, stokDurumu, miktarYaz } from '../stok/stok.ts';
import type { Fis } from '../cekirdek/defter.ts';

/**
 * Excel içe ve dışa aktarım (hizmet: genel.excel). Bağımlılık eklememek için Excel'in doğrudan açtığı
 * CSV biçimi kullanılır: UTF-8 BOM, noktalı virgül ayraç, Türkçe tutar (1.234,56). Gerçek .xlsx yazımı masaüstü
 * katmanında eklenecek. İçe aktarımda her satır ayrı doğrulanır; hatalı satır atlanır ve raporlanır, doğrular yazılır.
 */
export const BOM = '﻿';
// Formül enjeksiyonu: = + @ sekme ya da satır başıyla (veya ardından rakam gelmeyen -) başlayan metni Excel formül
// sayar. Başına tek tırnak konur; "-1.234,56" gibi eksi tutarlar dokunulmadan kalır.
const formulGibi = (s: string) => /^[=+@\t\r]|^-(?!\d)/.test(s);
const hucre = (v: unknown) => { let s = String(v ?? ''); if (typeof v === 'string' && formulGibi(s)) s = `'${s}`; return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
/** İçe aktarımda, dışa aktarımın formüle karşı eklediği tek tırnağı geri alır. */
const formulOnekiKaldir = (s: string) => (s.startsWith("'") && formulGibi(s.slice(1)) ? s.slice(1) : s);
export const csvYaz = (satirlar: unknown[][]) => BOM + satirlar.map(r => r.map(hucre).join(';')).join('\r\n');

export function carilerDisa(depo: TamDepo): string {
  const f = depo.fisler();
  return csvYaz([['Kod', 'Tür', 'Unvan', 'Vergi No', 'Vergi Dairesi', 'İl', 'E-posta', 'Telefon', 'IBAN', 'Alacak', 'Borç'],
    ...cariler(depo).map(c => { const b = cariBakiyesi(f, c); return [c.kod, c.tur, c.unvan, c.vergiNo, c.vergiDairesi, c.il, c.eposta, c.telefon, c.iban, tlYaz(b.alacak), tlYaz(b.borc)]; })]);
}

export function stoklarDisa(depo: TamDepo): string {
  return csvYaz([['Kod', 'Ad', 'Birim', 'KDV', 'Barkod', 'Miktar', 'Tutar'], ...stoklar(depo).map(s => { const d = stokDurumu(depo, s.kod); return [s.kod, s.ad, s.birim, s.kdvOrani, s.barkod, miktarYaz(d.miktar), tlYaz(d.tutar)]; })]);
}

export function yevmiyeDisa(fisler: readonly Fis[], bas: string, bit: string): string {
  const r: unknown[][] = [['Yevmiye No', 'Tarih', 'Açıklama', 'Belge', 'Hesap', 'Borç', 'Alacak', 'Satır açıklaması']];
  for (const f of fisler) if (f.tarih >= bas && f.tarih <= bit) for (const s of f.satirlar) r.push([f.yevmiyeNo, f.tarih, f.aciklama, f.kaynakBelge, s.hesap, tlYaz(s.borc), tlYaz(s.alacak), s.aciklama]);
  return csvYaz(r);
}

export interface IceAktarimSonucu { eklenen: number; hatalar: { satir: number; hata: string }[] }

/** Cari listesi içe aktarımı. Başlıklar: Tür;Unvan;Vergi No;Vergi Dairesi;İl;E-posta;Telefon;IBAN */
export function carileriIceAl(depo: TamDepo, metin: string, kim: Kullanici): IceAktarimSonucu {
  const satirlar = csvOku(metin.replace(/^﻿/, ''));
  const [baslik, ...veri] = satirlar;
  if (!baslik) throw new DefterHatasi('EXCEL', 'Dosya boş');
  const i = (ad: string) => baslik.findIndex(b => b.trim().toLocaleLowerCase('tr') === ad.toLocaleLowerCase('tr'));
  const kol = { tur: i('Tür'), unvan: i('Unvan'), vergiNo: i('Vergi No'), vd: i('Vergi Dairesi'), il: i('İl'), eposta: i('E-posta'), tel: i('Telefon'), iban: i('IBAN') };
  if (kol.unvan < 0) throw new DefterHatasi('EXCEL', '"Unvan" sütunu bulunamadı');
  const sonuc: IceAktarimSonucu = { eklenen: 0, hatalar: [] };
  // Dışa aktarım ham değeri yazar (musteri-tedarikci); Türkçe yazımın yanında o da tanınır.
  const turOku = (s: string): CariTuru => { const t = sadelestir(s); return t.includes('tedarik') && t.includes('musteri') ? 'musteri-tedarikci' : t.includes('tedarik') ? 'tedarikci' : 'musteri'; };
  veri.forEach((r, n) => {
    if (r.every(x => !x.trim())) return;
    const al = (k: number) => (k >= 0 && r[k]?.trim() ? formulOnekiKaldir(r[k]!.trim()) : undefined);
    const g: CariGirdisi = { tur: turOku(al(kol.tur) ?? ''), unvan: al(kol.unvan) ?? '' };
    for (const [alan, k] of [['vergiNo', kol.vergiNo], ['vergiDairesi', kol.vd], ['il', kol.il], ['eposta', kol.eposta], ['telefon', kol.tel], ['iban', kol.iban]] as const) { const v = al(k); if (v) (g as any)[alan] = v; }
    try { cariAc(depo, g, kim); sonuc.eklenen++; } catch (e) { sonuc.hatalar.push({ satir: n + 2, hata: (e as Error).message }); }
  });
  return sonuc;
}

/** Stok kartı içe aktarımı. Başlıklar: Kod;Ad;Birim;KDV;Barkod;Satış Fiyatı */
export function stoklariIceAl(depo: TamDepo, metin: string, kim: Kullanici): IceAktarimSonucu {
  const [baslik, ...veri] = csvOku(metin.replace(/^﻿/, ''));
  if (!baslik) throw new DefterHatasi('EXCEL', 'Dosya boş');
  const i = (ad: string) => baslik.findIndex(b => b.trim().toLocaleLowerCase('tr') === ad.toLocaleLowerCase('tr'));
  const sonuc: IceAktarimSonucu = { eklenen: 0, hatalar: [] };
  veri.forEach((r, n) => {
    if (r.every(x => !x.trim())) return;
    const al = (ad: string) => { const k = i(ad); return k >= 0 && r[k]?.trim() ? formulOnekiKaldir(r[k]!.trim()) : undefined; };
    try {
      stokKartiAc(depo, { ...(al('Kod') ? { kod: al('Kod')! } : {}), ad: al('Ad') ?? '', birim: al('Birim') ?? 'C62', kdvOrani: BigInt(al('KDV') ?? '20'),
        ...(al('Barkod') ? { barkod: al('Barkod')! } : {}), ...(al('Satış Fiyatı') ? { satisFiyati: tlOku(al('Satış Fiyatı')!) } : {}) }, kim);
      sonuc.eklenen++;
    } catch (e) { sonuc.hatalar.push({ satir: n + 2, hata: (e as Error).message }); }
  });
  return sonuc;
}
