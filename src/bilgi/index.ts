import { AMAC } from './amac.ts';
import { HIZMETLER } from './hizmetler.ts';
import { MEVZUAT } from './mevzuat.ts';
import type { Hizmet, Mevzuat } from './tipler.ts';
import { URUN } from '../urun.ts';
import { KAYNAKLAR, type Kaynak } from './kaynaklar.ts';
import { YUKUMLULUKLER, type Yukumluluk } from './yukumlulukler.ts';
import { REFERANS_VERILER } from './referans.ts';
import { ARASTIRMA_KUYRUGU } from './arastirma.ts';
import { MIHSAP, MIHSAP_SITE, DIGER_RAKIPLER, BIZE_OZGU, ENTEGRASYON_HEDEFLERI } from './rakipler.ts';
import { KURAL_TABLOLARI } from '../cekirdek/kurallar.ts';

export { AMAC, HIZMETLER, MEVZUAT, KAYNAKLAR, YUKUMLULUKLER, REFERANS_VERILER, ARASTIRMA_KUYRUGU, MIHSAP, MIHSAP_SITE, DIGER_RAKIPLER, BIZE_OZGU, ENTEGRASYON_HEDEFLERI };
export type { Hizmet, Mevzuat, Kaynak, Yukumluluk };

/** Bir hizmetin uymak zorunda olduğu yasal yükümlülükler. */
export function hizmetinYukumlulukleri(kod: string): Yukumluluk[] {
  return YUKUMLULUKLER.filter(y => y.hizmetler.includes(kod));
}

/** Bir yükümlülüğün güncel değeri (kural tablosu varsa), verilen tarihte. */
export function yukumlulukDegeri(y: Yukumluluk, tarih: string): unknown {
  return y.kuralTablosu ? KURAL_TABLOLARI[y.kuralTablosu].gecerli(tarih).deger : undefined;
}

export function hizmet(kod: string): Hizmet | undefined {
  return HIZMETLER.find(h => h.kod === kod);
}

export function hizmetinMevzuati(h: Hizmet): Mevzuat[] {
  return h.mevzuat.map(k => {
    const m = MEVZUAT.get(k);
    if (!m) throw new Error(`${h.kod}: bilinmeyen mevzuat kimliği ${k}`);
    return m;
  });
}

const kucult = (s: string) => s.toLocaleLowerCase('tr-TR');
const kelimeler = (s: string) => kucult(s).split(/[^\p{L}\p{N}-]+/u).filter(k => k.length > 1);

/**
 * Kullanıcının sorusunu en ilgili hizmetlerle eşleştirir. Asistan cevabını bu hizmetlerin bilgisine dayandırır.
 * Basit puanlama: anahtar kelime ve ad eşleşmesi ağır, diğer alanlar hafif.
 */
export function hizmetBul(soru: string, adet = 3): Hizmet[] {
  const s = kucult(soru);
  const sk = new Set(kelimeler(soru));
  const puanli = HIZMETLER.map(h => {
    let p = 0;
    for (const a of h.anahtarKelimeler ?? []) if (s.includes(kucult(a))) p += 5;
    if (s.includes(kucult(h.ad))) p += 6;
    const metin = [h.ad, h.amac, ...h.neIcinKullanilir, ...h.otomasyon].join(' ');
    for (const k of new Set(kelimeler(metin))) if (k.length > 3 && sk.has(k)) p += 1;
    return { h, p };
  });
  return puanli.filter(x => x.p > 0).sort((a, b) => b.p - a.p).slice(0, adet).map(x => x.h);
}

const durumYazi = { cekirdekte: 'çalışıyor', demoda: 'demoda, kodu yazılacak', planli: 'planlı' } as const;

/** Bir hizmeti asistanın ve yardım ekranlarının kullanacağı düz metne çevirir. */
export function hizmetiAnlat(h: Hizmet): string {
  const m = hizmetinMevzuati(h).map(x => x.kisa);
  return [
    `${h.ad} (${h.ekran}, ${durumYazi[h.durum]})`,
    `Amaç: ${h.amac}`,
    `Ne için: ${h.neIcinKullanilir.join('; ')}`,
    `Program kendiliğinden: ${h.otomasyon.join('; ')}`,
    h.asistan ? `Asistanın rolü: ${h.asistan}` : '',
    h.kurallar.length ? `Kurallar: ${h.kurallar.join('; ')}` : '',
    m.length ? `Dayanak: ${m.join(', ')}` : '',
    `Nasıl çalışır: ${h.strateji}`,
    ...hizmetinYukumlulukleri(h.kod).map(y => `Yasal yükümlülük: ${y.kural} Programda: ${y.programdaKarsiligi}`),
  ].filter(Boolean).join('\n');
}

