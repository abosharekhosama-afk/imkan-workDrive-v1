import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { printSetupCss, validatePrintArea } from './print-setup-logic.ts';

describe('print setup', () => {
  it('emits @page size, orientation, margins and header/footer', () => {
    const css = printSetupCss({ orientation: 'landscape', paperSize: 'Letter', marginMm: 10, header: 'Report', footer: 'Page' });
    assert.match(css, /@page \{ size: Letter landscape; margin: 10mm;/);
    assert.match(css, /@top-center \{ content: "Report";/);
    assert.match(css, /@bottom-center \{ content: "Page";/);
  });
  it('clips cells outside the print area and can drop gridlines', () => {
    const css = printSetupCss({ printArea: 'B2:C3', printGridlines: false });
    assert.match(css, /\[data-row="0"\]/);
    assert.match(css, /\[data-col="0"\]/);
    assert.doesNotMatch(css, /\[data-row="1"\]/);
    assert.match(css, /border-color: transparent/);
  });
  it('validates print areas', () => {
    assert.equal(validatePrintArea(''), null);
    assert.equal(validatePrintArea('A1:F20'), null);
    assert.ok(validatePrintArea('nope'));
  });
});
