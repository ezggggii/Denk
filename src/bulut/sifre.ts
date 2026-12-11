import {
  createCipheriv, createDecipheriv, createHash, createHmac, createPrivateKey, createPublicKey, diffieHellman, generateKeyPairSync, hkdfSync, randomBytes, timingSafeEqual,
} from 'node:crypto';
import { DefterHatasi } from '../cekirdek/defter.ts';

/**
 * Bulut için uçtan uca şifreleme (hizmet: ayar.bulut; KVKK 12 veri güvenliği).
 *
 * Bulut sunucusu (Huawei Cloud Türkiye) muhasebe verisini hiçbir zaman açık görmez: her değişiklik paketi bilgisayarda
 * firma anahtarıyla (AES-256-GCM) şifrelenip öyle gönderilir. Sunucu yalnız sıra numarası, cihaz ve tarih bilir.
 *
 *  - Firma anahtarı: 32 rastgele bayt. Numaralıdır (anahtarNo); bir cihazın erişimi kaldırılınca yeni anahtara geçilir,
 *    kaldırılan cihaz yeni verileri açamaz.
 *  - Her cihazın (işletme sahibinin bilgisayarı, mali müşavirin bilgisayarı) bir X25519 anahtar çifti vardır; gizli yarısı
 *    o bilgisayarın güvenli kasasında durur. İşletme sahibi firma anahtarını müşavirin açık anahtarıyla sarar (ECDH + HKDF +
 *    AES-GCM) ve sunucuya bırakır; sunucu sarılı anahtarı açamaz.
 *  - Sunucunun araya girip kendi anahtarını koymasına karşı: sahip, müşavirin ekranında görünen parmak izini telefonda ya da
 *    yüz yüze karşılaştırıp onaylar (parmakIziAcik).
 *  - Sunucunun kendi firma anahtarını bırakmasına karşı (anahtar zinciri): her sarılı anahtar N, bir önceki anahtar N-1 ile
 *    hesaplanmış bir etiket taşır; sunucu hiçbir firma anahtarını bilmediği için bu etiketi üretemez. Zincirin başı cihazda
 *    yerel olarak saklanan anahtar özetleri, davet kodunun son kısmı (davetEtiketi) ya da kurtarma çapası (kurtarmaCapasi)
 *    ile doğrulanır. Doğrulanamayan anahtar kullanılmaz.
 *  - Her pakette ek doğrulama verisi (AAD) olarak firma, cihaz ve sıra kullanılır; sunucu paketleri yer değiştiremez.
 */
const IV = 12, ETIKET = 16;

export function sifrele(anahtar: Buffer, veri: Buffer, aad: string): Buffer {
  if (anahtar.length !== 32) throw new Error('Firma anahtarı 32 bayt olmalı');
  const iv = randomBytes(IV);
  const c = createCipheriv('aes-256-gcm', anahtar, iv);
  c.setAAD(Buffer.from(aad));
  const ct = Buffer.concat([c.update(veri), c.final()]);
  return Buffer.concat([Buffer.from([1]), iv, c.getAuthTag(), ct]);
}

export function coz(anahtar: Buffer, paket: Buffer, aad: string): Buffer {
  if (paket[0] !== 1 || paket.length < 1 + IV + ETIKET) throw new DefterHatasi('BULUT', 'Şifreli paket tanınmıyor');
  const d = createDecipheriv('aes-256-gcm', anahtar, paket.subarray(1, 1 + IV));
  d.setAAD(Buffer.from(aad));
  d.setAuthTag(paket.subarray(1 + IV, 1 + IV + ETIKET));
  try { return Buffer.concat([d.update(paket.subarray(1 + IV + ETIKET)), d.final()]); }
  catch { throw new DefterHatasi('BULUT', 'Şifreli paket açılamadı: anahtar uymuyor ya da paket değiştirilmiş'); }
}

/** Bir anahtardan amaca özel alt anahtar türetir (HKDF-SHA256). */
export const turet = (anahtar: Buffer, amac: string) => Buffer.from(hkdfSync('sha256', anahtar, Buffer.alloc(0), `denk-bulut:${amac}`, 32));

export interface AnahtarCifti { /** SPKI DER, base64 */ acik: string; /** PKCS8 DER, base64; yalnız cihazın kasasında durur */ ozel: string }

export function anahtarCiftiUret(): AnahtarCifti {
  const { publicKey, privateKey } = generateKeyPairSync('x25519');
  return {
    acik: publicKey.export({ type: 'spki', format: 'der' }).toString('base64'),
    ozel: privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64'),
  };
}

