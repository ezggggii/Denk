import { DefterHatasi, type Fis, type Kullanici } from '../cekirdek/defter.ts';
import { anaHesap } from '../cekirdek/hesapPlani.ts';
import { oranla, type Kurus } from '../cekirdek/para.ts';
import type { TamDepo } from '../depo/sqlite.ts';

/**
 * Masraf merkezi (proje, şube, araç, bölüm) ve bütçe (hizmetler: rapor.masrafMerkezi, rapor.butce; rakip karşılığı R12).
 *
 * Bu bir yönetim muhasebesi bilgisidir, yasal defterin parçası değildir: yevmiye fişine dokunmaz, fiş satırına ayrı bir
 * etiketle bağlanır. Böylece etiket sonradan düzeltilebilir ve değişmez defter bozulmaz (e-Defter'e de girmez).
 * - Etiket: bir fiş satırını bir ya da birkaç merkeze yüzdeyle dağıtır (kira %60 mağaza, %40 depo).
 * - Kural: etiketsiz satırlar hesap (ve isteğe bağlı açıklama metni) kuralıyla kendiliğinden bir merkeze düşer.
 *   Kural rapor anında uygulanır; yeni kayıtlar ayrıca etiketlenmeden doğru merkezde görünür.
 * - Etiketsiz ve kurala uymayan gelir/gider "Dağıtılmamış" satırında görünür; hiçbir tutar kaybolmaz.
 * - Bütçe: yıl için hesap (ve isteğe bağlı merkez) bazında aylık plan; gerçekleşenle karşılaştırılır.
 */
export interface MasrafMerkezi { kod: string; ad: string; /** Üst merkez (bölge > şube gibi) */ ust?: string; pasif: boolean }
/** Pay yüzde × 100 (10000 = %100) */
export interface MerkezPayi { merkez: string; pay: number }
export interface MerkezKurali { id: string; hesapOneki: string; icerir?: string; merkez: string }

const MM = 'masraf-merkezi', ETIKET = 'mm-etiket', KURAL = 'mm-kural', BUTCE = 'butce';
export const DAGITILMAMIS = '(dağıtılmamış)';
/** 'sistem': belge kuyruğunun otomatik onayı öğrenilmiş merkezi yazar. */
const YAZABILIR = new Set(['sahip', 'calisan', 'mali-musavir', 'sistem']);
const yetki = (kim: Kullanici) => { if (!YAZABILIR.has(kim.rol)) throw new DefterHatasi('YETKI', `${kim.rol} rolü masraf merkezi işlemi yapamaz`); };

export const merkezOku = (depo: TamDepo, kod: string) => depo.kart<MasrafMerkezi>(MM, kod);
export const merkezler = (depo: TamDepo, pasifDahil = false) => depo.kartlar<MasrafMerkezi>(MM).filter(m => pasifDahil || !m.pasif).sort((a, b) => a.kod.localeCompare(b.kod));

export function merkezAc(depo: TamDepo, g: { kod: string; ad: string; ust?: string }, kim: Kullanici): MasrafMerkezi {
  yetki(kim);
  if (!/^[A-Z0-9-]{2,16}$/.test(g.kod)) throw new DefterHatasi('MERKEZ', 'Merkez kodu 2-16 büyük harf, rakam ya da tire olmalı');
  if (!g.ad.trim()) throw new DefterHatasi('MERKEZ', 'Merkez adı boş olamaz');
  if (merkezOku(depo, g.kod)) throw new DefterHatasi('TEKRAR', `${g.kod} merkezi zaten var`);
  if (g.ust && !merkezOku(depo, g.ust)) throw new DefterHatasi('BULUNAMADI', `Üst merkez yok: ${g.ust}`);
  const m: MasrafMerkezi = { kod: g.kod, ad: g.ad.trim(), ...(g.ust ? { ust: g.ust } : {}), pasif: false };
  depo.kartYaz(MM, m.kod, m);
  return m;
}

const etiketAnahtari = (yevmiyeNo: number, sira: number) => `${String(yevmiyeNo).padStart(9, '0')}-${sira}`;

