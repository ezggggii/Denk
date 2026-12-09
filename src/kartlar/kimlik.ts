/**
 * Vergi kimlik numarası, T.C. kimlik numarası ve IBAN kontrolleri.
 * Yalnız biçim ve kontrol hanesi denetlenir; numaranın gerçekten var olduğu GİB / KPS sorgusuyla
 * (ileride, kullanıcı onayıyla) doğrulanır.
 */

const rakamlar = (s: string) => [...s].map(Number);

/** 10 haneli vergi kimlik numarası (tüzel kişiler ve şahıs işletmelerinin eski VKN'leri). */
export function vknGecerli(vkn: string): boolean {
  if (!/^\d{10}$/.test(vkn)) return false;
  const d = rakamlar(vkn);
  let toplam = 0;
  for (let i = 0; i < 9; i++) {
    const t = (d[i]! + 9 - i) % 10;
    let v = (t * 2 ** (9 - i)) % 9;
    if (t !== 0 && v === 0) v = 9;
    toplam += v;
  }
  return (10 - (toplam % 10)) % 10 === d[9];
}

/** 11 haneli T.C. kimlik numarası; şahıs işletmelerinde vergi numarası olarak da kullanılır. */
export function tcknGecerli(tckn: string): boolean {
  if (!/^[1-9]\d{10}$/.test(tckn)) return false;
  const d = rakamlar(tckn);
  const tek = d[0]! + d[2]! + d[4]! + d[6]! + d[8]!;
  const cift = d[1]! + d[3]! + d[5]! + d[7]!;
  if ((((tek * 7 - cift) % 10) + 10) % 10 !== d[9]) return false;
  return d.slice(0, 10).reduce((a, b) => a + b, 0) % 10 === d[10];
}

export type VergiKimlikTuru = 'vkn' | 'tckn';

/**
 * GİB ve entegratör test ortamlarının deneme VKN'leri (Test Kurum 01-10: 1234567801...1234567810). Kontrol haneleri
 * tutmaz; yalnız deneme firmasında (firma.testFirmasi) kabul edilir, gerçek firmada geçersiz sayılır.
 */
export const GIB_TEST_VKN = /^12345678(0[1-9]|10)$/;

/** Faturada alıcı/satıcı kimliği: 10 hane VKN ya da 11 hane TCKN. `testVkn` açıksa GİB test VKN'leri de kabul edilir. */
export function vergiKimligi(no: string, secenek: { testVkn?: boolean | undefined } = {}): VergiKimlikTuru | null {
  const s = no.replace(/\s/g, '');
  if (vknGecerli(s)) return 'vkn';
  if (secenek.testVkn && GIB_TEST_VKN.test(s)) return 'vkn';
  if (tcknGecerli(s)) return 'tckn';
  return null;
}

/** IBAN'ı boşluksuz büyük harfe çevirir. */
export const ibanDuzelt = (iban: string) => iban.replace(/\s/g, '').toUpperCase();

/** ISO 13616 mod 97 kontrolü. Türkiye IBAN'ı: TR + 2 kontrol + 5 banka kodu + 1 rezerv (0) + 16 hesap = 26 karakter. */
export function ibanGecerli(iban: string): boolean {
  const s = ibanDuzelt(iban);
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s)) return false;
  if (s.startsWith('TR') && !/^TR\d{7}0\d{16}$/.test(s)) return false;
  const yeniden = (s.slice(4) + s.slice(0, 4)).replace(/[A-Z]/g, h => String(h.charCodeAt(0) - 55));
  let kalan = 0;
  for (const c of yeniden) kalan = (kalan * 10 + Number(c)) % 97;
  return kalan === 1;
}

/** IBAN'dan banka kodu (Türkiye için 5 hane, EFT kodu). */
export const ibanBankaKodu = (iban: string) => { const s = ibanDuzelt(iban); return s.startsWith('TR') ? s.slice(4, 9) : undefined; };

/** Ekranda gösterim: 4'lü gruplar. */
export const ibanBicimle = (iban: string) => ibanDuzelt(iban).replace(/(.{4})(?=.)/g, '$1 ');
