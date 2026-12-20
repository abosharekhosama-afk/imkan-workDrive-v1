import assert from 'node:assert/strict';
import test from 'node:test';
import { STARTER_TEMPLATES, TEMPLATE_CATEGORIES, filterTemplates, templatePreviewLines } from './starter-templates.ts';

test('catalog covers every category x app with ar/en content', () => {
  for (const category of TEMPLATE_CATEGORIES) {
    for (const app of ['WRITER', 'SHEET', 'SHOW'] as const) {
      const found = STARTER_TEMPLATES.filter((t) => t.category === category.id && t.app === app);
      assert.ok(found.length >= 1, `${category.id}/${app}`);
    }
  }
  assert.equal(new Set(STARTER_TEMPLATES.map((t) => t.id)).size, STARTER_TEMPLATES.length);
  for (const t of STARTER_TEMPLATES) {
    assert.ok(t.title.ar && t.title.en && t.description.ar && t.description.en, t.id);
    for (const locale of ['ar', 'en'] as const) {
      const doc = t.build(locale);
      assert.equal(doc.type, t.app, `${t.id}/${locale}`);
      assert.ok(doc.title, t.id);
      assert.ok(templatePreviewLines(t, locale).length >= 2, `${t.id}/${locale} preview`);
    }
  }
});

test('arabic builds are RTL, english LTR', () => {
  const writer = STARTER_TEMPLATES.find((t) => t.app === 'WRITER')!;
  assert.equal(writer.build('ar').blocks[0].direction, 'rtl');
  assert.equal(writer.build('en').blocks[0].direction, 'ltr');
  const sheet = STARTER_TEMPLATES.find((t) => t.app === 'SHEET')!;
  assert.equal(sheet.build('ar').sheets[0].rightToLeft, true);
  assert.equal(sheet.build('en').sheets[0].rightToLeft, false);
});

test('dynamic templates carry real form fields / data validation + formulas', () => {
  const forms = STARTER_TEMPLATES.filter((t) => t.dynamic === 'form');
  assert.ok(forms.length >= 2);
  for (const t of forms) {
    const fields = t.build('ar').blocks.filter((b: any) => b.type === 'form-field');
    assert.ok(fields.length >= 4, t.id);
    assert.ok(fields.every((b: any) => b.formField?.label && b.formField?.kind), t.id);
  }
  const data = STARTER_TEMPLATES.filter((t) => t.dynamic === 'data');
  assert.ok(data.length >= 3);
  for (const t of data) {
    const cells = Object.values(t.build('en').sheets[0].cells) as any[];
    assert.ok(cells.some((c) => c.formula?.startsWith('=')), `${t.id} formula`);
    assert.ok(cells.some((c) => c.validation?.type === 'list') || (t.build('en').sheets[0].conditionalFormats?.length ?? 0) > 0 || t.id === 'fin-invoice', `${t.id} validation/CF`);
  }
});

test('filter by app/category/query', () => {
  assert.ok(filterTemplates(STARTER_TEMPLATES, { app: 'SHEET', locale: 'en' }).every((t) => t.app === 'SHEET'));
  assert.ok(filterTemplates(STARTER_TEMPLATES, { category: 'legal', locale: 'ar' }).every((t) => t.category === 'legal'));
  assert.ok(filterTemplates(STARTER_TEMPLATES, { query: 'invoice', locale: 'en' }).some((t) => t.id === 'fin-invoice'));
  assert.ok(filterTemplates(STARTER_TEMPLATES, { query: 'فاتورة', locale: 'ar' }).some((t) => t.id === 'fin-invoice'));
  assert.equal(filterTemplates(STARTER_TEMPLATES, { query: 'zzzz-no-match', locale: 'en' }).length, 0);
});
