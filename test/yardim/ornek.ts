import { test, type TestContext, type TestOptions } from 'node:test';

/**
 * Kurala bağlı test. Her test, neyi kanıtladığını kapsam listesiyle söyler:
 *  - hizmet kodu (src/bilgi/hizmetler.ts, örn. 'vergi.kdv'),
 *  - yasal yükümlülük kimliği (src/bilgi/yukumlulukler.ts, örn. 'fatura-7-gun'),
 *  - kural tablosu adı (src/cekirdek/kurallar.ts KURAL_TABLOLARI anahtarı, örn. 'GECIKME_ZAMMI'),
 *  - mevzuat kimliği (src/bilgi/mevzuat.ts, örn. 'VUK-313').
 * test/kapsama.test.ts bu listeleri dosyalardan okur: bilinmeyen kod yazılırsa, ya da çalışan bir hizmet, kodda olan bir
 * yükümlülük, bir kural tablosu veya bir mevzuat kaydı hiçbir teste bağlı değilse denetim kırmızı yanar.
 * Kapsam listesi düz metin dizisi olarak yazılmalı (değişken değil), denetim onu kaynak koddan okur.
 *
 * Elle hesaplanmış örnekte beklenen değer koddan değil hesaptan gelir: açıklamada hesabın adımları yazılır,
 * böylece SMMM aynı rakamı kâğıt üstünde kontrol edebilir.
 */
type Govde = (t: TestContext) => void | Promise<void>;
export function ornek(kapsam: readonly string[], ad: string, fn: Govde): Promise<void>;
export function ornek(kapsam: readonly string[], ad: string, secenek: TestOptions, fn: Govde): Promise<void>;
export function ornek(kapsam: readonly string[], ad: string, a: TestOptions | Govde, b?: Govde) {
  if (!kapsam.length) throw new Error(`${ad}: kapsam boş olamaz`);
  const ust = `${ad} [${kapsam.join(', ')}]`;
  return typeof a === 'function' ? test(ust, a) : test(ust, a, b!);
}