/** Fiş satırını (sira 1'den başlar) merkezlere dağıtır. Boş liste etiketi kaldırır. */
export function satirEtiketle(depo: TamDepo, yevmiyeNo: number, sira: number, paylar: MerkezPayi[], kim: Kullanici, zaman = new Date()): void {
  yetki(kim);
  const fis = depo.fisler().find(f => f.yevmiyeNo === yevmiyeNo);
  if (!fis || !fis.satirlar[sira - 1]) throw new DefterHatasi('BULUNAMADI', `Fiş satırı yok: ${yevmiyeNo}/${sira}`);
  if (paylar.length) {
    for (const p of paylar) {
      const m = merkezOku(depo, p.merkez);
      if (!m || m.pasif) throw new DefterHatasi('BULUNAMADI', `Merkez yok ya da kapalı: ${p.merkez}`);
      if (!Number.isInteger(p.pay) || p.pay <= 0) throw new DefterHatasi('MERKEZ', 'Pay pozitif tam sayı (yüzde × 100) olmalı');
    }
    if (paylar.reduce((a, p) => a + p.pay, 0) !== 10000) throw new DefterHatasi('MERKEZ', 'Paylar toplamı %100 olmalı');
    if (new Set(paylar.map(p => p.merkez)).size !== paylar.length) throw new DefterHatasi('MERKEZ', 'Aynı merkez iki kez yazılmış');
    depo.kartYaz(ETIKET, etiketAnahtari(yevmiyeNo, sira), { yevmiyeNo, sira, paylar });
  } else depo.kartSil(ETIKET, etiketAnahtari(yevmiyeNo, sira));
  depo.denetimEkle({ zaman: zaman.toISOString(), kim: `${kim.ad} (${kim.rol})`, islem: 'masraf merkezi etiketi', ayrinti: `${yevmiyeNo}/${sira}: ${paylar.map(p => `${p.merkez} %${p.pay / 100}`).join(', ') || 'kaldırıldı'}` });
}

export function kuralEkle(depo: TamDepo, g: Omit<MerkezKurali, 'id'>, kim: Kullanici): MerkezKurali {
  yetki(kim);
  if (!/^\d{3}(\.|\d|$)/.test(g.hesapOneki) || !anaHesap(g.hesapOneki.slice(0, 3))) throw new DefterHatasi('HESAP', `Hesap planında yok: ${g.hesapOneki}`);
  if (!merkezOku(depo, g.merkez)) throw new DefterHatasi('BULUNAMADI', `Merkez yok: ${g.merkez}`);
  const k: MerkezKurali = { ...g, id: `MK${String(depo.seriSonraki('mm-kural')).padStart(4, '0')}` };
  depo.kartYaz(KURAL, k.id, k);
  return k;
}
export const merkezKurallari = (depo: TamDepo) => depo.kartlar<MerkezKurali>(KURAL);

/** Gelir hesapları (60, 61 indirimler, 64, 67): tutar alacak − borç. Diğerleri gider: borç − alacak. */
const gelirMi = (hesap: string) => /^(60|61|64|67)/.test(hesap);
/** Gelir tablosu hesapları (6 ve 7. sınıf); dönem sonu kapanış hesapları (69x) hariç. */
const sonucHesabi = (hesap: string) => /^[67]/.test(hesap) && !/^69/.test(hesap);

interface Dagilim { merkez: string; hesap: string; gelir: boolean; tutar: Kurus; tarih: string }