/** 32 baytlık tohumdan her seferinde aynı X25519 çiftini üretir (kurtarma: veritabanı anahtarından türetilir). */
export function ciftTuret(tohum: Buffer): AnahtarCifti {
  const ozel = createPrivateKey({ key: { kty: 'OKP', crv: 'X25519', d: tohum.toString('base64url'), x: '' }, format: 'jwk' });
  return {
    acik: createPublicKey(ozel).export({ type: 'spki', format: 'der' }).toString('base64'),
    ozel: ozel.export({ type: 'pkcs8', format: 'der' }).toString('base64'),
  };
}

const acikAnahtar = (b64: string) => {
  try { const k = createPublicKey({ key: Buffer.from(b64, 'base64'), format: 'der', type: 'spki' }); if (k.asymmetricKeyType !== 'x25519') throw 0; return k; }
  catch { throw new DefterHatasi('BULUT', 'Cihaz anahtarı geçersiz'); }
};

/** Ekranda karşılaştırmak için kısa parmak izi: "A1B2 C3D4 E5F6 0718 293A" (80 bit). */
export function parmakIziAcik(acik: string): string {
  return createHash('sha256').update(Buffer.from(acik, 'base64')).digest('hex').slice(0, 20).toUpperCase().match(/.{4}/g)!.join(' ');
}

/** Firma anahtarını alıcı cihazın açık anahtarıyla sarar. Çıktı: sürüm | geçici açık anahtar (44) | iv | etiket | şifreli. */
export const anahtarSarAcik = (firmaAnahtari: Buffer, aliciAcik: string) => sar(firmaAnahtari, aliciAcik, 'denk-bulut:sarma-1', 'firma-anahtari');
export const anahtarAcAcik = (sarili: Buffer, cift: AnahtarCifti) => ac(sarili, cift, 'denk-bulut:sarma-1', 'firma-anahtari');

/**
 * Herhangi bir sırrı (ör. entegratör API anahtarı) yalnız alıcı cihazın açabileceği biçimde mühürler. Firma anahtarı
 * sarmasından ayrı alt anahtar türetilir (`amac`): biri diğerinin yerine kullanılamaz.
 */
export const sirSarAcik = (veri: Buffer, aliciAcik: string, amac: string) => sar(veri, aliciAcik, `denk-bulut:sir-1:${amac}`, amac);
export const sirAcAcik = (sarili: Buffer, cift: AnahtarCifti, amac: string) => ac(sarili, cift, `denk-bulut:sir-1:${amac}`, amac);

function sar(veri: Buffer, aliciAcik: string, bilgi: string, aad: string): Buffer {
  const alici = acikAnahtar(aliciAcik);
  const gecici = generateKeyPairSync('x25519');
  const geciciAcik = gecici.publicKey.export({ type: 'spki', format: 'der' });
  const ortak = diffieHellman({ privateKey: gecici.privateKey, publicKey: alici });
  const kek = Buffer.from(hkdfSync('sha256', ortak, Buffer.concat([geciciAcik, Buffer.from(aliciAcik, 'base64')]), bilgi, 32));
  return Buffer.concat([Buffer.from([geciciAcik.length]), geciciAcik, sifrele(kek, veri, aad)]);
}

function ac(sarili: Buffer, cift: AnahtarCifti, bilgi: string, aad: string): Buffer {
  const n = sarili[0]!;
  const geciciAcik = sarili.subarray(1, 1 + n);
  const ozel = createPrivateKey({ key: Buffer.from(cift.ozel, 'base64'), format: 'der', type: 'pkcs8' });
  const ortak = diffieHellman({ privateKey: ozel, publicKey: createPublicKey({ key: geciciAcik, format: 'der', type: 'spki' }) });
  const kek = Buffer.from(hkdfSync('sha256', ortak, Buffer.concat([geciciAcik, Buffer.from(cift.acik, 'base64')]), bilgi, 32));
  return coz(kek, sarili.subarray(1 + n), aad);
}

/** Gizli sırrın sunucuda saklanan özeti (jeton, davet kodu, kurtarma girişi). */
export const ozet = (s: string | Buffer) => createHash('sha256').update(s).digest();
export const jetonUret = () => randomBytes(32).toString('base64url');
/** VKN'nin sunucuda tutulan biçimi: sunucu VKN'yi açık görmez, yalnız kurtarmada eşleştirir. */
export const vknOzeti = (vkn: string) => createHash('sha256').update(`denk-bulut-vkn:${vkn.replace(/\s/g, '')}`).digest('hex');

// ── Anahtar zinciri (sunucunun anahtar yerleştirmesine karşı) ──

const ZARF = 0xd2; // eski biçim geçici anahtar uzunluğuyla (44) başlar; ayırt edilebilir
const hmac = (anahtar: Buffer, ...parcalar: (string | Buffer)[]) => { const h = createHmac('sha256', anahtar); for (const p of parcalar) h.update(p); return h.digest(); };
export const esitMi = (a: Buffer | undefined, b: Buffer) => !!a && a.length === b.length && timingSafeEqual(a, b);

