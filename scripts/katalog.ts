import { writeFileSync } from 'node:fs';
import { katalogMarkdown } from '../src/bilgi/index.ts';
import { sorularMarkdown } from '../src/bilgi/sorular.ts';

writeFileSync(new URL('../docs/HIZMETLER.md', import.meta.url), katalogMarkdown());
writeFileSync(new URL('../docs/SORULACAKLAR.md', import.meta.url), sorularMarkdown());
console.log('docs/HIZMETLER.md ve docs/SORULACAKLAR.md güncellendi');