/** Bir satırın merkezlere dağılımı: önce etiket, sonra ilk uyan kural (en uzun hesap öneki), yoksa dağıtılmamış. */
function satirDagilimi(f: Fis, sira: number, etiketler: Map<string, MerkezPayi[]>, kurallar: MerkezKurali[]): Dagilim[] {
  const s = f.satirlar[sira - 1]!;
  const gelir = gelirMi(s.hesap);
  const tutar = gelir ? s.alacak - s.borc : s.borc - s.alacak;
  let paylar = etiketler.get(etiketAnahtari(f.yevmiyeNo, sira));
  if (!paylar) {
    const metin = `${f.aciklama} ${s.aciklama ?? ''}`.toLocaleLowerCase('tr');
    const k = kurallar.filter(k => s.hesap.startsWith(k.hesapOneki) && (!k.icerir || metin.includes(k.icerir.toLocaleLowerCase('tr'))))
      .sort((a, b) => b.hesapOneki.length - a.hesapOneki.length || (b.icerir ? 1 : 0) - (a.icerir ? 1 : 0))[0];
    paylar = k ? [{ merkez: k.merkez, pay: 10000 }] : [{ merkez: DAGITILMAMIS, pay: 10000 }];
  }
  // Kuruş kaybolmasın: son paya kalan yazılır.
  let kalan = tutar;
  return paylar.map((p, i) => {
    const t = i === paylar!.length - 1 ? kalan : oranla(tutar, BigInt(p.pay), 10000n);
    kalan -= t;
    return { merkez: p.merkez, hesap: s.hesap, gelir, tutar: t, tarih: f.tarih };
  });
}

function dagilimlar(depo: TamDepo, bas: string, bit: string): Dagilim[] {
  const etiketler = new Map(depo.kartlar<{ yevmiyeNo: number; sira: number; paylar: MerkezPayi[] }>(ETIKET).map(v => [etiketAnahtari(v.yevmiyeNo, v.sira), v.paylar] as const));
  const kurallar = merkezKurallari(depo);
  const l: Dagilim[] = [];
  for (const f of depo.fisler()) {
    // Dönem sonu kapanış fişleri gelir tablosunda olduğu gibi burada da sayılmaz (yoksa yılı sıfırlar).
    if (f.tarih < bas || f.tarih > bit || f.kaynakBelge?.startsWith('KAPANIS-')) continue;
    f.satirlar.forEach((s, i) => { if (sonucHesabi(s.hesap)) l.push(...satirDagilimi(f, i + 1, etiketler, kurallar)); });
  }
  return l;
}

export interface MerkezSonucu { merkez: string; ad: string; gelir: Kurus; gider: Kurus; sonuc: Kurus; hesaplar: { hesap: string; ad: string; tutar: Kurus }[] }

/** Merkez bazında gelir, gider ve sonuç (kâr/zarar katkısı). Toplamı gelir tablosunun dönem sonucuna eşittir. */
export function merkezRaporu(depo: TamDepo, bas: string, bit: string): MerkezSonucu[] {
  const m = new Map<string, MerkezSonucu>();
  for (const d of dagilimlar(depo, bas, bit)) {
    const r = m.get(d.merkez) ?? { merkez: d.merkez, ad: d.merkez === DAGITILMAMIS ? 'Dağıtılmamış' : merkezOku(depo, d.merkez)?.ad ?? d.merkez, gelir: 0n, gider: 0n, sonuc: 0n, hesaplar: [] };
    if (d.gelir) r.gelir += d.tutar; else r.gider += d.tutar;
    r.sonuc = r.gelir - r.gider;
    // Merkez raporu ana hesap düzeyinde toplar; Dagilim tam hesap kodunu taşır (bütçe alt hesapla karşılaştırır).
    const ana = d.hesap.slice(0, 3);
    const h = r.hesaplar.find(x => x.hesap === ana) ?? (r.hesaplar.push({ hesap: ana, ad: anaHesap(ana)?.ad ?? ana, tutar: 0n }), r.hesaplar.at(-1)!);
    h.tutar += d.tutar;
    m.set(d.merkez, r);
  }
  for (const r of m.values()) r.hesaplar.sort((a, b) => a.hesap.localeCompare(b.hesap));
  return [...m.values()].sort((a, b) => (a.merkez === DAGITILMAMIS ? 1 : b.merkez === DAGITILMAMIS ? -1 : a.merkez.localeCompare(b.merkez)));
}

// ───────────────────────── Bütçe ─────────────────────────

export interface ButceSatiri { hesap: string; merkez?: string; /** 12 ay, kuruş */ aylar: Kurus[] }
export interface Butce { kod: string; ad: string; yil: number; satirlar: ButceSatiri[] }