/** Anahtar N'nin, N-1'i bilen biri (yani firmanın gerçek bir üyesi) tarafından üretildiğinin kanıtı. */
export const zincirEtiketi = (onceki: Buffer, firmaId: string, no: number, anahtar: Buffer) => hmac(turet(onceki, 'zincir'), `denk-zincir-1|${firmaId}|${no}|`, anahtar);
/** Kurtarma kaydına bırakılan anahtarın, veritabanı anahtarını bilen sahip tarafından bırakıldığının kanıtı. */
export const kurtarmaCapasi = (veriAnahtari: Buffer, firmaId: string, no: number, anahtar: Buffer) => hmac(turet(veriAnahtari, 'kurtarma-capa'), `denk-capa-1|${firmaId}|${no}|`, anahtar);
/** Cihazda saklanan doğrulanmış anahtar özeti (anahtarın kendisi değil). */
export const anahtarOzeti = (firmaId: string, no: number, anahtar: Buffer) => hmac(anahtar, `denk-anahtar-ozeti-1|${firmaId}|${no}`).toString('hex');

const B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
/**
 * Davet kodunun son 12 karakteri (60 bit): sahibin o anki firma anahtarıyla hesaplanır. Katılan cihaz kendisine gelen
 * anahtarı bununla doğrular; sunucu anahtarı bilmediği için uydurma anahtarla tutan bir etiket üretemez.
 */
export function davetEtiketi(anahtar: Buffer, firmaId: string, kod: string): string {
  const h = hmac(turet(anahtar, 'davet'), `denk-davet-1|${firmaId}|${kod}`);
  let bit = 0n; for (const b of h.subarray(0, 8)) bit = (bit << 8n) | BigInt(b);
  let s = ''; for (let i = 0; i < 12; i++) s += B32[Number((bit >> BigInt(59 - i * 5)) & 31n)];
  return s;
}
/** Elle yazılan etiketi düzeltir (küçük harf, O→0, I/L→1). */
export const etiketDuzelt = (s: string) => s.toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1');

export interface AnahtarZarfi { sarili: Buffer; zincir?: Buffer; capa?: Buffer }
/** Sarılı anahtar + zincir etiketi + (kurtarma kaydında) çapa. */
export function zarfla(z: AnahtarZarfi): Buffer {
  const bayrak = (z.zincir ? 1 : 0) | (z.capa ? 2 : 0), uz = Buffer.alloc(2); uz.writeUInt16BE(z.sarili.length);
  return Buffer.concat([Buffer.from([ZARF, bayrak]), uz, z.sarili, z.zincir ?? Buffer.alloc(0), z.capa ?? Buffer.alloc(0)]);
}
export function zarfAc(v: Buffer): AnahtarZarfi {
  if (v[0] !== ZARF) return { sarili: v }; // eski biçim: etiketsiz
  const bayrak = v[1]!, n = v.readUInt16BE(2);
  let i = 4 + n; const sarili = v.subarray(4, i);
  const al = () => { const p = v.subarray(i, i + 32); if (p.length !== 32) throw new DefterHatasi('BULUT', 'Sarılı anahtar bozuk'); i += 32; return p; };
  const zincir = bayrak & 1 ? al() : undefined, capa = bayrak & 2 ? al() : undefined;
  return { sarili, ...(zincir ? { zincir } : {}), ...(capa ? { capa } : {}) };
}

/**
 * Açılmış adaylar arasından güvenilir olanları seçer: `guvenilir` bir anahtarı doğrudan kabul ettiyse ondan başlayıp zincir
 * etiketleriyle ileri (N-1 → N) ve geri (N → N-1: N'nin etiketi ancak gerçek N-1 ile tutar) yayılır. Dönmeyenler kullanılmaz.
 */
export function zinciriDogrula(firmaId: string, adaylar: Map<number, { anahtar: Buffer; zincir?: Buffer }>, guvenilir: (no: number, a: Buffer) => boolean): Map<number, Buffer> {
  const ok = new Map<number, Buffer>();
  for (const [no, a] of adaylar) if (guvenilir(no, a.anahtar)) ok.set(no, a.anahtar);
  for (let degisti = true; degisti;) {
    degisti = false;
    for (const [no, a] of adaylar) {
      if (ok.has(no)) continue;
      const onceki = ok.get(no - 1), sonraki = adaylar.get(no + 1);
      const ileri = onceki && esitMi(a.zincir, zincirEtiketi(onceki, firmaId, no, a.anahtar));
      const geri = ok.has(no + 1) && sonraki && esitMi(sonraki.zincir, zincirEtiketi(a.anahtar, firmaId, no + 1, sonraki.anahtar));
      if (ileri || geri) { ok.set(no, a.anahtar); degisti = true; }
    }
  }
  return ok;
}
