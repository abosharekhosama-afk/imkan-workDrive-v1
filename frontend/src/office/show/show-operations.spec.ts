import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultShow, SHOW_ANIMATION_EFFECTS, SHOW_LAYOUTS, SHOW_SHAPES, SHOW_TRANSITION_TYPES } from './model.ts';
import {
  addChart, addDiagram, addElement, addMaster, addMasterElement, addSection, addShape, addSlide,
  addComment, addElementAnimation, alignObjects, assignMaster, assignSlideSection, bindChartToSheet,
  bringToFront, clearMasterElements, deleteSlide, distributeObjects, duplicateMaster, duplicateSlide,
  flipElements, groupElements, matchObjectSize, moveSlide, removeElementAnimation, renameMaster,
  rotateElements, sendToBack, setAspectRatio, setChartData, setElementAnimation, setLayout,
  setMasterBackground, setSlideBackground, setSlideFooter, setSlideHidden, setSlideNotes,
  setSlideNumberVisible, setSlideTransition, setThemePreset, updateChart,
} from './commands.ts';
import { isShowShape, shapeClipPath, shapePolygonPoints } from './shapes.ts';
import { chartBars, chartLinePoints, chartPieSlices, sanitizeChart } from './chart-logic.ts';
import { firstVisibleIndex, formatPresenterTime, nextVisibleIndex, presenterNext, transitionAnimationName } from './presenter.ts';
import { normalizeShowDocument } from './normalize.ts';
import { buildPrintHtml, buildSlideSvg, escapeXml } from './show-export.ts';

test('shapes library: 12 shapes insert, render geometry, and survive normalize', () => {
  assert.equal(SHOW_SHAPES.length, 12);
  for (const shape of SHOW_SHAPES) {
    const d = addShape(defaultShow(), shape);
    const el = d.slides[0].elements.at(-1)!;
    assert.equal(el.type, 'shape');
    assert.equal(el.shape, shape);
    assert.ok(isShowShape(shape));
  }
  assert.ok(shapeClipPath('star')?.startsWith('polygon('));
  assert.ok(shapePolygonPoints('hexagon')?.includes('100,50'));
  assert.equal(shapeClipPath('rect'), undefined);
  const round = normalizeShowDocument(addShape(defaultShow(), 'diamond'));
  assert.equal(round.slides[0].elements.at(-1)?.shape, 'diamond');
});

test('layouts: 7 layouts produce placeholders', () => {
  assert.equal(SHOW_LAYOUTS.length, 7);
  for (const layout of SHOW_LAYOUTS) {
    const d = setLayout(defaultShow(), layout);
    assert.equal(d.slides[0].layout, layout);
    if (layout !== 'blank') assert.ok(d.slides[0].elements.length >= 1, layout);
  }
  const section = setLayout(defaultShow(), 'section-header');
  assert.equal(section.slides[0].elements.length, 2);
  const added = addSlide(defaultShow(), 'quote');
  assert.equal(added.slides.at(-1)?.layout, 'quote');
  assert.equal(added.activeSlide, added.slides.at(-1)?.id);
});

test('masters: assign applies background, rename/background/elements flow to slides', () => {
  let d = addMaster(defaultShow(), 'Brand');
  const masterId = d.masters.at(-1)!.id;
  d = setMasterBackground(d, masterId, '#0f172a');
  d = assignMaster(d, masterId);
  assert.equal(d.slides[0].master, masterId);
  assert.equal(d.slides[0].background, '#0f172a');
  d = renameMaster(d, masterId, 'Brand dark');
  assert.equal(d.masters.find((m) => m.id === masterId)?.name, 'Brand dark');
  d = addMasterElement(d, masterId, 'text');
  d = addMasterElement(d, masterId, 'shape');
  assert.equal(d.masters.find((m) => m.id === masterId)?.elements.length, 2);
  d = setMasterBackground(d, masterId, '#111827');
  assert.equal(d.slides[0].background, '#111827');
  d = duplicateMaster(d, masterId);
  assert.equal(d.masters.length, 3);
  d = clearMasterElements(d, masterId);
  assert.equal(d.masters.find((m) => m.id === masterId)?.elements.length, 0);
});

