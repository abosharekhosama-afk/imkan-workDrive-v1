jest.mock('@prisma/client', () => new Proxy({}, {
  get: (_target, prop) => {
    if (prop === 'PrismaClient') return class { $extends() { return this; } };
    if (prop === 'Prisma') return {};
    return new Proxy({}, { get: (_t, key) => String(key) });
  },
}));
import { OfficeConversionService } from './office-conversion.service';
import { OfficeService } from './office.service';

/**
 * Show deepening (2026-12-20): diagrams, Morph, animation triggers, media,
 * master styles/placeholders/footer/logo and object name/opacity must
 * survive the save allowlist; PPTX export writes diagram shapes + Morph
 * transition, and diagnose() reports media/animation loss explicitly.
 */
describe('Show deepening persistence + conversion', () => {
  const conversion = new OfficeConversionService();
  const content = {
    schema: 6, type: 'SHOW', title: 'Deck', aspectRatio: '16:9', activeSlide: 's1',
    theme: { fontFamily: 'Arial', headingFont: 'Arial', accent: '#2563eb', secondary: '#64748b', background: '#ffffff' },
    masters: [{
      id: 'm1', name: 'Brand', background: '#ffffff', elements: [],
      titleStyle: { fontSize: 40, color: '#7c3aed', fontFamily: 'Georgia', bold: true },
      bodyStyle: { fontSize: 18, color: '#334155', fontFamily: 'Arial', bold: false },
      titlePlaceholder: { x: 5, y: 4, width: 90, height: 14 },
      bodyPlaceholder: { x: 10, y: 30, width: 80, height: 50 },
      footerText: 'IMKAN ©', logoSrc: 'https://example.com/logo.png', showFooter: true, showSlideNumber: true,
    }],
    slides: [
      {
        id: 's1', layout: 'title-content', background: '#ffffff', master: 'm1', transition: 'fade', transitionDuration: 300, notes: 'n1',
        elements: [
          { id: 't1', name: 'Hero', placeholderRole: 'title', type: 'text', x: 10, y: 10, width: 60, height: 15, text: 'Hello', opacity: 0.9,
            animations: [{ type: 'fade', duration: 500, delay: 0, phase: 'entrance', order: 1, trigger: 'on-click' }] },
          { id: 'd1', name: 'Diagram', type: 'diagram', x: 10, y: 30, width: 80, height: 50,
            diagram: { kind: 'pyramid', nodes: [{ id: 'n1', text: 'Vision', level: 0 }, { id: 'n2', text: 'Actions', level: 1 }] } },
        ],
      },
      {
        id: 's2', layout: 'blank', background: '#ffffff', master: 'm1', transition: 'morph', transitionDuration: 900,
        elements: [
          { id: 't2', name: 'Hero', type: 'text', x: 40, y: 40, width: 40, height: 15, text: 'Hello', opacity: 0.5 },
          { id: 'v1', name: 'Clip', type: 'video', x: 10, y: 60, width: 50, height: 30, src: 'https://cdn.example.com/v.mp4', mediaName: 'v.mp4', mediaAutoplay: true },
          { id: 'a1', type: 'audio', x: 10, y: 92, width: 50, height: 6, src: 'data:audio/mpeg;base64,AAAA' },
        ],
      },
    ],
  };

  it('keeps diagram/morph/media/master-deep/name/opacity on save', () => {
    const service = new OfficeService({} as any, {} as any, {} as any, {} as any, {} as any, {} as any);
    const saved = (service as any).normalizeOfficeContent(JSON.parse(JSON.stringify(content)));
    expect(saved.slides[1].transition).toBe('morph');
    expect(saved.slides[0].elements[1].type).toBe('diagram');
    expect(saved.slides[0].elements[1].diagram.kind).toBe('pyramid');
    expect(saved.slides[0].elements[1].diagram.nodes[0].text).toBe('Vision');
    expect(saved.slides[0].elements[0].name).toBe('Hero');
    expect(saved.slides[0].elements[0].opacity).toBe(0.9);
    expect(saved.slides[0].elements[0].placeholderRole).toBe('title');
    expect(saved.slides[0].elements[0].animations[0].trigger).toBe('on-click');
    expect(saved.slides[1].elements[1].src).toBe('https://cdn.example.com/v.mp4');
    expect(saved.slides[1].elements[1].mediaName).toBe('v.mp4');
    expect(saved.masters[0].titleStyle.fontSize).toBe(40);
    expect(saved.masters[0].titlePlaceholder.x).toBe(5);
    expect(saved.masters[0].footerText).toBe('IMKAN ©');
    expect(saved.masters[0].logoSrc).toBe('https://example.com/logo.png');
    expect(saved.masters[0].showFooter).toBe(true);
  });

  it('diagnoses diagram/morph/media/animation/master-deep explicitly', async () => {
    const report: any = await conversion.diagnose('SHOW', content, 'pptx');
    const codes = report.diagnostics.map((d: any) => d.code);
    expect(codes).toContain('SHOW_DIAGRAMS');
    expect(codes).toContain('SHOW_TRANSITION_MORPH');
    expect(codes).toContain('SHOW_MEDIA');
    expect(codes).toContain('SHOW_ANIMATIONS');
    expect(codes).toContain('SHOW_MASTER_DEEP');
    expect(report.diagnostics.find((d: any) => d.code === 'SHOW_MEDIA').severity).toBe('loss');
    const pdf: any = await conversion.diagnose('SHOW', content, 'pdf');
    expect(pdf.diagnostics.some((d: any) => d.code === 'SHOW_TRANSITION_MORPH' && d.severity === 'warning')).toBe(true);
  });

  it('exports PPTX with diagram shapes, Morph transition and media placeholder', async () => {
    const exported = await conversion.export('SHOW', content, 'pptx');
    const JSZip = require('jszip');
    const zip = await JSZip.loadAsync(exported.buffer);
    const slide1 = await zip.file('ppt/slides/slide1.xml').async('string');
    const slide2 = await zip.file('ppt/slides/slide2.xml').async('string');
    expect(slide1).toContain('Vision');
    expect(slide1).toContain('Diagram node');
    expect(slide1).toContain('trapezoid');
    expect(slide2).toContain('p159:morph');
    expect(slide2).toContain('byObject');
    expect(slide2).toContain('Video');
    expect(slide2).toContain('name="Hero"');
    // Morph survives re-import detection
    const back: any = await conversion.import(exported.buffer, 'deck.pptx');
    expect(back.content.slides[1].transition).toBe('morph');
  });
});