/**
 * Asistana verilecek bağlam: program kim, ne yapar, ilkeleri ne, hangi hizmetler var.
 * Soru verilirse ilgili hizmetlerin ayrıntısı eklenir.
 */
export function asistanBaglami(soru?: string): string {
  const satirlar = [
    `Sen ${URUN.ad} muhasebe programının asistanısın.`,
    `Görev: ${AMAC.misyon}`,
    'Uyacağın ilkeler:', ...AMAC.ilkeler.map(i => `- ${i}`),
    'Programın hizmetleri:', ...HIZMETLER.map(h => `- ${h.ad} [${h.kod}]: ${h.amac}`),
  ];
  satirlar.push('Uymak zorunda olduğun yasal yükümlülükler:', ...YUKUMLULUKLER.map(y => `- ${y.kural}`));
  if (soru) {
    const ilgili = hizmetBul(soru);
    if (ilgili.length) satirlar.push('Soruyla ilgili hizmetler:', ...ilgili.map(hizmetiAnlat));
  }
  return satirlar.join('\n');
}

/** "Sen ne yaparsın?" sorusunun cevabı. */
export function programiTanit(): string {
  return [
    `${URUN.ad}: ${AMAC.misyon}`,
    'Her muhasebe programı gibi:', ...AMAC.normalMuhasebeProgrami.map(x => `- ${x}`),
    'Bunlara ek olarak:', ...AMAC.farklarimiz.map(x => `- ${x}`),
  ].join('\n');
}

