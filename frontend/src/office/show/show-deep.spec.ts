import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultShow, type ShowSlide } from './model.ts';
import {
  addDiagram, addElement, addMaster, addSlide, applyMaster, assignMaster,
  reorderSlideAnimation, setDiagramKindCommand, addDiagramNodeCommand,
  removeDiagramNodeCommand, updateDiagramNodeCommand, setElementAnimation,
  setMasterFooter, setMasterPlaceholder, setMasterStyle, setSlideTransition,
  updateElement,
} from './commands.ts';
import { layoutDiagram, sanitizeDiagram, diagramPalette } from './diagram-logic.ts';
import { planMorph, morphFrame, morphElementAt } from './morph-logic.ts';
import { scheduleAnimations, elementVisibleAt } from './animation-logic.ts';
import { validateMediaUrl, validateMediaFile, validatePosterUrl, MEDIA_UPLOAD_MAX_BYTES } from './media-logic.ts';
import { normalizeShowDocument } from './normalize.ts';
import { buildPrintHtml, buildSlideSvg, createZip, crc32 } from './show-export.ts';

const theme = { accent: '#2563eb', secondary: '#64748b' };

test('diagram: all 5 kinds auto-layout inside bounds with links and theme colours', () => {
  for (const kind of ['process', 'cycle', 'hierarchy', 'pyramid', 'relationship'] as const) {
    const d = addDiagram(defaultShow(), kind);
    const el = d.slides[0].elements.at(-1)!;
    const { boxes, links } = layoutDiagram(el.diagram!, theme);
    assert.equal(boxes.length, el.diagram!.nodes.length, kind);
    for (const b of boxes) {
      assert.ok(b.x >= -1 && b.y >= -1 && b.x + b.width <= 101 && b.y + b.height <= 101, `${kind} ${b.text}`);
      assert.match(b.fill, /^#[0-9a-f]{6}$/i);
    }
    if (kind !== 'pyramid') assert.ok(links.length >= 1, kind);
    // re-layout after adding nodes stays in bounds
    const bigger = layoutDiagram({ kind, nodes: Array.from({ length: 8 }, (_, i) => ({ id: `n${i}`, text: `N${i}` })) }, theme);
    assert.equal(bigger.boxes.length, 8);
    for (const b of bigger.boxes) assert.ok(b.x + b.width <= 101 && b.y + b.height <= 101, `${kind} big`);
  }
  assert.equal(diagramPalette(theme, 3)[0], '#2563eb');
  assert.equal(diagramPalette(theme, 3)[2], '#64748b');
});

test('diagram: edit node text, add/remove node, switch kind, persist via normalize', () => {
  let d = addDiagram(defaultShow(), 'process');
  const id = d.slides[0].elements.at(-1)!.id;
  const nodeId = d.slides[0].elements.at(-1)!.diagram!.nodes[0].id;
  d = updateDiagramNodeCommand(d, id, nodeId, 'اكتشاف');
  assert.equal(d.slides[0].elements.at(-1)!.diagram!.nodes[0].text, 'اكتشاف');
  d = addDiagramNodeCommand(d, id);
  assert.equal(d.slides[0].elements.at(-1)!.diagram!.nodes.length, 4);
  const addedId = d.slides[0].elements.at(-1)!.diagram!.nodes.at(-1)!.id;
  d = removeDiagramNodeCommand(d, id, addedId);
  assert.equal(d.slides[0].elements.at(-1)!.diagram!.nodes.length, 3);
  d = setDiagramKindCommand(d, id, 'pyramid');
  assert.equal(d.slides[0].elements.at(-1)!.diagram!.kind, 'pyramid');
  const round = normalizeShowDocument(JSON.parse(JSON.stringify(d)));
  assert.equal(round.slides[0].elements.at(-1)!.diagram!.nodes[0].text, 'اكتشاف');
  assert.equal(sanitizeDiagram({ kind: 'nope', nodes: [] }).kind, 'process');
  // SVG export renders diagram shapes + node text
  const svg = buildSlideSvg(d, d.slides[0], 1);
  assert.ok(svg.includes('اكتشاف'));
  assert.ok(svg.includes('<polygon') || svg.includes('<rect'));
});

test('morph: matches by name and id, interpolates geometry/opacity, fades unmatched', () => {
  const slide = (elements: any[]): ShowSlide => ({ id: 's', layout: 'blank', background: '#fff', elements });
  const from = slide([
    { id: 'a1', name: 'Hero', type: 'shape', x: 10, y: 10, width: 20, height: 20, opacity: 1 },
    { id: 'gone', name: 'Old', type: 'text', x: 0, y: 80, width: 30, height: 10, text: 'old' },
  ]);
  const to = slide([
    { id: 'b9', name: 'hero', type: 'shape', x: 50, y: 40, width: 40, height: 30, opacity: 0.5 },
    { id: 'new', name: 'Fresh', type: 'text', x: 10, y: 80, width: 30, height: 10, text: 'new' },
  ]);
  const plan = planMorph(from, to);
  assert.equal(plan.pairs.length, 1);
  assert.equal(plan.leaving.length, 1);
  assert.equal(plan.entering.length, 1);
  const mid = morphElementAt(plan.pairs[0], 0.5);
  assert.equal(mid.x, 30);
  assert.equal(mid.width, 30);
  assert.equal(mid.opacity, 0.75);
  const frame0 = morphFrame(plan, 0);
  assert.equal(frame0.find((f) => f.element.id === 'new')!.opacity, 0);
  const frame1 = morphFrame(plan, 1);
  assert.equal(frame1.find((f) => f.element.id === 'gone')!.opacity, 0);
  // !!name forces match; duplicate names do not match; no matches -> fallback flag
  const dup = planMorph(slide([{ id: '1', name: 'X', type: 'text', x: 0, y: 0, width: 1, height: 1 }, { id: '2', name: 'X', type: 'text', x: 0, y: 0, width: 1, height: 1 }]),
    slide([{ id: '3', name: 'X', type: 'text', x: 0, y: 0, width: 1, height: 1 }]));
  assert.equal(dup.hasMatches, false);
  let d = setSlideTransition(defaultShow(), 'morph', 900);
  assert.equal(normalizeShowDocument(d).slides[0].transition, 'morph');
});

test('animation schedule: click/with/after grouping, visibility, cross-object reorder', () => {
  let d = defaultShow();
  d = addElement(d, 'text');
  const a = d.slides[0].elements[0].id;
  const b = d.slides[0].elements.at(-1)!.id;
  d = updateElement(d, a, { animations: [{ type: 'fade', duration: 500, delay: 0, phase: 'entrance', order: 1, trigger: 'on-click' }] });
  d = updateElement(d, b, {
    animations: [
      { type: 'zoom', duration: 400, delay: 100, phase: 'entrance', order: 2, trigger: 'with-previous' },
      { type: 'pulse', duration: 300, delay: 0, phase: 'emphasis', order: 3, trigger: 'after-previous' },
      { type: 'fade', duration: 200, delay: 0, phase: 'exit', order: 4, trigger: 'on-click' },
    ],
  });
  const schedule = scheduleAnimations(d.slides[0]);
  assert.equal(schedule.totalSteps, 2);
  assert.equal(schedule.clickSteps, 2);
  assert.equal(schedule.autoStart, false);
  assert.equal(schedule.items[1].step, 0); // with-previous shares step 0
  assert.equal(schedule.items[1].startOffset, 100);
  assert.equal(schedule.items[2].step, 0); // after-previous still step 0
  assert.ok(schedule.items[2].startOffset >= 500);
  assert.equal(schedule.items[3].step, 1);
  assert.equal(elementVisibleAt(schedule, a, 0), false); // entrance not played
  assert.equal(elementVisibleAt(schedule, a, 1), true);
  assert.equal(elementVisibleAt(schedule, b, 2), false); // exit played
  // auto-start when first trigger is with/after previous
  const auto = scheduleAnimations({ ...d.slides[0], elements: d.slides[0].elements.map((e) => e.id === a ? { ...e, animations: [{ type: 'fade', duration: 100, delay: 0, phase: 'entrance', order: 1, trigger: 'with-previous' as const }] } : e) });
  assert.equal(auto.autoStart, true);
  // cross-object reorder swaps global order
  const moved = reorderSlideAnimation(d, b, 0, -1);
  const movedSchedule = scheduleAnimations(moved.slides[0]);
  assert.equal(movedSchedule.items[0].elementId, b);
  assert.deepEqual(movedSchedule.items.map((i) => i.animation.order), [1, 2, 3, 4]);
});

test('media: https-only URLs, upload caps, poster validation, persistence fields', () => {
  assert.equal(validateMediaUrl('https://cdn.example.com/v.mp4', 'video').ok, true);
  assert.equal(validateMediaUrl('http://cdn.example.com/v.mp4', 'video').ok, false);
  assert.equal(validateMediaUrl('javascript:alert(1)', 'video').ok, false);
  assert.equal(validateMediaUrl('data:audio/mp3;base64,AAAA', 'video').ok, false);
  assert.equal(validateMediaFile({ size: MEDIA_UPLOAD_MAX_BYTES + 1, type: 'video/mp4' }, 'video').ok, false);
  assert.equal(validateMediaFile({ size: 1000, type: 'video/mp4' }, 'video').ok, true);
  assert.equal(validateMediaFile({ size: 1000, type: 'image/png' }, 'video').ok, false);
  assert.equal(validatePosterUrl('https://example.com/p.jpg'), true);
  assert.equal(validatePosterUrl('http://example.com/p.jpg'), false);
  let d = addElement(defaultShow(), 'video');
  const id = d.slides[0].elements.at(-1)!.id;
  d = updateElement(d, id, { src: 'https://cdn.example.com/v.mp4', poster: 'https://example.com/p.jpg', mediaName: 'v.mp4', name: 'Clip', opacity: 0.9 });
  const round = normalizeShowDocument(JSON.parse(JSON.stringify(d)));
  const el = round.slides[0].elements.at(-1)!;
  assert.equal(el.src, 'https://cdn.example.com/v.mp4');
  assert.equal(el.poster, 'https://example.com/p.jpg');
  assert.equal(el.name, 'Clip');
  assert.equal(el.opacity, 0.9);
});

test('master deep: styles/placeholders/footer/logo apply to using and all slides', () => {
  let d = addSlide(defaultShow());
  d = addMaster(d, 'Brand');
  const masterId = d.masters.at(-1)!.id;
  d = setMasterStyle(d, masterId, 'title', { fontSize: 40, color: '#7c3aed', bold: true });
  d = setMasterPlaceholder(d, masterId, 'title', { x: 5, y: 4, width: 90, height: 14 });
  d = setMasterFooter(d, masterId, { footerText: 'IMKAN ©', showFooter: true, showSlideNumber: true, logoSrc: 'https://example.com/logo.png' });
  d = assignMaster(d, masterId); // active slide = second
  d = applyMaster(d, masterId, 'using');
  const applied = d.slides[1];
  const title = applied.elements.find((e) => e.placeholderRole === 'title')!;
  assert.equal(title.fontSize, 40);
  assert.equal(title.color, '#7c3aed');
  assert.equal(title.x, 5);
  assert.equal(applied.footer, 'IMKAN ©');
  assert.equal(applied.showSlideNumber, true);
  // first slide untouched until apply-all
  assert.notEqual(d.slides[0].master, masterId);
  d = applyMaster(d, masterId, 'all');
  assert.equal(d.slides[0].master, masterId);
  assert.equal(d.slides[0].footer, 'IMKAN ©');
  const round = normalizeShowDocument(JSON.parse(JSON.stringify(d)));
  const master = round.masters.find((m) => m.id === masterId)!;
  assert.equal(master.titleStyle?.fontSize, 40);
  assert.equal(master.footerText, 'IMKAN ©');
  assert.equal(master.logoSrc, 'https://example.com/logo.png');
  const svg = buildSlideSvg(round, round.slides[0], 1);
  assert.ok(svg.includes('logo.png'));
});

test('export: print PDF one page/slide + notes pages; ZIP structure valid', () => {
  let d = addSlide(defaultShow());
  d.slides[0].notes = 'ملاحظة أولى';
  d.slides[1].notes = 'Second note';
  const plain = buildPrintHtml(d);
  assert.equal((plain.match(/class="page"/g) || []).length, 2);
  assert.ok(plain.includes('@page{size:landscape'));
  const withNotes = buildPrintHtml(d, { notes: true });
  assert.equal((withNotes.match(/class="page/g) || []).length, 4);
  assert.ok(withNotes.includes('ملاحظة أولى'));
  assert.ok(withNotes.includes('Second note'));
  const zip = createZip([
    { name: 'slide-01.png', data: new Uint8Array([137, 80, 78, 71]) },
    { name: 'slide-02.png', data: new TextEncoder().encode('hello') },
  ]);
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  assert.equal(view.getUint32(0, true), 0x04034b50);
  // end-of-central-directory is the last 22 bytes
  assert.equal(view.getUint32(zip.length - 22, true), 0x06054b50);
  assert.equal(view.getUint16(zip.length - 22 + 10, true), 2);
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
});
