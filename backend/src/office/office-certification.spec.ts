jest.mock('@prisma/client', () => new Proxy({}, {
  get: (_target, prop) => {
    if (prop === 'PrismaClient') return class { $extends() { return this; } };
    if (prop === 'Prisma') return {};
    return new Proxy({}, { get: (_t, key) => String(key) });
  },
}));
import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { OfficeConversionService } from './office-conversion.service';
import { CERT_DOCS, CERT_FORMATS, probeContent, type CertApp } from './certification-corpus';

/**
 * Real-file certification (2026-12-20): rich corpus per app (Arabic RTL,
 * complex tables, charts, shapes, styles, numbering, headers/footers,
 * formulas, conditional formatting, transitions) exported through IMKAN,
 * re-imported, and probed. LibreOffice hops run only when soffice exists
 * (skipped gracefully in CI without it). Full matrix:
 * ~/workspace/your_files/IMKAN-Office-certification-matrix-ar.md
 * Runner: backend/scripts/office-certification.ts
 */
describe('IMKAN Office real-file certification corpus', () => {
  const conversion = new OfficeConversionService();
  // Known, documented losses in the IMKAN round-trip itself.
  const knownLosses: Record<string, string[]> = {
    'SHEET:ods': ['Chart'], // ODS chart is an embedded object; not yet written
  };

  for (const app of Object.keys(CERT_FORMATS) as CertApp[]) {
    for (const format of CERT_FORMATS[app]) {
      it(`${app} ${format} IMKAN round-trip preserves certified features`, async () => {
        const exported = await conversion.export(app, CERT_DOCS[app](), format);
        expect(exported.buffer.length).toBeGreaterThan(1000);
        const imported = await conversion.import(exported.buffer, `cert.${format}`);
        const losses = probeContent(app, imported.content).filter((p) => !p.pass).map((p) => p.feature);
        expect(losses).toEqual(knownLosses[`${app}:${format}`] || []);
      });
    }
  }

  const soffice = ['/usr/bin/soffice', 'soffice'].find((p) => {
    try { execFileSync(p, ['--version'], { stdio: 'pipe' }); return true; } catch { return false; }
  });
  const loIt = soffice ? it : it.skip;

  loIt('LibreOffice opens IMKAN files and converts both directions', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'imkan-cert-'));
    const hops: Array<[CertApp, string, string, number]> = [
      // app, IMKAN format, LO target, minimum probes preserved after re-import
      ['WRITER', 'docx', 'odt', 10],
      ['WRITER', 'odt', 'docx', 11],
      ['SHEET', 'xlsx', 'xlsx', 12],
      ['SHEET', 'ods', 'ods', 10],
      // Show: 12 probes. Cross-format LO hops lose only the theme accent
      // (LibreOffice substitutes its own theme); ODP resave loses nothing.
      ['SHOW', 'pptx', 'odp', 11],
      ['SHOW', 'odp', 'odp', 12],
      ['SHOW', 'pptx', 'pptx', 12],
      ['SHOW', 'odp', 'pptx', 11],
    ];
    for (const [app, format, target, minPass] of hops) {
      const exported = await conversion.export(app, CERT_DOCS[app](), format);
      const file = path.join(dir, `${app.toLowerCase()}.${format}`);
      fs.writeFileSync(file, exported.buffer);
      const outDir = path.join(dir, `${app}-${format}-${target}`);
      fs.mkdirSync(outDir);
      execFileSync(soffice!, ['--headless', '--norestore', '--convert-to', target, '--outdir', outDir, file], {
        stdio: 'pipe', timeout: 120_000, env: { ...process.env, HOME: dir },
      });
      const produced = fs.readdirSync(outDir).find((f) => f.endsWith(`.${target}`));
      expect(produced).toBeTruthy();
      const imported = await conversion.import(fs.readFileSync(path.join(outDir, produced!)), `cert.${target}`);
      const pass = probeContent(app, imported.content).filter((p) => p.pass).length;
      expect(pass).toBeGreaterThanOrEqual(minPass);
      // LibreOffice must also render every IMKAN file to PDF without repair.
      const pdfDir = path.join(dir, `${app}-${format}-${target}-pdf`);
      fs.mkdirSync(pdfDir, { recursive: true });
      execFileSync(soffice!, ['--headless', '--norestore', '--convert-to', 'pdf', '--outdir', pdfDir, file], {
        stdio: 'pipe', timeout: 120_000, env: { ...process.env, HOME: dir },
      });
      const pdf = fs.readdirSync(pdfDir).find((f) => f.endsWith('.pdf'));
      expect(pdf && fs.statSync(path.join(pdfDir, pdf)).size).toBeGreaterThan(5000);
    }
  }, 300_000);
});
