import { writeFileSync } from 'node:fs';
import { katalogMarkdown } from '../src/bilgi/index.ts';

writeFileSync(new URL('../docs/HIZMETLER.md', import.meta.url), katalogMarkdown());
console.log('docs/HIZMETLER.md güncellendi');