test('transitions: 7 types set, map to presenter animation, survive normalize', () => {
  assert.deepEqual([...SHOW_TRANSITION_TYPES], ['none', 'fade', 'slide', 'zoom', 'wipe', 'flip', 'morph']);
  for (const transition of SHOW_TRANSITION_TYPES) {
    const d = setSlideTransition(defaultShow(), transition, 450);
    assert.equal(d.slides[0].transition, transition);
    assert.equal(d.slides[0].transitionDuration, 450);
    assert.equal(normalizeShowDocument(d).slides[0].transition, transition);
  }
  assert.equal(transitionAnimationName('wipe'), 'imkanWipe');
  assert.equal(transitionAnimationName('flip'), 'imkanFlip');
  assert.equal(transitionAnimationName('none'), undefined);
});

test('animations: 8 effects on objects with timeline add/remove', () => {
  assert.equal(SHOW_ANIMATION_EFFECTS.length, 8);
  const base = addElement(defaultShow(), 'text');
  const id = base.slides[0].elements.at(-1)!.id;
  for (const type of SHOW_ANIMATION_EFFECTS) {
    const d = setElementAnimation(base, id, { type, duration: 500, delay: 0, phase: 'entrance', trigger: 'on-click' });
    assert.equal(d.slides[0].elements.at(-1)?.animation?.type, type);
  }
  let d = addElementAnimation(base, id, { type: 'bounce', duration: 600, delay: 0, phase: 'entrance', trigger: 'on-click' });
  d = addElementAnimation(d, id, { type: 'swivel', duration: 600, delay: 0, phase: 'emphasis', trigger: 'after-previous' });
  assert.equal(d.slides[0].elements.at(-1)?.animations?.length, 2);
  d = removeElementAnimation(d, id, 0);
  assert.equal(d.slides[0].elements.at(-1)?.animations?.[0].type, 'swivel');
});

test('slides: duplicate, reorder, hide, footer, number, delete guard', () => {
  let d = addSlide(defaultShow());
  d = addSlide(d);
  assert.equal(d.slides.length, 3);
  const activeId = d.activeSlide;
  d = duplicateSlide(d);
  assert.equal(d.slides.length, 4);
  assert.notEqual(d.activeSlide, activeId);
  const firstId = d.slides[0].id;
  d = moveSlide(d, 0, 2);
  assert.equal(d.slides[2].id, firstId);
  d = setSlideHidden(d, true);
  d = setSlideFooter(d, 'Confidential');
  d = setSlideNumberVisible(d, true);
  const active = d.slides.find((s) => s.id === d.activeSlide)!;
  assert.equal(active.hidden, true);
  assert.equal(active.footer, 'Confidential');
  assert.equal(active.showSlideNumber, true);
  const normalized = normalizeShowDocument(d);
  assert.equal(normalized.slides.find((s) => s.id === d.activeSlide)?.footer, 'Confidential');
  let single = defaultShow();
  single = deleteSlide(single);
  assert.equal(single.slides.length, 1);
});

test('presenter: hidden slides are skipped, timer formats', () => {
  let d = addSlide(addSlide(defaultShow()));
  d.slides[1].hidden = true;
  assert.equal(nextVisibleIndex(d, 0, 1), 2);
  assert.equal(nextVisibleIndex(d, 2, -1), 0);
  assert.equal(firstVisibleIndex(d, 1), 2);
  assert.equal(presenterNext(d, 0)?.id, d.slides[2].id);
  assert.equal(presenterNext(d, 2), undefined);
  assert.equal(formatPresenterTime(65), '01:05');
  assert.equal(formatPresenterTime(3661), '01:01:01');
});

test('chart: insert all types, edit data, bind sheet, geometry', () => {
  for (const type of ['column', 'bar', 'line', 'pie'] as const) {
    const d = addChart(defaultShow(), type);
    const el = d.slides[0].elements.at(-1)!;
    assert.equal(el.type, 'chart');
    assert.equal(el.chart?.type, type);
    assert.equal(el.chart?.categories.length, 4);
  }
  let d = addChart(defaultShow(), 'column');
  const id = d.slides[0].elements.at(-1)!.id;
  d = setChartData(d, id, ['Jan', 'Feb'], [{ name: 'Revenue', values: [10, 20] }]);
  d = updateChart(d, id, { title: 'Revenue Trend', dataLabels: true });
  d = bindChartToSheet(d, id, { fileId: 'sheet-1', sheet: 'Sales', range: 'A1:D5', firstRowHeaders: true });
  const chart = d.slides[0].elements.at(-1)!.chart!;
  assert.equal(chart.title, 'Revenue Trend');
  assert.deepEqual(chart.categories, ['Jan', 'Feb']);
  assert.equal(chart.source?.sheet, 'Sales');
  assert.equal(chartBars(chart).length, 2);
  assert.ok(chartLinePoints(chart).includes(','));
  assert.equal(chartPieSlices(chart).length, 2);
  assert.equal(sanitizeChart({ type: 'nope' }).type, 'column');
  assert.equal(normalizeShowDocument(d).slides[0].elements.at(-1)?.type, 'chart');
});

