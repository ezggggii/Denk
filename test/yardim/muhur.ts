import { readFileSync } from 'node:fs';
import { yazilimMuhuru } from '../../src/edefter/imza.ts';

const yol = (ad: string) => new URL(`../veri/gib/${ad}`, import.meta.url);
/** Yalnız testler için üretilmiş, kendinden imzalı RSA anahtarı (gerçek mali mühür değildir). */
export const testMuhru = () => yazilimMuhuru('Denk Test Mührü', readFileSync(yol('test-muhur-anahtar.pem'), 'utf8'), readFileSync(yol('test-muhur-sertifika.pem'), 'utf8'));
export const gibOrnegi = (ad: string) => readFileSync(yol(ad), 'utf8');
