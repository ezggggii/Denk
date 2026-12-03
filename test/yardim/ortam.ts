import { Defter, DefterHatasi, type Kullanici } from '../../src/cekirdek/defter.ts';
import { SqliteDepo } from '../../src/depo/sqlite.ts';
import { firmaKaydet, type Firma } from '../../src/kartlar/firma.ts';

export const mert: Kullanici = { id: 'u1', ad: 'Mert Aydın', rol: 'sahip' };
export const calisan: Kullanici = { id: 'u3', ad: 'Ali', rol: 'calisan' };
export const mm: Kullanici = { id: 'm1', ad: 'Selin SMMM', rol: 'mali-musavir' };
export const asistan: Kullanici = { id: 'ai', ad: 'Asistan', rol: 'asistan' };
export const simdi = new Date('2026-11-30T09:00:00Z');
export const hata = (kod: string) => (e: unknown) => e instanceof DefterHatasi && e.kod === kod;

export function ortam(firma: Partial<Omit<Firma, 'kimlikTuru'>> | null = {}) {
  const depo = new SqliteDepo(':memory:');
  const defter = new Defter(depo, () => simdi);
  if (firma) firmaKaydet(depo, {
    vergiNo: '1234567890', unvan: 'Lezzet Durağı Gıda Ltd. Şti.', vergiDairesi: 'Kadıköy', hukukiYapi: 'limited', faaliyet: 'alim-satim',
    defterTuru: 'bilanco', eFatura: true, eArsiv: true, eDefter: true, eIrsaliye: false, subeler: [], adres: 'Moda Cd. 1', il: 'İstanbul', ilce: 'Kadıköy', ...firma,
  } as any, mert, simdi);
  return { depo, defter };
}
