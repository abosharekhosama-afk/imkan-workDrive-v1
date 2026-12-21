import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  forwardRef,
  NotFoundException,
} from '@nestjs/common';
import { OfficeDocumentType, OfficeSessionStatus, FileStatus, Prisma, OrgRole } from '@prisma/client';
import type { AccessTokenPayload } from '../auth/jwt.types';
import { PrismaService } from '../prisma/prisma.service';
import { PermissionService } from '../permissions/permission.service';
import { FilesService } from '../files/files.service';
import type { OfficeDocumentState, OfficeEngine, OfficeType } from './core/office-engine.interface';
import { OfficeConversionService, type OfficeImportResult } from './office-conversion.service';
import { repairShowFromPreservation } from './ooxml-package-logic';
import { publishOfficeRealtimeEvent } from './office-realtime';
import { PRESENCE_STALE_MS, findConcurrentOverlap, findDuplicateOperation, isOutOfOrderSequence, officePatchPathsOverlap } from './office-ot-logic';
import { NotificationsService } from '../notifications/notifications.service';
import { WorkflowEngineService } from '../workflows/workflow-engine.service';
import { WorkflowsService } from '../workflows/workflows.service';
import { allSigned, currentSigner, nextWaitingSigner, signatureAuditMetadata, upsertShowSignatureElements, upsertWriterSignatureBlock, validateSignPayload, validateSignerIds, type SignatureBlockData } from './office-signature-logic';
import { Inject } from '@nestjs/common';
import { createHash, randomUUID } from 'crypto';
import { computeOfficeContentHash } from './office-versioning';
import { STORAGE_SERVICE, type StorageService } from '../storage/storage.types';
import { DlpService } from '../dlp/dlp.service';


function visibleMarkupText(value: string): string {
  if (!value.includes('<') || !/<(?:w:|a:|p:)/.test(value)) return value;
  const decode = (text: string) => text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&apos;/g, "'");
  const parts = [...value.matchAll(/<(?:w:t|a:t|w:delText)(?:\s[^>]*)?>([\s\S]*?)<\/(?:w:t|a:t|w:delText)>/g)].map((match) => decode(match[1]));
  return decode(parts.length ? parts.join('') : value.replace(/<[^>]+>/g, ''));
}

function cleanWriterRuns(runs: unknown) {
  return Array.isArray(runs) ? runs.map((run) => run && typeof run === 'object' && typeof (run as { text?: unknown }).text === 'string' ? { ...run, text: visibleMarkupText((run as { text: string }).text) } : run) : runs;
}

function cleanStoredOfficeText(content: unknown): unknown {
  if (!content || typeof content !== 'object') return content;
  const value = content as Record<string, any>;
  if (value.type === 'WRITER' && Array.isArray(value.blocks)) {
    return {
      ...value,
      blocks: value.blocks.map((block) => {
        if (!block || typeof block !== 'object') return block;
        const table = block.table && Array.isArray(block.table.rows) ? { ...block.table, rows: block.table.rows.map((row: any) => Array.isArray(row) ? row.map((cell: any) => cell && typeof cell === 'object' ? { ...cell, runs: cleanWriterRuns(cell.runs) } : cell) : row) } : block.table;
        return { ...block, runs: cleanWriterRuns(block.runs), ...(table ? { table } : {}) };
      }),
    };
  }
  if (value.type === 'SHOW' && Array.isArray(value.slides)) {
    return {
      ...value,
      slides: value.slides.map((slide) => ({
        ...slide,
        notes: typeof slide?.notes === 'string' ? visibleMarkupText(slide.notes) : slide?.notes,
        elements: Array.isArray(slide?.elements) ? slide.elements.map((element: any) => ({
          ...element,
          text: typeof element?.text === 'string' ? visibleMarkupText(element.text) : element?.text,
          rows: Array.isArray(element?.rows) ? element.rows.map((row: any) => Array.isArray(row) ? row.map((cell: any) => typeof cell === 'string' ? visibleMarkupText(cell) : cell) : row) : element?.rows,
        })) : slide?.elements,
      })),
    };
  }
  return content;
}

function clampNumber(value: unknown, min: number, max: number, fallback: number) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}


function normalizeOoxmlPreservation(value: unknown) {
  const v = value && typeof value === 'object' ? value as Record<string, any> : null;
  if (!v || !v.parts || typeof v.parts !== 'object') return undefined;
  const parts: Record<string,string> = {};
  let bytes = 0;
  for (const [path, encoded] of Object.entries(v.parts).slice(0, 120)) {
    if (!/^(?:word|xl|ppt)\/[^\0]+$|^\[Content_Types\]\.xml$|^_rels\/\.rels$/i.test(path) || typeof encoded !== 'string' || !/^[A-Za-z0-9+/=]+$/.test(encoded)) continue;
    const size = Math.floor(encoded.length * 0.75);
    if (bytes + size > 4 * 1024 * 1024) break;
    parts[path] = encoded; bytes += size;
  }
  const relationships: Record<string, any[]> = {};
  if (v.relationships && typeof v.relationships === 'object') for (const [source, edges] of Object.entries(v.relationships).slice(0, 120)) {
    if (!Array.isArray(edges)) continue;
    relationships[source] = edges.slice(0, 200).map((e:any) => ({
      id: typeof e?.id === 'string' ? e.id.slice(0,200) : undefined,
      type: typeof e?.type === 'string' ? e.type.slice(0,500) : undefined,
      target: typeof e?.target === 'string' ? e.target.slice(0,1000) : undefined,
      targetMode: typeof e?.targetMode === 'string' ? e.targetMode.slice(0,50) : undefined,
      external: Boolean(e?.external),
      resolvedTarget: typeof e?.resolvedTarget === 'string' ? e.resolvedTarget.slice(0,1000) : undefined,
    }));
  }
  const partKinds = v.partKinds && typeof v.partKinds === 'object' ? Object.fromEntries(Object.entries(v.partKinds).slice(0,120).filter(([k,x]) => parts[k] && typeof x === 'string').map(([k,x]) => [k,String(x).slice(0,50)])) : {};
  return { version: 4, sourceFormat: ['docx','xlsx','pptx'].includes(String(v.sourceFormat)) ? String(v.sourceFormat) : 'docx', capturedAt: typeof v.capturedAt === 'string' ? v.capturedAt : new Date().toISOString(), parts, relationships, partKinds, generatedParts: Array.isArray(v.generatedParts) ? v.generatedParts.slice(0,50).map((x:any)=>String(x).slice(0,200)) : [], truncated: Boolean(v.truncated) || Object.keys(parts).length >= 120, totalBytes: bytes };
}