test('diagram: process/cycle/hierarchy/pyramid/relationship insert one auto-layout element', () => {
  for (const kind of ['process', 'cycle', 'hierarchy', 'pyramid', 'relationship'] as const) {
    const d = addDiagram(defaultShow(), kind);
    const el = d.slides[0].elements.at(-1)!;
    assert.equal(el.type, 'diagram', kind);
    assert.equal(el.diagram?.kind, kind);
    assert.ok((el.diagram?.nodes.length || 0) >= 3, kind);
    assert.equal(normalizeShowDocument(d).slides[0].elements.at(-1)?.diagram?.kind, kind);
  }
});

test('export: slide SVG and print HTML include shapes, chart, footer; hidden skipped in print', () => {
  let d = addShape(defaultShow(), 'star');
  d = addChart(d, 'column');
  d = setSlideFooter(d, 'Footer <b>');
  d = setSlideNumberVisible(d, true);
  const svg = buildSlideSvg(d, d.slides[0], 1);
  assert.ok(svg.startsWith('<svg'));
  assert.ok(svg.includes('<polygon'));
  assert.ok(svg.includes('Footer &lt;b&gt;'));
  assert.ok(svg.includes('Chart title'));
  assert.equal(escapeXml('<a>&"'), '&lt;a&gt;&amp;&quot;');
  let two = addSlide(d);
  two = setSlideHidden(two, true);
  const html = buildPrintHtml(two);
  assert.equal((html.match(/class="page"/g) || []).length, 1);
});

test('slide settings: background, aspect, theme, notes, section, comment', () => {
  let d = setSlideBackground(defaultShow(), '#fef9c3');
  assert.equal(d.slides[0].background, '#fef9c3');
  d = setAspectRatio(d, '4:3');
  assert.equal(d.aspectRatio, '4:3');
  d = setThemePreset(d, 'midnight');
  assert.equal(d.theme.background, '#0f172a');
  d = setSlideNotes(d, 'Speaker note');
  assert.equal(d.slides[0].notes, 'Speaker note');
  d = addSection(d, 'Intro');
  const sectionId = d.sections!.at(-1)!.id;
  d = assignSlideSection(d, d.slides[0].id, sectionId);
  assert.equal(d.slides[0].section, sectionId);
  d = addComment(d, 'Check this');
  assert.equal(d.comments?.length, 1);
  assert.equal(d.comments?.[0].slideId, d.slides[0].id);
});

test('object ops: align, distribute, group, flip, rotate, match size, z-order', () => {
  let d = defaultShow();
  d = addShape(d, 'rect');
  d = addShape(d, 'circle');
  d = addShape(d, 'triangle');
  const ids = d.slides[0].elements.slice(-3).map((e) => e.id);
  d = alignObjects(d, ids, 'left');
  const xs = d.slides[0].elements.filter((e) => ids.includes(e.id)).map((e) => e.x);
  assert.ok(xs.every((x) => x === xs[0]));
  d = distributeObjects(d, ids, 'vertical');
  d = groupElements(d, ids);
  assert.ok(d.slides[0].elements.filter((e) => ids.includes(e.id)).every((e) => e.groupId));
  d = flipElements(d, [ids[0]], 'horizontal');
  assert.equal(d.slides[0].elements.find((e) => e.id === ids[0])?.flipH, true);
  d = rotateElements(d, [ids[0]], 90);
  assert.equal(d.slides[0].elements.find((e) => e.id === ids[0])?.rotation, 90);
  d = matchObjectSize(d, ids, 'width');
  const widths = d.slides[0].elements.filter((e) => ids.includes(e.id)).map((e) => e.width);
  assert.ok(widths.every((w) => w === widths[0]));
  d = bringToFront(d, [ids[0]]);
  assert.equal(d.slides[0].elements.at(-1)?.id, ids[0]);
  d = sendToBack(d, [ids[0]]);
  assert.equal(d.slides[0].elements[0].id, ids[0]);
});
