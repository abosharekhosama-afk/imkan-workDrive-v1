/**
 * Certification runner: IMKAN export -> LibreOffice convert (both
 * directions) -> IMKAN import, probing feature fidelity at each hop.
 * Usage: npx ts-node --transpile-only -O '{"module":"commonjs"}' \
 *   scripts/office-certification.ts <outDir>
 * Writes corpus files + results.json into <outDir>. LibreOffice hops are
 * recorded as skipped when soffice is unavailable (CI-safe).
 */
import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { OfficeConversionService } from '../src/office/office-conversion.service';
import { CERT_DOCS, CERT_FORMATS, probeContent, type CertApp, type CertFormat } from '../src/office/certification-corpus';

const outDir = process.argv[2] || '/tmp/imkan-office-cert';
fs.mkdirSync(outDir, { recursive: true });
const soffice = ['/usr/bin/soffice', 'soffice'].find((p) => { try { execFileSync(p, ['--version'], { stdio: 'pipe' }); return true; } catch { return false; } });

function loConvert(file: string, format: string, dir: string): string | null {
  if (!soffice) return null;
  fs.mkdirSync(dir, { recursive: true });
  try {
    execFileSync(soffice, ['--headless', '--norestore', `--convert-to`, format, '--outdir', dir, file], {
      stdio: 'pipe', timeout: 120_000,
      env: { ...process.env, HOME: dir },
    });
  } catch (e: any) {
    console.error('LO convert failed', file, format, String(e?.stdout || e?.message || e).slice(0, 400));
    return null;
  }
  const base = path.basename(file).replace(/\.[^.]+$/, '');
  const produced = fs.readdirSync(dir).find((f) => f.startsWith(base) && f.endsWith(`.${format}`));
  return produced ? path.join(dir, produced) : null;
}

async function main() {
  const conversion = new OfficeConversionService();
  const results: any = { generatedAt: new Date().toISOString(), libreOffice: soffice ? String(execFileSync(soffice, ['--version']).toString().trim()) : null, hops: [] };
  for (const app of Object.keys(CERT_FORMATS) as CertApp[]) {
    const doc = CERT_DOCS[app]();
    for (const format of CERT_FORMATS[app]) {
      const exported = await conversion.export(app, doc, format);
      const file = path.join(outDir, `imkan-${app.toLowerCase()}.${format}`);
      fs.writeFileSync(file, exported.buffer);
      const hop = async (name: string, buffer: Buffer | null, filename: string) => {
        if (!buffer) { results.hops.push({ app, format, hop: name, skipped: true }); return; }
        try {
          const imported = await conversion.import(buffer, filename);
          results.hops.push({ app, format, hop: name, bytes: buffer.length, probes: probeContent(app, imported.content), diagnostics: (imported.diagnostics || []).map((d: any) => d.code) });
        } catch (e: any) {
          results.hops.push({ app, format, hop: name, error: String(e?.message || e).slice(0, 300) });
        }
      };
      // 1) IMKAN round-trip (export -> import)
      await hop('imkan-roundtrip', exported.buffer, `cert.${format}`);
      // 2) IMKAN file opened by LibreOffice and re-saved in same format -> IMKAN import
      const loSame = loConvert(file, format, path.join(outDir, 'lo-same'));
      await hop('libreoffice-resave-same-format', loSame ? fs.readFileSync(loSame) : null, `cert.${format}`);
      // 3) LibreOffice converts IMKAN file to the counterpart format -> IMKAN import
      const counterpart: CertFormat = format === 'docx' ? 'odt' : format === 'odt' ? 'docx' : format === 'xlsx' ? 'ods' : format === 'ods' ? 'xlsx' : format === 'pptx' ? 'odp' : 'pptx';
      const loCross = loConvert(file, counterpart, path.join(outDir, 'lo-cross'));
      if (loCross) fs.copyFileSync(loCross, path.join(outDir, `lo-${app.toLowerCase()}-from-${format}.${counterpart}`));
      await hop(`libreoffice-to-${counterpart}`, loCross ? fs.readFileSync(loCross) : null, `cert.${counterpart}`);
      // 4) LibreOffice renders IMKAN file to PDF (opens without repair?)
      const pdf = loConvert(file, 'pdf', path.join(outDir, 'lo-pdf'));
      results.hops.push({ app, format, hop: 'libreoffice-to-pdf', skipped: !pdf, bytes: pdf ? fs.statSync(pdf).size : 0 });
    }
  }
  fs.writeFileSync(path.join(outDir, 'results.json'), JSON.stringify(results, null, 2));
  for (const h of results.hops) {
    const probes = h.probes ? `${h.probes.filter((p: any) => p.pass).length}/${h.probes.length} pass` : h.skipped ? 'SKIPPED' : h.error ? `ERROR ${h.error}` : `${h.bytes}B`;
    const losses = h.probes ? h.probes.filter((p: any) => !p.pass).map((p: any) => p.feature).join('; ') : '';
    console.log(`${h.app} ${h.format} ${h.hop}: ${probes}${losses ? ` | LOSS: ${losses}` : ''}`);
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