/** Hizmet kataloğunu okunur Markdown belgesine çevirir (docs/HIZMETLER.md bundan üretilir). */
export function katalogMarkdown(): string {
  const out: string[] = [];
  out.push(`# ${URUN.ad}: Ne yapar, neden var`, '');
  out.push('Bu dosya `src/bilgi` içeriğinden otomatik üretilir (`npm run katalog`). Elle düzenleme yapmayın; değişikliği koddaki kataloğa yazın.', '');
  out.push('## Amaç', '', AMAC.misyon, '');
  out.push('## Kime hizmet eder', '', ...AMAC.kimeHizmetEder.map(k => `- **${k.kim}:** ${k.neIster}`), '');
  out.push('## Normal bir muhasebe programı ne yapar', '', ...AMAC.normalMuhasebeProgrami.map(x => `- ${x}`), '');
  out.push(`## ${URUN.ad} bunlara ek olarak ne yapar`, '', ...AMAC.farklarimiz.map(x => `- ${x}`), '');
  out.push('## Hedefler (taslak)', '', '| Hedef | Ölçüt |', '| --- | --- |', ...AMAC.hedefler.map(h => `| ${h.hedef} | ${h.olcut} |`), '');
  out.push('## Çalışma ilkeleri', '', ...AMAC.ilkeler.map((x, i) => `${i + 1}. ${x}`), '');
  const temel = HIZMETLER.filter(h => h.tur === 'temel').length;
  out.push('## Hizmet kataloğu', '', `Toplam ${HIZMETLER.length} hizmet: ${temel} temel muhasebe işlevi, ${HIZMETLER.length - temel} ${URUN.ad} farkı.`, '');
  const alanlar = [...new Set(HIZMETLER.map(h => h.alan))];
  for (const a of alanlar) {
    out.push(`### ${a}`, '');
    for (const h of HIZMETLER.filter(x => x.alan === a)) {
      out.push(`#### ${h.ad} ${h.tur === 'fark' ? '(fark)' : ''}`.trimEnd(), '');
      out.push(`- **Amaç:** ${h.amac}`);
      out.push(`- **Kim kullanır:** ${h.kimKullanir.map(k => kullananAd[k]).join(', ')}`);
      out.push(`- **Ne için:** ${h.neIcinKullanilir.join('; ')}`);
      out.push(`- **Otomasyon:** ${h.otomasyon.join('; ')}`);
      if (h.asistan) out.push(`- **Yapay zekâ:** ${h.asistan}`);
      if (h.kurallar.length) out.push(`- **Kurallar:** ${h.kurallar.join('; ')}`);
      const m = hizmetinMevzuati(h);
      if (m.length) out.push(`- **Mevzuat:** ${m.map(x => x.kisa).join(', ')}`);
      out.push(`- **Nasıl çalışır:** ${h.strateji}`);
      out.push(`- **Yeri:** ${h.ekran} · Faz ${h.faz} · ${durumYazi[h.durum]}`, '');
    }
  }
  out.push('## Yasal yükümlülükler', '', 'Programın uymak zorunda olduğu kurallar. Rakamlar yürürlük tarihli kural tablolarında durur; hepsi ikincil kaynaktan, teyit bekliyor.', '');
  out.push('| Kural | Programda karşılığı | Hizmetler | Kural tablosu | Kaynak | Durum |', '| --- | --- | --- | --- | --- | --- |');
  for (const y of YUKUMLULUKLER) {
    const kay = y.kaynaklar.map(k => { const x = KAYNAKLAR.get(k)!; return `[${x.ad}](${x.adres})`; }).join(', ');
    const ar = y.arastirma?.length ? ` (araştırma ${y.arastirma.join(', ')})` : '';
    out.push(`| ${y.kural} | ${y.programdaKarsiligi} | ${y.hizmetler.map(k => hizmet(k)!.ad).join(', ')} | ${y.kuralTablosu ?? ''} | ${kay} | ${y.uygulama === 'kodda' ? 'kodda' : 'planlı'}${ar} |`);
  }
  out.push('');
  out.push('## Referans veriler', '', '| Veri | İçerik | Resmî kaynak | Güncelleme | Durum |', '| --- | --- | --- | --- | --- |');
  for (const r of REFERANS_VERILER) out.push(`| ${r.ad} | ${r.icerik} | ${r.resmiKaynak} | ${r.guncelleme} | ${r.durum === 'kismi' ? 'kısmi tablo var' : 'yüklenmedi'} |`);
  out.push('');
  out.push('## Araştırma kuyruğu', '', ...ARASTIRMA_KUYRUGU.map(a => `${a.no}. ${a.konu} (${a.durum === 'acik' ? 'açık' : a.durum})`), '');
  out.push('## Rakiplerin yaptıklarının karşılığı', '', `Mihsap'ın Tüm Özellikler sayfasındaki ${MIHSAP.length} maddesi, sitenin diğer sayfalarından (fiyat tablosu, ana sayfa, entegrasyonlar, DBS, API, SSS) ${MIHSAP_SITE.length} madde ile Logo GO 3, Paraşüt, Luca, Logo İşbaşı ve Evobulut'un ${DIGER_RAKIPLER.length} çekirdek özelliğinin her biri bizde en az bir hizmete bağlı.`, '');
  out.push('| Rakip | Özellik | Bizdeki hizmet |', '| --- | --- | --- |');
  for (const x of [...MIHSAP, ...MIHSAP_SITE, ...DIGER_RAKIPLER]) out.push(`| ${x.rakip}${x.grup.includes('sayfa') || x.grup.includes('API') || x.grup.includes('sorular') || x.grup.includes('tablosu') || x.grup.includes('Köprü') ? ` (${x.grup})` : ''} | ${x.ozellik} | ${x.hizmetler.map(k => hizmet(k)!.ad).join(', ')} |`);
  out.push('', '### Entegrasyon hedefleri', '', `- e-Belge sağlayıcıları: ${ENTEGRASYON_HEDEFLERI.eBelge.join(', ')}`, `- Bankalar: ${ENTEGRASYON_HEDEFLERI.bankalar.join(', ')}`, `- Muhasebe programları: ${ENTEGRASYON_HEDEFLERI.muhasebeProgramlari.join(', ')}`);
  out.push('', '### Bize özgü', '', ...BIZE_OZGU.map(b => `- ${b.ozellik}`), '');
  out.push('## Kaynaklar', '');
  for (const t of ['resmi', 'ikincil', 'rakip'] as const) {
    out.push(`### ${{ resmi: 'Resmî kaynaklar (kuralların asıl yeri)', ikincil: 'Okunan ikincil kaynaklar', rakip: 'Rakip kaynakları' }[t]}`, '');
    for (const k of KAYNAKLAR.values()) if (k.tur === t) out.push(`- [${k.ad}](${k.adres})${k.okundu ? ` (okundu ${k.okundu})` : ''}`);
    out.push('');
  }
  out.push('## Mevzuat listesi', '', 'Hiçbiri henüz resmî metinle doğrulanmadı.', '', '| Kısa | Düzenleme | Programda belirlediği |', '| --- | --- | --- |');
  for (const m of MEVZUAT.values()) out.push(`| ${m.kisa} | ${m.ad} | ${m.belirledigi} |`);
  return out.join('\n') + '\n';
}

const kullananAd = { 'isletme-sahibi': 'işletme sahibi', calisan: 'çalışan', 'mali-musavir': 'mali müşavir', 'musavir-calisani': 'müşavir ofis çalışanı' } as const;