export function butceKaydet(depo: TamDepo, g: Butce, kim: Kullanici): Butce {
  if (kim.rol !== 'sahip' && kim.rol !== 'mali-musavir') throw new DefterHatasi('YETKI', 'Bütçeyi işletme sahibi ya da mali müşavir kaydeder');
  if (!/^[A-Z0-9-]{2,16}$/.test(g.kod)) throw new DefterHatasi('BUTCE', 'Bütçe kodu 2-16 büyük harf, rakam ya da tire olmalı');
  if (!Number.isInteger(g.yil) || g.yil < 2000 || g.yil > 2100) throw new DefterHatasi('BUTCE', 'Yıl hatalı');
  const gorulen = new Set<string>();
  for (const s of g.satirlar) {
    if (!/^[67]\d{2}/.test(s.hesap) || !anaHesap(s.hesap.slice(0, 3))) throw new DefterHatasi('HESAP', `Bütçe satırı gelir ya da gider hesabı olmalı: ${s.hesap}`);
    if (s.merkez && !merkezOku(depo, s.merkez)) throw new DefterHatasi('BULUNAMADI', `Merkez yok: ${s.merkez}`);
    if (s.aylar.length !== 12 || s.aylar.some(a => a < 0n)) throw new DefterHatasi('BUTCE', `${s.hesap}: 12 ayın tutarı (eksi olmadan) girilmeli`);
    const k = `${s.hesap}|${s.merkez ?? ''}`;
    if (gorulen.has(k)) throw new DefterHatasi('BUTCE', `${s.hesap} ${s.merkez ?? ''} iki kez yazılmış`);
    gorulen.add(k);
  }
  const b: Butce = { kod: g.kod, ad: g.ad.trim() || g.kod, yil: g.yil, satirlar: g.satirlar.map(s => ({ ...s, aylar: [...s.aylar] })) };
  depo.kartYaz(BUTCE, `${g.yil}-${g.kod}`, b);
  return b;
}
export const butceOku = (depo: TamDepo, yil: number, kod: string) => depo.kart<Butce>(BUTCE, `${yil}-${kod}`);

export interface ButceKarsilastirma { hesap: string; ad: string; merkez?: string; gelir: boolean; plan: Kurus; gerceklesen: Kurus; fark: Kurus; /** Gerçekleşen / plan, yüzde × 100; plan 0 ise yok */ oran?: number; asim: boolean }

/** Ocak'tan verilen aya kadar (dahil) plan ve gerçekleşen. Giderde plan aşılırsa, gelirde plana ulaşılmazsa işaretlenir. */
export function butceKarsilastir(depo: TamDepo, yil: number, kod: string, ay = 12): ButceKarsilastirma[] {
  const b = butceOku(depo, yil, kod);
  if (!b) throw new DefterHatasi('BULUNAMADI', `Bütçe yok: ${yil} ${kod}`);
  if (!Number.isInteger(ay) || ay < 1 || ay > 12) throw new DefterHatasi('BUTCE', 'Ay 1-12 olmalı');
  const bit = `${yil}-${String(ay).padStart(2, '0')}-31`;
  const d = dagilimlar(depo, `${yil}-01-01`, bit);
  return b.satirlar.map(s => {
    const plan = s.aylar.slice(0, ay).reduce((a, x) => a + x, 0n);
    // 61x (iade, iskonto) gelir hesabı olarak eksi çıkar; bütçede gider gibi pozitif izlenir: plandan fazlası aşımdır.
    const indirim = /^61/.test(s.hesap);
    const gelir = gelirMi(s.hesap) && !indirim;
    const toplam = d.filter(x => x.hesap.startsWith(s.hesap) && (!s.merkez || x.merkez === s.merkez)).reduce((a, x) => a + x.tutar, 0n);
    const gerceklesen = indirim ? -toplam : toplam;
    const fark = gerceklesen - plan;
    return {
      hesap: s.hesap, ad: anaHesap(s.hesap.slice(0, 3))?.ad ?? s.hesap, ...(s.merkez ? { merkez: s.merkez } : {}), gelir, plan, gerceklesen, fark,
      ...(plan ? { oran: Number((gerceklesen * 10000n) / plan) } : {}), asim: gelir ? gerceklesen < plan : gerceklesen > plan,
    };
  });
}
