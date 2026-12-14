import { crc32, deflateRawSync } from 'node:zlib';

/**
 * Bağımlılıksız ZIP yazıcı (DEFLATE). Klasörlü yollar ("edefter/2026-01/x.xml") ve Türkçe dosya adları yazılır:
 * adlar UTF-8, genel amaçlı bayrağın 11. biti (0x0800, APPNOTE 4.4.4) işaretli. ZIP64 yok: tek dosya ve toplam 4 GB altı.
 * Okuma için src/genel/xlsx.ts zipAc.
 */
export interface ZipDosyasi { ad: string; bayt: Uint8Array | string }

export function zipYaz(dosyalar: readonly ZipDosyasi[], zaman = new Date()): Uint8Array {
  const yerel: Buffer[] = [], merkez: Buffer[] = [];
  const gorulen = new Set<string>();
  // MS-DOS saat ve tarihi (yerel saat yerine UTC; arşivdeki tarih yalnız bilgi amaçlı)
  const dosSaat = (zaman.getUTCHours() << 11) | (zaman.getUTCMinutes() << 5) | Math.floor(zaman.getUTCSeconds() / 2);
  const dosTarih = ((Math.max(zaman.getUTCFullYear(), 1980) - 1980) << 9) | ((zaman.getUTCMonth() + 1) << 5) | zaman.getUTCDate();
  let konum = 0;
  for (const d of dosyalar) {
    if (!d.ad || d.ad.startsWith('/') || d.ad.includes('\\') || d.ad.split('/').some(p => p === '..' || p === '')) throw new Error(`Geçersiz arşiv yolu: ${d.ad}`);
    if (gorulen.has(d.ad)) throw new Error(`Arşivde aynı adla iki dosya: ${d.ad}`);
    gorulen.add(d.ad);
    const bayt = typeof d.bayt === 'string' ? Buffer.from(d.bayt, 'utf8') : Buffer.from(d.bayt.buffer, d.bayt.byteOffset, d.bayt.byteLength);
    const ad = Buffer.from(d.ad, 'utf8');
    const sikisik = deflateRawSync(bayt);
    const crc = crc32(bayt);
    if (konum > 0xffffffff - 30 - ad.length - sikisik.length) throw new Error('Arşiv 4 GB sınırını aşıyor');
    const bas = Buffer.alloc(30);
    bas.writeUInt32LE(0x04034b50, 0); bas.writeUInt16LE(20, 4); bas.writeUInt16LE(0x0800, 6); bas.writeUInt16LE(8, 8);
    bas.writeUInt16LE(dosSaat, 10); bas.writeUInt16LE(dosTarih, 12); bas.writeUInt32LE(crc, 14);
    bas.writeUInt32LE(sikisik.length, 18); bas.writeUInt32LE(bayt.length, 22); bas.writeUInt16LE(ad.length, 26); bas.writeUInt16LE(0, 28);
    const m = Buffer.alloc(46);
    m.writeUInt32LE(0x02014b50, 0); m.writeUInt16LE(20, 4); m.writeUInt16LE(20, 6); m.writeUInt16LE(0x0800, 8); m.writeUInt16LE(8, 10);
    m.writeUInt16LE(dosSaat, 12); m.writeUInt16LE(dosTarih, 14); m.writeUInt32LE(crc, 16); m.writeUInt32LE(sikisik.length, 20);
    m.writeUInt32LE(bayt.length, 24); m.writeUInt16LE(ad.length, 28); m.writeUInt32LE(konum, 42);
    yerel.push(bas, ad, sikisik); merkez.push(m, ad);
    konum += bas.length + ad.length + sikisik.length;
  }
  if (dosyalar.length > 0xffff) throw new Error('Arşivde en çok 65.535 dosya olabilir');
  const merkezB = Buffer.concat(merkez);
  const son = Buffer.alloc(22);
  son.writeUInt32LE(0x06054b50, 0); son.writeUInt16LE(dosyalar.length, 8); son.writeUInt16LE(dosyalar.length, 10);
  son.writeUInt32LE(merkezB.length, 12); son.writeUInt32LE(konum, 16);
  return new Uint8Array(Buffer.concat([...yerel, merkezB, son]));
}
