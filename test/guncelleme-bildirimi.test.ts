import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { paketleriTopla, bildirim } from '../scripts/guncelleme-bildirimi.ts';

function paket(kok: string, runner: string, ad: string, imza?: string) {
  const k = join(kok, runner, 'bundle'); mkdirSync(k, { recursive: true });
  writeFileSync(join(k, ad), 'x'); if (imza) writeFileSync(join(k, `${ad}.sig`), `${imza}\n`);
}

test('güncelleme bildirimi: platformlar, imzasız paket dışarıda, macOS adları çakışmaz', () => {
  const kok = mkdtempSync(join(tmpdir(), 'denk-gb-'));
  paket(kok, 'denk-windows-latest', 'Denk_0.2.0_x64-setup.exe', 'IMZA-W');
  paket(kok, 'denk-windows-latest', 'Denk_0.2.0_x64_tr-TR.msi', 'IMZA-MSI');
  paket(kok, 'denk-macos-latest', 'Denk.app.tar.gz', 'IMZA-ARM');
  paket(kok, 'denk-macos-latest', 'Denk_0.2.0_aarch64.dmg');
  paket(kok, 'denk-macos-15-intel', 'Denk.app.tar.gz', 'IMZA-INTEL');
  paket(kok, 'denk-ubuntu-22.04', 'denk_0.2.0_amd64.AppImage');
  const p = paketleriTopla(kok);
  assert.ok(p.some(x => x.ad === 'Denk_aarch64.app.tar.gz') && p.some(x => x.ad === 'Denk_x86_64.app.tar.gz'));
  const b = bildirim(p, '0.2.0', 'https://ornek.test/denk/', new Date('2026-12-10T00:00:00Z'));
  assert.deepEqual(Object.keys(b.platforms).sort(), ['darwin-aarch64', 'darwin-x86_64', 'windows-x86_64']);
  assert.equal(b.platforms['windows-x86_64']!.url, 'https://ornek.test/denk/Denk_0.2.0_x64-setup.exe');
  assert.equal(b.platforms['darwin-x86_64']!.signature, 'IMZA-INTEL');
  assert.equal(b.platforms['linux-x86_64'], undefined, 'imzasız AppImage güncelleme olarak dağıtılmaz');
  assert.throws(() => bildirim(p, 'v0.2', 'https://x'), /Sürüm/);
});