function normalizeOoxmlBridge(value: unknown) {
  const v = value && typeof value === 'object' ? value as Record<string, any> : null;
  if (!v) return undefined;
  const out:any = {};
  if (v.hyperlinks && typeof v.hyperlinks === 'object') out.hyperlinks = Object.fromEntries(Object.entries(v.hyperlinks).slice(0,200).filter(([k,x]) => typeof k === 'string' && typeof x === 'string').map(([k,x]) => [k.slice(0,200), String(x).slice(0,2000)]));
  if (Array.isArray(v.bookmarks)) out.bookmarks = v.bookmarks.slice(0,500).map((b:any)=>({id:String(b?.id||'').slice(0,50),name:String(b?.name||'').slice(0,200)})).filter((b:any)=>b.name);
  if (Array.isArray(v.definedNames)) out.definedNames = v.definedNames.slice(0,500).map((n:any)=>({name:String(n?.name||'').slice(0,255),localSheetId:Number.isFinite(Number(n?.localSheetId))?Number(n.localSheetId):undefined,formula:String(n?.formula||'').slice(0,2000)})).filter((n:any)=>n.name&&n.formula);
  if (v.theme && typeof v.theme === 'object') out.theme = {accent: typeof v.theme.accent === 'string' && /^#[0-9a-f]{6}$/i.test(v.theme.accent) ? v.theme.accent : undefined, fontFamily: typeof v.theme.fontFamily === 'string' ? v.theme.fontFamily.slice(0,100) : undefined};
  return Object.keys(out).length ? out : undefined;
}

function normalizeSheetCell(value: unknown) {
  const c = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const raw = c.value;
  const normalizedValue = typeof raw === 'number' || typeof raw === 'boolean' ? raw : (typeof raw === 'string' ? raw.slice(0, 20000) : null);
  const f = c.format && typeof c.format === 'object' ? c.format as Record<string, unknown> : {};
  const hex = (x: unknown) => typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x) ? x : undefined;
  return {
    value: normalizedValue,
    // Formula text: allow array constants {}, spill refs #, % ^ & | ; [] etc.
    // Reject control characters / backticks only.
    formula: typeof c.formula === 'string' && c.formula.startsWith('=') && c.formula.length <= 4000 && !/[\u0000-\u001f\u007f`]/.test(c.formula) ? c.formula : undefined,
    note: typeof c.note === 'string' ? c.note.slice(0, 4000) : undefined,
    locked: typeof c.locked === 'boolean' ? c.locked : undefined,
    arrayFormula: c.arrayFormula === true ? true : undefined,
    arrayRange: typeof c.arrayRange === 'string' && /^[A-Z]{1,4}\d{1,7}:[A-Z]{1,4}\d{1,7}$/i.test(c.arrayRange) ? c.arrayRange.toUpperCase() : undefined,
    format: {
      fontFamily: typeof f.fontFamily === 'string' ? f.fontFamily.slice(0, 80) : undefined,
      fontSize: Number.isFinite(Number(f.fontSize)) ? Math.max(6, Math.min(72, Number(f.fontSize))) : undefined,
      bold: Boolean(f.bold), italic: Boolean(f.italic),
      underline: Boolean(f.underline), strike: Boolean(f.strike),
      color: hex(f.color),
      background: hex(f.background),
      align: ['start','center','end'].includes(String(f.align)) ? String(f.align) : 'start',
      verticalAlign: ['top','middle','bottom'].includes(String(f.verticalAlign)) ? String(f.verticalAlign) : undefined,
      wrap: Boolean(f.wrap),
      numberFormat: ['general','number','currency','accounting','percent','date','time','datetime','scientific'].includes(String(f.numberFormat)) ? String(f.numberFormat) : 'general',
      decimals: Number.isFinite(Number(f.decimals)) ? Math.max(0, Math.min(10, Number(f.decimals))) : undefined,
      border: Boolean(f.border),
      borderColor: hex(f.borderColor),
    },
    validation: (()=>{ const v=(c.validation&&typeof c.validation==='object'?c.validation:f.validation) as any; return v&&typeof v==='object' ? {
      type: ['list','number','text','date','whole'].includes(String(v.type)) ? String(v.type) : 'text',
      values: Array.isArray(v.values) ? v.values.slice(0,200).map((x:any)=>String(x).slice(0,200)) : undefined,
      min: v.min!==undefined&&Number.isFinite(Number(v.min)) ? Number(v.min) : undefined,
      max: v.max!==undefined&&Number.isFinite(Number(v.max)) ? Number(v.max) : undefined,
      minDate: typeof v.minDate === 'string' ? v.minDate.slice(0,30) : undefined,
      maxDate: typeof v.maxDate === 'string' ? v.maxDate.slice(0,30) : undefined,
      allowBlank: Boolean(v.allowBlank),
      errorMessage: typeof v.errorMessage === 'string' ? v.errorMessage.slice(0,500) : undefined,
    } : undefined; })(),
  };
}
function normalizeSheetProtection(value: unknown) {
  const p = value && typeof value === 'object' ? value as Record<string, any> : null;
  if (!p) return undefined;
  const hash = (x: unknown) => typeof x === 'string' && /^[0-9a-f]{64}$/i.test(x) ? x.toLowerCase() : undefined;
  const salt = (x: unknown) => typeof x === 'string' && /^[0-9a-f]{8,64}$/i.test(x) ? x.toLowerCase() : undefined;
  const ranges = Array.isArray(p.ranges) ? p.ranges.slice(0,100)
    .filter((r:any)=>typeof r?.range==='string' && /^[A-Z]{1,4}\d{1,7}(:[A-Z]{1,4}\d{1,7})?$/i.test(r.range))
    .map((r:any)=>({ id: typeof r.id==='string'?r.id.slice(0,100):crypto.randomUUID(), range: String(r.range).toUpperCase(), passwordHash: hash(r.passwordHash), salt: salt(r.salt) })) : [];
  // Only salted hashes are ever stored; a plain `password` field is dropped.
  return { enabled: Boolean(p.enabled), passwordHash: hash(p.passwordHash), salt: salt(p.salt), ranges };
}
function normalizeSheetImages(value: unknown) {
  if (!Array.isArray(value)) return undefined;
  const images = value.slice(0,50).filter((im:any)=>{
    if (!im || typeof im.src !== 'string') return false;
    if (im.src.startsWith('data:image/')) return im.src.length <= 1900000 && /^data:image\/(png|jpeg|gif|webp|svg\+xml);/.test(im.src);
    return /^https:\/\//i.test(im.src) && im.src.length <= 2000;
  }).map((im:any)=>({
    id: typeof im.id==='string'?im.id.slice(0,100):crypto.randomUUID(),
    src: im.src,
    alt: typeof im.alt==='string'?im.alt.slice(0,255):undefined,
    anchor: { row: Math.max(0,Math.min(9999,Math.floor(Number(im.anchor?.row)||0))), col: Math.max(0,Math.min(51,Math.floor(Number(im.anchor?.col)||0))) },
    x: Number.isFinite(Number(im.x))?Math.max(-2000,Math.min(4000,Number(im.x))):undefined,
    y: Number.isFinite(Number(im.y))?Math.max(-2000,Math.min(4000,Number(im.y))):undefined,
    width: clampNumber(im.width,24,1600,320),
    height: clampNumber(im.height,24,1600,200),
  }));
  return images.length ? images : undefined;
}
function normalizeSheetSparklines(value: unknown) {
  if (!Array.isArray(value)) return undefined;
  const list = value.slice(0,500)
    .filter((sp:any)=>/^[A-Z]{1,4}\d{1,7}$/i.test(String(sp?.cell)) && typeof sp?.range==='string')
    .map((sp:any)=>({
      id: typeof sp.id==='string'?sp.id.slice(0,100):crypto.randomUUID(),
      cell: String(sp.cell).toUpperCase(),
      range: String(sp.range).toUpperCase().slice(0,100),
      type: ['line','column','winLoss'].includes(String(sp.type))?String(sp.type):'line',
      color: typeof sp.color==='string'&&/^#[0-9a-f]{6}$/i.test(sp.color)?sp.color:undefined,
      markers: Boolean(sp.markers),
    }));
  return list.length ? list : undefined;
}
function normalizeSheetExternalData(value: unknown) {
  if (!Array.isArray(value)) return undefined;
  const list = value.slice(0,50)
    .filter((src:any)=>src && (src.kind==='url'||src.kind==='file') && /^[A-Z]{1,4}\d{1,7}$/i.test(String(src.anchor)))
    .map((src:any)=>({
      id: typeof src.id==='string'?src.id.slice(0,100):crypto.randomUUID(),
      name: typeof src.name==='string'?src.name.slice(0,255):'CSV',
      kind: src.kind,
      url: src.kind==='url' && typeof src.url==='string' && /^https?:\/\//i.test(src.url) ? src.url.slice(0,2000) : undefined,
      fileName: typeof src.fileName==='string'?src.fileName.slice(0,255):undefined,
      anchor: String(src.anchor).toUpperCase(),
      delimiter: typeof src.delimiter==='string'?src.delimiter.slice(0,4):',',
      hasHeader: Boolean(src.hasHeader),
      mapping: Array.isArray(src.mapping)?src.mapping.slice(0,100).map((m:any)=>m===null?null:Math.max(0,Math.min(999,Math.floor(Number(m)||0)))):undefined,
      rowCount: Number.isFinite(Number(src.rowCount))?Math.max(0,Math.min(100000,Math.floor(Number(src.rowCount)))):undefined,
      colCount: Number.isFinite(Number(src.colCount))?Math.max(0,Math.min(200,Math.floor(Number(src.colCount)))):undefined,
      lastRefreshed: typeof src.lastRefreshed==='string'?src.lastRefreshed.slice(0,40):undefined,
    }));
  return list.length ? list : undefined;
}
function normalizeSheetPrintSettings(value: unknown) {
  const p = value && typeof value === 'object' ? value as Record<string, any> : null;
  if (!p) return undefined;
  return {
    orientation: p.orientation==='landscape'?'landscape':'portrait',
    paperSize: ['A4','A3','Letter','Legal'].includes(String(p.paperSize))?String(p.paperSize):'A4',
    marginMm: clampNumber(p.marginMm,0,50,12),
    scalePercent: clampNumber(p.scalePercent,25,200,100),
    fitToPage: Boolean(p.fitToPage),
    printArea: typeof p.printArea==='string'?p.printArea.toUpperCase().slice(0,60):undefined,
    repeatRows: Number.isFinite(Number(p.repeatRows))?Math.max(0,Math.min(20,Math.floor(Number(p.repeatRows)))):undefined,
    printGridlines: p.printGridlines!==false,
    header: typeof p.header==='string'?p.header.slice(0,500):undefined,
    footer: typeof p.footer==='string'?p.footer.slice(0,500):undefined,
  };
}
function normalizeSheetChart(value: unknown) {
  const c = value && typeof value === 'object' ? value as Record<string, any> : {};
  const axis = (raw: any) => raw && typeof raw === 'object' ? {
    min: Number.isFinite(Number(raw.min)) ? Number(raw.min) : undefined,
    max: Number.isFinite(Number(raw.max)) ? Number(raw.max) : undefined,
    tick: Number.isFinite(Number(raw.tick)) ? Number(raw.tick) : undefined,
    title: typeof raw.title === 'string' ? raw.title.slice(0,100) : '',
    labels: raw.labels !== false,
    grid: raw.grid !== false,
  } : undefined;
  return {
    id: typeof c.id === 'string' ? c.id.slice(0,100) : crypto.randomUUID(),
    type: ['column','bar','line','area','pie','doughnut','scatter','combo'].includes(String(c.type)) ? String(c.type) : 'column',
    title: typeof c.title === 'string' ? c.title.slice(0,255) : 'Chart',
    rangeStart: typeof c.rangeStart === 'string' ? c.rangeStart.toUpperCase().slice(0,20) : 'A1',
    rangeEnd: typeof c.rangeEnd === 'string' ? c.rangeEnd.toUpperCase().slice(0,20) : 'B5',
    position: { row: Math.max(0,Math.min(1000,Number(c.position?.row)||1)), col: Math.max(0,Math.min(1000,Number(c.position?.col)||7)) },
    width: clampNumber(c.width,360,900,560), height: clampNumber(c.height,220,600,330),
    legend: c.legend !== false, showLabels: Boolean(c.showLabels), showMarkers: c.showMarkers !== false, showValues: Boolean(c.showValues),
    series: Array.isArray(c.series) ? c.series.slice(0,20).map((x:any)=>String(x).slice(0,100)) : undefined,
    seriesTypes: Array.isArray(c.seriesTypes) ? c.seriesTypes.slice(0,20).filter((x:any)=>['column','line','bar'].includes(String(x))).map((x:any)=>String(x)) : undefined,
    stackMode: ['none','stacked','percent'].includes(String(c.stackMode)) ? String(c.stackMode) : 'none',
    theme: ['office','mono','ocean','nature','sunset'].includes(String(c.theme)) ? String(c.theme) : 'office',
    colors: Array.isArray(c.colors) ? c.colors.slice(0,12).filter((x:any)=>typeof x==='string' && /^#[0-9a-f]{6}$/i.test(x)) : undefined,
    xAxis: axis(c.xAxis), yAxis: axis(c.yAxis),
    trendline: c.trendline && typeof c.trendline === 'object' ? { enabled:Boolean(c.trendline.enabled), type:'linear', seriesIndex:Math.max(0,Math.min(19,Number(c.trendline.seriesIndex)||0)) } : { enabled:false, type:'linear', seriesIndex:0 },
  };
}

const AUTOMATION_TRIGGERS = ['on-save', 'on-comment', 'on-approval', 'scheduled'];
const AUTOMATION_ACTIONS = ['approval', 'webhook', 'file-comment'];
/** Automation rules persisted inside the native document (all three apps). */
function normalizeAutomation(value: unknown) {
  const v = value && typeof value === 'object' ? value as Record<string, unknown> : null;
  if (!v || !Array.isArray(v.rules)) return undefined;
  const rules = v.rules.slice(0, 50).filter((r: any) => r && typeof r === 'object').map((r: any) => ({
    id: typeof r.id === 'string' && r.id ? r.id.slice(0, 100) : crypto.randomUUID(),
    name: typeof r.name === 'string' && r.name ? r.name.slice(0, 120) : 'Rule',
    trigger: AUTOMATION_TRIGGERS.includes(String(r.trigger)) ? String(r.trigger) : 'on-save',
    action: AUTOMATION_ACTIONS.includes(String(r.action)) ? String(r.action) : 'file-comment',
    workflowId: typeof r.workflowId === 'string' ? r.workflowId.slice(0, 100) : undefined,
    workflowName: typeof r.workflowName === 'string' ? r.workflowName.slice(0, 160) : undefined,
    url: typeof r.url === 'string' && /^https:\/\//i.test(r.url) ? r.url.slice(0, 2000) : undefined,
    message: typeof r.message === 'string' ? r.message.slice(0, 1000) : undefined,
    enabled: r.enabled !== false,
    intervalMinutes: Number.isFinite(Number(r.intervalMinutes)) && Number(r.intervalMinutes) > 0 ? Math.max(15, Math.min(10080, Math.floor(Number(r.intervalMinutes)))) : undefined,
    createdAt: typeof r.createdAt === 'string' ? r.createdAt.slice(0, 40) : new Date().toISOString(),
    lastRunAt: typeof r.lastRunAt === 'string' ? r.lastRunAt.slice(0, 40) : undefined,
    runCount: Number.isFinite(Number(r.runCount)) ? Math.max(0, Math.min(100000, Math.floor(Number(r.runCount)))) : 0,
  }));
  const log = Array.isArray(v.log) ? v.log.slice(-100).filter((e: any) => e && typeof e === 'object').map((e: any) => ({
    id: typeof e.id === 'string' && e.id ? e.id.slice(0, 100) : crypto.randomUUID(),
    ruleId: typeof e.ruleId === 'string' ? e.ruleId.slice(0, 100) : '',
    ruleName: typeof e.ruleName === 'string' ? e.ruleName.slice(0, 120) : '',
    trigger: AUTOMATION_TRIGGERS.includes(String(e.trigger)) ? String(e.trigger) : 'on-save',
    action: AUTOMATION_ACTIONS.includes(String(e.action)) ? String(e.action) : 'file-comment',
    status: e.status === 'error' ? 'error' : 'ok',
    detail: typeof e.detail === 'string' ? e.detail.slice(0, 500) : '',
    at: typeof e.at === 'string' ? e.at.slice(0, 40) : new Date().toISOString(),
  })) : [];
  return { rules, log, lastApprovalTaskId: typeof v.lastApprovalTaskId === 'string' ? v.lastApprovalTaskId.slice(0, 100) : undefined };
}

function normalizeSheetCustomFunctions(value: unknown) {
  if (!Array.isArray(value)) return undefined;
  const seen = new Set<string>();
  const out: any[] = [];
  for (const raw of value.slice(0, 100)) {
    const f = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
    const name = typeof f.name === 'string' ? f.name.trim().toUpperCase() : '';
    if (!/^[A-Z_][A-Z0-9_.]{0,63}$/.test(name) || seen.has(name)) continue;
    const params = Array.isArray(f.params) ? [...new Set(f.params.filter((x:any)=>typeof x==='string'&&/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(x)).map((x:string)=>x))].slice(0,16) : [];
    const body = typeof f.body === 'string' ? f.body.replace(/[\u0000-\u001f\u007f`]/g,'').slice(0,2000) : '';
    if (!body) continue;
    seen.add(name);
    out.push({ id: typeof f.id==='string'?f.id.slice(0,100):crypto.randomUUID(), name, params, body,
      description: typeof f.description==='string'?f.description.slice(0,500):undefined,
      createdAt: typeof f.createdAt==='string'?f.createdAt.slice(0,40):undefined,
      updatedAt: typeof f.updatedAt==='string'?f.updatedAt.slice(0,40):undefined });
  }
  return out.length ? out : undefined;
}
const MACRO_STEP_TYPES = ['setValue','setFormula','format','sort','filter','insertRows','deleteRows','clearRange'];
function normalizeSheetMacros(value: unknown) {
  if (!Array.isArray(value)) return undefined;
  const cellRef = (x:unknown)=>typeof x==='string'&&/^\$?[A-Z]{1,4}\$?\d{1,7}$/i.test(x)?x.replace(/\$/g,'').toUpperCase():undefined;
  const rangeRef = (x:unknown)=>typeof x==='string'&&/^\$?[A-Z]{1,4}\$?\d{1,7}(:\$?[A-Z]{1,4}\$?\d{1,7})?$/i.test(x)?x.replace(/\$/g,'').toUpperCase():undefined;
  const out: any[] = [];
  for (const raw of value.slice(0, 100)) {
    const m = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
    const name = typeof m.name === 'string' ? m.name.trim().slice(0,120) : '';
    if (!name || !Array.isArray(m.steps)) continue;
    const steps: any[] = [];
    for (const rawStep of m.steps.slice(0, 500)) {
      const st = rawStep && typeof rawStep === 'object' ? rawStep as Record<string, unknown> : {};
      if (!MACRO_STEP_TYPES.includes(String(st.type))) continue;
      const step: any = { type: String(st.type) };
      if (cellRef(st.cell)) step.cell = cellRef(st.cell);
      if (rangeRef(st.range)) step.range = rangeRef(st.range);
      if (typeof st.sheetName === 'string') step.sheetName = st.sheetName.slice(0,80);
      if (typeof st.value === 'number' || typeof st.value === 'boolean' || st.value === null) step.value = st.value;
      else if (typeof st.value === 'string') step.value = st.value.slice(0,2000);
      if (typeof st.formula === 'string' && st.formula.startsWith('=')) step.formula = st.formula.replace(/[\u0000-\u001f\u007f`]/g,'').slice(0,2000);
      if (typeof st.column === 'string' && /^[A-Z]{1,4}$/i.test(st.column)) step.column = st.column.toUpperCase();
      if (st.direction === 'asc' || st.direction === 'desc') step.direction = st.direction;
      if (Number.isFinite(Number(st.atRow))) step.atRow = Math.max(0, Math.min(99999, Math.floor(Number(st.atRow))));
      if (Number.isFinite(Number(st.count))) step.count = Math.max(1, Math.min(1000, Math.floor(Number(st.count))));
      if (st.format && typeof st.format === 'object') {
        const f = st.format as Record<string, unknown>; const hex=(x:unknown)=>typeof x==='string'&&/^#[0-9a-f]{6}$/i.test(x)?x:undefined;
        step.format = { bold: typeof f.bold==='boolean'?f.bold:undefined, italic: typeof f.italic==='boolean'?f.italic:undefined,
          underline: typeof f.underline==='boolean'?f.underline:undefined, strike: typeof f.strike==='boolean'?f.strike:undefined,
          color: hex(f.color), background: hex(f.background),
          fontFamily: typeof f.fontFamily==='string'?f.fontFamily.slice(0,80):undefined,
          fontSize: Number.isFinite(Number(f.fontSize))?Math.max(6,Math.min(72,Number(f.fontSize))):undefined,
          align: ['start','center','end'].includes(String(f.align))?String(f.align):undefined,
          wrap: typeof f.wrap==='boolean'?f.wrap:undefined, border: typeof f.border==='boolean'?f.border:undefined,
          numberFormat: typeof f.numberFormat==='string'?f.numberFormat.slice(0,30):undefined,
          decimals: Number.isFinite(Number(f.decimals))?Math.max(0,Math.min(10,Math.floor(Number(f.decimals)))):undefined };
      }
      steps.push(step);
    }
    const parameters = Array.isArray(m.parameters) ? m.parameters.slice(0,20).filter((x:any)=>x&&typeof x==='object'&&typeof x.name==='string'&&/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(x.name)).map((x:any)=>({name:x.name,label:typeof x.label==='string'?x.label.slice(0,120):x.name,defaultValue:typeof x.defaultValue==='string'?x.defaultValue.slice(0,500):undefined})) : undefined;
    out.push({ id: typeof m.id==='string'?m.id.slice(0,100):crypto.randomUUID(), name,
      description: typeof m.description==='string'?m.description.slice(0,500):undefined,
      steps, parameters,
      createdAt: typeof m.createdAt==='string'?m.createdAt.slice(0,40):undefined,
      updatedAt: typeof m.updatedAt==='string'?m.updatedAt.slice(0,40):undefined });
  }
  return out.length ? out : undefined;
}

function normalizeSheet(value: unknown) {
  const v = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const sheets = Array.isArray(v.sheets) ? v.sheets.slice(0,100).map((x:any,i:number) => {
    const cells: Record<string, unknown> = {};
    if (x?.cells && typeof x.cells === 'object') for (const [key,cell] of Object.entries(x.cells as Record<string,unknown>).slice(0,100000)) if (/^[A-Z]{1,4}\d{1,7}$/i.test(key)) cells[key.toUpperCase()] = normalizeSheetCell(cell);
    return {
      id: typeof x?.id === 'string' ? x.id.slice(0,100) : crypto.randomUUID(),
      name: typeof x?.name === 'string' ? x.name.slice(0,80) : `Sheet${i+1}`,
      cells,
      tables: Array.isArray(x?.tables) ? x.tables.slice(0,100).filter((t:any)=>/^[A-Z]{1,4}\d{1,7}$/.test(String(t?.start))&&/^[A-Z]{1,4}\d{1,7}$/.test(String(t?.end))).map((t:any)=>({id:typeof t?.id==='string'?t.id.slice(0,100):crypto.randomUUID(),name:typeof t?.name==='string'?t.name.slice(0,80):'Table',start:String(t.start).toUpperCase(),end:String(t.end).toUpperCase(),hasHeader:t?.hasHeader!==false,style:['plain','minimal'].includes(String(t?.style))?String(t.style):'banded',totalRow:Boolean(t?.totalRow),filter:t?.filter&&typeof t.filter==='object'?Object.fromEntries(Object.entries(t.filter as Record<string,unknown>).slice(0,50).filter(([k,val])=>/^[A-Z]{1,4}$/.test(k)&&typeof val==='string').map(([k,val])=>[k,String(val).slice(0,1000)])):undefined})) : [],
      pivotTables: Array.isArray(x?.pivotTables) ? x.pivotTables.slice(0,50).map((t:any)=>({id:typeof t?.id==='string'?t.id.slice(0,100):crypto.randomUUID(),name:typeof t?.name==='string'?t.name.slice(0,80):'Pivot',sourceRange:typeof t?.sourceRange==='string'?t.sourceRange.slice(0,200):'A1:B10',rowField:typeof t?.rowField==='string'?t.rowField.slice(0,80):undefined,columnField:typeof t?.columnField==='string'?t.columnField.slice(0,80):undefined,valueField:typeof t?.valueField==='string'?t.valueField.slice(0,80):undefined,aggregation:['sum','count','average','min','max'].includes(String(t?.aggregation))?String(t.aggregation):'sum',destinationRange:typeof t?.destinationRange==='string'?t.destinationRange.slice(0,60):undefined,filterField:typeof t?.filterField==='string'?t.filterField.slice(0,80):undefined,filterValue:typeof t?.filterValue==='string'?t.filterValue.slice(0,200):undefined})) : [],
      frozenRows: Number.isFinite(Number(x?.frozenRows)) ? Math.max(0,Math.min(20,Number(x.frozenRows))) : 0,
      frozenColumns: Number.isFinite(Number(x?.frozenColumns)) ? Math.max(0,Math.min(10,Number(x.frozenColumns))) : 0,
      columnWidths: x?.columnWidths&&typeof x.columnWidths==='object' ? Object.fromEntries(Object.entries(x.columnWidths as Record<string,unknown>).slice(0,200).filter(([k,val])=>/^[A-Z]{1,4}$/.test(k)&&Number.isFinite(Number(val))).map(([k,val])=>[k,Math.max(60,Math.min(420,Number(val)))])) : {},
      rowHeights: x?.rowHeights&&typeof x.rowHeights==='object' ? Object.fromEntries(Object.entries(x.rowHeights as Record<string,unknown>).slice(0,10000).filter(([k,val])=>/^\d+$/.test(k)&&Number.isFinite(Number(val))).map(([k,val])=>[k,Math.max(22,Math.min(100,Number(val)))])) : {},
      rightToLeft: Boolean(x?.rightToLeft),
      validations: Array.isArray(x?.validations) ? x.validations.slice(0,200).filter((v:any)=>typeof v?.range==='string').map((v:any)=>({type:typeof v.type==='string'?v.type.slice(0,30):'list',operator:typeof v.operator==='string'?v.operator.slice(0,30):undefined,allowBlank:Boolean(v.allowBlank),formula1:typeof v.formula1==='string'?v.formula1.slice(0,1000):'',formula2:typeof v.formula2==='string'?v.formula2.slice(0,1000):'',range:String(v.range).slice(0,200)})) : [],
      conditionalFormatting: (()=>{ const raw=Array.isArray(x?.conditionalFormatting)?x.conditionalFormatting:Array.isArray(x?.conditionalFormats)?x.conditionalFormats.map((c:any)=>({range:c.range,type:c.type==='containsText'?'containsText':'cellIs',operator:c.operator,formula:c.value!==undefined?[String(c.value)]:[]})):[]; return raw.slice(0,200).filter((c:any)=>typeof c?.range==='string').map((c:any)=>({range:String(c.range).slice(0,200),type:typeof c.type==='string'?c.type.slice(0,40):'expression',operator:typeof c.operator==='string'?c.operator.slice(0,40):undefined,formula:Array.isArray(c.formula)?c.formula.slice(0,10).map((f:any)=>String(f).slice(0,500)):[]})); })(),
      conditionalFormats: (()=>{ const raw=Array.isArray(x?.conditionalFormats)?x.conditionalFormats:Array.isArray(x?.conditionalFormatting)?x.conditionalFormatting.map((c:any,i:number)=>({id:`cf-import-${i+1}`,range:c.range,type:c.type==='containsText'?'containsText':'cellIs',operator:['>','>=','<','<=','=','!=','contains'].includes(String(c.operator))?String(c.operator):'>',value:Array.isArray(c.formula)?String(c.formula[0]??''):'' ,format:{background:'#fef3c7'}})):[]; return raw.slice(0,200).filter((c:any)=>typeof c?.range==='string').map((c:any,i:number)=>({id:typeof c.id==='string'?c.id.slice(0,100):`cf-${i+1}`,range:String(c.range).slice(0,200),type:c.type==='containsText'?'containsText':'cellIs',operator:['>','>=','<','<=','=','!=','contains'].includes(String(c.operator))?String(c.operator):'>',value:typeof c.value==='string'?c.value.slice(0,500):'',value2:typeof c.value2==='string'?c.value2.slice(0,500):undefined,format:c.format&&typeof c.format==='object'?{background:typeof c.format.background==='string'&&/^#[0-9a-f]{6}$/i.test(c.format.background)?c.format.background:undefined,color:typeof c.format.color==='string'&&/^#[0-9a-f]{6}$/i.test(c.format.color)?c.format.color:undefined,bold:Boolean(c.format.bold)}:{}})); })(),
      filters: x?.filters&&typeof x.filters==='object' ? Object.fromEntries(Object.entries(x.filters as Record<string,unknown>).slice(0,100).filter(([k,val])=>(/^[A-Z]{1,4}$/.test(k)||k==='_range')&&typeof val==='string').map(([k,val])=>[k,String(val).slice(0,200)])) : null,
      sort: x?.sort&&typeof x.sort==='object'&&/^[A-Z]{1,4}$/.test(String(x.sort.column)) ? {column:String(x.sort.column),direction:x.sort.direction==='desc'?'desc':'asc'} : null,
      merges: Array.isArray(x?.merges) ? x.merges.slice(0,200).filter((m:any)=>/^[A-Z]{1,4}\d{1,7}$/.test(String(m?.start))&&/^[A-Z]{1,4}\d{1,7}$/.test(String(m?.end))).map((m:any)=>({start:String(m.start).toUpperCase(),end:String(m.end).toUpperCase()})) : [],
      charts: Array.isArray(x?.charts) ? x.charts.slice(0,50).map(normalizeSheetChart) : [],
      hiddenRows: Array.isArray(x?.hiddenRows) ? x.hiddenRows.slice(0,10000).filter((r:any)=>Number.isFinite(Number(r))).map((r:any)=>Math.max(0,Math.min(9999,Math.floor(Number(r))))) : undefined,
      hiddenColumns: Array.isArray(x?.hiddenColumns) ? x.hiddenColumns.slice(0,100).filter((c:any)=>/^[A-Z]{1,4}$/.test(String(c))).map((c:any)=>String(c)) : undefined,
      filterHiddenRows: Array.isArray(x?.filterHiddenRows) ? x.filterHiddenRows.slice(0,10000).filter((r:any)=>Number.isFinite(Number(r))).map((r:any)=>Math.max(0,Math.min(9999,Math.floor(Number(r))))) : undefined,
      printSettings: normalizeSheetPrintSettings(x?.printSettings),
      protection: normalizeSheetProtection(x?.protection),
      images: normalizeSheetImages(x?.images),
      sparklines: normalizeSheetSparklines(x?.sparklines),
      externalData: normalizeSheetExternalData(x?.externalData),
    };
  }) : [];
  const safeSheets = sheets.length ? sheets : [{id:'sheet-1',name:'Sheet1',cells:{}}];
  const active = typeof v.activeSheet === 'string' && safeSheets.some((x:any)=>x.id===v.activeSheet) ? v.activeSheet : safeSheets[0].id;
  return {schema:7,type:'SHEET',title:typeof v.title==='string'?v.title.slice(0,255):'Untitled spreadsheet',activeSheet:active,sheets:safeSheets,scenarios:Array.isArray((v as any).scenarios)?(v as any).scenarios.slice(0,100).map((sc:any)=>({id:typeof sc?.id==='string'?sc.id.slice(0,100):crypto.randomUUID(),name:typeof sc?.name==='string'?sc.name.slice(0,120):'Scenario',sheetId:typeof sc?.sheetId==='string'?sc.sheetId.slice(0,100):'',values:sc?.values&&typeof sc.values==='object'?Object.fromEntries(Object.entries(sc.values as Record<string,unknown>).slice(0,5000).filter(([k])=>/^[A-Z]{1,4}\d{1,7}$/i.test(k)).map(([k,val])=>[k.toUpperCase(),typeof val==='number'||typeof val==='boolean'?val:typeof val==='string'?val.slice(0,2000):null])):{},createdAt:typeof sc?.createdAt==='string'?sc.createdAt.slice(0,40):undefined})) : undefined,automation:normalizeAutomation((v as any).automation),customFunctions:normalizeSheetCustomFunctions((v as any).customFunctions),macros:normalizeSheetMacros((v as any).macros),namedRanges:Array.isArray(v.namedRanges)?v.namedRanges.slice(0,500).map((n:any)=>({name:typeof n?.name==='string'?n.name.slice(0,80):'Range',reference:typeof n?.reference==='string'?n.reference.slice(0,200):'A1',scopeSheetId:typeof n?.scopeSheetId==='string'?n.scopeSheetId.slice(0,100):undefined})):[],_ooxmlPreservation:normalizeOoxmlPreservation(v._ooxmlPreservation),_ooxmlBridge:normalizeOoxmlBridge(v._ooxmlBridge)};
}

function normalizeWriterPage(value: unknown) {
  const p = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  return {
    size: ['A4','LETTER','LEGAL','CUSTOM'].includes(String(p.size)) ? String(p.size) : 'A4',
    widthMm: clampNumber(p.widthMm, 80, 500, 210), heightMm: clampNumber(p.heightMm, 80, 500, 297),
    marginTopMm: clampNumber(p.marginTopMm, 0, 80, 20), marginRightMm: clampNumber(p.marginRightMm, 0, 80, 20),
    marginBottomMm: clampNumber(p.marginBottomMm, 0, 80, 20), marginLeftMm: clampNumber(p.marginLeftMm, 0, 80, 20),
    orientation: p.orientation === 'landscape' ? 'landscape' : 'portrait',
    header: typeof p.header === 'string' ? visibleMarkupText(p.header).slice(0,500) : '', footer: typeof p.footer === 'string' ? visibleMarkupText(p.footer).slice(0,500) : '',
    firstHeader: typeof p.firstHeader === 'string' ? visibleMarkupText(p.firstHeader).slice(0,500) : undefined,
    firstFooter: typeof p.firstFooter === 'string' ? visibleMarkupText(p.firstFooter).slice(0,500) : undefined,
    oddHeader: typeof p.oddHeader === 'string' ? visibleMarkupText(p.oddHeader).slice(0,500) : undefined,
    oddFooter: typeof p.oddFooter === 'string' ? visibleMarkupText(p.oddFooter).slice(0,500) : undefined,
    evenHeader: typeof p.evenHeader === 'string' ? visibleMarkupText(p.evenHeader).slice(0,500) : undefined,
    evenFooter: typeof p.evenFooter === 'string' ? visibleMarkupText(p.evenFooter).slice(0,500) : undefined,
    differentFirstPage: Boolean(p.differentFirstPage), differentOddEven: Boolean(p.differentOddEven),
    pageNumberStart: clampNumber(p.pageNumberStart, 1, 99999, 1),
    pageNumberFormat: ['decimal','roman-lower','roman-upper','letter-upper','letter-lower'].includes(String(p.pageNumberFormat)) ? String(p.pageNumberFormat) : 'decimal',
    background: typeof p.background === 'string' && /^#[0-9a-f]{6}$/i.test(p.background) ? p.background : undefined,
    showPageNumbers: p.showPageNumbers !== false,
  };
}
function normalizeWriterRun(value: unknown) {
  const r = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  return { text: typeof r.text === 'string' ? visibleMarkupText(r.text).slice(0, 20000) : '', bold: Boolean(r.bold), italic: Boolean(r.italic), underline: Boolean(r.underline), strike: Boolean(r.strike), fontFamily: typeof r.fontFamily === 'string' ? r.fontFamily.slice(0,80) : undefined, fontSize: clampNumber(r.fontSize,8,96,16), color: typeof r.color === 'string' && /^#[0-9a-f]{6}$/i.test(r.color) ? r.color : undefined, href: typeof r.href === 'string' && /^https?:\/\//i.test(r.href) ? r.href.slice(0,2000) : undefined, highlight: typeof r.highlight === 'string' && /^#[0-9a-f]{6}$/i.test(r.highlight) ? r.highlight : undefined, verticalAlign: r.verticalAlign === 'superscript' || r.verticalAlign === 'subscript' ? r.verticalAlign : undefined };
}
function normalizeWriterReview(value: unknown, actorId?: string) {
  const r = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const comments = Array.isArray(r.comments) ? r.comments.slice(-500).map((c:any) => ({
    id: typeof c?.id === 'string' ? c.id.slice(0,100) : crypto.randomUUID(), blockId: typeof c?.blockId === 'string' ? c.blockId.slice(0,100) : '',
    text: typeof c?.text === 'string' ? c.text.slice(0,4000) : '', authorId: actorId ?? (typeof c?.authorId === 'string' ? c.authorId.slice(0,100) : undefined),
    authorName: typeof c?.authorName === 'string' ? c.authorName.slice(0,120) : undefined, createdAt: typeof c?.createdAt === 'string' ? c.createdAt : new Date().toISOString(),
    resolved: Boolean(c?.resolved), deleted: Boolean(c?.deleted), mentions: Array.isArray(c?.mentions) ? c.mentions.slice(0,50).map((x:any)=>String(x).slice(0,100)) : undefined, replies: Array.isArray(c?.replies) ? c.replies.slice(-50).map((x:any)=>({id:typeof x?.id==='string'?x.id.slice(0,100):crypto.randomUUID(),text:typeof x?.text==='string'?x.text.slice(0,2000):'',authorId:actorId ?? (typeof x?.authorId==='string'?x.authorId.slice(0,100):undefined),authorName:typeof x?.authorName==='string'?x.authorName.slice(0,120):undefined,createdAt:typeof x?.createdAt==='string'?x.createdAt:new Date().toISOString(),resolved:Boolean(x?.resolved)})) : []
  })) : [];
  const changes = Array.isArray(r.changes) ? r.changes.slice(-500).map((c:any) => ({
    id: typeof c?.id === 'string' ? c.id.slice(0,100) : crypto.randomUUID(), blockId: typeof c?.blockId === 'string' ? c.blockId.slice(0,100) : '',
    kind: c?.kind === 'delete' || c?.kind === 'format' ? c.kind : 'insert', before: Array.isArray(c?.before) ? c.before.slice(0,500).map(normalizeWriterRun) : [], after: Array.isArray(c?.after) ? c.after.slice(0,500).map(normalizeWriterRun) : [],
    authorId: actorId ?? (typeof c?.authorId === 'string' ? c.authorId.slice(0,100) : undefined), authorName: typeof c?.authorName === 'string' ? c.authorName.slice(0,120) : undefined,
    createdAt: typeof c?.createdAt === 'string' ? c.createdAt : new Date().toISOString(), status: c?.status === 'accepted' || c?.status === 'rejected' ? c.status : 'pending'
  })) : [];
  const snapshots = Array.isArray(r.snapshots) ? r.snapshots.slice(-20).map((x:any)=>({id:typeof x?.id==='string'?x.id.slice(0,100):crypto.randomUUID(),revision:Number.isFinite(Number(x?.revision))?Number(x.revision):0,title:typeof x?.title==='string'?x.title.slice(0,255):'Snapshot',createdAt:typeof x?.createdAt==='string'?x.createdAt:new Date().toISOString(),blocks:Array.isArray(x?.blocks)?x.blocks.slice(0,5000).map(normalizeWriterBlock):[]})) : [];
  return { trackChanges: Boolean(r.trackChanges), showFormattingChanges: r.showFormattingChanges !== false, displayMode: r.displayMode === 'simple' || r.displayMode === 'original' ? r.displayMode : 'all', markupColor: typeof r.markupColor === 'string' && /^#[0-9a-f]{6}$/i.test(r.markupColor) ? r.markupColor : undefined, comments, changes, snapshots };
}
function normalizeWriterTableBorder(value: unknown) {
  const b = value && typeof value === 'object' ? value as Record<string, unknown> : null;
  if (!b) return undefined;
  return { style: ['solid','dashed','dotted','double','none'].includes(String(b.style)) ? String(b.style) : undefined, width: Number.isFinite(Number(b.width)) ? Math.max(0, Math.min(12, Number(b.width))) : undefined, color: typeof b.color === 'string' && /^#[0-9a-f]{6}$/i.test(b.color) ? b.color : undefined };
}
function normalizeWriterTable(value: unknown, depth = 0): any {
  const t = value && typeof value === 'object' ? value as Record<string, any> : {};
  const borders = t.borders && typeof t.borders === 'object' ? { top: normalizeWriterTableBorder(t.borders.top), right: normalizeWriterTableBorder(t.borders.right), bottom: normalizeWriterTableBorder(t.borders.bottom), left: normalizeWriterTableBorder(t.borders.left), inside: normalizeWriterTableBorder(t.borders.inside) } : undefined;
  return { bordered: t.bordered !== false, headerRows: Math.round(clampNumber(t.headerRows,0,20,0)), repeatHeaderRow: Boolean(t.repeatHeaderRow), allowRowBreak: t.allowRowBreak !== false, borders, rows: Array.isArray(t.rows) ? t.rows.slice(0,50).map((row:any)=>Array.isArray(row)?row.slice(0,20).map((c:any)=>({id:typeof c?.id==='string'?c.id.slice(0,100):crypto.randomUUID(),runs:Array.isArray(c?.runs)?c.runs.slice(0,500).map(normalizeWriterRun):[{text:''}],align:['start','center','end'].includes(String(c?.align))?String(c.align):'start',verticalAlign:['top','middle','bottom'].includes(String(c?.verticalAlign))?String(c.verticalAlign):'top',colSpan:Math.round(clampNumber(c?.colSpan,1,20,1)),rowSpan:Math.round(clampNumber(c?.rowSpan,1,50,1)),hidden:Boolean(c?.hidden),nestedTable:depth<3&&c?.nestedTable?normalizeWriterTable(c.nestedTable,depth+1):undefined})):[]) : [] };
}
function normalizeWriterBlock(value: unknown) {
  const b = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const type = ['paragraph','title','subtitle','heading1','heading2','heading3','quote','code','list-item','table','image','page-break','equation','symbol','bibliography','index','toc','form-field','signature'].includes(String(b.type)) ? String(b.type) : 'paragraph';
  const runs = Array.isArray(b.runs) ? b.runs.slice(0,500).map(normalizeWriterRun) : [{text:''}];
  const base: any = { id: typeof b.id === 'string' ? b.id.slice(0,100) : crypto.randomUUID(), type, direction: ['auto','ltr','rtl'].includes(String(b.direction)) ? String(b.direction) : 'auto', align: ['start','center','end','justify'].includes(String(b.align)) ? String(b.align) : 'start', ordered: Boolean(b.ordered), listLevel: Math.round(clampNumber(b.listLevel,0,8,0)), listRestart: Boolean(b.listRestart), runs, lineSpacing: clampNumber(b.lineSpacing,1,3,1.5), spaceBefore: clampNumber(b.spaceBefore,0,100,0), spaceAfter: clampNumber(b.spaceAfter,0,100,8), pageBreakBefore: Boolean(b.pageBreakBefore), indentLeftMm: clampNumber(b.indentLeftMm,0,100,0), indentRightMm: clampNumber(b.indentRightMm,0,100,0), firstLineIndentMm: clampNumber(b.firstLineIndentMm,-30,50,0), keepWithNext: Boolean(b.keepWithNext), columnBreak: Boolean(b.columnBreak), sectionId: typeof b.sectionId === 'string' ? b.sectionId.slice(0,100) : undefined };
  if (type === 'form-field' && b.formField && typeof b.formField === 'object') { const f=b.formField as Record<string,unknown>; const kind=['text','checkbox','date','dropdown'].includes(String(f.kind))?String(f.kind):'text'; base.formField={id:typeof f.id==='string'?f.id.slice(0,100):crypto.randomUUID(),kind,label:typeof f.label==='string'?visibleMarkupText(f.label).slice(0,200):'Field',options:Array.isArray(f.options)?f.options.filter((x:any)=>typeof x==='string').map((x:string)=>visibleMarkupText(x).slice(0,200)).slice(0,100):undefined,value:kind==='checkbox'?Boolean(f.value):typeof f.value==='string'?visibleMarkupText(f.value).slice(0,2000):'',required:Boolean(f.required)}; }
  if (type === 'signature' && b.signature && typeof b.signature === 'object') { const g=b.signature as Record<string,unknown>; base.signature={requestId:typeof g.requestId==='string'?g.requestId.slice(0,100):'',signerId:typeof g.signerId==='string'?g.signerId.slice(0,100):'',signerName:typeof g.signerName==='string'?visibleMarkupText(g.signerName).slice(0,255):'',signerEmail:typeof g.signerEmail==='string'?g.signerEmail.slice(0,255):'',status:['pending','signed','declined'].includes(String(g.status))?String(g.status):'pending',method:g.method==='DRAWN'||g.method==='TYPED'?String(g.method):undefined,imageDataUrl:typeof g.imageDataUrl==='string'&&/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(g.imageDataUrl)?g.imageDataUrl.slice(0,600000):undefined,typedName:typeof g.typedName==='string'?visibleMarkupText(g.typedName).slice(0,255):undefined,typedStyle:typeof g.typedStyle==='string'?g.typedStyle.slice(0,64):undefined,signedAt:typeof g.signedAt==='string'?g.signedAt.slice(0,40):undefined,documentHash:typeof g.documentHash==='string'?g.documentHash.slice(0,64):undefined,placementLabel:typeof g.placementLabel==='string'?visibleMarkupText(g.placementLabel).slice(0,255):undefined}; }
  if (type === 'image' && b.image && typeof b.image === 'object') { const i=b.image as Record<string,unknown>; base.image={src:typeof i.src==='string'?i.src.slice(0,2000000):'',alt:typeof i.alt==='string'?i.alt.slice(0,255):'',width:clampNumber(i.width,40,760,560),height:i.height?clampNumber(i.height,40,1100,315):undefined,rotation:clampNumber(i.rotation,-180,180,0),crop:i.crop&&typeof i.crop==='object'?{top:clampNumber((i.crop as any).top,0,90,0),right:clampNumber((i.crop as any).right,0,90,0),bottom:clampNumber((i.crop as any).bottom,0,90,0),left:clampNumber((i.crop as any).left,0,90,0)}:undefined,wrap:['inline','square','tight','through','top-bottom','behind','front'].includes(String(i.wrap))?String(i.wrap):'inline',anchor:['paragraph','page','margin'].includes(String(i.anchor))?String(i.anchor):'paragraph'}; }
  if (type === 'table' && b.table && typeof b.table === 'object') base.table = normalizeWriterTable(b.table);
  return base;
}
function normalizeWriterSection(value: unknown) {
  const x = value && typeof value === 'object' ? value as Record<string, any> : {};
  const hf = (v: unknown) => typeof v === 'string' ? visibleMarkupText(v).slice(0,500) : '';
  return {
    id: typeof x.id === 'string' ? x.id.slice(0,100) : crypto.randomUUID(),
    startBlockId: typeof x.startBlockId === 'string' ? x.startBlockId.slice(0,100) : undefined,
    breakType: ['next-page','continuous','even-page','odd-page'].includes(String(x.breakType)) ? String(x.breakType) : 'next-page',
    columns: Math.round(clampNumber(x.columns,1,4,1)), columnGapMm: clampNumber(x.columnGapMm,4,40,8),
    differentFirstPage: Boolean(x.differentFirstPage), differentOddEven: Boolean(x.differentOddEven),
    header: hf(x.header), footer: hf(x.footer),
    firstHeader: hf(x.firstHeader), firstFooter: hf(x.firstFooter),
    oddHeader: hf(x.oddHeader), oddFooter: hf(x.oddFooter),
    evenHeader: hf(x.evenHeader), evenFooter: hf(x.evenFooter),
    pageNumberStart: clampNumber(x.pageNumberStart,1,99999,1),
    pageNumberFormat: ['decimal','roman-lower','roman-upper','letter-upper','letter-lower'].includes(String(x.pageNumberFormat)) ? String(x.pageNumberFormat) : 'decimal',
  };
}
function normalizeWriterExtras(value: unknown) {
  const v=value&&typeof value==='object'?value as Record<string,unknown>:{};
  const str=(x:unknown,max:number)=>typeof x==='string'?x.slice(0,max):undefined;
  const bookmarks=Array.isArray(v.bookmarks)?v.bookmarks.slice(0,500).map((x:any)=>({id:typeof x?.id==='string'?x.id.slice(0,100):crypto.randomUUID(),name:typeof x?.name==='string'?x.name.slice(0,120):'Bookmark',blockId:typeof x?.blockId==='string'?x.blockId.slice(0,100):''})):[];
  const notes=(raw:unknown)=>Array.isArray(raw)?raw.slice(0,500).map((x:any)=>({id:typeof x?.id==='string'?x.id.slice(0,100):crypto.randomUUID(),marker:typeof x?.marker==='string'?x.marker.slice(0,20):'*',text:typeof x?.text==='string'?visibleMarkupText(x.text).slice(0,4000):'',blockId:typeof x?.blockId==='string'?x.blockId.slice(0,100):''})):[];
  const sections=Array.isArray(v.sections)&&v.sections.length?v.sections.slice(0,100).map(normalizeWriterSection):[{id:crypto.randomUUID(),breakType:'next-page',columns:1,columnGapMm:8,differentFirstPage:false,differentOddEven:false,header:'',footer:'',firstHeader:'',firstFooter:'',oddHeader:'',oddFooter:'',evenHeader:'',evenFooter:'',pageNumberStart:1,pageNumberFormat:'decimal'}];
  const citations=Array.isArray(v.citations)?v.citations.slice(0,1000).map((x:any)=>({id:typeof x?.id==='string'?x.id.slice(0,100):crypto.randomUUID(),source:typeof x?.source==='string'?x.source.slice(0,500):'',author:str(x?.author,200),year:str(x?.year,20),title:str(x?.title,500),url:str(x?.url,2000),blockId:str(x?.blockId,100),sourceId:str(x?.sourceId,100)})):[];
  const citationSources=Array.isArray(v.citationSources)?v.citationSources.slice(0,1000).map((x:any)=>({id:typeof x?.id==='string'?x.id.slice(0,100):crypto.randomUUID(),type:['book','article','web','report','thesis','other'].includes(String(x?.type))?String(x.type):'other',author:str(x?.author,500),year:str(x?.year,20),title:str(x?.title,1000),containerTitle:str(x?.containerTitle,1000),publisher:str(x?.publisher,500),edition:str(x?.edition,100),url:str(x?.url,2000),doi:str(x?.doi,200),isbn:str(x?.isbn,50),accessedAt:str(x?.accessedAt,40)})):[];
  const captions=Array.isArray(v.captions)?v.captions.slice(0,1000).map((x:any)=>({id:typeof x?.id==='string'?x.id.slice(0,100):crypto.randomUUID(),blockId:typeof x?.blockId==='string'?x.blockId.slice(0,100):'',label:typeof x?.label==='string'?x.label.slice(0,80):'Figure',text:typeof x?.text==='string'?x.text.slice(0,500):'',number:clampNumber(x?.number,1,99999,1)})):[];
  const crossReferences=Array.isArray(v.crossReferences)?v.crossReferences.slice(0,1000).map((x:any)=>({id:typeof x?.id==='string'?x.id.slice(0,100):crypto.randomUUID(),name:typeof x?.name==='string'?x.name.slice(0,120):'Reference',targetId:typeof x?.targetId==='string'?x.targetId.slice(0,100):'',sourceBlockId:typeof x?.sourceBlockId==='string'?x.sourceBlockId.slice(0,100):'',display:['label','number','text'].includes(String(x?.display))?String(x.display):'label'})):[];
  const indexEntries=Array.isArray(v.indexEntries)?v.indexEntries.slice(0,1000).map((x:any)=>({id:typeof x?.id==='string'?x.id.slice(0,100):crypto.randomUUID(),term:typeof x?.term==='string'?x.term.slice(0,200):'',blockId:typeof x?.blockId==='string'?x.blockId.slice(0,100):'',subentry:str(x?.subentry,200)})):[];
  const customDictionary=Array.isArray(v.customDictionary)?v.customDictionary.filter((x:any)=>typeof x==='string').map((x:string)=>visibleMarkupText(x).slice(0,80)).slice(0,2000):[];
  return {automation:normalizeAutomation(v.automation),bookmarks,footnotes:notes(v.footnotes),endnotes:notes(v.endnotes),sections,citations,citationSources,customDictionary,citationStyle:['numeric','apa','mla','chicago'].includes(String(v.citationStyle))?String(v.citationStyle):'numeric',captions,crossReferences,indexEntries};
}


// --- Show (Zoho-model) whitelists: mirror frontend/src/office/show/model.ts ---
const SHOW_SHAPES = ['rect','roundRect','circle','triangle','diamond','pentagon','hexagon','star','arrowRight','parallelogram','trapezoid','cross'];
const SHOW_LAYOUTS = ['blank','title','title-content','two-column','image-text','section-header','quote'];
const SHOW_TRANSITIONS = ['none','fade','slide','zoom','wipe','flip','morph'];
const SHOW_DIAGRAM_KINDS = ['process','cycle','hierarchy','pyramid','relationship'];
function normalizeShowDiagram(value: unknown) {
  const v = value && typeof value === 'object' ? value as Record<string, any> : {};
  const nodes = Array.isArray(v.nodes) ? v.nodes.slice(0, 12).filter((n:any)=>n&&typeof n==='object').map((n:any,i:number)=>({ id: typeof n.id==='string'&&n.id?n.id.slice(0,100):`node-${i+1}`, text: typeof n.text==='string'?visibleMarkupText(n.text).slice(0,120):'', level: clampNumber(n.level,0,4,i) })) : [];
  return { kind: SHOW_DIAGRAM_KINDS.includes(String(v.kind)) ? String(v.kind) : 'process', nodes: nodes.length ? nodes : [{ id: 'node-1', text: 'Step 1', level: 0 }] };
}
function normalizeShowMasterStyle(value: unknown, fallback: any) {
  const v = value && typeof value === 'object' ? value as Record<string, any> : {};
  return { fontSize: clampNumber(v.fontSize, 8, 96, fallback.fontSize), color: typeof v.color==='string'&&/^#[0-9a-f]{6}$/i.test(v.color)?v.color:fallback.color, fontFamily: typeof v.fontFamily==='string'?v.fontFamily.slice(0,80):fallback.fontFamily, bold: typeof v.bold==='boolean'?v.bold:fallback.bold };
}
function normalizeShowMasterPlaceholder(value: unknown, fallback: any) {
  const v = value && typeof value === 'object' ? value as Record<string, any> : {};
  return { x: clampNumber(v.x,0,95,fallback.x), y: clampNumber(v.y,0,95,fallback.y), width: clampNumber(v.width,5,100,fallback.width), height: clampNumber(v.height,3,100,fallback.height) };
}
const SHOW_ANIMATION_EFFECTS = ['fade','zoom','slide-in','float','pulse','spin','bounce','swivel'];
function normalizeShowAnimation(value: unknown, fallbackOrder = 1) {
  const a = value && typeof value === 'object' ? value as Record<string, any> : null;
  if (!a) return undefined;
  return {
    type: SHOW_ANIMATION_EFFECTS.includes(String(a.type)) ? String(a.type) : 'fade',
    duration: clampNumber(a.duration, 50, 10000, 500), delay: clampNumber(a.delay, 0, 60000, 0),
    direction: ['left','right','up','down'].includes(String(a.direction)) ? String(a.direction) : undefined,
    phase: ['entrance','emphasis','exit'].includes(String(a.phase)) ? String(a.phase) : 'entrance',
    order: clampNumber(a.order, 1, 100, fallbackOrder),
    trigger: ['with-previous','after-previous','on-click'].includes(String(a.trigger)) ? String(a.trigger) : 'on-click',
  };
}
function normalizeShowChart(value: unknown) {
  const c = value && typeof value === 'object' ? value as Record<string, any> : {};
  const categories = Array.isArray(c.categories) ? c.categories.slice(0,24).map((x:any)=>String(x ?? '').slice(0,60)) : [];
  const series = Array.isArray(c.series) ? c.series.slice(0,8).map((x:any,i:number)=>({
    name: typeof x?.name === 'string' && x.name ? x.name.slice(0,60) : `Series ${i+1}`,
    values: Array.isArray(x?.values) ? x.values.slice(0,24).map((n:any)=>Number.isFinite(Number(n)) ? Number(n) : 0) : [],
  })) : [];
  const chart: any = {
    type: ['column','bar','line','pie'].includes(String(c.type)) ? String(c.type) : 'column',
    title: typeof c.title === 'string' ? c.title.slice(0,120) : undefined,
    categories: categories.length ? categories : ['Q1','Q2','Q3','Q4'],
    series: series.length ? series : [{ name: 'Series 1', values: [40,65,50,80] }],
    dataLabels: Boolean(c.dataLabels),
  };
  if (c.source && typeof c.source === 'object' && typeof c.source.sheet === 'string') {
    chart.source = { fileId: typeof c.source.fileId === 'string' ? c.source.fileId.slice(0,100) : undefined, sheet: c.source.sheet.slice(0,80), range: typeof c.source.range === 'string' ? c.source.range.slice(0,40) : '', firstRowHeaders: Boolean(c.source.firstRowHeaders) };
  }
  return chart;
}
function normalizeShowBackground(value: unknown, fallback = '#ffffff') {
  if (typeof value !== 'string') return fallback;
  if (/^#[0-9a-f]{6}$/i.test(value)) return value;
  // PPTX import can produce a CSS gradient background; keep it instead of
  // silently flattening to white on the next save.
  if (/^linear-gradient\(\s*\d+(?:\.\d+)?deg(?:\s*,\s*#[0-9a-f]{6})+\s*\)$/i.test(value)) return value.slice(0,200);
  return fallback;
}
function normalizeShowElement(value: unknown) {
  const e = value && typeof value === 'object' ? value as Record<string, any> : {};
  const rows = Array.isArray(e.rows) ? e.rows.slice(0, 30).map((r: any) => Array.isArray(r) ? r.slice(0, 20).map((c: any) => visibleMarkupText(String(c)).slice(0, 500)) : []) : undefined;
  const type = ['text','shape','image','video','audio','line','table','chart','diagram'].includes(String(e.type)) ? String(e.type) : 'text';
  return {
    id: typeof e.id === 'string' ? e.id.slice(0, 100) : crypto.randomUUID(),
    type,
    x: clampNumber(e.x, 0, 100, 10), y: clampNumber(e.y, 0, 100, 10), width: clampNumber(e.width, 0.4, 100, 40), height: clampNumber(e.height, 0.4, 100, 20),
    rotation: clampNumber(e.rotation, -360, 360, 0),
    text: typeof e.text === 'string' ? visibleMarkupText(e.text).slice(0, 10000) : undefined,
    src: typeof e.src === 'string' && /^(https?:\/\/|data:image\/|data:audio\/|data:video\/|blob:)/i.test(e.src) ? e.src.slice(0, 2_000_000) : undefined,
    poster: typeof e.poster === 'string' && /^(https?:\/\/|data:image\/|blob:)/i.test(e.poster) ? e.poster.slice(0, 2_000_000) : undefined,
    shape: SHOW_SHAPES.includes(String(e.shape)) ? String(e.shape) : undefined,
    chart: type === 'chart' ? normalizeShowChart(e.chart) : undefined,
    diagram: type === 'diagram' ? normalizeShowDiagram(e.diagram) : undefined,
    name: typeof e.name === 'string' ? e.name.slice(0, 120) : undefined,
    opacity: Number.isFinite(Number(e.opacity)) ? clampNumber(e.opacity, 0, 1, 1) : undefined,
    placeholderRole: ['title','body','footer','logo'].includes(String(e.placeholderRole)) ? String(e.placeholderRole) : undefined,
    mediaName: typeof e.mediaName === 'string' ? e.mediaName.slice(0, 200) : undefined,
    fill: typeof e.fill === 'string' && /^#[0-9a-f]{6}$/i.test(e.fill) ? e.fill : undefined,
    color: typeof e.color === 'string' && /^#[0-9a-f]{6}$/i.test(e.color) ? e.color : undefined,
    fontSize: clampNumber(e.fontSize, 8, 200, 20),
    fontFamily: typeof e.fontFamily === 'string' ? e.fontFamily.slice(0, 80) : 'Arial',
    bold: Boolean(e.bold), italic: Boolean(e.italic), underline: Boolean(e.underline), strike: Boolean(e.strike),
    lineHeight: clampNumber(e.lineHeight, 0.8, 3, 1.2),
    bullet: ['none','bullet','number'].includes(String(e.bullet)) ? String(e.bullet) : 'none',
    align: ['start','center','end'].includes(String(e.align)) ? String(e.align) : 'start',
    direction: e.direction === 'rtl' || e.textDirection === 'rtl' ? 'rtl' : e.direction === 'ltr' || e.textDirection === 'ltr' ? 'ltr' : undefined,
    textDirection: e.textDirection === 'rtl' || e.direction === 'rtl' ? 'rtl' : e.textDirection === 'ltr' || e.direction === 'ltr' ? 'ltr' : undefined,
    borderColor: typeof e.borderColor === 'string' && /^#[0-9a-f]{6}$/i.test(e.borderColor) ? e.borderColor : undefined,
    borderWidth: Number.isFinite(Number(e.borderWidth)) ? Math.max(0, Math.min(20, Number(e.borderWidth))) : undefined,
    border: Boolean(e.border), rows, tableHeader: Boolean(e.tableHeader),
    mediaAutoplay: Boolean(e.mediaAutoplay), mediaLoop: Boolean(e.mediaLoop), mediaMuted: Boolean(e.mediaMuted),
    mediaVolume: clampNumber(e.mediaVolume, 0, 1, 1), mediaTrimStart: clampNumber(e.mediaTrimStart, 0, 86400, 0), mediaTrimEnd: clampNumber(e.mediaTrimEnd, 0, 86400, 0),
    cropX: Number.isFinite(Number(e.cropX)) ? clampNumber(e.cropX, 0, 100, 0) : undefined,
    cropY: Number.isFinite(Number(e.cropY)) ? clampNumber(e.cropY, 0, 100, 0) : undefined,
    cropW: Number.isFinite(Number(e.cropW)) ? clampNumber(e.cropW, 0, 100, 100) : undefined,
    cropH: Number.isFinite(Number(e.cropH)) ? clampNumber(e.cropH, 0, 100, 100) : undefined,
    flipH: Boolean(e.flipH), flipV: Boolean(e.flipV),
    animation: normalizeShowAnimation(e.animation),
    animations: Array.isArray(e.animations) ? e.animations.slice(0,20).map((a:any,i:number)=>normalizeShowAnimation(a, i+1)) : undefined,
    groupId: typeof e.groupId === 'string' ? e.groupId.slice(0,100) : undefined,
  };
}

const TYPE_TO_FORMAT: Record<OfficeType, string> = {
  WRITER: 'imkan-writer-json',
  SHEET: 'imkan-sheet-json',
  SHOW: 'imkan-show-json',
};

const MIME_BY_TYPE: Record<OfficeType, string> = {
  WRITER: 'application/vnd.imkan.writer+json',
  SHEET: 'application/vnd.imkan.sheet+json',
  SHOW: 'application/vnd.imkan.show+json',
};

function defaultContent(type: OfficeType) {
  if (type === 'WRITER') {
    return { schema: 5, type, title: 'Untitled document', language: 'mixed', page: normalizeWriterPage(undefined), blocks: [{ id: 'p1', type: 'paragraph', align: 'start', lineSpacing: 1.5, spaceAfter: 8, runs: [{ text: '' }] }], review: { trackChanges: false, comments: [], changes: [], snapshots: [] } };
  }
  if (type === 'SHEET') {
    return { schema: 7, type, title: 'Untitled spreadsheet', activeSheet: 'sheet-1', sheets: [{ id: 'sheet-1', name: 'Sheet1', cells: {} }] };
  }
  return { schema: 3, type, title: 'Untitled presentation', aspectRatio: '16:9', activeSlide: 'slide-1', theme: { fontFamily: 'Arial', accent: '#2563eb' }, slides: [{ id: 'slide-1', layout: 'title-content', background: '#ffffff', elements: [{ id: 'title', type: 'text', x: 8, y: 12, width: 84, height: 18, text: 'Presentation title', fontSize: 32, bold: true, align: 'center', color: '#111827' }, { id: 'content', type: 'text', x: 12, y: 40, width: 76, height: 28, text: 'Add your content here', fontSize: 20, align: 'center', color: '#475569' }] }] };
}

@Injectable()
export class OfficeService implements OfficeEngine {
  constructor(
    private readonly prisma: PrismaService,
    private readonly permissions: PermissionService,
    @Inject(forwardRef(() => FilesService)) private readonly files: FilesService,
    private readonly conversion: OfficeConversionService,
    private readonly notifications: NotificationsService,
    @Inject(forwardRef(() => WorkflowEngineService)) private readonly workflowEngine: WorkflowEngineService,
    @Inject(forwardRef(() => WorkflowsService)) private readonly workflows: WorkflowsService,
    @Inject(STORAGE_SERVICE) private readonly storage: StorageService,
    private readonly dlp: DlpService,
  ) {}

  async requestApproval(user: AccessTokenPayload, fileId: string, body: { workflowId: string; participantRules?: unknown; fieldValues?: Record<string, unknown>; comment?: string }) {
    const document = await this.prisma.officeDocument.findFirst({ where: { fileId, orgId: user.org_id }, select: { id: true, type: true, file: { select: { name: true, mimeType: true, fileType: true, size: true, extension: true } } } });
    if (!document) throw new NotFoundException('Office document not found');
    const result = await this.workflowEngine.startManual(user, body.workflowId, {
      fileId, resourceId: fileId, resourceType: 'FILE', eventType: 'manual', userId: user.sub, name: document.file.name, mimeType: document.file.mimeType, fileType: document.file.fileType, size: String(document.file.size), extension: document.file.extension,
      startInput: { participantRules: Array.isArray(body.participantRules) ? body.participantRules : undefined, fieldValues: body.fieldValues ?? {}, comment: typeof body.comment === 'string' ? body.comment : '' },
    });
    await this.auditOfficeEvent(user, 'OFFICE_APPROVAL_REQUESTED', fileId, { workflowId: body.workflowId, type: document.type, runId: result?.id ?? null }, 'OFFICE_DOCUMENT');
    return { ...result, fileId, officeType: document.type };
  }

  async getApprovalStatus(user: AccessTokenPayload, fileId: string) {
    const document = await this.prisma.officeDocument.findFirst({ where: { fileId, orgId: user.org_id }, select: { id: true, type: true } });
    if (!document) throw new NotFoundException('Office document not found');
    const tasks = await this.prisma.workflowTask.findMany({ where: { orgId: user.org_id }, include: { workflow: { select: { id: true, name: true, transitions: { select: { id: true, name: true, fromStateId: true, toStateId: true, description: true } } } }, state: { select: { id: true, name: true } }, participants: { include: { user: { select: { id: true, name: true, email: true } } } }, run: { select: { id: true, status: true, startedAt: true, currentStateId: true, trigger: true, result: true } } }, orderBy: { createdAt: 'desc' }, take: 200 });
    const relevant = tasks.filter((task) => { const trigger = task.run?.trigger; return !!trigger && typeof trigger === 'object' && !Array.isArray(trigger) && String((trigger as Record<string, unknown>).fileId ?? (trigger as Record<string, unknown>).resourceId ?? '') === fileId; });
    const current = relevant.find((t) => t.status === 'PENDING') ?? null;
    const decorate = (task: any) => task ? { ...task, transitions: (task.workflow?.transitions ?? []).filter((tr: any) => tr.fromStateId === task.stateId), canAct: task.status === 'PENDING' && (task.participants.length === 0 || task.participants.some((pt: any) => pt.userId === user.sub && pt.status !== 'COMPLETED')) } : null;
    return { fileId, officeType: document.type, current: decorate(current), history: relevant.slice(0, 50).map(decorate) };
  }


  /** Decide the current approval task from inside the editor (existing Workflows engine). */
  async decideApproval(user: AccessTokenPayload, fileId: string, body: { taskId: string; transitionId: string; comment?: string; fieldValues?: Record<string, unknown> }) {
    await this.getAuthorizedFile(user, fileId, false);
    const status = await this.getApprovalStatus(user, fileId);
    const task = [...(status.current ? [status.current] : []), ...status.history].find((t: any) => t.id === body.taskId);
    if (!task) throw new NotFoundException('Approval task not found for this file');
    const result = await this.workflows.completeTask(user, body.taskId, String(body.transitionId || ''), body.fieldValues ?? {}, typeof body.comment === 'string' ? body.comment.slice(0, 2000) : undefined);
    await this.auditOfficeEvent(user, 'OFFICE_APPROVAL_DECIDED', fileId, { taskId: body.taskId, transitionId: body.transitionId, comment: typeof body.comment === 'string' ? body.comment.slice(0, 500) : '' }, 'OFFICE_DOCUMENT');
    return { result, approval: await this.getApprovalStatus(user, fileId) };
  }

  /* ---------------- Internal e-signature (Writer/Show) ----------------
   * Internal signature only — not a certified CA / qualified signature.
   * Ordered signers; placeholder block/element placed server-side at
   * request time; signing fills it and saves a new document version +
   * WorkDrive file version; completion also creates a signed-copy file. */

  private signatureInclude() {
    return {
      requestedBy: { select: { id: true, name: true, email: true } },
      signers: { orderBy: { position: 'asc' as const }, include: { user: { select: { id: true, name: true, email: true, avatarUrl: true } } } },
      events: { orderBy: { createdAt: 'asc' as const }, include: { actor: { select: { id: true, name: true, email: true } } } },
    };
  }

  private presentSignatureRequest(user: AccessTokenPayload, request: any) {
    const canSeeImages = (signer: any) => request.requestedById === user.sub || signer.userId === user.sub;
    return {
      ...request,
      internalSignature: true,
      certifiedCa: false,
      signers: request.signers.map((signer: any) => ({ ...signer, signatureImage: canSeeImages(signer) ? signer.signatureImage : null })),
      currentSignerId: currentSigner(request.signers)?.id ?? null,
      isRequester: request.requestedById === user.sub,
      mySigner: request.signers.find((signer: any) => signer.userId === user.sub) ?? null,
    };
  }

  private async notifySignature(userIds: string[], orgId: string, fileId: string, title: string, body: string) {
    await Promise.all([...new Set(userIds)].map((userId) => this.notifications.createOfficeNotification({
      userId, orgId, category: 'collaboration', title, body, resourceType: 'FILE', resourceId: fileId, priority: 'HIGH',
    }).catch(() => undefined)));
  }

  /** Persist mutated content as a new version (server-side signature writes). */
  private async persistSignatureContent(user: AccessTokenPayload, fileId: string, document: any, content: unknown, label: string) {
    const normalized = this.normalizeOfficeContent(content);
    const contentHash = computeOfficeContentHash(normalized);
    const txResult = await this.prisma.$transaction(async (tx) => {
      const next = await tx.officeDocument.update({ where: { fileId }, data: { content: normalized as Prisma.InputJsonValue, revision: { increment: 1 } } });
      const previous = await tx.officeDocumentVersion.findFirst({ where: { documentId: document.id }, orderBy: { versionNumber: 'desc' }, select: { versionNumber: true } });
      const versionNumber = (previous?.versionNumber ?? 0) + 1;
      const version = await tx.officeDocumentVersion.create({ data: { orgId: user.org_id, documentId: document.id, fileId, versionNumber, revision: next.revision, type: next.type, content: normalized as Prisma.InputJsonValue, contentHash, label, createdById: user.sub } });
      const operation = await tx.officeOperation.create({ data: { orgId: user.org_id, fileId, documentId: document.id, userId: user.sub, kind: 'signature', baseRevision: document.revision, revision: next.revision, payload: { label, versionId: version.id, versionNumber, contentHash } as Prisma.InputJsonValue } });
      return { next, version, operation, versionNumber };
    });
    const nativeFileVersion = await this.materializeNativeFileVersion(user, fileId, document.type, normalized).catch(() => null);
    publishOfficeRealtimeEvent({ fileId, type: 'document-saved', revision: txResult.next.revision, operationId: txResult.operation.id, userId: user.sub });
    return { ...txResult, content: normalized, contentHash, nativeFileVersion };
  }

  async createSignatureRequest(user: AccessTokenPayload, fileId: string, body: { signerIds: string[]; title?: string; message?: string; placementLabel?: string; expiresAt?: string }) {
    const file = await this.getAuthorizedFile(user, fileId, true);
    const policy = await this.getOfficePolicy(user, fileId);
    if (policy.readOnly) throw new ForbiddenException('Office document is read-only by policy');
    const document = await this.prisma.officeDocument.findFirst({ where: { fileId, orgId: user.org_id } });
    if (!document) throw new NotFoundException('Office document not found');
    if (document.type === OfficeDocumentType.SHEET) throw new BadRequestException('E-signature is available in Writer and Show');
    const signerIds = validateSignerIds(body.signerIds);
    if (!signerIds.length) throw new BadRequestException('Choose at least one signer');
    const memberships = await this.prisma.organizationMembership.findMany({
      where: { organizationId: user.org_id, status: 'ACTIVE', userId: { in: signerIds } },
      select: { user: { select: { id: true, name: true, email: true } } },
    });
    const members = new Map(memberships.map((m) => [m.user.id, m.user]));
    const missing = signerIds.filter((id) => !members.has(id));
    if (missing.length) throw new BadRequestException('Every signer must be an active member of this organization');
    const pending = await this.prisma.officeSignatureRequest.count({ where: { orgId: user.org_id, fileId, status: 'PENDING' } });
    if (pending > 0) throw new ConflictException('A signature request is already pending for this document');
    const title = (typeof body.title === 'string' && body.title.trim() ? body.title.trim() : `Sign: ${file.name}`).slice(0, 255);
    const placementLabel = typeof body.placementLabel === 'string' ? body.placementLabel.trim().slice(0, 255) : undefined;
    const expiresAt = body.expiresAt && !Number.isNaN(Date.parse(body.expiresAt)) ? new Date(body.expiresAt) : null;
    const documentHash = computeOfficeContentHash(this.normalizeOfficeContent(document.content));
    const request = await this.prisma.officeSignatureRequest.create({
      data: {
        orgId: user.org_id, fileId, documentId: document.id, requestedById: user.sub, title,
        message: typeof body.message === 'string' ? body.message.trim().slice(0, 2000) : null,
        placementLabel: placementLabel ?? null, documentHash, expiresAt,
        signers: { create: signerIds.map((userId, index) => ({ userId, position: index + 1, status: index === 0 ? 'PENDING' as const : 'WAITING' as const, blockId: `sig-${index + 1}-${randomUUID().slice(0, 8)}` })) },
        events: { create: [{ actorId: user.sub, action: 'REQUESTED', metadata: signatureAuditMetadata({ documentHashBefore: documentHash }) as Prisma.InputJsonValue }] },
      },
      include: this.signatureInclude(),
    });
    // Place ordered placeholder signature blocks/elements in the document.
    let content: any = this.normalizeOfficeContent(document.content);
    for (const signer of request.signers) {
      const member = members.get(signer.userId)!;
      const data: SignatureBlockData = { requestId: request.id, signerId: signer.id, signerName: member.name || member.email, signerEmail: member.email, status: 'pending', placementLabel };
      content = document.type === OfficeDocumentType.WRITER
        ? upsertWriterSignatureBlock(content, signer.blockId!, data)
        : upsertShowSignatureElements(content, signer.blockId!, data);
    }
    await this.persistSignatureContent(user, fileId, document, content, 'Signature requested');
    await this.auditOfficeEvent(user, 'OFFICE_SIGNATURE_REQUESTED', fileId, { requestId: request.id, signers: signerIds.length, documentHash }, 'OFFICE_DOCUMENT');
    const first = request.signers[0];
    await this.notifySignature([first.userId], user.org_id, fileId, 'Signature requested', `${title} — your signature is requested (internal e-signature).`);
    return this.presentSignatureRequest(user, request);
  }

  async listSignatureRequests(user: AccessTokenPayload, fileId: string) {
    await this.getAuthorizedFile(user, fileId, false);
    const requests = await this.prisma.officeSignatureRequest.findMany({
      where: { orgId: user.org_id, fileId }, orderBy: { createdAt: 'desc' }, take: 20, include: this.signatureInclude(),
    });
    // Lazily expire overdue pending requests (honest status, audited).
    for (const request of requests) {
      if (request.status === 'PENDING' && request.expiresAt && request.expiresAt.getTime() < Date.now()) {
        await this.prisma.officeSignatureRequest.update({ where: { id: request.id }, data: { status: 'EXPIRED' } });
        await this.prisma.officeSignatureEvent.create({ data: { requestId: request.id, action: 'EXPIRED', metadata: signatureAuditMetadata({}) as Prisma.InputJsonValue } });
        request.status = 'EXPIRED' as any;
      }
    }
    const members = await this.prisma.organizationMembership.findMany({
      where: { organizationId: user.org_id, status: 'ACTIVE' },
      select: { user: { select: { id: true, name: true, email: true, avatarUrl: true } } },
      take: 500,
    });
    return {
      fileId, internalSignature: true, certifiedCa: false,
      requests: requests.map((r) => this.presentSignatureRequest(user, r)),
      members: members.map((m) => m.user),
    };
  }

  private async loadSignatureRequest(user: AccessTokenPayload, fileId: string, requestId: string) {
    await this.getAuthorizedFile(user, fileId, false);
    const request = await this.prisma.officeSignatureRequest.findFirst({
      where: { id: requestId, orgId: user.org_id, fileId }, include: this.signatureInclude(),
    });
    if (!request) throw new NotFoundException('Signature request not found');
    return request;
  }

  async signSignatureRequest(user: AccessTokenPayload, fileId: string, requestId: string, body: unknown) {
    const request = await this.loadSignatureRequest(user, fileId, requestId);
    if (request.status !== 'PENDING') throw new ConflictException('This signature request is no longer pending');
    if (request.expiresAt && request.expiresAt.getTime() < Date.now()) throw new ConflictException('This signature request has expired');
    const signer = currentSigner(request.signers);
    if (!signer || signer.userId !== user.sub) throw new ForbiddenException('It is not your turn to sign');
    const payload = validateSignPayload(body);
    if ('error' in payload) throw new BadRequestException(payload.error);
    const document = await this.prisma.officeDocument.findFirst({ where: { fileId, orgId: user.org_id } });
    if (!document) throw new NotFoundException('Office document not found');
    const member = signer.user;
    const signedAt = new Date();
    const hashBefore = computeOfficeContentHash(this.normalizeOfficeContent(document.content));
    const data: SignatureBlockData = {
      requestId: request.id, signerId: signer.id, signerName: member.name || member.email, signerEmail: member.email,
      status: 'signed', method: payload.method, signedAt: signedAt.toISOString(), placementLabel: request.placementLabel ?? undefined,
      ...(payload.method === 'DRAWN' ? { imageDataUrl: payload.imageDataUrl } : { typedName: payload.typedName, typedStyle: payload.typedStyle }),
    };
    let content: any = this.normalizeOfficeContent(document.content);
    content = document.type === OfficeDocumentType.WRITER
      ? upsertWriterSignatureBlock(content, signer.blockId!, data)
      : upsertShowSignatureElements(content, signer.blockId!, data);
    const persisted = await this.persistSignatureContent(user, fileId, document, content, `Signed by ${data.signerName}`);
    const hashAfter = persisted.contentHash;
    // Stamp the short hash into the block caption (second pass keeps hashes honest:
    // hashAfter covers the signed content; the caption shows hashBefore).
    await this.prisma.officeSignatureSigner.update({
      where: { id: signer.id },
      data: {
        status: 'SIGNED', method: payload.method, consentAt: signedAt, signedAt,
        typedName: payload.method === 'TYPED' ? payload.typedName : null,
        typedStyle: payload.method === 'TYPED' ? payload.typedStyle : null,
        signatureImage: payload.method === 'DRAWN' ? payload.imageDataUrl : null,
        documentHashBefore: hashBefore, documentHashAfter: hashAfter, versionId: persisted.version.id,
      },
    });
    await this.prisma.officeSignatureEvent.create({
      data: { requestId: request.id, actorId: user.sub, action: 'SIGNED', metadata: signatureAuditMetadata({ signerName: data.signerName, method: payload.method, documentHashBefore: hashBefore, documentHashAfter: hashAfter, versionNumber: persisted.versionNumber }) as Prisma.InputJsonValue },
    });
    const refreshed = await this.loadSignatureRequest(user, fileId, requestId);
    const next = nextWaitingSigner(refreshed.signers);
    if (next) {
      await this.prisma.officeSignatureSigner.update({ where: { id: next.id }, data: { status: 'PENDING' } });
      await this.notifySignature([next.userId], user.org_id, fileId, 'Signature requested', `${request.title} — it is now your turn to sign (internal e-signature).`);
    }
    await this.notifySignature([request.requestedById], user.org_id, fileId, 'Document signed', `${data.signerName} signed ${request.title}.`);
    let signedCopyFileId: string | null = null;
    if (allSigned(refreshed.signers)) {
      signedCopyFileId = await this.createSignedCopy(user, fileId, document, persisted.content, request.title).catch(() => null);
      await this.prisma.officeSignatureRequest.update({ where: { id: request.id }, data: { status: 'COMPLETED', completedAt: new Date(), signedCopyFileId } });
      await this.prisma.officeSignatureEvent.create({ data: { requestId: request.id, actorId: user.sub, action: 'COMPLETED', metadata: { ...signatureAuditMetadata({ documentHashAfter: hashAfter }), signedCopyFileId } as Prisma.InputJsonValue } });
      await this.notifySignature([request.requestedById, ...refreshed.signers.map((s: any) => s.userId)], user.org_id, fileId, 'Signing completed', `${request.title} is fully signed${signedCopyFileId ? '; a signed copy was saved' : ''}.`);
    }
    await this.auditOfficeEvent(user, 'OFFICE_SIGNED', fileId, { requestId: request.id, method: payload.method, documentHashBefore: hashBefore, documentHashAfter: hashAfter, versionNumber: persisted.versionNumber }, 'OFFICE_DOCUMENT');
    return this.presentSignatureRequest(user, await this.loadSignatureRequest(user, fileId, requestId));
  }

  private async createSignedCopy(user: AccessTokenPayload, fileId: string, document: any, content: unknown, title: string) {
    const file = await this.prisma.file.findFirst({ where: { id: fileId, orgId: user.org_id }, select: { name: true, folderId: true } });
    if (!file) return null;
    const base = file.name.replace(/\.imkan$/i, '');
    const bytes = Buffer.from(JSON.stringify(content), 'utf8');
    const created = await this.files.createFileFromBytes(user, { folderId: file.folderId, name: `${base} (signed).imkan`, mimeType: MIME_BY_TYPE[this.normalizeType(document.type)], extension: 'imkan', bytes });
    const copyDocument = await this.prisma.officeDocument.create({ data: { orgId: user.org_id, fileId: created.file_id, type: document.type, nativeFormat: document.nativeFormat, content: content as Prisma.InputJsonValue } });
    await this.prisma.officeDocumentVersion.create({ data: { orgId: user.org_id, documentId: copyDocument.id, fileId: created.file_id, versionNumber: 1, revision: copyDocument.revision, type: document.type, content: content as Prisma.InputJsonValue, contentHash: computeOfficeContentHash(content), label: `Signed copy — ${title}`.slice(0, 255), createdById: user.sub } });
    return created.file_id as string;
  }

  async declineSignatureRequest(user: AccessTokenPayload, fileId: string, requestId: string, body: { reason?: string }) {
    const request = await this.loadSignatureRequest(user, fileId, requestId);
    if (request.status !== 'PENDING') throw new ConflictException('This signature request is no longer pending');
    const signer = currentSigner(request.signers);
    if (!signer || signer.userId !== user.sub) throw new ForbiddenException('It is not your turn to sign');
    const reason = typeof body?.reason === 'string' ? body.reason.trim().slice(0, 1000) : '';
    const document = await this.prisma.officeDocument.findFirst({ where: { fileId, orgId: user.org_id } });
    if (document && signer.blockId) {
      const data: SignatureBlockData = { requestId: request.id, signerId: signer.id, signerName: signer.user.name || signer.user.email, signerEmail: signer.user.email, status: 'declined', placementLabel: request.placementLabel ?? undefined };
      let content: any = this.normalizeOfficeContent(document.content);
      content = document.type === OfficeDocumentType.WRITER ? upsertWriterSignatureBlock(content, signer.blockId, data) : upsertShowSignatureElements(content, signer.blockId, data);
      await this.persistSignatureContent(user, fileId, document, content, `Signature declined by ${data.signerName}`).catch(() => undefined);
    }
    await this.prisma.officeSignatureSigner.update({ where: { id: signer.id }, data: { status: 'DECLINED', declinedAt: new Date(), declineReason: reason || null } });
    await this.prisma.officeSignatureSigner.updateMany({ where: { requestId: request.id, status: 'WAITING' }, data: { status: 'SKIPPED' } });
    await this.prisma.officeSignatureRequest.update({ where: { id: request.id }, data: { status: 'DECLINED' } });
    await this.prisma.officeSignatureEvent.create({ data: { requestId: request.id, actorId: user.sub, action: 'DECLINED', metadata: signatureAuditMetadata({ signerName: signer.user.name || signer.user.email, reason }) as Prisma.InputJsonValue } });
    await this.notifySignature([request.requestedById], user.org_id, fileId, 'Signature declined', `${signer.user.name || signer.user.email} declined to sign ${request.title}${reason ? `: ${reason}` : ''}.`);
    await this.auditOfficeEvent(user, 'OFFICE_SIGNATURE_DECLINED', fileId, { requestId: request.id, reason }, 'OFFICE_DOCUMENT');
    return this.presentSignatureRequest(user, await this.loadSignatureRequest(user, fileId, requestId));
  }

  async cancelSignatureRequest(user: AccessTokenPayload, fileId: string, requestId: string) {
    const request = await this.loadSignatureRequest(user, fileId, requestId);
    if (request.requestedById !== user.sub) throw new ForbiddenException('Only the requester can cancel this request');
    if (request.status !== 'PENDING') throw new ConflictException('This signature request is no longer pending');
    await this.prisma.officeSignatureSigner.updateMany({ where: { requestId: request.id, status: { in: ['WAITING', 'PENDING'] } }, data: { status: 'SKIPPED' } });
    await this.prisma.officeSignatureRequest.update({ where: { id: request.id }, data: { status: 'CANCELLED' } });
    await this.prisma.officeSignatureEvent.create({ data: { requestId: request.id, actorId: user.sub, action: 'CANCELLED', metadata: signatureAuditMetadata({}) as Prisma.InputJsonValue } });
    await this.notifySignature(request.signers.filter((s: any) => s.status === 'PENDING' || s.status === 'WAITING').map((s: any) => s.userId), user.org_id, fileId, 'Signature request cancelled', `${request.title} was cancelled by the requester.`);
    return this.presentSignatureRequest(user, await this.loadSignatureRequest(user, fileId, requestId));
  }

  async remindSignatureRequest(user: AccessTokenPayload, fileId: string, requestId: string) {
    const request = await this.loadSignatureRequest(user, fileId, requestId);
    if (request.requestedById !== user.sub) throw new ForbiddenException('Only the requester can send reminders');
    if (request.status !== 'PENDING') throw new ConflictException('This signature request is no longer pending');
    const signer = currentSigner(request.signers);
    if (!signer) throw new ConflictException('No signer is currently pending');
    await this.prisma.officeSignatureSigner.update({ where: { id: signer.id }, data: { remindedAt: new Date() } });
    await this.prisma.officeSignatureEvent.create({ data: { requestId: request.id, actorId: user.sub, action: 'REMINDED', metadata: signatureAuditMetadata({ signerName: signer.user.name || signer.user.email }) as Prisma.InputJsonValue } });
    await this.notifySignature([signer.userId], user.org_id, fileId, 'Signature reminder', `${request.title} is waiting for your signature (internal e-signature).`);
    return this.presentSignatureRequest(user, await this.loadSignatureRequest(user, fileId, requestId));
  }

  private async getOfficePolicy(user: AccessTokenPayload, fileId: string) {
    const document = await this.prisma.officeDocument.findFirst({ where: { fileId, orgId: user.org_id }, select: { id: true } });
    if (!document) throw new NotFoundException('Office document not found');
    const [existingDocumentPolicy, existingOrgPolicy] = await Promise.all([
      this.prisma.officeDocumentPolicy.findUnique({ where: { documentId: document.id } }),
      this.prisma.officeSecurityPolicy.findUnique({ where: { orgId: user.org_id } }),
    ]);
    // Reads are the hot path for Office. Avoid issuing a write/upsert on every open/save/export.
    // The fallback upsert only runs for legacy documents/orgs that have no policy row yet.
    const [documentPolicy, orgPolicy] = await Promise.all([
      existingDocumentPolicy ?? this.prisma.officeDocumentPolicy.upsert({ where: { documentId: document.id }, create: { documentId: document.id }, update: {} }),
      existingOrgPolicy ?? this.prisma.officeSecurityPolicy.upsert({ where: { orgId: user.org_id }, create: { orgId: user.org_id }, update: {} }),
    ]);
    return {
      ...documentPolicy,
      allowExport: documentPolicy.allowExport && !orgPolicy.disableExport,
      allowCopy: documentPolicy.allowCopy && !orgPolicy.disableCopy,
      allowOffline: documentPolicy.allowOffline && !orgPolicy.disableOffline,
      readOnly: documentPolicy.readOnly || orgPolicy.forceReadOnly,
      watermarkEnabled: documentPolicy.watermarkEnabled || orgPolicy.requireWatermark,
      watermarkText: documentPolicy.watermarkText || orgPolicy.watermarkText,
      organizationPolicy: { id: orgPolicy.id, forceReadOnly: orgPolicy.forceReadOnly, disableExport: orgPolicy.disableExport, disableCopy: orgPolicy.disableCopy, disableOffline: orgPolicy.disableOffline, requireWatermark: orgPolicy.requireWatermark, watermarkText: orgPolicy.watermarkText },
    };
  }

  private async getRawOfficePolicy(user: AccessTokenPayload, fileId: string) {
    const document = await this.prisma.officeDocument.findFirst({ where: { fileId, orgId: user.org_id }, select: { id: true } });
    if (!document) throw new NotFoundException('Office document not found');
    const existing = await this.prisma.officeDocumentPolicy.findUnique({ where: { documentId: document.id } });
    return existing ?? this.prisma.officeDocumentPolicy.upsert({ where: { documentId: document.id }, create: { documentId: document.id }, update: {} });
  }

  private assertOfficeAdmin(user: AccessTokenPayload) {
    if (user.role !== OrgRole.ADMIN && user.role !== OrgRole.SUPER_ADMIN) throw new ForbiddenException('Office administrator access required');
  }

  async getAdminCenter(user: AccessTokenPayload) {
    this.assertOfficeAdmin(user);
    const orgId = user.org_id;
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const [
      documents, activeSessions, activePresence, operations24h,
      templates, templateVariables,
      backgroundJobs, automationRuns,
      securityPolicy, auditPolicy,
      recentDocuments,
    ] = await Promise.all([
      this.prisma.officeDocument.groupBy({ by: ['type'], where: { orgId }, _count: { _all: true } }),
      this.prisma.officeSession.count({ where: { orgId, status: OfficeSessionStatus.ACTIVE } }),
      this.prisma.officePresence.count({ where: { orgId, status: 'ACTIVE' } }),
      this.prisma.officeOperation.count({ where: { orgId, createdAt: { gte: since } } }),
      this.prisma.template.count({ where: { orgId, deletedAt: null, status: 'ACTIVE' } }),
      this.prisma.templateVariable.count({ where: { template: { orgId, deletedAt: null, status: 'ACTIVE' } } }),
      this.prisma.officeBackgroundJob.groupBy({ by: ['status'], where: { orgId }, _count: { _all: true } }),
      this.prisma.templateAutomationRun.groupBy({ by: ['status'], where: { template: { orgId } }, _count: { _all: true } }),
      this.prisma.officeSecurityPolicy.findUnique({ where: { orgId } }),
      this.prisma.officeAuditPolicy.findUnique({ where: { orgId } }),
      this.prisma.officeDocument.findMany({ where: { orgId }, orderBy: { updatedAt: 'desc' }, take: 8, select: { id: true, fileId: true, type: true, revision: true, updatedAt: true, file: { select: { name: true } } } }),
    ]);

    const byStatus = (rows: Array<{ status: string; _count: { _all: number } }>) => Object.fromEntries(rows.map(row => [row.status, row._count._all]));
    return {
      generatedAt: new Date().toISOString(),
      documents: { total: documents.reduce((sum, row) => sum + row._count._all, 0), byType: Object.fromEntries(documents.map(row => [row.type, row._count._all])) },
      collaboration: { activeSessions, activePresence, operations24h },
      templates: { active: templates, variables: templateVariables },
      backgroundJobs: byStatus(backgroundJobs),
      automationRuns: byStatus(automationRuns),
      policies: {
        security: securityPolicy ? { forceReadOnly: securityPolicy.forceReadOnly, disableExport: securityPolicy.disableExport, disableCopy: securityPolicy.disableCopy, disableOffline: securityPolicy.disableOffline, requireWatermark: securityPolicy.requireWatermark, watermarkText: securityPolicy.watermarkText } : null,
        audit: auditPolicy ? { retentionDays: auditPolicy.retentionDays, immutableChain: auditPolicy.immutableChain, exportEnabled: auditPolicy.exportEnabled } : null,
      },
      recentDocuments: recentDocuments.map(row => ({ id: row.id, fileId: row.fileId, name: row.file.name, type: row.type, revision: row.revision, updatedAt: row.updatedAt.toISOString() })),
    };
  }

  async getSecurityPolicy(user: AccessTokenPayload) {
    this.assertOfficeAdmin(user);
    const policy = await this.prisma.officeSecurityPolicy.upsert({ where: { orgId: user.org_id }, create: { orgId: user.org_id }, update: {} });
    return { ...policy, createdAt: policy.createdAt.toISOString(), updatedAt: policy.updatedAt.toISOString() };
  }

  async updateSecurityPolicy(user: AccessTokenPayload, input: { forceReadOnly?: boolean; disableExport?: boolean; disableCopy?: boolean; disableOffline?: boolean; requireWatermark?: boolean; watermarkText?: string | null }) {
    this.assertOfficeAdmin(user);
    const current = await this.prisma.officeSecurityPolicy.upsert({ where: { orgId: user.org_id }, create: { orgId: user.org_id }, update: {} });
    const policy = await this.prisma.officeSecurityPolicy.update({ where: { id: current.id }, data: {
      ...(typeof input.forceReadOnly === 'boolean' ? { forceReadOnly: input.forceReadOnly } : {}),
      ...(typeof input.disableExport === 'boolean' ? { disableExport: input.disableExport } : {}),
      ...(typeof input.disableCopy === 'boolean' ? { disableCopy: input.disableCopy } : {}),
      ...(typeof input.disableOffline === 'boolean' ? { disableOffline: input.disableOffline } : {}),
      ...(typeof input.requireWatermark === 'boolean' ? { requireWatermark: input.requireWatermark } : {}),
      ...(input.watermarkText !== undefined ? { watermarkText: input.watermarkText ? String(input.watermarkText).slice(0, 500) : null } : {}),
      updatedById: user.sub,
    }});
    await this.auditOfficeEvent(user, 'OFFICE_SECURITY_POLICY_UPDATED', user.org_id, { resource: 'ORGANIZATION_OFFICE_SECURITY', previous: current, next: policy }, 'OFFICE_SECURITY_POLICY');
    return { ...policy, createdAt: policy.createdAt.toISOString(), updatedAt: policy.updatedAt.toISOString() };
  }

  async getPolicy(user: AccessTokenPayload, fileId: string) {
    await this.getAuthorizedFile(user, fileId, false);
    const policy = await this.getOfficePolicy(user, fileId);
    return { ...policy, createdAt: policy.createdAt.toISOString(), updatedAt: policy.updatedAt.toISOString() };
  }

  private auditCanonical(input: { orgId: string; actorId: string; action: string; resourceType: string; resourceId: string; metadata: Prisma.InputJsonValue; createdAt: string; previousHash: string | null }) {
    return JSON.stringify({ orgId: input.orgId, actorId: input.actorId, action: input.action, resourceType: input.resourceType, resourceId: input.resourceId, metadata: input.metadata, createdAt: input.createdAt, previousHash: input.previousHash });
  }

  private async auditOfficeEvent(user: AccessTokenPayload, action: string, fileId: string, metadata: Record<string, unknown> = {}, resourceType = 'OFFICE_DOCUMENT') {
    try {
      const policy = await this.prisma.officeAuditPolicy.findUnique({ where: { orgId: user.org_id }, select: { immutableChain: true } });
      const immutableChain = policy?.immutableChain !== false;
      const createdAt = new Date();
      let previousHash: string | null = null;
      if (immutableChain) {
        const previous = await this.prisma.auditLog.findFirst({ where: { orgId: user.org_id, resourceType, resourceId: fileId, integrityHash: { not: null } }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: { integrityHash: true } });
        previousHash = previous?.integrityHash ?? null;
      }
      const fullMetadata = { office: true, fileId, ...metadata } as Prisma.InputJsonValue;
      const integrityHash = immutableChain ? createHash('sha256').update(this.auditCanonical({ orgId: user.org_id, actorId: user.sub, action, resourceType, resourceId: fileId, metadata: fullMetadata, createdAt: createdAt.toISOString(), previousHash })).digest('hex') : null;
      await this.prisma.auditLog.create({ data: { orgId: user.org_id, actorId: user.sub, action, resourceType, resourceId: fileId, metadata: fullMetadata, createdAt, previousHash, integrityHash } });
    } catch { /* audit failures must never break Office editing */ }
  }

  async getAuditPolicy(user: AccessTokenPayload) {
    this.assertOfficeAdmin(user);
    const policy = await this.prisma.officeAuditPolicy.upsert({ where: { orgId: user.org_id }, create: { orgId: user.org_id }, update: {} });
    return { ...policy, createdAt: policy.createdAt.toISOString(), updatedAt: policy.updatedAt.toISOString() };
  }

  async updateAuditPolicy(user: AccessTokenPayload, input: { retentionDays?: number; immutableChain?: boolean; exportEnabled?: boolean }) {
    this.assertOfficeAdmin(user);
    const current = await this.prisma.officeAuditPolicy.upsert({ where: { orgId: user.org_id }, create: { orgId: user.org_id }, update: {} });
    const retentionDays = Number.isFinite(Number(input.retentionDays)) ? Math.min(3650, Math.max(30, Math.floor(Number(input.retentionDays)))) : current.retentionDays;
    const policy = await this.prisma.officeAuditPolicy.update({ where: { id: current.id }, data: { retentionDays, ...(typeof input.immutableChain === 'boolean' ? { immutableChain: input.immutableChain } : {}), ...(typeof input.exportEnabled === 'boolean' ? { exportEnabled: input.exportEnabled } : {}), updatedById: user.sub } });
    await this.auditOfficeEvent(user, 'OFFICE_AUDIT_POLICY_UPDATED', user.org_id, { previous: current, next: policy }, 'OFFICE_AUDIT_POLICY');
    return { ...policy, createdAt: policy.createdAt.toISOString(), updatedAt: policy.updatedAt.toISOString() };
  }

  async listComplianceAudit(user: AccessTokenPayload, input: { limit?: number; action?: string; resourceType?: string; actorId?: string; since?: string; until?: string }) {
    this.assertOfficeAdmin(user);
    const policy = await this.prisma.officeAuditPolicy.upsert({ where: { orgId: user.org_id }, create: { orgId: user.org_id }, update: {} });
    const limit = Math.max(1, Math.min(500, Number(input.limit) || 100));
    const allowedTypes = ['OFFICE_DOCUMENT', 'TEMPLATE', 'OFFICE_AUDIT_POLICY', 'OFFICE_SECURITY_POLICY'];
    const resourceType = allowedTypes.includes(String(input.resourceType)) ? String(input.resourceType) : undefined;
    const where: Prisma.AuditLogWhereInput = { orgId: user.org_id, resourceType: resourceType ? resourceType : { in: allowedTypes } };
    if (input.action) where.action = String(input.action).slice(0, 120);
    if (input.actorId) where.actorId = String(input.actorId);
    if (input.since || input.until) where.createdAt = { ...(input.since && !Number.isNaN(Date.parse(input.since)) ? { gte: new Date(input.since) } : {}), ...(input.until && !Number.isNaN(Date.parse(input.until)) ? { lte: new Date(input.until) } : {}) };
    const rows = await this.prisma.auditLog.findMany({ where, orderBy: { createdAt: 'desc' }, take: limit, include: { actor: { select: { id: true, name: true, email: true, avatarUrl: true } } } });
    return { policy: { retentionDays: policy.retentionDays, immutableChain: policy.immutableChain, exportEnabled: policy.exportEnabled }, events: rows.map(row => ({ id: row.id, action: row.action, resourceType: row.resourceType, resourceId: row.resourceId, createdAt: row.createdAt.toISOString(), actor: row.actor, metadata: row.metadata, previousHash: row.previousHash, integrityHash: row.integrityHash })), count: rows.length };
  }

  async exportComplianceAudit(user: AccessTokenPayload, input: { resourceType?: string; since?: string; until?: string }) {
    this.assertOfficeAdmin(user);
    const policy = await this.prisma.officeAuditPolicy.upsert({ where: { orgId: user.org_id }, create: { orgId: user.org_id }, update: {} });
    if (!policy.exportEnabled) throw new ForbiddenException('Audit export is disabled by Office compliance policy');
    const allowedTypes = ['OFFICE_DOCUMENT', 'TEMPLATE', 'OFFICE_AUDIT_POLICY', 'OFFICE_SECURITY_POLICY'];
    const resourceType = allowedTypes.includes(String(input.resourceType)) ? String(input.resourceType) : undefined;
    const where: Prisma.AuditLogWhereInput = { orgId: user.org_id, resourceType: resourceType ? resourceType : { in: allowedTypes } };
    if (input.since || input.until) where.createdAt = { ...(input.since && !Number.isNaN(Date.parse(input.since)) ? { gte: new Date(input.since) } : {}), ...(input.until && !Number.isNaN(Date.parse(input.until)) ? { lte: new Date(input.until) } : {}) };
    const rows = await this.prisma.auditLog.findMany({ where, orderBy: { createdAt: 'asc' }, take: 5000, include: { actor: { select: { id: true, name: true, email: true } } } });
    await this.auditOfficeEvent(user, 'OFFICE_AUDIT_EXPORTED', user.org_id, { count: rows.length, resourceType: resourceType ?? 'ALL' }, 'OFFICE_AUDIT_POLICY');
    return { generatedAt: new Date().toISOString(), policy: { retentionDays: policy.retentionDays, immutableChain: policy.immutableChain }, events: rows.map(row => ({ id: row.id, action: row.action, resourceType: row.resourceType, resourceId: row.resourceId, createdAt: row.createdAt.toISOString(), actor: row.actor, metadata: row.metadata, previousHash: row.previousHash, integrityHash: row.integrityHash })) };
  }

  async verifyAuditIntegrity(user: AccessTokenPayload, input: { resourceType?: string; resourceId?: string; limit?: number }) {
    this.assertOfficeAdmin(user);
    const allowedTypes = ['OFFICE_DOCUMENT', 'TEMPLATE', 'OFFICE_AUDIT_POLICY', 'OFFICE_SECURITY_POLICY'];
    const resourceType = allowedTypes.includes(String(input.resourceType)) ? String(input.resourceType) : undefined;
    const where: Prisma.AuditLogWhereInput = { orgId: user.org_id, resourceType: resourceType ? resourceType : { in: allowedTypes }, ...(input.resourceId ? { resourceId: input.resourceId } : {}) };
    const rows = await this.prisma.auditLog.findMany({ where, orderBy: [{ resourceType: 'asc' }, { resourceId: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }], take: Math.min(5000, Math.max(1, Number(input.limit) || 2000)) });
    const state = new Map<string, string | null>();
    let checked = 0; let legacy = 0; let invalid = 0;
    for (const row of rows) {
      const key = `${row.resourceType}:${row.resourceId}`;
      if (!row.integrityHash) { legacy++; continue; }
      const expectedPrevious = state.get(key) ?? null;
      const metadata = (row.metadata ?? {}) as Prisma.InputJsonValue;
      const expected = createHash('sha256').update(this.auditCanonical({ orgId: row.orgId, actorId: row.actorId ?? '', action: row.action, resourceType: row.resourceType, resourceId: row.resourceId, metadata, createdAt: row.createdAt.toISOString(), previousHash: row.previousHash ?? null })).digest('hex');
      if ((row.previousHash ?? null) !== expectedPrevious || row.integrityHash !== expected) invalid++;
      state.set(key, row.integrityHash); checked++;
    }
    return { valid: invalid === 0, checked, invalid, legacyUnhashed: legacy };
  }

  async listAuditEvents(user: AccessTokenPayload, fileId: string, input?: { limit?: number; action?: string; since?: string; until?: string }) {
    await this.getAuthorizedFile(user, fileId, false);
    const limit = Math.max(1, Math.min(100, Number(input?.limit) || 50));
    const where: Prisma.AuditLogWhereInput = { orgId: user.org_id, resourceType: 'OFFICE_DOCUMENT', resourceId: fileId };
    if (input?.action) where.action = String(input.action).slice(0, 100);
    if (input?.since || input?.until) where.createdAt = {
      ...(input?.since && !Number.isNaN(Date.parse(input.since)) ? { gte: new Date(input.since) } : {}),
      ...(input?.until && !Number.isNaN(Date.parse(input.until)) ? { lte: new Date(input.until) } : {}),
    };
    const rows = await this.prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: limit,
      include: { actor: { select: { id: true, name: true, email: true, avatarUrl: true } } },
    });
    return rows.map((row) => ({ id: row.id, action: row.action, createdAt: row.createdAt.toISOString(), actor: row.actor, metadata: row.metadata }));
  }

  async updatePolicy(user: AccessTokenPayload, fileId: string, input: { allowExport?: boolean; allowCopy?: boolean; allowOffline?: boolean; readOnly?: boolean; watermarkEnabled?: boolean; watermarkText?: string | null }) {
    this.assertOfficeAdmin(user);
    await this.getAuthorizedFile(user, fileId, true);
    const current = await this.getRawOfficePolicy(user, fileId);
    const policy = await this.prisma.officeDocumentPolicy.update({ where: { id: current.id }, data: {
      ...(typeof input.allowExport === 'boolean' ? { allowExport: input.allowExport } : {}),
      ...(typeof input.allowCopy === 'boolean' ? { allowCopy: input.allowCopy } : {}),
      ...(typeof input.allowOffline === 'boolean' ? { allowOffline: input.allowOffline } : {}),
      ...(typeof input.readOnly === 'boolean' ? { readOnly: input.readOnly } : {}),
      ...(typeof input.watermarkEnabled === 'boolean' ? { watermarkEnabled: input.watermarkEnabled } : {}),
      ...(input.watermarkText !== undefined ? { watermarkText: input.watermarkText ? String(input.watermarkText).slice(0, 500) : null } : {}),
      updatedById: user.sub,
    }});
    await this.notifications.createOfficeNotification({ userId: user.sub, orgId: user.org_id, category: 'compliance', title: 'Office policy updated', body: 'The document Office policy was updated.', resourceType: 'FILE', resourceId: fileId }).catch(() => undefined);
    await this.auditOfficeEvent(user, 'OFFICE_POLICY_UPDATED', fileId, {
      changes: Object.fromEntries(Object.entries(input).filter(([key]) => key !== 'watermarkText' || input.watermarkText !== undefined)),
      previous: { allowExport: current.allowExport, allowCopy: current.allowCopy, allowOffline: current.allowOffline, readOnly: current.readOnly, watermarkEnabled: current.watermarkEnabled, watermarkText: current.watermarkText },
      next: { allowExport: policy.allowExport, allowCopy: policy.allowCopy, allowOffline: policy.allowOffline, readOnly: policy.readOnly, watermarkEnabled: policy.watermarkEnabled, watermarkText: policy.watermarkText },
    });
    return { ...policy, createdAt: policy.createdAt.toISOString(), updatedAt: policy.updatedAt.toISOString() };
  }


  /** Resolve an Office-compatible extension from file metadata + optional bytes. */
  private resolveOfficeExtension(file: { name?: string | null; extension?: string | null; mimeType?: string | null }, bytes?: Buffer): string {
    const fromField = String(file.extension ?? '').replace(/^\./, '').toLowerCase();
    if (fromField) return fromField;
    const name = String(file.name ?? '');
    const fromName = name.includes('.') ? name.split('.').pop()!.toLowerCase() : '';
    if (fromName && fromName.length <= 8) return fromName;
    const mime = String(file.mimeType ?? '').toLowerCase();
    if (mime.includes('presentationml') || mime.includes('powerpoint') || mime.includes('opendocument.presentation')) return mime.includes('opendocument') ? 'odp' : 'pptx';
    if (mime.includes('wordprocessingml') || mime.includes('msword') || mime.includes('opendocument.text')) return mime.includes('opendocument') ? 'odt' : mime.includes('msword') && !mime.includes('openxml') ? 'doc' : 'docx';
    if (mime.includes('spreadsheetml') || mime.includes('excel') || mime.includes('opendocument.spreadsheet') || mime === 'text/csv') {
      if (mime === 'text/csv') return 'csv';
      return mime.includes('opendocument') ? 'ods' : mime.includes('excel') && !mime.includes('openxml') ? 'xls' : 'xlsx';
    }
    if (mime.includes('vnd.imkan')) return 'imkan';
    // Sniff OOXML zip packages when metadata is missing/wrong
    if (bytes && bytes.length > 4 && bytes[0] === 0x50 && bytes[1] === 0x4b) {
      const head = bytes.subarray(0, Math.min(bytes.length, 8192)).toString('utf8');
      if (head.includes('ppt/presentation.xml') || head.includes('presentationml')) return 'pptx';
      if (head.includes('word/document.xml') || head.includes('wordprocessingml')) return 'docx';
      if (head.includes('xl/workbook.xml') || head.includes('spreadsheetml')) return 'xlsx';
    }
    return '';
  }

  private isBootstrapableOfficeExtension(extension: string): boolean {
    return ['docx', 'xlsx', 'pptx', 'doc', 'xls', 'ppt', 'docm', 'xlsm', 'pptm', 'odt', 'ods', 'odp', 'rtf', 'pps', 'ppsx', 'txt', 'csv', 'imkan'].includes(extension);
  }

  private importFileNameFor(file: { name?: string | null }, extension: string): string {
    const base = String(file.name || 'document').replace(/\.[A-Za-z0-9]{1,8}$/, '');
    const ext = extension.replace(/^\./, '').toLowerCase();
    // Never remap legacy binary formats (doc/xls/ppt) to OOXML names: that made
    // conversion fail and previously opened a silent blank shell.
    return `${base}.${ext}`;
  }

  private unsupportedFormatError(extension: string): ConflictException {
    const ext = extension.replace(/^\./, '').toLowerCase() || 'unknown';
    const target = ext === 'xls' ? 'XLSX' : ext === 'ppt' || ext === 'pps' || ext === 'ppsx' ? 'PPTX' : 'DOCX';
    return new ConflictException({
      message: `OFFICE_UNSUPPORTED_FORMAT: Legacy format .${ext} is not supported for editing yet and will not be opened as a blank document. Please save as ${target} and reopen. Your original file is unchanged.`,
      code: 'OFFICE_UNSUPPORTED_FORMAT',
    });
  }

  private async bootstrapOfficeDocumentFromStorage(user: AccessTokenPayload, file: any, fileId: string, label: string) {
    const version = await this.prisma.fileVersion.findFirst({
      where: { fileId, orgId: user.org_id, status: 'ACTIVE' },
      orderBy: { versionNumber: 'desc' },
      include: { storageObject: true },
    });
    const storageKey = version?.storageObject?.storageKey ?? file.storageKey;
    if (!storageKey) {
      throw new ConflictException('No active file bytes are available to open this document in IMKAN Office');
    }
    let bytes: Buffer;
    try {
      bytes = await this.storage.readStoredObject(storageKey);
    } catch {
      throw new ConflictException('Stored file content could not be read for IMKAN Office');
    }
    if (!bytes?.length) {
      throw new ConflictException('This file is empty and cannot be opened in IMKAN Office');
    }
    let extension = this.resolveOfficeExtension(file, bytes);
    await this.assertExternalOfficeFormatAllowed(user, extension);
    if (!this.isBootstrapableOfficeExtension(extension)) {
      throw this.unsupportedFormatError(extension);
    }
    if (extension === 'imkan') {
      // Native JSON payload stored as bytes (IMKAN schema or Univer engine)
      try {
        const parsed = JSON.parse(bytes.toString('utf8'));
        const content = this.normalizeOfficeContent(parsed);
        const type = this.normalizeType((content as any)?.type);
        const document = await this.prisma.officeDocument.create({
          data: { orgId: user.org_id, fileId, type: type as OfficeDocumentType, nativeFormat: TYPE_TO_FORMAT[type], content: content as Prisma.InputJsonValue },
        });
        await this.prisma.officeDocumentVersion.create({
          data: { orgId: user.org_id, documentId: document.id, fileId, versionNumber: 1, revision: document.revision, type: document.type, content: content as Prisma.InputJsonValue, contentHash: computeOfficeContentHash(content), label, createdById: user.sub },
        });
        return document;
      } catch (e: any) {
        // Never substitute a blank shell for unreadable native content.
        throw new ConflictException({ message: `OFFICE_CONVERSION_FAILED: This IMKAN Office file could not be read (${e?.message || 'invalid native content'}), so it was not opened as a blank document. Your original file is unchanged.`, code: 'OFFICE_CONVERSION_FAILED' });
      }
    }
    // Convertible today: OOXML + CSV/TXT. Legacy binary (doc/xls/ppt), macro and
    // OpenDocument formats fail loudly instead of opening a blank document.
    if (!['docx', 'xlsx', 'pptx', 'csv', 'txt'].includes(extension)) {
      throw this.unsupportedFormatError(extension);
    }
    let imported: OfficeImportResult;
    try {
      imported = await this.conversion.import(bytes, this.importFileNameFor(file, extension));
    } catch (error: any) {
      // Conversion failure must never open (or persist) a blank document.
      console.warn(`[Office] conversion failed for ${fileId} (.${extension}): ${error?.message || error}`);
      if (String(error?.message || '').includes('OFFICE_UNSUPPORTED_FORMAT')) throw this.unsupportedFormatError(extension);
      throw new ConflictException({ message: `OFFICE_CONVERSION_FAILED: This .${extension} file could not be converted (${error?.message || 'conversion error'}), so it was not opened as a blank document. Your original file is unchanged.`, code: 'OFFICE_CONVERSION_FAILED' });
    }
    const content = this.normalizeOfficeContent(imported.content);
    const document = await this.prisma.officeDocument.create({
      data: {
        orgId: user.org_id,
        fileId,
        type: imported.type as OfficeDocumentType,
        nativeFormat: TYPE_TO_FORMAT[imported.type],
        content: content as Prisma.InputJsonValue,
      },
    });
    await this.prisma.officeDocumentVersion.create({
      data: {
        orgId: user.org_id,
        documentId: document.id,
        fileId,
        versionNumber: 1,
        revision: document.revision,
        type: document.type,
        content: content as Prisma.InputJsonValue,
        contentHash: computeOfficeContentHash(content),
        label,
        createdById: user.sub,
      },
    });
    await this.auditOfficeEvent(user, 'OFFICE_DOCUMENT_INITIALIZED_FROM_FILE', fileId, {
      documentId: document.id,
      sourceFileVersionId: version?.id,
      sourceFormat: extension,
    });
    return document;
  }

  private async getAuthorizedFile(user: AccessTokenPayload, fileId: string, write = false) {
    const file = await this.prisma.file.findFirst({
      where: { id: fileId, orgId: user.org_id, deletedAt: null, status: FileStatus.ACTIVE },
      include: { folder: { select: { teamFolderId: true } } },
    });
    if (!file) throw new NotFoundException('File not found');
    const resource = { orgId: file.orgId, ownerId: file.ownerId, teamFolderId: file.folder?.teamFolderId ?? null };
    if (!this.permissions.canRead(user, resource) || (write && !this.permissions.canWrite(user, resource))) {
      throw new ForbiddenException(write ? 'You do not have permission to edit this file' : 'You do not have permission to open this file');
    }
    return file;
  }

  private officeTypeFromExtension(extension: string): OfficeType | null {
    const ext = String(extension || '').replace(/^\./, '').toLowerCase();
    if (['xlsx', 'xls', 'xlsm', 'ods', 'csv'].includes(ext)) return 'SHEET';
    if (['pptx', 'ppt', 'pptm', 'odp', 'pps', 'ppsx'].includes(ext)) return 'SHOW';
    if (['docx', 'doc', 'docm', 'odt', 'rtf', 'txt', 'imkan'].includes(ext)) return 'WRITER';
    return null;
  }

  private normalizeType(value: unknown): OfficeType {
    const type = String(value ?? '').toUpperCase();
    if (type === 'WRITER' || type === 'SHEET' || type === 'SHOW') return type;
    throw new ForbiddenException('Unsupported Office document type');
  }

  async createImported(user: AccessTokenPayload, result: OfficeImportResult, folderId: string | null) {
    const type = result.type;
    const content = this.normalizeOfficeContent(result.content);
    const bytes = Buffer.from(JSON.stringify(content), 'utf8');
    const file = await this.files.createFileFromBytes(user, { folderId, name: `${result.title}.imkan`, mimeType: MIME_BY_TYPE[type], extension: 'imkan', bytes });
    const document = await this.prisma.officeDocument.create({ data: { orgId: user.org_id, fileId: file.file_id, type: type as OfficeDocumentType, nativeFormat: TYPE_TO_FORMAT[type], content: content as Prisma.InputJsonValue } });
    await this.prisma.officeDocumentVersion.create({ data: { orgId: user.org_id, documentId: document.id, fileId: file.file_id, versionNumber: 1, revision: document.revision, type: document.type, content: content as Prisma.InputJsonValue, contentHash: computeOfficeContentHash(content), label: `Imported ${result.sourceFormat.toUpperCase()}`, createdById: user.sub } });
    return { ...this.toState(document), importedFrom: result.sourceFormat };
  }

  /** Exports the current native Office state for a Template publish operation.
   * This is intentionally separate from user-facing export policy: publishing
   * an edited template is an internal template lifecycle operation, not a
   * WorkDrive file export. The caller must still prove template ownership and
   * source-template linkage before persisting the snapshot.
   */
  async exportCurrentForTemplate(user: AccessTokenPayload, fileId: string) {
    const policy = await this.getOfficePolicy(user, fileId);
    if (policy.readOnly) throw new ForbiddenException('Office document is read-only by policy');
    const document = await this.open(user, fileId);
    const format = document.type === 'WRITER' ? 'docx' : document.type === 'SHEET' ? 'xlsx' : 'pptx';
    const result = await this.conversion.export(document.type as OfficeType, document.content, format);
    return {
      ...result,
      format,
      revision: document.revision,
      sourceTemplateId: document.sourceTemplateId ?? null,
      sourceTemplateVersionId: document.sourceTemplateVersionId ?? null,
      documentId: document.id,
    };
  }

  /**
   * Shared export core: policy + DLP + tenant-scoped open + audit +
   * notification run exactly once whichever wire format the caller
   * picks. Returns the raw bytes; see exportFile (base64 JSON, kept for
   * existing clients/internal callers) and exportFileDownload (binary).
   */
  async exportFileDownload(user: AccessTokenPayload, fileId: string, format: 'docx'|'xlsx'|'pptx'|'csv'|'txt'|'odt'|'ods'|'odp'|'pdf') {
    const policy = await this.getOfficePolicy(user, fileId);
    if (!policy.allowExport) throw new ForbiddenException('Export is disabled by Office policy');
    await this.dlp.assertAllowed(user, fileId, 'DOWNLOAD');
    const document = await this.open(user, fileId);
    const result = await this.conversion.export(document.type as OfficeType, document.content, format);
    await this.auditOfficeEvent(user, 'OFFICE_EXPORT', fileId, { format, filename: result.filename, bytes: result.buffer.byteLength });
    await this.notifications.createOfficeNotification({ userId: user.sub, orgId: user.org_id, category: 'exports', title: 'Office export completed', body: `${result.filename} was exported as ${format.toUpperCase()}.`, resourceType: 'FILE', resourceId: fileId }).catch(() => undefined);
    return { filename: result.filename, mimeType: result.mimeType, buffer: result.buffer };
  }

  async exportFile(user: AccessTokenPayload, fileId: string, format: 'docx'|'xlsx'|'pptx'|'csv'|'txt'|'odt'|'ods'|'odp'|'pdf') {
    const result = await this.exportFileDownload(user, fileId, format);
    return { filename: result.filename, mimeType: result.mimeType, dataBase64: result.buffer.toString('base64') };
  }

  /**
   * Completes the Template -> File -> OfficeDocument lifecycle for a file
   * created from a template snapshot. The original file bytes remain the
   * canonical FileVersion while the native Office state becomes the editable
   * representation used by Writer/Sheet/Show sessions.
   */
  async initializeFromTemplateFile(
    user: AccessTokenPayload,
    fileId: string,
    sourceTemplateId: string,
    sourceTemplateVersionId: string,
  ): Promise<OfficeDocumentState> {
    const file = await this.getAuthorizedFile(user, fileId, true);
    const existing = await this.prisma.officeDocument.findUnique({ where: { fileId } });

    const version = await this.prisma.fileVersion.findFirst({
      where: { fileId, orgId: user.org_id },
      orderBy: { versionNumber: 'desc' },
      include: { storageObject: true },
    });
    const extension = (file.extension ?? version?.extension ?? '').replace(/^\./, '').toLowerCase();
    if (!version?.storageObject?.storageKey || !['docx', 'xlsx', 'pptx'].includes(extension)) {
      throw new ConflictException('Template output is not a supported IMKAN Office format');
    }

    const bytes = await this.storage.readStoredObject(version.storageObject.storageKey);
    if (!bytes.length) throw new ConflictException('The template working copy has no content in storage');
    const imported = await this.conversion.import(bytes, file.name);
    const expectedType = extension === 'docx' ? OfficeDocumentType.WRITER : extension === 'xlsx' ? OfficeDocumentType.SHEET : OfficeDocumentType.SHOW;
    if (imported.type !== expectedType) {
      throw new ConflictException(`Template format ${extension.toUpperCase()} was imported as ${String(imported.type)} instead of ${expectedType}`);
    }
    const content = this.normalizeOfficeContent(imported.content);
    const document = existing
      ? await this.prisma.officeDocument.update({
          where: { id: existing.id },
          data: {
            type: imported.type as OfficeDocumentType,
            nativeFormat: TYPE_TO_FORMAT[imported.type],
            content: content as Prisma.InputJsonValue,
            sourceTemplateId,
            sourceTemplateVersionId,
          },
        })
      : await this.prisma.officeDocument.create({
          data: {
            orgId: user.org_id,
            fileId,
            type: imported.type as OfficeDocumentType,
            nativeFormat: TYPE_TO_FORMAT[imported.type],
            content: content as Prisma.InputJsonValue,
            sourceTemplateId,
            sourceTemplateVersionId,
          },
        });
    const versionNumber = existing
      ? ((await this.prisma.officeDocumentVersion.findFirst({ where: { documentId: document.id }, orderBy: { versionNumber: 'desc' }, select: { versionNumber: true } }))?.versionNumber ?? 0) + 1
      : 1;
    await this.prisma.officeDocumentVersion.create({ data: { orgId: user.org_id, documentId: document.id, fileId, versionNumber, revision: document.revision, type: document.type, content: content as Prisma.InputJsonValue, contentHash: computeOfficeContentHash(content), label: existing ? 'Template re-initialization' : 'Template initialization', createdById: user.sub } });
    await this.prisma.auditLog.create({
      data: {
        orgId: user.org_id,
        actorId: user.sub,
        action: 'OFFICE_DOCUMENT_INITIALIZED_FROM_TEMPLATE',
        resourceType: 'OFFICE_DOCUMENT',
        resourceId: document.id,
        metadata: { fileId, sourceTemplateId, sourceTemplateVersionId, sourceFileVersionId: version.id },
      },
    });
    return this.toState(document);
  }

  async getWorkDriveContext(user: AccessTokenPayload, fileId: string) {
    const file = await this.getAuthorizedFile(user, fileId, false);
    const [full, shares, canWrite] = await Promise.all([
      this.prisma.file.findFirst({
      where: { id: fileId, orgId: user.org_id, deletedAt: null, status: FileStatus.ACTIVE },
      include: {
        folder: { select: { id: true, name: true, parentId: true, teamFolderId: true } },
        versions: {
          orderBy: { versionNumber: 'desc' },
          take: 20,
          include: { uploadedBy: { select: { id: true, name: true, email: true, avatarUrl: true } } },
        },
        officeDocument: { select: { revision: true, updatedAt: true, nativeFormat: true, type: true } },
      },
      }),
      this.prisma.fileShare.count({
        where: { fileId, orgId: user.org_id, status: 'ACTIVE', OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
      }),
      this.canWriteFile(user, fileId),
    ]);
    if (!full) throw new NotFoundException('File not found');
    const currentVersion = full.versions[0] ?? null;
    return {
      file: { id: file.id, name: file.name, originalName: file.originalName, extension: file.extension, mimeType: file.mimeType, size: Number(file.size), updatedAt: file.updatedAt.toISOString(), ownerId: file.ownerId },
      location: full.folder ? { id: full.folder.id, name: full.folder.name, parentId: full.folder.parentId, teamFolderId: full.folder.teamFolderId } : null,
      permissions: { canRead: true, canWrite },
      sharing: { activeShareCount: shares },
      office: full.officeDocument ? { type: full.officeDocument.type, nativeFormat: full.officeDocument.nativeFormat, revision: full.officeDocument.revision, updatedAt: full.officeDocument.updatedAt.toISOString() } : null,
      currentVersion: currentVersion ? { id: currentVersion.id, versionNumber: currentVersion.versionNumber, status: currentVersion.status, size: Number(currentVersion.size), mimeType: currentVersion.mimeType, sha256Hash: currentVersion.sha256Hash, createdAt: currentVersion.createdAt.toISOString(), uploadedBy: currentVersion.uploadedBy } : null,
      versions: full.versions.map(v => ({ id: v.id, versionNumber: v.versionNumber, status: v.status, size: Number(v.size), mimeType: v.mimeType, sha256Hash: v.sha256Hash, createdAt: v.createdAt.toISOString(), uploadedBy: v.uploadedBy })),
    };
  }

  private async assertExternalOfficeFormatAllowed(user: AccessTokenPayload, extension: string) {
    const column = extension === 'docx' || extension === 'doc' || extension === 'odt'
      ? 'allow_non_zoho_writer'
      : extension === 'xlsx' || extension === 'xls' || extension === 'csv' || extension === 'ods'
        ? 'allow_non_zoho_sheet'
        : extension === 'pptx' || extension === 'ppt' || extension === 'odp'
          ? 'allow_non_zoho_show'
          : null;
    if (!column) return;
    try {
      const rows = await this.prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(
        `SELECT ${column} AS allowed FROM admin_console_settings WHERE org_id=? LIMIT 1`,
        user.org_id,
      );
      if (rows[0] && Number(rows[0].allowed) === 0) {
        throw new ForbiddenException('Editing this file type in IMKAN Office is disabled by organization policy');
      }
    } catch (error) {
      if (error instanceof ForbiddenException) throw error;
    }
  }

  private async canWriteFile(user: AccessTokenPayload, fileId: string) {
    const file = await this.prisma.file.findFirst({ where: { id: fileId, orgId: user.org_id, deletedAt: null, status: FileStatus.ACTIVE }, include: { folder: { select: { teamFolderId: true } } } });
    if (!file) return false;
    const resource = { orgId: file.orgId, ownerId: file.ownerId, teamFolderId: file.folder?.teamFolderId ?? null };
    return this.permissions.canWrite(user, resource);
  }

  async createOfficeCopy(user: AccessTokenPayload, fileId: string, mode: 'OPEN' | 'CONVERT' = 'CONVERT') {
    const source = await this.getAuthorizedFile(user, fileId);
    const extension = (source.extension ?? '').replace(/^\./, '').toLowerCase();
    if (extension === 'imkan' || String(source.mimeType ?? '').toLowerCase().startsWith('application/vnd.imkan.')) {
      const existing = await this.open(user, fileId);
      return { fileId, document: existing, created: false, mode };
    }
    await this.assertExternalOfficeFormatAllowed(user, extension);
    if (!['docx', 'doc', 'odt', 'rtf', 'txt', 'xlsx', 'xls', 'ods', 'csv', 'pptx', 'ppt', 'odp'].includes(extension)) {
      throw new NotFoundException('This file format cannot be opened or converted in IMKAN Office');
    }

    const version = await this.prisma.fileVersion.findFirst({
      where: { fileId, orgId: user.org_id, status: 'ACTIVE' },
      orderBy: { versionNumber: 'desc' },
      include: { storageObject: true },
    });
    const storageKey = version?.storageObject?.storageKey ?? source.storageKey;
    if (!storageKey) throw new NotFoundException('No active file version is available');
    const bytes = await this.storage.readStoredObject(storageKey);
    const imported = await this.conversion.import(bytes, source.name);
    const folderId = source.folderId ?? null;
    const base = imported.title.replace(/\.[^.]+$/, '').trim() || 'Document';
    const suffix = mode === 'OPEN' ? ' - Editable Copy' : ' - IMKAN Office';
    const targetName = `${base}${suffix}.imkan`;
    const created = await this.createImported(user, { ...imported, title: `${base}${suffix}` }, folderId);
    await this.auditOfficeEvent(user, mode === 'OPEN' ? 'OFFICE_EDITABLE_COPY_CREATED' : 'OFFICE_CONVERSION_CREATED', created.fileId, {
      sourceFileId: fileId, sourceFormat: imported.sourceFormat, mode, sourceName: source.name, targetName,
    });
    return { fileId: created.fileId, document: created, created: true, mode, sourceFileId: fileId, sourceFormat: imported.sourceFormat };
  }

  async open(user: AccessTokenPayload, fileId: string): Promise<OfficeDocumentState> {
    const file = await this.getAuthorizedFile(user, fileId);
    let document = await this.prisma.officeDocument.findUnique({ where: { fileId } });

    // Bootstrap native Office state from WorkDrive bytes when the file was never
    // opened in IMKAN Office (or template init was interrupted). Prefer a clear
    // ConflictException over a generic 404 so the UI can explain the failure.
    if (!document) {
      document = await this.bootstrapOfficeDocumentFromStorage(
        user,
        file,
        fileId,
        `Initialized from ${this.resolveOfficeExtension(file).toUpperCase() || 'FILE'}`,
      );
    }
    const policy = await this.getOfficePolicy(user, fileId);
    await this.auditOfficeEvent(user, 'OFFICE_OPENED', fileId, { documentId: document.id, type: document.type, revision: document.revision });
    return { ...this.toState(document), policy: { allowExport: policy.allowExport, allowCopy: policy.allowCopy, allowOffline: policy.allowOffline, readOnly: policy.readOnly, watermarkEnabled: policy.watermarkEnabled, watermarkText: policy.watermarkText } } as any;
  }

  async create(user: AccessTokenPayload, input: { name: string; type: OfficeType; folderId?: string | null }): Promise<OfficeDocumentState> {
    const type = this.normalizeType(input.type);
    const content = defaultContent(type);
    const bytes = Buffer.from(JSON.stringify(content), 'utf8');
    const file = await this.files.createFileFromBytes(user, {
      folderId: input.folderId ?? null,
      name: input.name,
      mimeType: MIME_BY_TYPE[type],
      extension: 'imkan',
      bytes,
    });
    const document = await this.prisma.officeDocument.create({
      data: { orgId: user.org_id, fileId: file.file_id, type: type as OfficeDocumentType, nativeFormat: TYPE_TO_FORMAT[type], content: content as Prisma.InputJsonValue },
    });
    await this.prisma.officeDocumentVersion.create({
      data: { orgId: user.org_id, documentId: document.id, fileId: file.file_id, versionNumber: 1, revision: document.revision, type: document.type, content: content as Prisma.InputJsonValue, contentHash: computeOfficeContentHash(content), label: 'Initial version', createdById: user.sub },
    });
    return this.toState(document);
  }

  /**
   * Materializes the native IMKAN Office snapshot as a real WorkDrive FileVersion.
   * The OfficeDocument/OfficeDocumentVersion records remain the semantic editor
   * history, while FileVersion becomes the authoritative WorkDrive byte history.
   */
  private async materializeNativeFileVersion(user: AccessTokenPayload, fileId: string, type: OfficeDocumentType, content: unknown) {
    const bytes = Buffer.from(JSON.stringify(content), 'utf8');
    const contentHash = computeOfficeContentHash(content);
    const versionId = randomUUID();
    const storageKey = this.storage.buildObjectKey(fileId, versionId);
    const existing = await this.prisma.storageObject.findFirst({
      where: { orgId: user.org_id, fileId, status: 'ACTIVE' },
      orderBy: { createdAt: 'desc' },
      select: { bucket: true, region: true },
    });
    if (!existing) throw new NotFoundException('WorkDrive storage object not found for Office file');
    await this.storage.storeObject({
      fileId,
      versionId,
      ownerOrgId: user.org_id,
      storageKey,
      contentType: MIME_BY_TYPE[this.normalizeType(type as unknown as OfficeType)],
    }, bytes);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const latest = await tx.fileVersion.findFirst({ where: { orgId: user.org_id, fileId }, orderBy: { versionNumber: 'desc' }, select: { versionNumber: true } });
        const versionNumber = (latest?.versionNumber ?? 0) + 1;
        const storageObjectId = randomUUID();
        await tx.storageObject.create({ data: { id: storageObjectId, orgId: user.org_id, fileId, storageKey, bucket: existing.bucket, region: existing.region, size: bytes.length, checksum: contentHash } });
        const fileVersion = await tx.fileVersion.create({ data: { id: versionId, orgId: user.org_id, fileId, versionNumber, storageObjectId, size: bytes.length, mimeType: MIME_BY_TYPE[this.normalizeType(type as unknown as OfficeType)], extension: 'imkan', sha256Hash: contentHash, uploadedById: user.sub, status: 'ACTIVE', uploadStatus: 'COMPLETE' } });
        await tx.file.update({ where: { id: fileId }, data: { size: bytes.length, sha256Hash: contentHash, storageKey, storageObjectId, mimeType: MIME_BY_TYPE[this.normalizeType(type as unknown as OfficeType)], extension: 'imkan' } });
        return fileVersion;
      });
    } catch (error) {
      await this.storage.deleteStoredObject(storageKey).catch(() => undefined);
      throw error;
    }
  }

  async save(user: AccessTokenPayload, fileId: string, content: unknown, expectedRevision?: number, sessionId?: string): Promise<OfficeDocumentState> {
    await this.getAuthorizedFile(user, fileId, true);
    const policy = await this.getOfficePolicy(user, fileId);
    if (policy.readOnly) throw new ForbiddenException('Office document is read-only by policy');
    this.assertContentSize(content);
    content = this.normalizeOfficeContent(content);
    let existing = await this.prisma.officeDocument.findUnique({ where: { fileId } });
    if (!existing) {
      // Allow first save from Univer without a prior bootstrap
      const type = this.normalizeType((content as any)?.type ?? 'WRITER');
      existing = await this.prisma.officeDocument.create({
        data: {
          orgId: user.org_id,
          fileId,
          type: type as OfficeDocumentType,
          nativeFormat: TYPE_TO_FORMAT[type],
          content: content as Prisma.InputJsonValue,
        },
      });
      await this.prisma.officeDocumentVersion.create({
        data: {
          orgId: user.org_id,
          documentId: existing.id,
          fileId,
          versionNumber: 1,
          revision: existing.revision,
          type: existing.type,
          content: content as Prisma.InputJsonValue,
          contentHash: computeOfficeContentHash(content),
          label: 'Initial Univer save',
          createdById: user.sub,
        },
      });
      return this.toState(existing);
    }
    if (expectedRevision !== undefined && expectedRevision !== existing.revision) {
      throw new ConflictException({ message: 'The document changed while you were editing it', code: 'OFFICE_REVISION_CONFLICT', revision: existing.revision });
    }
    if ((content as any)?.type === 'WRITER' && existing.type === OfficeDocumentType.WRITER) {
      const current = existing.content as any;
      const incoming = content as any;
      const review = normalizeWriterReview(incoming.review, user.sub);
      if (review.trackChanges) {
        const snapshot = { id: crypto.randomUUID(), revision: existing.revision, title: typeof current?.title === 'string' ? current.title : 'Snapshot', createdAt: new Date().toISOString(), blocks: Array.isArray(current?.blocks) ? current.blocks.slice(0,5000).map(normalizeWriterBlock) : [] };
        review.snapshots = [...review.snapshots, snapshot].slice(-20);
      }
      (content as any).review = review;
    }
    if (sessionId) {
      const session = await this.prisma.officeSession.findFirst({ where: { id: sessionId, orgId: user.org_id, userId: user.sub, fileId, status: OfficeSessionStatus.ACTIVE } });
      if (!session) throw new ForbiddenException('Invalid Office session');
    }
    const baseRevision = existing.revision;
    const contentHash = computeOfficeContentHash(content);
    const txResult = await this.prisma.$transaction(async (tx) => {
      const next = await tx.officeDocument.update({
        where: { fileId },
        data: { content: content as Prisma.InputJsonValue, revision: { increment: 1 } },
      });
      const previous = await tx.officeDocumentVersion.findFirst({ where: { documentId: existing.id }, orderBy: { versionNumber: 'desc' }, select: { versionNumber: true } });
      if (!previous) {
        await tx.officeDocumentVersion.create({ data: { orgId: user.org_id, documentId: existing.id, fileId, versionNumber: 1, revision: existing.revision, type: existing.type, content: existing.content as Prisma.InputJsonValue, contentHash: computeOfficeContentHash(existing.content), label: 'Imported legacy baseline', createdById: user.sub } });
      }
      const versionNumber = (previous?.versionNumber ?? 1) + 1;
      const version = await tx.officeDocumentVersion.create({ data: { orgId: user.org_id, documentId: existing.id, fileId, versionNumber, revision: next.revision, type: next.type, content: content as Prisma.InputJsonValue, contentHash, label: `Revision ${next.revision}`, createdById: user.sub } });
      const operation = await tx.officeOperation.create({
        data: { orgId: user.org_id, fileId, documentId: existing.id, sessionId: sessionId || undefined, userId: user.sub, kind: 'document-save', baseRevision, revision: next.revision, payload: { revision: next.revision, versionId: version.id, versionNumber, contentHash, type: existing.type, savedAt: new Date().toISOString() } as Prisma.InputJsonValue },
      });
      return { next, operation, version };
    });
    const next = txResult.next;
    const operation = txResult.operation;
    const nativeFileVersion = await this.materializeNativeFileVersion(user, fileId, existing.type, content);
    await this.prisma.officeOperation.update({ where: { id: operation.id }, data: { payload: { ...(operation.payload as any), nativeFileVersionId: nativeFileVersion.id, workDriveVersionNumber: nativeFileVersion.versionNumber } as Prisma.InputJsonValue } });
    publishOfficeRealtimeEvent({ fileId, type: 'document-saved', revision: next.revision, operationId: operation.id, userId: user.sub, sessionId });
    await this.auditOfficeEvent(user, 'OFFICE_SAVED', fileId, { revision: next.revision, baseRevision, sessionId: sessionId || null, operationId: operation.id, mode: 'document-save' });
    return this.toState(next);
  }

  async listVersions(user: AccessTokenPayload, fileId: string) {
    await this.getAuthorizedFile(user, fileId, false);
    const [officeVersions, workDriveVersions] = await Promise.all([
      this.prisma.officeDocumentVersion.findMany({
        where: { orgId: user.org_id, fileId },
        orderBy: { versionNumber: 'desc' },
        take: 100,
        select: { id: true, versionNumber: true, revision: true, type: true, contentHash: true, label: true, createdAt: true, createdBy: { select: { id: true, name: true, email: true, avatarUrl: true } } },
      }),
      this.prisma.fileVersion.findMany({
        where: { orgId: user.org_id, fileId, status: 'ACTIVE' },
        orderBy: { versionNumber: 'desc' },
        take: 100,
        select: { id: true, versionNumber: true, size: true, mimeType: true, extension: true, sha256Hash: true, createdAt: true, uploadedBy: { select: { id: true, name: true, email: true, avatarUrl: true } } },
      }),
    ]);
    const byHash = new Map(workDriveVersions.map(v => [v.sha256Hash, v]));
    return officeVersions.map(v => {
      const native = byHash.get(v.contentHash);
      return {
        ...v,
        workDriveVersionId: native?.id ?? null,
        workDriveVersionNumber: native?.versionNumber ?? null,
        workDriveSize: native ? Number(native.size) : null,
        workDriveCreatedAt: native?.createdAt?.toISOString() ?? null,
      };
    });
  }

  async restoreVersion(user: AccessTokenPayload, fileId: string, versionId: string, expectedRevision?: number) {
    await this.getAuthorizedFile(user, fileId, true);
    const policy = await this.getOfficePolicy(user, fileId);
    if (policy.readOnly) throw new ForbiddenException('Office document is read-only by policy');
    const existing = await this.prisma.officeDocument.findUnique({ where: { fileId } });
    if (!existing) throw new NotFoundException('Office document not found');
    if (expectedRevision !== undefined && expectedRevision !== existing.revision) throw new ConflictException({ message: 'The document changed while you were editing it', code: 'OFFICE_REVISION_CONFLICT', revision: existing.revision });
    const source = await this.prisma.officeDocumentVersion.findFirst({ where: { id: versionId, orgId: user.org_id, fileId, documentId: existing.id } });
    if (!source) throw new NotFoundException('Office version not found');
    const content = this.normalizeOfficeContent(source.content);
    const contentHash = computeOfficeContentHash(content);
    const result = await this.prisma.$transaction(async (tx) => {
      const latest = await tx.officeDocumentVersion.findFirst({ where: { documentId: existing.id }, orderBy: { versionNumber: 'desc' }, select: { versionNumber: true, contentHash: true } });
      // Auto-backup: snapshot the current content before overwriting it, unless
      // the newest version already holds exactly this content.
      const currentContent = this.normalizeOfficeContent(existing.content);
      const currentHash = computeOfficeContentHash(currentContent);
      let nextVersionNumber = (latest?.versionNumber ?? existing.revision) + 1;
      let backupVersionId: string | null = null;
      if (latest?.contentHash !== currentHash) {
        const backup = await tx.officeDocumentVersion.create({ data: { orgId: user.org_id, documentId: existing.id, fileId, versionNumber: nextVersionNumber, revision: existing.revision, type: existing.type, content: currentContent as Prisma.InputJsonValue, contentHash: currentHash, label: `Auto-backup before restoring v${source.versionNumber}`, createdById: user.sub } });
        backupVersionId = backup.id;
        nextVersionNumber += 1;
      }
      const next = await tx.officeDocument.update({ where: { fileId }, data: { content: content as Prisma.InputJsonValue, revision: { increment: 1 } } });
      const version = await tx.officeDocumentVersion.create({ data: { orgId: user.org_id, documentId: existing.id, fileId, versionNumber: nextVersionNumber, revision: next.revision, type: next.type, content: content as Prisma.InputJsonValue, contentHash, label: `Restored from v${source.versionNumber}`, createdById: user.sub } });
      const operation = await tx.officeOperation.create({ data: { orgId: user.org_id, fileId, documentId: existing.id, userId: user.sub, kind: 'version-restore', baseRevision: existing.revision, revision: next.revision, payload: { sourceVersionId: source.id, sourceVersionNumber: source.versionNumber, versionId: version.id, backupVersionId, contentHash } as Prisma.InputJsonValue } });
      return { next, version, operation, backupVersionId };
    });
    const nativeFileVersion = await this.materializeNativeFileVersion(user, fileId, existing.type, content);
    await this.prisma.officeOperation.update({ where: { id: result.operation.id }, data: { payload: { ...(result.operation.payload as any), nativeFileVersionId: nativeFileVersion.id, workDriveVersionNumber: nativeFileVersion.versionNumber } as Prisma.InputJsonValue } });
    await this.auditOfficeEvent(user, 'OFFICE_VERSION_RESTORED', fileId, { sourceVersionId: source.id, sourceVersionNumber: source.versionNumber, revision: result.next.revision, versionId: result.version.id, nativeFileVersionId: nativeFileVersion.id, workDriveVersionNumber: nativeFileVersion.versionNumber });
    publishOfficeRealtimeEvent({ fileId, type: 'document-saved', revision: result.next.revision, operationId: result.operation.id, userId: user.sub });
    return this.toState(result.next);
  }

  /** Content of one saved version, for compare-vs-current in the inspector. */
  async getVersionContent(user: AccessTokenPayload, fileId: string, versionId: string) {
    await this.getAuthorizedFile(user, fileId, false);
    const version = await this.prisma.officeDocumentVersion.findFirst({
      where: { id: versionId, orgId: user.org_id, fileId },
      select: { id: true, versionNumber: true, revision: true, type: true, label: true, createdAt: true, content: true, createdBy: { select: { id: true, name: true, email: true } } },
    });
    if (!version) throw new NotFoundException('Office version not found');
    return { ...version, content: this.normalizeOfficeContent(version.content) };
  }

  /**
   * @mention notifications for in-document comments (Writer review / Show).
   * Resolves @name / @email against active org members (same rule as file
   * comments) and creates real WorkDrive notification records. Unmatched
   * mentions are reported honestly instead of pretending delivery.
   */
  async notifyMentions(user: AccessTokenPayload, fileId: string, body: { text?: string; context?: string }) {
    const file = await this.getAuthorizedFile(user, fileId, false);
    const text = String(body?.text || '').slice(0, 4000);
    if (!text.includes('@')) return { notified: 0, mentionedUserIds: [] as string[], unmatched: [] as string[] };
    const memberships = await this.prisma.organizationMembership.findMany({
      where: { organizationId: user.org_id, status: 'ACTIVE' },
      select: { user: { select: { id: true, name: true, email: true } } },
    });
    const members = memberships.map((m) => m.user);
    const lower = text.toLowerCase();
    const mentioned = new Set<string>();
    for (const member of members) {
      const name = member.name?.trim();
      if (name && lower.includes(`@${name.toLowerCase()}`)) mentioned.add(member.id);
      if (member.email && lower.includes(`@${member.email.toLowerCase()}`)) mentioned.add(member.id);
    }
    const tokens = [...text.matchAll(/@([\w.+-]+(?:@[\w-]+\.[\w.]+)?)/g)].map((m) => m[1]);
    const matchedTokens = new Set<string>();
    for (const member of members) {
      if (!mentioned.has(member.id)) continue;
      if (member.name) matchedTokens.add(member.name.toLowerCase());
      if (member.email) matchedTokens.add(member.email.toLowerCase());
    }
    const unmatched = [...new Set(tokens.filter((t) => !matchedTokens.has(t.toLowerCase())))].slice(0, 20);
    const actor = members.find((m) => m.id === user.sub);
    const actorName = actor?.name || actor?.email || 'A collaborator';
    const targets = [...mentioned].filter((id) => id !== user.sub);
    await Promise.all(targets.map((userId) => this.notifications.createOfficeNotification({
      userId,
      orgId: user.org_id,
      category: 'collaboration',
      type: 'MENTION',
      title: 'You were mentioned in an Office comment',
      body: `${actorName} mentioned you in ${file.name}${body?.context ? ` (${String(body.context).slice(0, 80)})` : ''}: ${text.slice(0, 200)}`,
      resourceType: 'FILE',
      resourceId: fileId,
      priority: 'HIGH',
    }).catch(() => undefined)));
    return { notified: targets.length, mentionedUserIds: targets, unmatched };
  }


  async openSession(user: AccessTokenPayload, fileId: string) {
    let document: OfficeDocumentState;
    try {
      document = await this.open(user, fileId);
    } catch (error) {
      // Race: template/working-copy may hit session before OfficeDocument exists.
      // Retry bootstrap from storage once, then rethrow the original error.
      try {
        const file = await this.getAuthorizedFile(user, fileId, true);
        const existing = await this.prisma.officeDocument.findUnique({ where: { fileId } });
        if (existing) {
          document = this.toState(existing);
        } else {
          const persisted = await this.bootstrapOfficeDocumentFromStorage(
            user,
            file,
            fileId,
            'Recovered during Office session open',
          );
          document = this.toState(persisted);
        }
      } catch (recoveryError) {
        // Prefer the recovery message when it is more specific than a bare 404.
        if (recoveryError instanceof ConflictException || recoveryError instanceof ForbiddenException) throw recoveryError;
        throw error;
      }
    }
    const session = await this.prisma.officeSession.create({
      data: { orgId: user.org_id, fileId, documentId: document.id, userId: user.sub, type: document.type as OfficeDocumentType },
    });
    await this.auditOfficeEvent(user, 'OFFICE_SESSION_OPENED', fileId, { sessionId: session.id, documentId: document.id, type: document.type });
    return { sessionId: session.id, document };
  }

  async closeSession(user: AccessTokenPayload, sessionId: string) {
    const session = await this.prisma.officeSession.findFirst({ where: { id: sessionId, orgId: user.org_id, userId: user.sub, status: OfficeSessionStatus.ACTIVE } });
    if (!session) throw new NotFoundException('Office session not found');
    await this.prisma.officeSession.update({ where: { id: session.id }, data: { status: OfficeSessionStatus.CLOSED, closedAt: new Date() } });
    await this.prisma.officePresence.updateMany({ where: { sessionId: session.id }, data: { status: 'IDLE', lastSeenAt: new Date() } });
    publishOfficeRealtimeEvent({ fileId: session.fileId, type: 'presence-changed', userId: user.sub, sessionId: session.id, status: 'IDLE' });
    await this.auditOfficeEvent(user, 'OFFICE_SESSION_CLOSED', session.fileId, { sessionId: session.id });
    return { ok: true };
  }

  async touchSession(user: AccessTokenPayload, sessionId: string) {
    const session = await this.prisma.officeSession.findFirst({ where: { id: sessionId, orgId: user.org_id, userId: user.sub, status: OfficeSessionStatus.ACTIVE } });
    if (!session) throw new NotFoundException('Office session not found');
    await this.prisma.officeSession.update({ where: { id: session.id }, data: { lastActivityAt: new Date() } });
    return { ok: true };
  }

  async listPresence(user: AccessTokenPayload, fileId: string) {
    await this.getAuthorizedFile(user, fileId, false);
    const cutoff = new Date(Date.now() - PRESENCE_STALE_MS);
    await this.prisma.officePresence.updateMany({ where: { orgId: user.org_id, fileId, lastSeenAt: { lt: cutoff }, status: 'ACTIVE' }, data: { status: 'IDLE' } });
    return this.prisma.officePresence.findMany({
      where: { orgId: user.org_id, fileId, status: { in: ['ACTIVE', 'IDLE'] }, lastSeenAt: { gte: cutoff } },
      include: { user: { select: { id: true, name: true, email: true, avatarUrl: true } } },
      orderBy: { lastSeenAt: 'desc' },
    });
  }

  async heartbeatPresence(user: AccessTokenPayload, sessionId: string, input?: { cursor?: unknown; selection?: unknown; status?: 'ACTIVE'|'IDLE' }) {
    const session = await this.prisma.officeSession.findFirst({ where: { id: sessionId, orgId: user.org_id, userId: user.sub, status: OfficeSessionStatus.ACTIVE } });
    if (!session) throw new NotFoundException('Office session not found');
    const safe = (v: unknown) => { try { const bytes = Buffer.byteLength(JSON.stringify(v ?? null), 'utf8'); return bytes <= 16_384 ? v : undefined; } catch { return undefined; } };
    const presence = await this.prisma.officePresence.upsert({
      where: { sessionId },
      create: { orgId: user.org_id, fileId: session.fileId, sessionId, userId: user.sub, cursor: safe(input?.cursor) as Prisma.InputJsonValue | undefined, selection: safe(input?.selection) as Prisma.InputJsonValue | undefined, status: input?.status === 'IDLE' ? 'IDLE' : 'ACTIVE' },
      update: { cursor: safe(input?.cursor) as Prisma.InputJsonValue | undefined, selection: safe(input?.selection) as Prisma.InputJsonValue | undefined, status: input?.status === 'IDLE' ? 'IDLE' : 'ACTIVE', lastSeenAt: new Date() },
    });
    publishOfficeRealtimeEvent({ fileId: session.fileId, type: 'presence-cursor', userId: user.sub, sessionId: session.id, status: presence.status, cursor: safe(input?.cursor), selection: safe(input?.selection) });
    return presence;
  }

  async applyWriterOperation(user: AccessTokenPayload, fileId: string, input: { opId: string; baseRevision: number; patches: Array<{ op: 'set' | 'delete'; path: string; value?: unknown }>; sessionId?: string }) {
    await this.getAuthorizedFile(user, fileId, true);
    const existing = await this.prisma.officeDocument.findUnique({ where: { fileId } });
    if (!existing || existing.type !== OfficeDocumentType.WRITER) throw new NotFoundException('Writer document not found');
    return this.applyOfficeOperation(user, fileId, input, 'WRITER');
  }

  async applyOfficeOperation(user: AccessTokenPayload, fileId: string, input: { opId: string; baseRevision: number; patches: Array<{ op: 'set' | 'delete'; path: string; value?: unknown }>; sessionId?: string; clientId?: string; sequence?: number }, expectedType?: OfficeDocumentType | 'WRITER' | 'SHEET' | 'SHOW') {
    await this.getAuthorizedFile(user, fileId, true);
    const policy = await this.getOfficePolicy(user, fileId);
    if (policy.readOnly) throw new ForbiddenException('Office document is read-only by policy');
    if (!input?.opId || !Array.isArray(input.patches) || input.patches.length > 200) throw new ConflictException({ message: 'Invalid Office operation', code: 'OFFICE_OPERATION_INVALID' });
    if (input.sessionId) {
      const session = await this.prisma.officeSession.findFirst({ where: { id: input.sessionId, orgId: user.org_id, userId: user.sub, fileId, status: OfficeSessionStatus.ACTIVE } });
      if (!session) throw new ForbiddenException('Invalid Office session');
    }
    const recentOperations = await this.prisma.officeOperation.findMany({ where: { orgId: user.org_id, fileId }, orderBy: { revision: 'desc' }, take: 200 });
    const previousOperation = findDuplicateOperation(recentOperations, input.opId);
    if (previousOperation) return { document: await this.open(user, fileId), operationId: previousOperation.id, opId: input.opId, revision: previousOperation.revision, acknowledged: true };

    // Phase 45 operation-engine identity/order guard. sequence is monotonic per client/session.
    if (input.clientId && typeof input.sequence === 'number' && Number.isInteger(input.sequence) && input.sequence >= 0) {
      const clientOperations = await this.prisma.officeOperation.findMany({ where: { orgId: user.org_id, fileId, sessionId: input.sessionId || undefined }, orderBy: { revision: 'desc' }, take: 200 });
      const outOfOrder = isOutOfOrderSequence(clientOperations, input.clientId, input.sequence);
      if (outOfOrder) {
        throw new ConflictException({ message: 'Out-of-order Office operation', code: 'OFFICE_OPERATION_OUT_OF_ORDER', revision: outOfOrder.revision, sequence: outOfOrder.sequence });
      }
    }

    const baseRevision = Number(input.baseRevision);
    if (!Number.isInteger(baseRevision) || baseRevision < 0) throw new ConflictException({ message: 'Invalid Office operation revision', code: 'OFFICE_OPERATION_REVISION' });
    const allowedPrefixFor = (type: OfficeDocumentType) => type === OfficeDocumentType.WRITER ? ['/','/blocksById/','/blockOrder'] : type === OfficeDocumentType.SHEET ? ['/sheetsById/','/sheetOrder','/activeSheet','/title','/automation'] : ['/slidesById/','/slideOrder','/activeSlide','/theme','/title','/masters','/sections','/comments','/automation'];
    const maxAttempts = 4;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const existing = await this.prisma.officeDocument.findUnique({ where: { fileId } });
      if (!existing) throw new NotFoundException('Office document not found');
      if (expectedType && String(existing.type) !== String(expectedType)) throw new NotFoundException(`${String(expectedType).toLowerCase()} document not found`);
      if (baseRevision > existing.revision) throw new ConflictException({ message: 'Invalid Office operation revision', code: 'OFFICE_OPERATION_REVISION', revision: existing.revision });
      const allowedPrefix = allowedPrefixFor(existing.type);
      const safePatches = input.patches.filter(p => p && (p.op === 'set' || p.op === 'delete') && typeof p.path === 'string' && p.path.length <= 800 && allowedPrefix.some(prefix => p.path === prefix || p.path.startsWith(prefix))).slice(0, 200);
      if (!safePatches.length) throw new ConflictException({ message: 'Empty Office operation', code: 'OFFICE_OPERATION_EMPTY' });

      // Transform/merge: path-disjoint edits commute, while overlapping edits require explicit conflict resolution.
      let transformedPatches = safePatches;
      if (baseRevision < existing.revision) {
        const concurrent = await this.prisma.officeOperation.findMany({ where: { orgId: user.org_id, fileId, revision: { gt: baseRevision } }, orderBy: { revision: 'asc' }, take: 200 });
        if (findConcurrentOverlap(concurrent, safePatches)) {
          throw new ConflictException({ message: 'Office operation overlaps a newer edit', code: 'OFFICE_OPERATION_CONFLICT', revision: existing.revision, opId: input.opId, requiresRebase: true });
        }
      }
      const nextContent = this.applyOfficeOperationPatches(existing.content as any, transformedPatches);
      const normalized = this.normalizeOfficeContent(nextContent);
      this.assertContentSize(normalized);
      const committed = await this.prisma.$transaction(async (tx) => {
        const updated = await tx.officeDocument.updateMany({ where: { fileId, revision: existing.revision }, data: { content: normalized as Prisma.InputJsonValue, revision: { increment: 1 } } });
        if (!updated.count) return null;
        const next = await tx.officeDocument.findUnique({ where: { fileId } });
        if (!next) return null;
        const previousVersion = await tx.officeDocumentVersion.findFirst({
          where: { documentId: existing.id },
          orderBy: { versionNumber: 'desc' },
          select: { versionNumber: true },
        });
        const contentHash = computeOfficeContentHash(normalized);
        const versionNumber = (previousVersion?.versionNumber ?? existing.revision) + 1;
        const version = await tx.officeDocumentVersion.create({
          data: {
            orgId: user.org_id,
            documentId: existing.id,
            fileId,
            versionNumber,
            revision: next.revision,
            type: next.type,
            content: normalized as Prisma.InputJsonValue,
            contentHash,
            label: `Operation revision ${next.revision}`,
            createdById: user.sub,
          },
        });
        const operation = await tx.officeOperation.create({ data: {
          orgId: user.org_id, fileId, documentId: existing.id, sessionId: input.sessionId || undefined, userId: user.sub,
          kind: `${String(existing.type).toLowerCase()}-operation`, baseRevision: existing.revision, revision: next.revision,
          payload: { opId: input.opId, patches: transformedPatches, revision: next.revision, versionId: version.id, versionNumber, contentHash, type: existing.type, clientId: input.clientId || null, sequence: Number.isInteger(input.sequence) ? input.sequence : null, transformedFromRevision: baseRevision, ordering: 'revision', engine: 'path-ot-v1' } as Prisma.InputJsonValue,
        }});
        return { next, operation, version };
      });
      if (!committed) continue; // another operation won the revision; retry against the new head.
      publishOfficeRealtimeEvent({ fileId, type: 'document-saved', revision: committed.next.revision, operationId: committed.operation.id, userId: user.sub, sessionId: input.sessionId });
      await this.auditOfficeEvent(user, 'OFFICE_OPERATION_APPLIED', fileId, { operationId: committed.operation.id, opId: input.opId, revision: committed.next.revision, versionId: committed.version.id, versionNumber: committed.version.versionNumber, contentHash: committed.version.contentHash, baseRevision, patchCount: transformedPatches.length, transformed: baseRevision < existing.revision, sessionId: input.sessionId || null, clientId: input.clientId || null, sequence: Number.isInteger(input.sequence) ? input.sequence : null });
      return { document: this.toState(committed.next), operationId: committed.operation.id, opId: input.opId, revision: committed.next.revision, acknowledged: true, transformed: baseRevision < existing.revision, transformedFromRevision: baseRevision };
    }
    throw new ConflictException({ message: 'Office operation could not be ordered safely; retry against latest revision', code: 'OFFICE_OPERATION_RETRY', revision: (await this.prisma.officeDocument.findUnique({ where: { fileId } }))?.revision });
  }

  private officePatchPathsOverlap(a: string, b: string) {
    return officePatchPathsOverlap(a, b);
  }

  private applyOfficeOperationPatches(source: any, patches: Array<{ op: 'set' | 'delete'; path: string; value?: unknown }>) {
    const out = JSON.parse(JSON.stringify(source ?? {}));
    for (const patch of patches) {
      const parts = patch.path.split('/').slice(1).map(x => decodeURIComponent(x));
      if (!parts.length) continue;
      if (parts[0] === 'blocksById' && Array.isArray(out.blocks)) { const i=out.blocks.findIndex((b:any)=>String(b?.id)===parts[1]); if (i>=0 && patch.op==='delete') out.blocks.splice(i,1); else if(i>=0 && patch.op==='set') out.blocks[i]=patch.value; else if(i<0 && patch.op==='set') out.blocks.push(patch.value); continue; }
      if ((parts[0] === 'blockOrder' || parts[0] === 'sheetOrder' || parts[0] === 'slideOrder') && patch.op === 'set' && Array.isArray(patch.value)) {
        const listKey = parts[0] === 'blockOrder' ? 'blocks' : parts[0] === 'sheetOrder' ? 'sheets' : 'slides';
        if (Array.isArray(out[listKey])) {
          const remoteIds = out[listKey].map((item: any) => String(item?.id ?? '')).filter(Boolean);
          const seen = new Set<string>();
          const order: string[] = [];
          for (const id of patch.value.map((item: unknown) => String(item))) { if (!id || seen.has(id)) continue; seen.add(id); order.push(id); }
          for (const id of remoteIds) { if (!seen.has(id)) { seen.add(id); order.push(id); } }
          const byId = new Map(out[listKey].map((item: any) => [String(item?.id), item]));
          out[listKey] = order.map((id) => byId.get(id)).filter(Boolean);
          continue;
        }
      }
      if (parts[0] === 'sheetsById' && Array.isArray(out.sheets)) { const i=out.sheets.findIndex((x:any)=>String(x?.id)===parts[1]); if(i>=0 && parts.length===2 && patch.op==='set') out.sheets[i]=patch.value; else if(i>=0 && parts[2]==='cells') { out.sheets[i].cells ||= {}; const key=parts.slice(3).join('/'); if(patch.op==='delete') delete out.sheets[i].cells[key]; else out.sheets[i].cells[key]=patch.value; } continue; }
      if (parts[0] === 'slidesById' && Array.isArray(out.slides)) { const i=out.slides.findIndex((x:any)=>String(x?.id)===parts[1]); if(i>=0 && parts.length===2 && patch.op==='set') out.slides[i]=patch.value; else if(i>=0 && parts[2]==='elements') { const j=out.slides[i].elements.findIndex((x:any)=>String(x?.id)===parts[3]); if(j>=0 && patch.op==='set') out.slides[i].elements[j]=patch.value; else if(j>=0 && patch.op==='delete') out.slides[i].elements.splice(j,1); } continue; }
      let target=out; for(let i=0;i<parts.length-1;i++){ const k=parts[i]; if(target[k]===undefined) target[k]={}; target=target[k]; } const key=parts[parts.length-1]; if(patch.op==='delete') delete target[key]; else target[key]=patch.value;
    }
    return out;
  }

  private writerPatchPathsOverlap(a: string, b: string) {
    return a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`);
  }

  private applyWriterOperationPatches(source: any, patches: Array<{ op: 'set' | 'delete'; path: string; value?: unknown }>) {
    const next = JSON.parse(JSON.stringify(source || {}));
    for (const patch of patches) {
      const blockMatch = patch.path.match(/^\/blocksById\/([^/]+)$/);
      if (blockMatch) {
        const id = decodeURIComponent(blockMatch[1]);
        const blocks = Array.isArray(next.blocks) ? next.blocks : [];
        const index = blocks.findIndex((block: any) => block?.id === id);
        if (patch.op === 'delete') { if (index >= 0) blocks.splice(index, 1); }
        else if (index >= 0) blocks[index] = patch.value;
        else blocks.push(patch.value);
        next.blocks = blocks;
        continue;
      }
      if (patch.path === '/blockOrder' && patch.op === 'set' && Array.isArray(patch.value)) {
        const byId = new Map((next.blocks || []).map((block: any) => [block?.id, block]));
        next.blocks = (patch.value as string[]).map(id => byId.get(id)).filter(Boolean);
        continue;
      }
      const key = patch.path.replace(/^\//, '');
      if (!/^[A-Za-z][A-Za-z0-9_-]{0,80}$/.test(key)) throw new ConflictException({ message: 'Unsupported writer operation path', code: 'WRITER_OPERATION_PATH' });
      if (patch.op === 'delete') delete next[key]; else next[key] = patch.value;
    }
    return next;
  }

  async listOperations(user: AccessTokenPayload, fileId: string, sinceRevision?: number, limit?: number) {
    await this.getAuthorizedFile(user, fileId, false);
    const take = Math.max(1, Math.min(200, Number(limit) || 100));
    const ops = await this.prisma.officeOperation.findMany({
      where: { orgId: user.org_id, fileId, ...(Number.isFinite(Number(sinceRevision)) ? { revision: { gt: Number(sinceRevision) } } : {}) },
      select: { id: true, fileId: true, documentId: true, sessionId: true, userId: true, kind: true, baseRevision: true, revision: true, payload: true, createdAt: true, user: { select: { id: true, name: true, email: true, avatarUrl: true } } },
      orderBy: { revision: 'asc' },
      take,
    });
    return ops;
  }

  private assertContentSize(content: unknown) {
    const bytes = Buffer.byteLength(JSON.stringify(content ?? null), 'utf8');
    if (bytes > 16 * 1024 * 1024) throw new ConflictException({ message: 'Office document state is too large', code: 'OFFICE_DOCUMENT_TOO_LARGE' });
  }

  private normalizeOfficeContent(content: unknown) {
    if (!content || typeof content !== 'object') throw new ConflictException({ message: 'Invalid Office document state', code: 'OFFICE_INVALID_DOCUMENT' });
    const value = content as Record<string, unknown>;
    // Univer engine payload — must not be forced through IMKAN writer/sheet schemas
    if (value.__engine === 'univer') {
      const kindRaw = String(value.kind ?? '').toLowerCase();
      const typeFromKind = kindRaw === 'sheet' ? 'SHEET' : kindRaw === 'show' ? 'SHOW' : kindRaw === 'writer' ? 'WRITER' : null;
      const type = this.normalizeType(value.type ?? typeFromKind ?? 'WRITER');
      const kind = type === 'SHEET' ? 'sheet' : type === 'SHOW' ? 'show' : 'writer';
      const snapshot = value.snapshot && typeof value.snapshot === 'object' ? value.snapshot : {};
      return {
        __engine: 'univer',
        type,
        kind,
        snapshot,
        savedAt: typeof value.savedAt === 'string' ? value.savedAt : new Date().toISOString(),
      };
    }
    const type = this.normalizeType(value.type);
    if (type === 'WRITER') {
      const blocks = Array.isArray(value.blocks) ? value.blocks.slice(0, 5000) : [];
      const extras=normalizeWriterExtras(value); return { schema: 5, type, title: typeof value.title === 'string' ? String(value.title).slice(0, 255) : 'Untitled document', language: value.language === 'ar' || value.language === 'en' ? value.language : 'mixed', page: normalizeWriterPage(value.page), blocks: blocks.map(normalizeWriterBlock), review: normalizeWriterReview(value.review), ...extras, _ooxmlPreservation: normalizeOoxmlPreservation(value._ooxmlPreservation), _ooxmlBridge: normalizeOoxmlBridge(value._ooxmlBridge) };
    }
    if (type === 'SHEET') return normalizeSheet(value);
    const slides = Array.isArray(value.slides) ? value.slides.slice(0, 200).map((raw: any) => ({
      id: typeof raw?.id === 'string' ? raw.id.slice(0, 100) : crypto.randomUUID(),
      layout: SHOW_LAYOUTS.includes(String(raw?.layout)) ? String(raw.layout) : 'blank',
      background: normalizeShowBackground(raw?.background),
      backgroundImage: typeof raw?.backgroundImage === 'string' && /^(https?:\/\/|data:image\/|blob:)/i.test(raw.backgroundImage) ? raw.backgroundImage.slice(0, 2_000_000) : undefined,
      elements: (Array.isArray(raw?.elements) ? raw.elements.slice(0, 200) : []).map(normalizeShowElement),
      notes: typeof raw?.notes === 'string' ? visibleMarkupText(raw.notes).slice(0, 5000) : undefined,
      master: typeof raw?.master === 'string' ? raw.master.slice(0,100) : undefined,
      section: typeof raw?.section === 'string' ? raw.section.slice(0,120) : undefined,
      // Frontend stores transition as a string; legacy object form is folded in.
      transition: SHOW_TRANSITIONS.includes(String(raw?.transition?.type ?? raw?.transition)) ? String(raw?.transition?.type ?? raw?.transition) : 'none',
      transitionDuration: clampNumber(raw?.transition?.duration ?? raw?.transitionDuration, 0, 5000, 300),
      autoAdvanceMs: clampNumber(raw?.autoAdvanceMs, 0, 600000, 0),
      hidden: Boolean(raw?.hidden),
      footer: typeof raw?.footer === 'string' ? visibleMarkupText(raw.footer).slice(0, 120) : undefined,
      showSlideNumber: Boolean(raw?.showSlideNumber),
    })) : [];
    const safeSlides = slides.length ? slides : [{ id: 'slide-1', layout: 'blank', background: '#ffffff', elements: [] }];
    const activeSlide = typeof value.activeSlide === 'string' && safeSlides.some((x:any)=>x.id===value.activeSlide) ? value.activeSlide : safeSlides[0].id;
    const masters=Array.isArray(value.masters)?value.masters.slice(0,50).map((m:any,i:number)=>({id:typeof m?.id==='string'&&m.id?m.id.slice(0,100):`master-${i+1}`,name:typeof m?.name==='string'&&m.name?m.name.slice(0,120):`Master ${i+1}`,background:normalizeShowBackground(m?.background),elements:(Array.isArray(m?.elements)?m.elements.slice(0,200):[]).map(normalizeShowElement),titleStyle:normalizeShowMasterStyle(m?.titleStyle,{fontSize:32,color:'#111827',fontFamily:'Arial',bold:true}),bodyStyle:normalizeShowMasterStyle(m?.bodyStyle,{fontSize:20,color:'#334155',fontFamily:'Arial',bold:false}),titlePlaceholder:normalizeShowMasterPlaceholder(m?.titlePlaceholder,{x:8,y:8,width:84,height:16}),bodyPlaceholder:normalizeShowMasterPlaceholder(m?.bodyPlaceholder,{x:12,y:32,width:76,height:48}),footerText:typeof m?.footerText==='string'?visibleMarkupText(m.footerText).slice(0,120):undefined,logoSrc:typeof m?.logoSrc==='string'&&/^(https?:\/\/|data:image\/|blob:)/i.test(m.logoSrc)?m.logoSrc.slice(0,2000000):undefined,showFooter:typeof m?.showFooter==='boolean'?m.showFooter:undefined,showSlideNumber:typeof m?.showSlideNumber==='boolean'?m.showSlideNumber:undefined})):[];
    const sections=Array.isArray(value.sections)?value.sections.slice(0,100).map((s:any,i:number)=>({id:typeof s?.id==='string'&&s.id?s.id:`section-${i+1}`,name:typeof s?.name==='string'&&s.name?s.name:`Section ${i+1}`,collapsed:Boolean(s?.collapsed)})):[];
    const comments=Array.isArray(value.comments)?value.comments.slice(0,500).map((c:any,i:number)=>({id:typeof c?.id==='string'&&c.id?c.id:`comment-${i+1}`,slideId:typeof c?.slideId==='string'?c.slideId:activeSlide,elementId:typeof c?.elementId==='string'?c.elementId:undefined,authorId:typeof c?.authorId==='string'?c.authorId:undefined,text:typeof c?.text==='string'?c.text.slice(0,5000):'',createdAt:typeof c?.createdAt==='string'?c.createdAt:new Date().toISOString(),resolved:Boolean(c?.resolved),replies:Array.isArray(c?.replies)?c.replies.slice(0,50).map((r:any,ri:number)=>({id:typeof r?.id==='string'&&r.id?r.id.slice(0,100):`reply-${i+1}-${ri+1}`,authorId:typeof r?.authorId==='string'?r.authorId.slice(0,100):undefined,text:typeof r?.text==='string'?r.text.slice(0,5000):'',createdAt:typeof r?.createdAt==='string'?r.createdAt:new Date().toISOString(),resolved:Boolean(r?.resolved)})):[]})):[];
    return { schema: 6, type, title: typeof value.title === 'string' ? value.title.slice(0,255) : 'Untitled presentation', _ooxmlPreservation: normalizeOoxmlPreservation(value._ooxmlPreservation), _ooxmlBridge: normalizeOoxmlBridge(value._ooxmlBridge), aspectRatio: value.aspectRatio === '4:3' ? '4:3' : '16:9', activeSlide, theme: { fontFamily: typeof (value.theme as any)?.fontFamily === 'string' ? String((value.theme as any).fontFamily).slice(0,80) : 'Arial', headingFont: typeof (value.theme as any)?.headingFont === 'string' ? String((value.theme as any).headingFont).slice(0,80) : 'Arial', secondary: typeof (value.theme as any)?.secondary === 'string' && /^#[0-9a-f]{6}$/i.test((value.theme as any).secondary) ? (value.theme as any).secondary : '#64748b', background: typeof (value.theme as any)?.background === 'string' && /^#[0-9a-f]{6}$/i.test((value.theme as any).background) ? (value.theme as any).background : '#ffffff', accent: typeof (value.theme as any)?.accent === 'string' && /^#[0-9a-f]{6}$/i.test((value.theme as any).accent) ? (value.theme as any).accent : '#2563eb' }, masters, sections, comments, slides: safeSlides, automation: normalizeAutomation(value.automation) };
  }

  async getCapabilities() {
    return {
      version: 23,
      native: true,
      externalEditor: false,
      applications: {
        writer: { enabled: true, phase: 'core', features: ['rich-text', 'headings', 'lists', 'alignment', 'undo-redo', 'autosave', 'rtl'] },
        sheet: { enabled: true, phase: 'professional', features: ['workbook', 'multi-sheet', 'cell-grid', 'selection', 'formatting', 'number-formats', 'formulas', 'nested-formulas', 'cross-sheet-references', 'absolute-references', 'autosave', 'freeze', 'filters', 'data-validation', 'merge-cells', 'undo-redo', 'charts', 'visualization', 'xlsx-compatibility', 'formula-import-export', 'freeze-panes', 'merge-import-export', 'column-row-sizing'] },
        show: { enabled: true, phase: 'completion', features: ['multiple-slides', 'slide-navigator', 'layouts', 'text-elements', 'shapes', 'images', 'lines', 'tables', 'themes', 'aspect-ratio', 'drag-drop', 'multi-select', 'grouping', 'slide-master', 'speaker-notes', 'transitions', 'media', 'audio', 'video', 'video-poster', 'video-trimming', 'media-volume', 'media-fullscreen', 'element-animations', 'animation-timeline', 'animation-entrance', 'animation-emphasis', 'animation-exit', 'animation-order', 'animation-triggers', 'auto-advance', 'presenter-mode', 'undo-redo', 'autosave', 'revision-guard'] },
      },
      features: { autosave: true, revisionGuard: true, sessions: true, collaboration: true, importExport: true,
        importExportFormats: ['docx','xlsx','pptx','odt','ods','odp','csv','txt','imkan-json'], odfImportExport: true, presenceCursors: true, mentionNotifications: true, versionCompare: true, automationRules: true, primaryEngine: 'imkan', experimentalEngine: 'univer', writerDocxCompatibility: true, writerDocxStyles: true, writerDocxTables: true, writerDocxPageSettings: true, writerDocxHeadersFooters: true, writerRichText: true, writerPageLayout: true, writerTables: true, writerImages: true, writerLinks: true, writerHeadersFooters: true, writerPrint: true, writerComments: true, sharedFileComments: true, writerTrackChanges: true, writerCompare: true, sheetCore: true, sheetFormulas: true, sheetFormulaV3: true, sheetCrossSheetRefs: true, sheetDataValidation: true, sheetFilters: true, sheetMerges: true, sheetCharts: true, sheetVisualization: true, sheetUndoRedo: true, sheetFormatting: true, sheetXlsxCompatibility: true, sheetXlsxFormulas: true, sheetXlsxMerges: true, sheetXlsxFreezePanes: true, sheetXlsxDimensions: true, showCore: true, showSlides: true, showMedia: true, showAudio: true, showVideo: true, showVideoPoster: true, showVideoTrimming: true, showMediaVolume: true, showMediaFullscreen: true, showAnimations: true, showAnimationTimeline: true, showAnimationEntrance: true, showAnimationEmphasis: true, showAnimationExit: true, showAnimationTriggers: true, showAnimationOrder: true, showAutoAdvance: true, showLayouts: true, showElements: true, showThemes: true, showRichText: true, showObjectOrdering: true, showTables: true, showPresenterPreview: true, showUndoRedo: true, showPptxCompatibility: true, showPptxSlides: true, showPptxText: true, showPptxShapes: true, showPptxThemes: true, showPptxRoundTrip: true, conversionDiagnostics: true, conversionWarnings: true, roundTripDiagnostics: true, compatibilityCenter: true, roundTripAnalysis: true, conversionCategories: true, conversionMetadata: true, advancedDocxMedia: true, advancedXlsxFormatting: true, advancedXlsxCharts: true, advancedPptxImages: true, advancedPptxTables: true, advancedPptxMediaRelationships: true, deepDocxStyles: true, deepDocxNumbering: true, deepDocxLists: true, deepDocxMediaPreservation: true, deepXlsxStyles: true, deepXlsxCharts: true, deepXlsxValidation: true, deepXlsxConditionalFormatting: true, deepPptxMedia: true, deepPptxTables: true, roundTripQuality: true, nativeOoxmlPreservation: true, ooxmlPreservationGraph: true, relationshipAwarePreservation: true, selectiveOoxmlMerge: true, relationshipConflictResolution: true, nativeMediaBridge: true, nativeChartBridge: true, nativeThemeBridge: true, definedNamesBridge: true, preservedRelationshipRebinding: true, contentTypesMerge: true, rootRelationshipMerge: true, collaborationFoundation: true,
      realTimeOperations: true,
      collaborativeOperationsV2: true,
      operationAcknowledgement: true,
      operationConflictDetection: true,
      reconnectRecovery: true,
      serverSentEventsTransport: true,
      operationOrdering: true, operationTransformMerge: true, operationSequenceGuard: true, lostUpdateProtection: true, duplicateOperationProtection: true, outOfOrderProtection: true, officePresence: true, officeOperationLog: true, collaborationPolling: true },
    };
  }

  private toState(document: { id: string; fileId: string; type: OfficeDocumentType; nativeFormat: string; content: unknown; revision: number; updatedAt: Date; sourceTemplateId?: string | null; sourceTemplateVersionId?: string | null }): OfficeDocumentState {
    return { id: document.id, fileId: document.fileId, type: document.type as OfficeType, nativeFormat: document.nativeFormat, content: repairShowFromPreservation(cleanStoredOfficeText(document.content)), revision: document.revision, updatedAt: document.updatedAt.toISOString(), sourceTemplateId: document.sourceTemplateId ?? null, sourceTemplateVersionId: document.sourceTemplateVersionId ?? null };
  }
}
