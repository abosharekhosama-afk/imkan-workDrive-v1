'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { OfficeOpeningProgress, type OfficeOpenStage } from '@/components/office-opening-progress';
import { officeEqual } from '@/office/performance';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { closeOfficeSession, openOfficeDocument, openOfficeSession, saveOfficeDocument, touchOfficeSession, getOfficePresence, heartbeatOfficePresence, streamOfficeEvents, type OfficePresence } from '@/lib/api/office';
import { OfficePresence as OfficePresenceView } from '@/components/office-presence';
import { OfficeConflictDialog } from '@/components/office-conflict-dialog';
import { useLocale } from '@/components/locale-provider';
import { officeOpenErrorMessage } from '@/lib/office-editor-route';
import { addConditionalFormat, addNamedRange, addPivotTable, addSheet, addTable, clearFilter, deleteActiveSheet, deleteColumns, deleteConditionalFormat, deleteNamedRange, deleteRows, fillRange, freeze, insertColumns, insertRows, mergeRange, patchFormat, renameSheet, setActiveSheet, setColumnWidth, setFilter, setRowHeight, shiftFormulaReferences, sortSheet, unmergeRange, updateCell, updateConditionalFormat, updateNamedRange, hideRows, hideColumns, unhideRows, unhideColumns, setPrintSettings, setValidationRange } from '@/office/sheet/commands';
import { activeSheet, cellKey, cloneWorkbook, evalFormula, formulaDisplay, parseKey, type Workbook } from '@/office/sheet/model';
import { clearRange, clearRangeFormat, patchRangeFormat, toggleFreeze } from '@/office/sheet/phase2-commands';
import { columnDistinctValues, sortRangeWorkbook } from '@/office/sheet/data/sort-filter-logic';
import { conditionalFormatForCell } from '@/office/sheet/conditional-format-logic';
import { printSetupCss } from '@/office/sheet/print/print-setup-logic';
import { resolveNameBoxTarget } from '@/office/sheet/named-ranges/named-range-logic';
import { freezeAtSelection } from '@/office/sheet/freeze-panes-logic';
import { validateCellValue } from '@/office/sheet/validation/validation-logic';
import { decodeClipboard, parseClipboardValue } from '@/office/sheet/clipboard';
import { autoFitColumnWidth } from '@/office/sheet/dimension-logic';
import { SheetGrid } from '@/office/sheet/sheet-grid';
import type { CellFormat, NumberFormat } from '@/office/sheet/model';
import { isPrintableInputKey, moveAfterEnter, moveAfterTab, moveCell, rangeBounds, selectedKeys } from '@/office/sheet/selection-logic';
import '@/office/sheet/sheet-ui.css';
import { OfficeContextMenu, OfficeFindReplace } from '@/office/shared/floating';
import { OfficeZohoShell, type OfficeMenu, type OfficeRailItem } from '@/components/office-zoho-shell';
import { SheetFormulaBar, SheetZohoToolbar } from '@/office/sheet/sheet-zoho-toolbar';
import { extractMentions, normalizeAutomationClient, remoteCursors, type OfficeAutomation } from '@/office/collab/collab-logic';
import { checkApprovalTrigger, fireAutomation, fireDueScheduledRules } from '@/office/collab/automate-runner';
import { notifyOfficeMentions } from '@/lib/api/office';
import { prepareWriterPrintExport } from '@/office/writer/pdf';
// Lazy inspectors/dialogs: loaded on first open, not in the editor's first bundle.
const SheetFunctionsInspector = dynamic(() => import('@/office/sheet/panels/sheet-inspectors').then(m => m.SheetFunctionsInspector), { ssr: false });
const SheetPropertiesInspector = dynamic(() => import('@/office/sheet/panels/sheet-inspectors').then(m => m.SheetPropertiesInspector), { ssr: false });
const SheetCommentsInspector = dynamic(() => import('@/office/sheet/panels/sheet-inspectors').then(m => m.SheetCommentsInspector), { ssr: false });
const OfficeVersionsPanel = dynamic(() => import('@/office/collab/collab-panels').then(m => m.OfficeVersionsPanel), { ssr: false });
const OfficeAutomatePanel = dynamic(() => import('@/office/collab/collab-panels').then(m => m.OfficeAutomatePanel), { ssr: false });
const ShareModal = dynamic(() => import('@/components/share-modal').then(m => m.ShareModal), { ssr: false });
import { OfficePivotPanel } from '@/office/sheet/panels/office-pivot-panel';
import { NUMBER_FORMAT_OPTIONS } from '@/office/sheet/format-display';
import { findNextCell, findPreviousCell, replaceCellText, sheetCellKeys, autoSumRange, type FindScope } from '@/office/sheet/find-replace-logic';
import { navigateSelection } from '@/office/sheet/navigation-logic';
import { SheetChartOverlay } from '@/office/sheet/charts/sheet-chart-overlay';
import type { SheetRibbonTab } from '@/office/sheet/sheet-ribbon';
import { OfficeShell } from '@/components/office-shell';
import { OfficeMobile } from '@/components/office-mobile';
import { OfficeTemplateFields } from '@/components/office-template-fields';
import { OfficeSignApprovalBar, openSignApproval } from '@/components/office-sign-approval';
import { openOfficeHelp } from '@/components/office-help-panel';
import { diffMacroSteps, upsertMacro, MAX_MACRO_STEPS } from '@/office/sheet/macros-logic';
import type { MacroStep } from '@/office/sheet/model';
const SheetMacrosPanel = dynamic(() => import('@/office/sheet/panels/sheet-macros-panel').then(m => m.SheetMacrosPanel), { ssr: false });
const AiAssistantPanel = dynamic(() => import('@/office/shared/ai-assistant-panel').then(m => m.AiAssistantPanel), { ssr: false });
import { addChart, deleteChart, updateChart } from '@/office/sheet/charts';
import { downloadOfficeFile } from '@/lib/api/office-conversion';
import { buildPivot, deletePivotTable, updateTable } from '@/office/sheet/table-pivot';
import { cacheOfficeSnapshot, readOfficeSnapshot, queueDocumentChange, offlineQueueCount, installOfflineSync, clearOfflineConflict, readOfflineConflict, prepareOfflineConflict, rebaseOfflineQueue, discardOfflineQueue } from '@/office/offline';
import { extractRangeData, type RangeCellData, type PasteMode } from '@/office/sheet/clipboard/paste-special-logic';
import { OFFICE_AUTOMATION_TICK_MS, OFFICE_PRESENCE_HEARTBEAT_MS, OFFICE_PRESENCE_POLL_MS, isOfficeSyncErrorText, officeSyncStatusText } from '@/office/office-sync-logic';
import { findTableAtCell } from '@/office/sheet/tables/table-logic';
import { findPivotAtCell, refreshPivotToSheet } from '@/office/sheet/pivot/pivot-render-logic';
import { applyTextToColumns, deleteTableById, pasteSpecialWorkbook, removeDuplicates, setCellNote, sortTableWorkbook, updatePivot } from '@/office/sheet/data/sheet-data-commands';
import {
  duplicateColumnsForSheet,
  hiddenTableRowsForSheet,
  textOverwriteCountForSheet,
  textSplitPreviewForSheet,
} from '@/office/sheet/sheet-page-derived-logic';
import { SheetWorkspacePanels, type SheetDialogState } from '@/office/sheet/panels/sheet-workspace-panels';
import { trimRange, caseRange, fillBlanks, findReplaceInRange } from '@/office/sheet/data/cleaning-logic';
import { goalSeek, applyGoalSeek, dataTableOneVariable, writeDataTable, captureScenario, applyScenario, deleteScenario, compareScenario } from '@/office/sheet/whatif-logic';
import { protectSheet, unprotectSheet, protectRange, removeRangeProtection, setCellsLocked, verifyPassword, firstProtectedKey, firstProtectedInRange } from '@/office/sheet/protection-logic';
import { addImage, updateImage, deleteImage, addSparkline, deleteSparkline, validateImageSrc } from '@/office/sheet/images-sparklines-logic';
import { importCsv, refreshExternalData, deleteExternalData, parseMappingText } from '@/office/sheet/external-data-logic';
const SheetCleaningDialog = dynamic(() => import('@/office/sheet/panels/sheet-deep-panels').then(m => m.SheetCleaningDialog), { ssr: false });
const SheetWhatIfDialog = dynamic(() => import('@/office/sheet/panels/sheet-deep-panels').then(m => m.SheetWhatIfDialog), { ssr: false });
const SheetProtectionDialog = dynamic(() => import('@/office/sheet/panels/sheet-deep-panels').then(m => m.SheetProtectionDialog), { ssr: false });
const SheetImageDialog = dynamic(() => import('@/office/sheet/panels/sheet-deep-panels').then(m => m.SheetImageDialog), { ssr: false });
const SheetSparklineDialog = dynamic(() => import('@/office/sheet/panels/sheet-deep-panels').then(m => m.SheetSparklineDialog), { ssr: false });
const SheetExternalDataDialog = dynamic(() => import('@/office/sheet/panels/sheet-deep-panels').then(m => m.SheetExternalDataDialog), { ssr: false });
const SheetPrintPreviewDialog = dynamic(() => import('@/office/sheet/panels/sheet-deep-panels').then(m => m.SheetPrintPreviewDialog), { ssr: false });

const MAX_ROWS = 10000, MAX_COLS = 52;
/** Grid extent grows with used data (virtualised rendering keeps DOM bounded). */
function sheetExtent(sheet: { cells: Record<string, unknown>; images?: { anchor: { row: number; col: number } }[]; sparklines?: { cell: string }[] } | undefined) {
  let maxRow = 99, maxCol = 25;
  if (sheet) {
    for (const key of Object.keys(sheet.cells)) {
      const parsed = parseKey(key);
      if (parsed) { maxRow = Math.max(maxRow, parsed.row + 50); maxCol = Math.max(maxCol, parsed.col + 10); }
    }
    for (const image of sheet.images ?? []) {
      maxRow = Math.max(maxRow, image.anchor.row + 50);
      maxCol = Math.max(maxCol, image.anchor.col + 10);
    }
  }
  return { rows: Math.min(MAX_ROWS, maxRow + 1), cols: Math.min(MAX_COLS, maxCol + 1) };
}

export default function SheetPage() {
  const { fileId } = useParams<{ fileId: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const templateId = searchParams.get('templateId');
  const { locale } = useLocale();
  const ar = locale === 'ar';
  const [doc, setDoc] = useState<Workbook | null>(null);
  const [openStage, setOpenStage] = useState<OfficeOpenStage>('connecting');
  const [revision, setRevision] = useState(0);
  const [selected, setSelected] = useState('A1');
  const [anchor, setAnchor] = useState('A1');
  const [sheetTab, setSheetTab] = useState<SheetRibbonTab>('home');
  const [inspector, setInspector] = useState<'functions' | 'properties' | 'comments' | 'history' | 'pivot' | 'automate' | 'macros' | 'ai' | null>(null);
  const [zoom, setZoom] = useState(100);
  const toggleInspector = (id: NonNullable<typeof inspector>) => setInspector((v) => (v === id ? null : id));
  const [macroRecording, setMacroRecording] = useState(false);
  const [macroStepCount, setMacroStepCount] = useState(0);
  const macroRecordingRef = useRef(false);
  const macroStepsRef = useRef<MacroStep[]>([]);
  const macroSuppressRef = useRef(false);
  const macroExplicitRef = useRef<MacroStep | null>(null);
  const [findOpen, setFindOpen] = useState(false);
  const [findMode, setFindMode] = useState<'find' | 'replace'>('find');
  const [selectedChartId, setSelectedChartId] = useState<string | null>(null);
  const [dialogs, setDialogs] = useState<SheetDialogState>({
    createTable: false,
    createPivot: false,
    pasteSpecial: false,
    removeDuplicates: false,
    textToColumns: false,
    cellNote: false,
    chartPanel: false,
    namedRange: false,
    conditionalFormat: false,
    dataValidation: false,
    renameSheet: false,
    help: false,
    sortRange: false,
    filterColumn: false,
    printSetup: false,
    selectedPivotId: null,
    selectedTableId: null,
  });
  const internalClipboard = useRef<RangeCellData[][] | null>(null);
  const [deepDialogs, setDeepDialogs] = useState({ cleaning: false, whatIf: false, protection: false, image: false, sparkline: false, externalData: false, printPreview: false });
  const setDeep = (patch: Partial<typeof deepDialogs>) => setDeepDialogs((d) => ({ ...d, ...patch }));
  const [unlockedProtection, setUnlockedProtection] = useState<ReadonlySet<string>>(new Set());
  const [selectedImageId, setSelectedImageId] = useState<string | null>(null);
  const setDialog = (patch: Partial<SheetDialogState>) => setDialogs((d) => ({ ...d, ...patch }));
  const [fontFamily, setFontFamily] = useState('Roboto');
  const [fontSize, setFontSize] = useState(10);
  const [numberFormat, setNumberFormat] = useState<NumberFormat>('general');
  const [verticalAlign, setVerticalAlign] = useState<'top' | 'middle' | 'bottom'>('middle');
  const [wrap, setWrap] = useState(false);
  const [paintFormatActive, setPaintFormatActive] = useState<CellFormat | null>(null);
  const [gridlines, setGridlines] = useState(true);
  const [editing, setEditing] = useState(false);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [input, setInput] = useState('');
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; key: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(true);
  const [error, setError] = useState('');
  const [history, setHistory] = useState<Workbook[]>([]);
  const [future, setFuture] = useState<Workbook[]>([]);
  const [presence, setPresence] = useState<OfficePresence[]>([]);
  const [shareOpen, setShareOpen] = useState(false);
  const [remoteRevision, setRemoteRevision] = useState<number | null>(null);
  const [conflict, setConflict] = useState<any>(() => readOfflineConflict(fileId));
  const session = useRef<string | null>(null);
  const [sessionReady, setSessionReady] = useState(false);
  const ref = useRef<Workbook | null>(null);
  const openedSheet = useRef<{ doc: Workbook; revision: number; sessionId: string } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const gridFocusRef = useRef<HTMLDivElement>(null);
  const t = (en: string, arText: string) => ar ? arText : en;

  const finishOpen = useCallback(() => {
    const opened = openedSheet.current;
    if (!opened) return;
    openedSheet.current = null;
    ref.current = opened.doc;
    session.current = opened.sessionId;
    setSessionReady(!!opened.sessionId);
    setDoc(opened.doc);
    setRevision(opened.revision);
    cacheOfficeSnapshot(fileId, 'SHEET', opened.revision, opened.doc);
  }, [fileId]);
  useEffect(() => {
    let alive = true;
    const wait = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));
    setDoc(null);
    setOpenStage('connecting');
    void (async () => {
      await wait(40);
      if (!alive) return;
      setOpenStage('session');
      const r = await openOfficeSession(fileId);
      if (!alive) return;
      session.current = r.sessionId;
      setOpenStage('document');
      await wait(40);
      if (!alive) return;
      const w = r.document.content as Workbook;
      const safe: Workbook = w?.type === 'SHEET' ? w : { schema: 7, type: 'SHEET', title: 'Untitled spreadsheet', activeSheet: 'sheet-1', sheets: [{ id: 'sheet-1', name: 'Sheet1', cells: {} }] };
      openedSheet.current = { doc: safe, revision: r.document.revision, sessionId: r.sessionId };
      setOpenStage('ready');
      window.setTimeout(() => { if (alive) finishOpen(); }, 480);
    })().catch((e) => {
      if (!alive) return;
      const cached = readOfficeSnapshot(fileId);
      if (cached?.document?.type === 'SHEET') {
        openedSheet.current = { doc: cached.document as Workbook, revision: cached.revision, sessionId: '' };
        setSaved(offlineQueueCount(fileId) === 0);
        setError('Offline mode: using the latest local copy.');
        setOpenStage('ready');
        window.setTimeout(() => { if (alive) finishOpen(); }, 480);
        return;
      }
      setOpenStage('error');
      setError(officeOpenErrorMessage(e?.message, ar) ?? e?.message ?? t('Failed to open sheet','تعذر فتح جدول البيانات'));
    });
    return () => { alive = false; if (timer.current) clearTimeout(timer.current); if (session.current) closeOfficeSession(session.current).catch(() => {}); };
  }, [fileId]);

  useEffect(() => installOfflineSync(fileId,()=>session.current||undefined,{onOnline:()=>{ void import('@/office/collaboration-v2').then(({flushOfficeQueue})=>flushOfficeQueue(fileId,session.current||undefined,r=>setRevision(r),async e=>{if(e?.status===409){const c=await prepareOfflineConflict(fileId,'SHEET',e?.code||'OFFICE_OPERATION_CONFLICT');setConflict(c);if(c)setError(t('Sync conflict: choose how to reconcile your work.','تعارض في المزامنة: اختر طريقة المصالحة.'));}else setError(officeSyncStatusText(ar,{online:true,queueCount:offlineQueueCount(fileId),failed:true}));},()=>{setSaved(true);setSaving(false);setError(prev=>isOfficeSyncErrorText(prev)?'':prev);},{force:true})).catch(()=>{})},onOffline:()=>setError(officeSyncStatusText(ar,{online:false,queueCount:offlineQueueCount(fileId)}))}),[fileId,ar]);

  useEffect(() => {
    if (!session.current) return;
    const i = setInterval(() => touchOfficeSession(session.current!).catch(() => {}), 30000);
    return () => clearInterval(i);
  }, [doc]);

  useEffect(() => { if (!session.current) return; let idleBeatSent=false; const beat=()=>{ if(document.hidden){ if(idleBeatSent)return; idleBeatSent=true; } else idleBeatSent=false; heartbeatOfficePresence(session.current!,{status:document.hidden?'IDLE':'ACTIVE',cursor:{sheetId:doc?.activeSheet,cell:selected},selection:{sheetId:doc?.activeSheet,start:anchor,end:selected}}).catch(()=>{}); }; beat(); const timer=setInterval(beat,OFFICE_PRESENCE_HEARTBEAT_MS); const vis=()=>beat(); document.addEventListener('visibilitychange',vis); return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',vis)}; }, [doc?.activeSheet,selected,anchor,sessionReady]);
  useEffect(() => { if (!fileId || !session.current) return; let dead=false; let idlePollSent=false; const refresh=()=>{ if(document.hidden){ if(idlePollSent)return; idlePollSent=true; } else idlePollSent=false; getOfficePresence(fileId).then(x=>{if(!dead)setPresence(x)}).catch(()=>{}); }; refresh(); const timer=setInterval(refresh,OFFICE_PRESENCE_POLL_MS); const visPoll=()=>{ if(!document.hidden)refresh(); }; document.addEventListener('visibilitychange',visPoll); const controller=new AbortController(); streamOfficeEvents(fileId,e=>{ if(e.type==='presence-cursor' && e.sessionId!==session.current){ setPresence(prev=>prev.map(x=>x.sessionId===e.sessionId?{...x,cursor:e.cursor,selection:e.selection,status:(e.status as any)||x.status}:x)); } if(e.type==='document-saved' && e.sessionId!==session.current && e.revision){ setRemoteRevision(e.revision); if(saved && !saving){ openOfficeDocument(fileId).then(r=>{ if(dead)return; const w=r.content as Workbook; if(w?.type==='SHEET'){ref.current=w;setDoc(w);setRevision(r.revision);setRemoteRevision(null);setSaved(true);} }).catch(()=>{}); } } },controller.signal).catch(()=>{}); return()=>{dead=true;clearInterval(timer);document.removeEventListener('visibilitychange',visPoll);controller.abort()}; }, [fileId, saved, saving, sessionReady]);

  const automationBusy = useRef(false);
  const applyAutomationDoc = (automation: OfficeAutomation) => {
    const current = ref.current;
    if (!current) return;
    const next = { ...current, automation };
    ref.current = next; setDoc(next); setSaved(false);
    cacheOfficeSnapshot(fileId, 'SHEET', revision, next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void persist(next), 20);
  };
  const fireSheetRules = async (trigger: 'on-save' | 'on-comment') => {
    const current = ref.current;
    if (!current || automationBusy.current) return;
    automationBusy.current = true;
    try {
      const updated = await fireAutomation(normalizeAutomationClient(current.automation), trigger, { fileId, title: current.title });
      if (updated) applyAutomationDoc(updated);
    } catch {} finally { automationBusy.current = false; }
  };
  useEffect(() => {
    // Scheduled-rule due-check on open + every 60s, paused while hidden (no server scheduler).
    const tick = async () => {
      if (document.hidden) return;
      const current = ref.current;
      if (!current || automationBusy.current) return;
      automationBusy.current = true;
      try {
        const due = await fireDueScheduledRules(normalizeAutomationClient(current.automation), { fileId, title: current.title });
        if (due) applyAutomationDoc(due);
        const after = ref.current;
        if (after) {
          const updated = await checkApprovalTrigger(normalizeAutomationClient(after.automation), { fileId, title: after.title });
          if (updated) applyAutomationDoc(updated);
        }
      } catch {} finally { automationBusy.current = false; }
    };
    const first = window.setTimeout(() => void tick(), 1500);
    const id = window.setInterval(() => void tick(), OFFICE_AUTOMATION_TICK_MS);
    return () => { window.clearTimeout(first); window.clearInterval(id); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fileId]);

  const persist = async (w: Workbook, force = false) => {
    if (!doc) return;
    const op = queueDocumentChange(fileId,'SHEET',revision,ref.current ?? doc,w);
    cacheOfficeSnapshot(fileId,'SHEET',revision,w);
    if (!op && offlineQueueCount(fileId)===0) { setSaving(false); setSaved(true); setError(prev=>isOfficeSyncErrorText(prev)?'':prev); return; }
    setSaving(true); setSaved(false);
    try {
      const { flushOfficeQueue } = await import('@/office/collaboration-v2');
      await flushOfficeQueue(fileId,session.current||undefined,r=>{setRevision(r);cacheOfficeSnapshot(fileId,'SHEET',r,w);},e=>{setSaved(false);if(e?.status===409){void prepareOfflineConflict(fileId,'SHEET',e?.code||'OFFICE_OPERATION_CONFLICT').then(c=>{setConflict(c);if(c)setError(t('Sync conflict: choose how to reconcile your work.','تعارض في المزامنة: اختر طريقة المصالحة.'));});}else setError(officeSyncStatusText(ar,{online:typeof navigator==='undefined'?true:navigator.onLine,queueCount:offlineQueueCount(fileId),failed:true}));},()=>{setSaved(true);setError(prev=>isOfficeSyncErrorText(prev)?'':prev);},{force});
      setSaved(offlineQueueCount(fileId)===0);
      const previous = ref.current;
      if (!previous || JSON.stringify({ ...previous, automation: undefined }) !== JSON.stringify({ ...w, automation: undefined })) void fireSheetRules('on-save');
    } finally { setSaving(false); }
  };
  const commit = (w: Workbook, immediate = false) => {
    if (!doc || officeEqual(w, doc)) return;
    if (macroRecordingRef.current && !macroSuppressRef.current) {
      const explicit = macroExplicitRef.current;
      const steps = explicit ? [explicit] : diffMacroSteps(doc, w);
      if (steps.length) {
        macroStepsRef.current = [...macroStepsRef.current, ...steps].slice(0, MAX_MACRO_STEPS);
        setMacroStepCount(macroStepsRef.current.length);
      }
    }
    macroExplicitRef.current = null;
    setHistory(h => [...h.slice(-49), cloneWorkbook(doc)]); setFuture([]); ref.current = w; setDoc(w); setSaved(false); cacheOfficeSnapshot(fileId,'SHEET',revision,w);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => persist(w), immediate ? 20 : 700);
  };
  const cancelPainter = () => setPaintFormatActive(null);
  const commitAction = (w: Workbook, immediate = false, keepPainter = false) => {
    if (!keepPainter) cancelPainter();
    commit(w, immediate);
  };
  const commitMacroStep = (step: MacroStep, w: Workbook) => { macroExplicitRef.current = step; commit(w, true); };
  const commitWithoutRecording = (w: Workbook) => { macroSuppressRef.current = true; try { commit(w, true); } finally { macroSuppressRef.current = false; } };
  const startMacroRecording = () => { macroStepsRef.current = []; setMacroStepCount(0); macroRecordingRef.current = true; setMacroRecording(true); };
  const discardMacroRecording = () => { macroStepsRef.current = []; setMacroStepCount(0); macroRecordingRef.current = false; setMacroRecording(false); };
  const stopMacroRecording = (name: string) => {
    const steps = macroStepsRef.current;
    macroRecordingRef.current = false; setMacroRecording(false);
    macroStepsRef.current = []; setMacroStepCount(0);
    if (!doc || !steps.length) return;
    const now = new Date().toISOString();
    commitWithoutRecording(upsertMacro(doc, { id: `macro-${Date.now().toString(36)}`, name: name.trim() || t('Recorded macro', 'ماكرو مسجل'), steps, parameters: [], createdAt: now, updatedAt: now }));
  };
  const saveNow = async () => {
    if (timer.current) clearTimeout(timer.current);
    if (ref.current) await persist(ref.current, true);
    try {
      const { flushOfficeQueue } = await import('@/office/collaboration-v2');
      await flushOfficeQueue(fileId, session.current || undefined, r => setRevision(r),
        () => setError(officeSyncStatusText(ar,{online:typeof navigator==='undefined'?true:navigator.onLine,queueCount:offlineQueueCount(fileId),failed:true})),
        () => { setSaved(true); setError(prev=>isOfficeSyncErrorText(prev)?'':prev); }, { force: true });
      setSaved(offlineQueueCount(fileId) === 0);
      if (offlineQueueCount(fileId) === 0) setError(prev=>isOfficeSyncErrorText(prev)?'':prev);
    } catch (e: any) {
      setSaved(false);
      setError(officeSyncStatusText(ar,{online:typeof navigator==='undefined'?true:navigator.onLine,queueCount:offlineQueueCount(fileId),failed:true}));
    }
  };

  const exportAs = async (format: 'xlsx' | 'csv' | 'ods') => {
    try {
      await downloadOfficeFile(fileId, format);
    } catch (e: any) {
      setError(e?.message || t('Export failed', 'فشل التصدير'));
    }
  };
  const exportPdf = () => {
    const cleanup = prepareWriterPrintExport(ref.current?.title || 'IMKAN Sheet');
    const done = () => { cleanup(); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done, { once: true });
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => window.print()));
    window.setTimeout(done, 15000);
  };

  const openFind = (mode: 'find' | 'replace') => { setFindMode(mode); setFindOpen(true); };

  const handleFindNext = (query: string, scope: FindScope, caseSensitive: boolean) => {
    const w = ref.current;
    const s = w ? activeSheet(w) : undefined;
    if (!w || !s) return;
    const ext = sheetExtent(s); const hit = findNextCell(s, w, query, selected, ext.rows, ext.cols, scope, caseSensitive);
    if (hit) { setAnchor(hit); setSelected(hit); setError(''); }
    else setError(t(`"${query}" was not found in this sheet.`, `لم يتم العثور على "${query}" في هذه الورقة.`));
  };

  const handleFindPrevious = (query: string, scope: FindScope, caseSensitive: boolean) => {
    const w = ref.current;
    const s = w ? activeSheet(w) : undefined;
    if (!w || !s) return;
    const ext = sheetExtent(s); const hit = findPreviousCell(s, w, query, selected, ext.rows, ext.cols, scope, caseSensitive);
    if (hit) { setAnchor(hit); setSelected(hit); setError(''); }
    else setError(t(`"${query}" was not found in this sheet.`, `لم يتم العثور على "${query}" في هذه الورقة.`));
  };

  const handleReplace = (find: string, replace: string, scope: FindScope, caseSensitive: boolean) => {
    const w = ref.current;
    const s = w ? activeSheet(w) : undefined;
    if (!w || !s) return;
    if (firstProtectedKey(s, [selected], unlockedProtection)) {
      setError(t(`Cell ${selected} is protected. Unlock it from Review → Protect sheet.`, `الخلية ${selected} محمية. افتح قفلها من مراجعة ← حماية الورقة.`));
      return;
    }
    const next = replaceCellText(s, w, selected, find, replace, scope, caseSensitive);
    if (!next) { handleFindNext(find, scope, caseSensitive); return; }
    const p = parseKey(selected)!;
    commit(updateCell(w, p.row, p.col, next.formula ? '' : next.value, next.formula), true);
    handleFindNext(find, scope, caseSensitive);
  };

  const handleReplaceAll = (find: string, replace: string, scope: FindScope, caseSensitive: boolean) => {
    if (!doc || !sheet) return;
    let w = cloneWorkbook(doc);
    for (const key of Object.keys(sheet.cells)) {
      if (firstProtectedKey(sheet, [key], unlockedProtection)) continue;
      const active = activeSheet(w)!;
      const next = replaceCellText(active, w, key, find, replace, scope, caseSensitive);
      if (!next) continue;
      const p = parseKey(key)!;
      w = updateCell(w, p.row, p.col, next.formula ? '' : next.value, next.formula);
    }
    commit(w, true);
  };

  const insertTemplateField = (placeholder: string) => {
    if (!doc || !sheet) return;
    const current = sheet.cells[selected];
    const p=parseKey(selected)!; commit(updateCell(doc,p.row,p.col,placeholder),true);
  };
  const undo = () => { if (!doc || !history.length) return; const prev = history[history.length - 1]; setFuture(f => [cloneWorkbook(doc), ...f.slice(0, 49)]); setHistory(h => h.slice(0, -1)); ref.current = prev; setDoc(prev); setSaved(false); };
  const redo = () => { if (!doc || !future.length) return; const next = future[0]; setHistory(h => [...h, cloneWorkbook(doc)]); setFuture(f => f.slice(1)); ref.current = next; setDoc(next); setSaved(false); };

  const sheet = useMemo(() => doc ? activeSheet(doc) : undefined, [doc]);
  const { rows: ROWS, cols: COLS } = sheetExtent(sheet);
  const cell = sheet?.cells[selected];
  useEffect(() => {
    if (!sheet) return;
    const table = findTableAtCell(sheet, selected);
    const pivot = findPivotAtCell(sheet, selected);
    setDialog({
      selectedTableId: table?.id ?? null,
      selectedPivotId: pivot?.id ?? null,
    });
  }, [selected, sheet?.tables, sheet?.pivotTables, sheet?.id]);

  useEffect(() => {
    document.body.classList.toggle('sheet-format-painter-active', !!paintFormatActive);
    return () => document.body.classList.remove('sheet-format-painter-active');
  }, [paintFormatActive]);

  useEffect(() => {
    if (editing) return;
    setInput(cell?.formula ? (cell.arrayFormula ? `{${cell.formula}}` : cell.formula) : (cell?.value == null ? '' : String(cell.value)));
    const f = cell?.format;
    if (f?.fontFamily) setFontFamily(f.fontFamily);
    if (f?.fontSize) setFontSize(f.fontSize);
    if (f?.numberFormat) setNumberFormat(f.numberFormat);
    if (f?.verticalAlign) setVerticalAlign(f.verticalAlign);
    if (f?.wrap != null) setWrap(!!f.wrap);
  }, [selected, doc, editing, cell?.formula, cell?.value, cell?.format]);
  const resolveConflict = async (choice:'local'|'remote') => {
    if(choice==='remote' && conflict?.remote){ discardOfflineQueue(fileId); setDoc(conflict.remote as Workbook); ref.current=conflict.remote as Workbook; setRevision(conflict.remoteRevision); cacheOfficeSnapshot(fileId,'SHEET',conflict.remoteRevision,conflict.remote); setSaved(true); setConflict(null); setError(''); return; }
    const result=await rebaseOfflineQueue(fileId,'adopt'); if(result.ok){ setDoc(result.document as Workbook); ref.current=result.document as Workbook; setRevision(result.revision); setConflict(result.pendingCount ? conflict : null); setError(result.pendingCount ? t('Safe edits were synced. Overlapping edits stayed pending.','تمت مزامنة التعديلات الآمنة. بقيت التعديلات المتداخلة معلّقة.') : t('Local work was rebased onto the latest remote revision.','تمت إعادة بناء عملك المحلي فوق أحدث إصدار بعيد.')); const {flushOfficeQueue}=await import('@/office/collaboration-v2'); await flushOfficeQueue(fileId,session.current||undefined,r=>setRevision(r),async e=>{if(e?.status===409)setConflict(await prepareOfflineConflict(fileId,'SHEET',e?.code||'OFFICE_OPERATION_CONFLICT'));}); setSaved(offlineQueueCount(fileId)===0); } else setError(t('These changes overlap the remote edit. Keep the conflict open and reconcile manually.','هذه التغييرات تتداخل مع التعديل البعيد. أبقِ التعارض مفتوحًا وقم بالمصالحة يدويًا.'));
  };

  const colNameFor = (n: number) => { let s=''; for (let x=n+1; x>0; x=Math.floor((x-1)/26)) s=String.fromCharCode(65+(x-1)%26)+s; return s; };
  const duplicateColumns = useMemo(() => duplicateColumnsForSheet(sheet, anchor, selected), [sheet, anchor, selected]);
  const textSplitPreview = useMemo(() => textSplitPreviewForSheet(sheet, selected), [sheet, selected]);
  const textOverwriteCount = useMemo(() => textOverwriteCountForSheet(sheet, selected), [sheet, selected, dialogs.textToColumns]);
  const tableHiddenRows = useMemo(() => hiddenTableRowsForSheet(sheet, doc), [sheet, doc]);

  if (!doc || !sheet) return <OfficeOpeningProgress stage={openStage} product="IMKAN Sheet" error={openStage==='error'?(error||null):null} onReady={finishOpen} />;

  const bounds = rangeBounds(anchor, selected);
  const guardKeys = (keys: string[]): boolean => {
    const blocked = firstProtectedKey(sheet, keys, unlockedProtection);
    if (!blocked) return true;
    setError(t(`Cell ${blocked} is protected. Unlock it from Review → Protect sheet.`, `الخلية ${blocked} محمية. افتح قفلها من مراجعة ← حماية الورقة.`));
    return false;
  };
  const guardRange = (start: string, end: string): boolean => {
    const blocked = firstProtectedInRange(sheet, start, end, unlockedProtection);
    if (!blocked) return true;
    setError(t(`Cell ${blocked} is protected. Unlock it from Review → Protect sheet.`, `الخلية ${blocked} محمية. افتح قفلها من مراجعة ← حماية الورقة.`));
    return false;
  };
  const protectedMessage = (blocked: string) => t(
    `Cell ${blocked} is protected. Unlock it from Review → Protect sheet first.`,
    `الخلية ${blocked} محمية. افتح قفلها من مراجعة ← حماية الورقة أولًا.`,
  );
  const display = formulaDisplay(cell, sheet, doc);
  const selectedCell = sheet.cells[selected];
  const autoSum = () => begin(selected, autoSumRange(bounds.start, bounds.end));
  const sortAsc = () => commitMacroStep({ type: 'sort', column: selected.replace(/\d+$/, ''), direction: 'asc', sheetName: sheet.name }, sortSheet(doc, selected.replace(/\d+$/, ''), 'asc'));
  const sortDesc = () => commitMacroStep({ type: 'sort', column: selected.replace(/\d+$/, ''), direction: 'desc', sheetName: sheet.name }, sortSheet(doc, selected.replace(/\d+$/, ''), 'desc'));
  const adjustDecimals = (delta: number) => {
    const base = selectedCell?.format?.decimals ?? 2;
    commit(patchRangeFormat(doc, bounds.start, bounds.end, { decimals: Math.max(0, Math.min(10, base + delta)) }), true);
  };
  const addChartOfType = (type: 'column' | 'bar' | 'line' | 'pie' | 'area' | 'scatter' | 'doughnut' | 'combo') => {
    commit(addChart(doc, type, bounds.start, bounds.end, `${type.charAt(0).toUpperCase()}${type.slice(1)} Chart`), true);
  };
  const formatCell = (key: string): React.CSSProperties => {
    const f = sheet.cells[key]?.format ?? {};
    const conditional = conditionalFormatForCell(sheet, doc, key);
    return {
      fontFamily: f.fontFamily,
      fontSize: f.fontSize ? `${f.fontSize}px` : undefined,
      fontWeight: f.bold ? 700 : 400,
      fontStyle: f.italic ? 'italic' : 'normal',
      color: conditional.color ?? f.color,
      background: conditional.background ?? f.background,
      textAlign: f.align === 'end' ? 'right' : f.align === 'center' ? 'center' : 'left',
      verticalAlign: f.verticalAlign === 'top' ? 'top' : f.verticalAlign === 'bottom' ? 'bottom' : 'middle',
      whiteSpace: f.wrap ? 'normal' : 'nowrap',
      textDecoration: `${f.underline ? 'underline' : ''}${f.strike ? `${f.underline ? ' ' : ''}line-through` : ''}` || 'none',
      borderWidth: f.border ? 2 : 1,
      borderColor: f.borderColor,
      borderStyle: f.border ? 'solid' : undefined,
    };
  };
  const assertValid = (key:string,value:string) => {
    const message = validateCellValue(value, sheet.cells[key]?.validation);
    if (!message) return true;
    setError(message);
    return false;
  };
  const finish = (move?: 'enter' | 'tab' | 'shift-tab') => {
    const key = editingKey ?? selected;
    const parsed = parseKey(key);
    if (!parsed) return;
    const rawValue = input.trim();
    const value = rawValue.startsWith('{=') && rawValue.endsWith('}') ? rawValue.slice(1, -1) : rawValue;
    if (!guardKeys([key])) return;
    if (!assertValid(key, value)) return;
    setError('');
    commit(updateCell(doc, parsed.row, parsed.col, value.startsWith('=') ? '' : value, value.startsWith('=') ? value : undefined), true);
    setEditing(false);
    setEditingKey(null);
    if (move === 'enter') {
      const next = moveAfterEnter(key);
      setAnchor(next);
      setSelected(next);
    } else if (move === 'tab' || move === 'shift-tab') {
      const next = moveAfterTab(key, move === 'shift-tab');
      setAnchor(next);
      setSelected(next);
    }
    gridFocusRef.current?.focus();
  };
  const finishArray = () => {
    const rawValue = input.trim();
    const value = rawValue.startsWith('{=') && rawValue.endsWith('}') ? rawValue.slice(1, -1) : rawValue;
    if (!value.startsWith('=')) { finish('enter'); return; }
    if (!guardRange(bounds.start, bounds.end)) return;
    const a = parseKey(bounds.start)!, b = parseKey(bounds.end)!;
    if (a.row === b.row && a.col === b.col) { finish('enter'); return; }
    let w = cloneWorkbook(doc);
    const target = activeSheet(w)!;
    const range = `${bounds.start}:${bounds.end}`;
    for (let r = a.row; r <= b.row; r++) {
      for (let c = a.col; c <= b.col; c++) {
        const key = cellKey(r, c);
        target.cells[key] = { ...(target.cells[key] ?? { value: null }), value: null, formula: value, arrayFormula: true, arrayRange: range };
      }
    }
    setError('');
    commit(w, true);
    setEditing(false);
    setEditingKey(null);
    gridFocusRef.current?.focus();
  };
  const cancelEdit = () => {
    setInput(editDraft);
    setEditing(false);
    setEditingKey(null);
    gridFocusRef.current?.focus();
  };
  const begin = (key: string, initialValue?: string) => {
    if (!guardKeys([key])) return;
    const current = sheet.cells[key];
    const value = initialValue ?? (current?.formula ?? (current?.value == null ? '' : String(current.value)));
    setAnchor(key);
    setSelected(key);
    setEditingKey(key);
    setEditing(true);
    setEditDraft(value);
    setInput(value);
  };
  const copy = async () => {
    const a = parseKey(anchor)!, b = parseKey(selected)!;
    const rows: string[] = [];
    for (let r = Math.min(a.row, b.row); r <= Math.max(a.row, b.row); r++) {
      const cols: string[] = [];
      for (let c = Math.min(a.col, b.col); c <= Math.max(a.col, b.col); c++) {
        const key = cellKey(r, c);
        if (editing && editingKey === key) cols.push(input);
        else {
          const cellData = sheet.cells[key];
          cols.push(cellData?.formula ?? (cellData?.value == null ? '' : String(cellData.value)));
        }
      }
      rows.push(cols.join('\t'));
    }
    internalClipboard.current = extractRangeData(sheet, doc, bounds.start, bounds.end);
    try {
      await navigator.clipboard?.writeText(rows.join('\n'));
    } catch {
      setError(t('Clipboard access denied. Internal copy is still available for Paste Special.', 'تم رفض الوصول إلى الحافظة. لا يزال النسخ الداخلي متاحًا للصق الخاص.'));
    }
  };
  const pasteSpecial = (mode: PasteMode) => {
    if (editing) finish();
    const matrix = internalClipboard.current;
    if (!matrix?.length) {
      setError(t('Copy a range first, then use Paste Special.', 'انسخ نطاقًا أولاً، ثم استخدم اللصق الخاص.'));
      return;
    }
    const p0 = parseKey(selected)!;
    const endKey = cellKey(p0.row + matrix.length - 1, p0.col + Math.max(...matrix.map((r) => r.length)) - 1);
    if (!guardRange(selected, endKey)) return;
    setError('');
    commit(pasteSpecialWorkbook(doc, selected, matrix, mode), true);
  };
  const paste = async () => {
    if (editing) finish();
    try {
      const txt = await navigator.clipboard?.readText();
      if (!txt) {
        if (internalClipboard.current?.length) pasteSpecial('all');
        else setError(t('Clipboard is empty. Copy cells first.', 'الحافظة فارغة. انسخ الخلايا أولاً.'));
        return;
      }
      const matrix = decodeClipboard(txt);
      const p = parseKey(selected)!;
      for (let ri = 0; ri < matrix.length; ri++) {
        for (let ci = 0; ci < matrix[ri].length; ci++) {
          const target = cellKey(p.row + ri, p.col + ci);
          const parsed = parseClipboardValue(matrix[ri][ci]);
          const probe = parsed.formula ?? parsed.value;
          if (!assertValid(target, probe)) return;
        }
      }
      if (!guardRange(selected, cellKey(p.row + matrix.length - 1, p.col + Math.max(...matrix.map((r) => r.length)) - 1))) return;
      let w = cloneWorkbook(doc);
      matrix.forEach((row, ri) => row.forEach((raw, ci) => {
        const parsed = parseClipboardValue(raw);
        w = updateCell(w, p.row + ri, p.col + ci, parsed.formula ? '' : parsed.value, parsed.formula);
      }));
      setError('');
      commit(w, true);
    } catch {
      if (internalClipboard.current?.length) pasteSpecial('all');
      else setError(t('Clipboard permission denied. Use Copy then Paste Special.', 'تم رفض إذن الحافظة. استخدم نسخ ثم لصق خاص.'));
    }
  };
  const cut = async () => { if (editing) finish(); if (!guardRange(bounds.start, bounds.end)) return; await copy(); commit(clearRange(doc, bounds.start, bounds.end), true); };
  const clearSelected = () => { if (guardRange(bounds.start, bounds.end)) commit(clearRange(doc,bounds.start,bounds.end),true); };
  const openCellNote = () => setDialog({ cellNote: true });
  const saveCellNote = (note: string) => {
    commit(setCellNote(doc, selected, note.trim() || undefined), true);
    setDialog({ cellNote: false });
    if (note.trim()) {
      if (extractMentions(note).length) void notifyOfficeMentions(fileId, note, `Sheet cell ${selected}`).catch(() => undefined);
      void fireSheetRules('on-comment');
    }
  };
  const toggleColumnFilter = () => {
    const col = selected.replace(/\d+$/, '');
    const value = String(selectedCell?.value ?? formulaDisplay(selectedCell, sheet, doc) ?? '').trim();
    if (!value) {
      commit(clearFilter(doc, col), true);
      return;
    }
    commit(sheet.filters?.[col] === value ? clearFilter(doc, col) : setFilter(doc, col, value), true);
  };
  const insertFunction = (name: string) => {
    if (editing && input.trim().startsWith('=')) setInput(`${input}${name}(`);
    else begin(selected, `=${name}(`);
    window.setTimeout(() => document.querySelector<HTMLInputElement>('[aria-label="Formula bar"],[aria-label="شريط الصيغة"]')?.focus(), 0);
  };
  const applyFontFamily = (family:string) => { setFontFamily(family); commitAction(patchRangeFormat(doc,bounds.start,bounds.end,{fontFamily:family} as any),true); };
  const applyFontSize = (size:number) => { setFontSize(size); commitAction(patchRangeFormat(doc,bounds.start,bounds.end,{fontSize:size} as any),true); };
  const applyNumberFormat = (format: NumberFormat) => { setNumberFormat(format); commitAction(patchRangeFormat(doc, bounds.start, bounds.end, { numberFormat: format }), true); };
  const applyVerticalAlign = (align: 'top' | 'middle' | 'bottom') => { setVerticalAlign(align); commitAction(patchRangeFormat(doc, bounds.start, bounds.end, { verticalAlign: align }), true); };
  const applyWrap = (next: boolean) => { setWrap(next); commitAction(patchRangeFormat(doc, bounds.start, bounds.end, { wrap: next }), true); };
  const startFormatPainter = () => {
    if (paintFormatActive) { cancelPainter(); return; }
    if (selectedCell?.format) setPaintFormatActive({ ...selectedCell.format });
    else setError(t('Select a formatted cell first.', 'حدد خلية منسّقة أولاً.'));
  };
  const applyPaintedFormat = (nextAnchor: string, nextFocus: string) => {
    if (!paintFormatActive) return;
    const target = rangeBounds(nextAnchor, nextFocus);
    commit(patchRangeFormat(doc, target.start, target.end, paintFormatActive), true);
  };
  const onColumnWidthChange = (col: number, width: number) => commit(setColumnWidth(doc, colNameFor(col), width), true);
  const onRowHeightChange = (row: number, height: number) => commit(setRowHeight(doc, row, height), true);
  const onAutoFitColumn = (col: number) => commit(setColumnWidth(doc, colNameFor(col), autoFitColumnWidth(sheet, col, doc, ROWS)), true);
  const paintFormat = startFormatPainter;
  const addBorder = () => commit(patchRangeFormat(doc,bounds.start,bounds.end,{border:true}),true);
  const fillDown = () => { const a=parseKey(anchor)!,b=parseKey(selected)!; const minR=Math.min(a.row,b.row),maxR=Math.max(a.row,b.row),col=a.col; if(minR===maxR)return; const source=sheet.cells[cellKey(minR,col)]; if(!source)return; if(!guardRange(cellKey(minR+1,col),cellKey(maxR,col)))return; let w=cloneWorkbook(doc); for(let r=minR+1;r<=maxR;r++){const formula=source.formula?shiftFormulaReferences(source.formula,r-minR,0):undefined; w=updateCell(w,r,col,formula?'':String(source.value??''),formula);} commit(w,true); };
  const fillRight = () => { const a=parseKey(anchor)!,b=parseKey(selected)!; const minC=Math.min(a.col,b.col),maxC=Math.max(a.col,b.col),row=a.row; if(minC===maxC)return; const source=sheet.cells[cellKey(row,minC)]; if(!source)return; if(!guardRange(cellKey(row,minC+1),cellKey(row,maxC)))return; let w=cloneWorkbook(doc); for(let c=minC+1;c<=maxC;c++){const formula=source.formula?shiftFormulaReferences(source.formula,0,c-minC):undefined; w=updateCell(w,row,c,formula?'':String(source.value??''),formula);} commit(w,true); };
  const gridKeyDown = (e: React.KeyboardEvent) => {
    const target = e.target as HTMLElement;
    if (target.closest('[aria-label="Formula bar"],[aria-label="شريط الصيغة"]')) return;
    if (target.closest('[aria-label^="Edit "],[aria-label^="تحرير الخلية"]')) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); undo(); return; }
    if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) { e.preventDefault(); redo(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') { e.preventDefault(); void copy(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'x') { e.preventDefault(); void cut(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') { e.preventDefault(); void paste(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') { e.preventDefault(); fillDown(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); openFind('find'); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'h') { e.preventDefault(); openFind('replace'); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); void saveNow(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') { e.preventDefault(); setDeep({ printPreview: true }); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && !editing) { e.preventDefault(); setAnchor('A1'); setSelected(cellKey(ROWS - 1, COLS - 1)); return; }
    if ((e.ctrlKey || e.metaKey) && ['b', 'i', 'u'].includes(e.key.toLowerCase()) && !editing) { e.preventDefault(); const field = e.key.toLowerCase() === 'b' ? 'bold' : e.key.toLowerCase() === 'i' ? 'italic' : 'underline'; commit(patchRangeFormat(doc, bounds.start, bounds.end, { [field]: !selectedCell?.format?.[field as 'bold' | 'italic' | 'underline'] } as any), true); return; }
    if ((e.ctrlKey || e.metaKey) && e.key === ';' && !editing) { e.preventDefault(); const p = parseKey(selected)!; commit(updateCell(doc, p.row, p.col, new Date().toISOString().slice(0, 10)), true); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'r' && !editing) { e.preventDefault(); fillRight(); return; }
    if (e.altKey && e.key === '=' && !editing) { e.preventDefault(); autoSum(); return; }
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'l' && !editing) { e.preventDefault(); toggleColumnFilter(); return; }
    if ((e.ctrlKey || e.metaKey) && (e.key === 'PageDown' || e.key === 'PageUp') && !editing) { e.preventDefault(); const idx = doc.sheets.findIndex((x) => x.id === doc.activeSheet); const dest = doc.sheets[e.key === 'PageDown' ? Math.min(doc.sheets.length - 1, idx + 1) : Math.max(0, idx - 1)]; if (dest && dest.id !== doc.activeSheet) commit(setActiveSheet(doc, dest.id)); return; }
    if (e.key === 'F2') { e.preventDefault(); begin(selected); return; }
    if (editing) {
      if (e.key === 'Escape') { e.preventDefault(); cancelEdit(); return; }
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && e.shiftKey) { e.preventDefault(); finishArray(); return; }
      if (e.key === 'Enter') { e.preventDefault(); finish('enter'); return; }
      if (e.key === 'Tab') { e.preventDefault(); finish(e.shiftKey ? 'shift-tab' : 'tab'); return; }
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      if (paintFormatActive) { setPaintFormatActive(null); return; }
      if (selectedChartId) { setSelectedChartId(null); setDialog({ chartPanel: false }); return; }
      return;
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      if (selectedImageId) {
        commit(deleteImage(doc, selectedImageId), true);
        setSelectedImageId(null);
        return;
      }
      if (selectedChartId) {
        commit(deleteChart(doc, selectedChartId), true);
        setSelectedChartId(null);
        setDialog({ chartPanel: false });
        return;
      }
      clearSelected();
      return;
    }
    if (e.key === 'Home' || e.key === 'End' || e.key === 'PageUp' || e.key === 'PageDown') {
      e.preventDefault();
      const action = e.key === 'Home'
        ? (e.ctrlKey || e.metaKey ? 'ctrl-home' : 'home')
        : e.key === 'End'
          ? (e.ctrlKey || e.metaKey ? 'ctrl-end' : 'end')
          : e.key === 'PageUp'
            ? 'page-up'
            : 'page-down';
      const next = navigateSelection(selected, action, ROWS - 1, COLS - 1);
      if (!e.shiftKey) setAnchor(next);
      setSelected(next);
      return;
    }
    if (isPrintableInputKey(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); begin(selected, e.key); return; }
    if (e.key === 'Enter') { e.preventDefault(); begin(selected); return; }
    const delta = e.key === 'ArrowDown' ? [1, 0] : e.key === 'ArrowUp' ? [-1, 0] : e.key === 'ArrowRight' ? [0, 1] : e.key === 'ArrowLeft' ? [0, -1] : null;
    if (delta) {
      e.preventDefault();
      const next = moveCell(selected, delta[0], delta[1], ROWS - 1, COLS - 1);
      if (!next) return;
      if (!e.shiftKey) setAnchor(next);
      setSelected(next);
    }
  };
  const contextItem = (label: string, action?: () => void, shortcut?: string, disabled = false) => (
    <button type="button" disabled={disabled || !action} onClick={() => { action?.(); setContextMenu(null); }} className="sheet-context-item">
      <span>{label}</span>
      {shortcut ? <span className="sheet-context-shortcut">{shortcut}</span> : null}
    </button>
  );
  const addNewNamedRange = () => setDialog({ namedRange: true });
  const addConditional = () => setDialog({ conditionalFormat: true });
  const openDataValidation = () => setDialog({ dataValidation: true });
  const openRenameSheet = () => setDialog({ renameSheet: true });
  const openHelp = () => setDialog({ help: true });

  const selectionArea = (parseKey(bounds.end)!.row - parseKey(bounds.start)!.row + 1) * (parseKey(bounds.end)!.col - parseKey(bounds.start)!.col + 1);
  const selectionKeys = selectionArea <= 20000
    ? selectedKeys(anchor, selected)
    : Object.keys(sheet.cells).filter((key) => {
        const parsed = parseKey(key);
        if (!parsed) return false;
        const a = parseKey(bounds.start)!, b = parseKey(bounds.end)!;
        return parsed.row >= a.row && parsed.row <= b.row && parsed.col >= a.col && parsed.col <= b.col;
      });
  const selectionCount = selectionArea;
  const rangeLabel = selectionCount === 1 ? selected : `${bounds.start}:${bounds.end}`;
  const selectionStats = (() => {
    let sum = 0, numeric = 0, nonEmpty = 0;
    for (const key of selectionKeys) {
      const c = sheet.cells[key];
      if (!c) continue;
      let value: unknown = c.value;
      if (c.formula) { try { value = evalFormula(c.formula, sheet, new Set(), doc); } catch { value = null; } }
      if (value !== null && value !== undefined && value !== '') nonEmpty++;
      const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
      if (Number.isFinite(n)) { sum += n; numeric++; }
    }
    return { sum, numeric, nonEmpty, average: numeric ? sum / numeric : 0 };
  })();
  const fmtStat = (n: number) => Number.isInteger(n) ? String(n) : n.toFixed(2);
  const cellNotes = Object.entries(sheet.cells)
    .filter(([, c]) => c.note?.trim())
    .map(([key, c]) => ({ key, note: c.note!.trim() }));
  const selectedPivot = sheet.pivotTables?.find((pv) => pv.id === dialogs.selectedPivotId) ?? null;
  const aiTargetCell = () => {
    const start = parseKey(bounds.start)!, end = parseKey(bounds.end)!;
    for (let row = end.row + 1; row <= end.row + 200; row++) {
      const key = cellKey(row, start.col);
      const cell = sheet.cells[key];
      if (!cell || ((cell.value === null || cell.value === undefined || cell.value === '') && !cell.formula)) return key;
    }
    return cellKey(end.row + 1, start.col);
  };
  const getSheetAiContext = () => {
    const start = parseKey(bounds.start)!, end = parseKey(bounds.end)!;
    const values: unknown[][] = [];
    for (let row = start.row; row <= Math.min(end.row, start.row + 499); row++) {
      const line: unknown[] = [];
      for (let col = start.col; col <= Math.min(end.col, start.col + 51); col++) {
        const cell = sheet.cells[cellKey(row, col)];
        if (!cell) { line.push(null); continue; }
        if (cell.formula) { try { line.push(evalFormula(cell.formula, sheet, new Set(), doc)); } catch { line.push(null); } }
        else line.push(cell.value ?? null);
      }
      values.push(line);
    }
    return { rangeLabel: bounds.start === bounds.end ? bounds.start : `${bounds.start}:${bounds.end}`, values, targetCellLabel: aiTargetCell() };
  };
  const insertSheetAiCell = (text: string, isFormula: boolean) => {
    const target = aiTargetCell();
    if (!guardKeys([target])) return;
    const parsed = parseKey(target)!;
    commit(updateCell(doc, parsed.row, parsed.col, isFormula ? '' : text, isFormula ? text : undefined), true);
    setAnchor(target);
    setSelected(target);
  };
  const sep = { label: '', separator: true };
  const numberFormatAr: Record<string, string> = {
    general: 'عام', number: 'رقم', currency: 'عملة', accounting: 'محاسبة', percent: 'نسبة مئوية',
    date: 'تاريخ', time: 'وقت', datetime: 'تاريخ ووقت', scientific: 'علمي',
  };
  const menus: OfficeMenu[] = [
    { label: t('File', 'ملف'), items: [
      { label: t('Save', 'حفظ'), shortcut: 'Ctrl+S', onClick: () => void saveNow() },
      sep,
      { label: t('Export as XLSX', 'تصدير بصيغة XLSX'), onClick: () => void exportAs('xlsx') },
      { label: t('Export as CSV', 'تصدير بصيغة CSV'), onClick: () => void exportAs('csv') },
      { label: t('Export as ODS (OpenDocument)', 'تصدير بصيغة ODS (OpenDocument)'), onClick: () => void exportAs('ods') },
      { label: t('Export / print PDF', 'تصدير / طباعة PDF'), onClick: exportPdf },
      { label: t('Share…', 'مشاركة…'), onClick: () => setShareOpen(true) },
      sep,
      { label: t('Print', 'طباعة'), shortcut: 'Ctrl+P', onClick: () => window.print() },
      { label: t('Print preview…', 'معاينة الطباعة…'), onClick: () => setDeep({ printPreview: true }) },
      { label: t('Print setup…', 'إعداد الطباعة…'), onClick: () => setDialog({ printSetup: true }) },
      sep,
      { label: t('Import external CSV…', 'استيراد CSV خارجي…'), onClick: () => setDeep({ externalData: true }) },
      sep,
      { label: t('Version history', 'سجل الإصدارات'), onClick: () => setInspector('history') },
      { label: t('Templates…', 'القوالب…'), onClick: () => router.push('/office/templates') },
      { label: t('Save as template…', 'حفظ كقالب…'), onClick: () => router.push(`/office/templates?sourceFileId=${encodeURIComponent(fileId)}&sourceName=${encodeURIComponent(doc.title || 'Spreadsheet')}`) },
      { label: t('Back to files', 'عودة إلى الملفات'), onClick: () => router.push('/files') },
    ] },
    { label: t('Edit', 'تحرير'), items: [
      { label: t('Undo', 'تراجع'), shortcut: 'Ctrl+Z', disabled: !history.length, onClick: undo },
      { label: t('Redo', 'إعادة'), shortcut: 'Ctrl+Y', disabled: !future.length, onClick: redo },
      sep,
      { label: t('Cut', 'قص'), shortcut: 'Ctrl+X', onClick: () => void cut() },
      { label: t('Copy', 'نسخ'), shortcut: 'Ctrl+C', onClick: () => void copy() },
      { label: t('Paste', 'لصق'), shortcut: 'Ctrl+V', onClick: () => void paste() },
      { label: t('Paste Special…', 'لصق خاص…'), onClick: () => setDialog({ pasteSpecial: true }) },
      { label: t('Clear', 'مسح'), onClick: clearSelected },
      sep,
      { label: t('Find', 'بحث'), shortcut: 'Ctrl+F', onClick: () => openFind('find') },
      { label: t('Replace', 'استبدال'), shortcut: 'Ctrl+H', onClick: () => openFind('replace') },
    ] },
    { label: t('View', 'عرض'), items: [
      { label: gridlines ? t('Hide gridlines', 'إخفاء خطوط الشبكة') : t('Show gridlines', 'إظهار خطوط الشبكة'), onClick: () => setGridlines((v) => !v) },
      { label: t('Freeze panes', 'تجميد الأجزاء'), onClick: () => commit(toggleFreeze(doc, 1, 1), true) },
      { label: t('Freeze top row', 'تجميد الصف العلوي'), onClick: () => commit(freeze(doc, 1, 0), true) },
      { label: t('Freeze first column', 'تجميد العمود الأول'), onClick: () => commit(freeze(doc, 0, 1), true) },
      { label: t('Freeze at selection', 'التجميد عند التحديد'), onClick: () => { const f = freezeAtSelection(selected); if (f) commit(freeze(doc, f.rows, f.cols), true); } },
      { label: t('Unfreeze panes', 'إلغاء تجميد الأجزاء'), disabled: !(sheet.frozenRows || sheet.frozenColumns), onClick: () => commit(freeze(doc, 0, 0), true) },
      sep,
      { label: t('Hide row', 'إخفاء الصف'), onClick: () => { const p = parseKey(selected)!; commit(hideRows(doc, p.row, p.row), true); } },
      { label: t('Hide column', 'إخفاء العمود'), onClick: () => commit(hideColumns(doc, colNameFor(parseKey(selected)!.col)), true) },
      { label: t('Unhide rows', 'إظهار الصفوف'), onClick: () => commit(unhideRows(doc), true) },
      { label: t('Unhide columns', 'إظهار الأعمدة'), onClick: () => commit(unhideColumns(doc), true) },
      sep,
      { label: t('Zoom in', 'تكبير'), disabled: zoom >= 200, onClick: () => setZoom((z) => Math.min(200, z + 25)) },
      { label: t('Zoom out', 'تصغير'), disabled: zoom <= 50, onClick: () => setZoom((z) => Math.max(50, z - 25)) },
      { label: t('Zoom to 100%', 'التكبير إلى 100٪'), disabled: zoom === 100, onClick: () => setZoom(100) },
      sep,
      { label: t('Properties & format', 'الخصائص والتنسيق'), onClick: () => setInspector('properties') },
    ] },
    { label: t('Insert', 'إدراج'), items: [
      { label: t('Function…', 'دالة…'), onClick: () => setInspector('functions') },
      { label: t('Table', 'جدول'), onClick: () => setDialog({ createTable: true }) },
      { label: t('Pivot table', 'جدول محوري'), onClick: () => setDialog({ createPivot: true }) },
      sep,
      { label: t('Column chart', 'مخطط أعمدة'), onClick: () => addChartOfType('column') },
      { label: t('Bar chart', 'مخطط أشرطة'), onClick: () => addChartOfType('bar') },
      { label: t('Line chart', 'مخطط خطي'), onClick: () => addChartOfType('line') },
      { label: t('Pie chart', 'مخطط دائري'), onClick: () => addChartOfType('pie') },
      { label: t('Area chart', 'مخطط مساحي'), onClick: () => addChartOfType('area') },
      { label: t('Scatter chart', 'مخطط مبعثر'), onClick: () => addChartOfType('scatter') },
      { label: t('Doughnut chart', 'مخطط حلقي'), onClick: () => addChartOfType('doughnut') },
      { label: t('Combo chart', 'مخطط مركب'), onClick: () => addChartOfType('combo') },
      sep,
      { label: t('Cell note…', 'ملاحظة خلية…'), onClick: openCellNote },
      { label: t('Insert row', 'إدراج صف'), onClick: () => { const p = parseKey(selected)!; commitMacroStep({ type: 'insertRows', atRow: p.row, count: 1, sheetName: sheet.name }, insertRows(doc, p.row, 1)); } },
      { label: t('Insert column', 'إدراج عمود'), onClick: () => { const p = parseKey(selected)!; commit(insertColumns(doc, p.col, 1), true); } },
      { label: t('New sheet', 'ورقة جديدة'), onClick: () => commit(addSheet(doc), true) },
      sep,
      { label: t('Image…', 'صورة…'), onClick: () => setDeep({ image: true }) },
      { label: t('Sparkline…', 'خط مصغر…'), onClick: () => setDeep({ sparkline: true }) },
    ] },
    { label: t('Format', 'تنسيق'), items: [
      { label: t('Bold', 'عريض'), shortcut: 'Ctrl+B', onClick: () => commit(patchRangeFormat(doc, bounds.start, bounds.end, { bold: !selectedCell?.format?.bold })) },
      { label: t('Italic', 'مائل'), shortcut: 'Ctrl+I', onClick: () => commit(patchRangeFormat(doc, bounds.start, bounds.end, { italic: !selectedCell?.format?.italic })) },
      { label: t('Underline', 'تسطير'), shortcut: 'Ctrl+U', onClick: () => commit(patchRangeFormat(doc, bounds.start, bounds.end, { underline: !selectedCell?.format?.underline })) },
      { label: t('Strikethrough', 'شطب'), onClick: () => commit(patchRangeFormat(doc, bounds.start, bounds.end, { strike: !selectedCell?.format?.strike })) },
      sep,
      ...NUMBER_FORMAT_OPTIONS.map((opt) => ({
        label: `${t('Number format', 'تنسيق الرقم')}: ${ar ? (numberFormatAr[opt.value] ?? opt.label) : opt.label}`,
        onClick: () => applyNumberFormat(opt.value),
      })),
      sep,
      { label: t('Merge cells', 'دمج الخلايا'), onClick: () => commit(mergeRange(doc, bounds.start, bounds.end), true) },
      { label: t('Unmerge cells', 'إلغاء دمج الخلايا'), onClick: () => commit(unmergeRange(doc, bounds.start, bounds.end), true) },
      { label: wrap ? t('Unwrap text', 'إلغاء التفاف النص') : t('Wrap text', 'التفاف النص'), onClick: () => applyWrap(!wrap) },
      { label: t('Borders', 'حدود'), onClick: addBorder },
      { label: t('Format painter', 'نسخ التنسيق'), onClick: paintFormat },
      sep,
      { label: t('Conditional formatting…', 'التنسيق الشرطي…'), onClick: addConditional },
      { label: t('Clear formatting', 'مسح التنسيق'), onClick: () => commit(clearRangeFormat(doc, bounds.start, bounds.end), true) },
    ] },
    { label: t('Data', 'بيانات'), items: [
      { label: t('Sort A → Z', 'ترتيب تصاعدي'), onClick: sortAsc },
      { label: t('Sort Z → A', 'ترتيب تنازلي'), onClick: sortDesc },
      { label: t('Sort range…', 'ترتيب النطاق…'), onClick: () => setDialog({ sortRange: true }) },
      sep,
      { label: t('Filter…', 'تصفية…'), onClick: () => setDialog({ filterColumn: true }) },
      { label: t('Filter by selected value', 'تصفية حسب القيمة المحددة'), onClick: toggleColumnFilter },
      { label: t('Clear all filters', 'مسح كل عوامل التصفية'), disabled: !sheet.filters || !Object.keys(sheet.filters).length, onClick: () => commit(clearFilter(doc), true) },
      sep,
      { label: t('Data validation…', 'التحقق من البيانات…'), onClick: openDataValidation },
      { label: t('Named ranges…', 'النطاقات المسماة…'), onClick: addNewNamedRange },
      { label: t('Remove duplicates…', 'إزالة التكرارات…'), onClick: () => setDialog({ removeDuplicates: true }) },
      { label: t('Text to columns…', 'تقسيم النص إلى أعمدة…'), onClick: () => setDialog({ textToColumns: true }) },
      { label: t('Data cleaning…', 'تنظيف البيانات…'), onClick: () => setDeep({ cleaning: true }) },
      sep,
      { label: t('Goal seek & what-if…', 'البحث عن هدف وتحليل ماذا لو…'), onClick: () => setDeep({ whatIf: true }) },
      { label: t('Import external CSV…', 'استيراد CSV خارجي…'), onClick: () => setDeep({ externalData: true }) },
      sep,
      { label: t('Protect sheet / range…', 'حماية الورقة / النطاق…'), onClick: () => setDeep({ protection: true }) },
    ] },
    { label: t('Review', 'مراجعة'), items: [
      { label: t('Protect sheet / range…', 'حماية الورقة / النطاق…'), onClick: () => setDeep({ protection: true }) },
      { label: t('Cell note…', 'ملاحظة خلية…'), onClick: openCellNote },
      { label: t('Comments & notes', 'التعليقات والملاحظات'), onClick: () => setInspector('comments') },
      sep,
      { label: t('Version history', 'سجل الإصدارات'), onClick: () => setInspector('history') },
    ] },
    { label: t('Tools', 'أدوات'), items: [
      { label: t('Functions', 'الدوال'), onClick: () => setInspector('functions') },
      { label: t('Find', 'بحث'), shortcut: 'Ctrl+F', onClick: () => openFind('find') },
      { label: t('Replace', 'استبدال'), shortcut: 'Ctrl+H', onClick: () => openFind('replace') },
      { label: t('AutoSum', 'جمع تلقائي'), onClick: autoSum },
      { label: t('Fill down', 'تعبئة لأسفل'), shortcut: 'Ctrl+D', onClick: fillDown },
      { label: t('Data cleaning…', 'تنظيف البيانات…'), onClick: () => setDeep({ cleaning: true }) },
      { label: t('Goal seek & what-if…', 'البحث عن هدف وتحليل ماذا لو…'), onClick: () => setDeep({ whatIf: true }) },
      { label: t('Print preview…', 'معاينة الطباعة…'), onClick: () => setDeep({ printPreview: true }) },
      sep,
      { label: t('Rename sheet…', 'إعادة تسمية الورقة…'), onClick: openRenameSheet },
      { label: t('Delete sheet', 'حذف الورقة'), disabled: doc.sheets.length <= 1, onClick: () => commit(deleteActiveSheet(doc), true) },
    ] },
    { label: t('Automate', 'أتمتة'), items: [
      { label: t('Automation rules…', 'قواعد الأتمتة…'), onClick: () => setInspector('automate') },
      { label: t('Approval status & decision…', 'حالة الموافقة والقرار…'), onClick: () => openSignApproval('approval') },
      sep,
      { label: t('Macros & custom functions…', 'الماكرو والدوال المخصصة…'), onClick: () => setInspector('macros') },
      { label: macroRecording ? t('Recording macro…', 'جارٍ تسجيل ماكرو…') : t('Record macro', 'تسجيل ماكرو'), onClick: () => { setInspector('macros'); if (!macroRecording) startMacroRecording(); } },
    ] },
    { label: t('Help', 'مساعدة'), items: [
      { label: t('Help centre…', 'مركز المساعدة…'), shortcut: 'F1', onClick: () => openOfficeHelp() },
      { label: t('Sheet help', 'مساعدة Sheet'), onClick: openHelp },
      { label: t('Function reference', 'مرجع الدوال'), onClick: () => setInspector('functions') },
    ] },
  ];
  const rail: OfficeRailItem[] = [
    { id: 'functions', label: t('Functions', 'الدوال'), icon: 'fx', active: inspector === 'functions', onClick: () => toggleInspector('functions') },
    { id: 'properties', label: t('Properties', 'الخصائص'), icon: '◧', active: inspector === 'properties', onClick: () => toggleInspector('properties') },
    { id: 'comments', label: t('Comments', 'التعليقات'), icon: '💬', active: inspector === 'comments', onClick: () => toggleInspector('comments') },
    { id: 'pivot', label: t('Pivot', 'المحوري'), icon: '▦', active: inspector === 'pivot', onClick: () => toggleInspector('pivot') },
    { id: 'history', label: t('History', 'السجل'), icon: '↺', active: inspector === 'history', onClick: () => toggleInspector('history') },
    { id: 'automate', label: t('Automate', 'أتمتة'), icon: '⚙', active: inspector === 'automate', onClick: () => toggleInspector('automate') },
    { id: 'macros', label: t('Macros & custom functions', 'الماكرو والدوال المخصصة'), icon: '▶', active: inspector === 'macros', onClick: () => toggleInspector('macros') },
    { id: 'ai', label: t('AI assistant', 'مساعد الذكاء الاصطناعي'), icon: '✦', active: inspector === 'ai', onClick: () => toggleInspector('ai') },
  ];
  const inspectorNode = inspector === 'ai' ? (
    <AiAssistantPanel ar={ar} app="sheet" onClose={() => setInspector(null)} getSheetContext={getSheetAiContext}
      onSheetInsertFormula={(formula) => insertSheetAiCell(formula, true)}
      onSheetInsertNote={(text) => insertSheetAiCell(text, false)}
      onSheetInsertChart={(type) => addChartOfType(type)} />
  ) : inspector === 'functions' ? (
    <SheetFunctionsInspector ar={ar} selected={selected} customFunctions={doc.customFunctions ?? []} onInsert={insertFunction} onClose={() => setInspector(null)} />
  ) : inspector === 'properties' ? (
    <SheetPropertiesInspector
      ar={ar} selected={selected} rangeLabel={rangeLabel} sheetName={sheet.name}
      cell={selectedCell} display={display} numberFormat={numberFormat} wrap={wrap}
      onClose={() => setInspector(null)}
      onBold={() => commit(patchRangeFormat(doc, bounds.start, bounds.end, { bold: !selectedCell?.format?.bold }))}
      onItalic={() => commit(patchRangeFormat(doc, bounds.start, bounds.end, { italic: !selectedCell?.format?.italic }))}
      onUnderline={() => commit(patchRangeFormat(doc, bounds.start, bounds.end, { underline: !selectedCell?.format?.underline }))}
      onStrike={() => commit(patchRangeFormat(doc, bounds.start, bounds.end, { strike: !selectedCell?.format?.strike }))}
      onAlign={(v) => commit(patchRangeFormat(doc, bounds.start, bounds.end, { align: v }))}
      onWrap={applyWrap} onNumberFormat={applyNumberFormat}
      onConditional={addConditional} onValidation={openDataValidation}
      onNamedRange={addNewNamedRange} onCellNote={openCellNote}
    />
  ) : inspector === 'comments' ? (
    <SheetCommentsInspector
      ar={ar} fileId={fileId} selected={selected} notes={cellNotes}
      onSelectCell={(key) => { setAnchor(key); setSelected(key); gridFocusRef.current?.focus(); }}
      onAddNote={openCellNote} onClose={() => setInspector(null)}
    />
  ) : inspector === 'history' ? (
    <div className="flex h-full min-h-0 w-full min-w-0 flex-col">
      <div className="flex gap-1.5 border-b border-[#e8eaed] px-4 py-2">
        <button type="button" className="rounded border border-[#d4d7da] px-3 py-1.5 text-[12px] disabled:opacity-40" disabled={!history.length} onClick={undo}>{t('Undo', 'تراجع')} (Ctrl+Z)</button>
        <button type="button" className="rounded border border-[#d4d7da] px-3 py-1.5 text-[12px] disabled:opacity-40" disabled={!future.length} onClick={redo}>{t('Redo', 'إعادة')} (Ctrl+Y)</button>
      </div>
      <div className="min-h-0 flex-1">
        <OfficeVersionsPanel ar={ar} kind="sheet" fileId={fileId} revision={revision} currentContent={doc}
          onRestored={() => { void openOfficeDocument(fileId).then((r) => { const w = r.content as Workbook; if (w?.type === 'SHEET') { ref.current = w; setDoc(w); setRevision(r.revision); setSaved(true); } }).catch(() => window.location.reload()); }}
          onClose={() => setInspector(null)} />
      </div>
    </div>
  ) : inspector === 'automate' ? (
    <OfficeAutomatePanel ar={ar} fileId={fileId} automation={normalizeAutomationClient(doc.automation)}
      onChange={(automation) => commit({ ...doc, automation }, true)} onClose={() => setInspector(null)} />
  ) : inspector === 'macros' ? (
    <SheetMacrosPanel ar={ar} doc={doc} recording={macroRecording} recordedSteps={macroStepCount}
      onStartRecording={startMacroRecording} onStopRecording={stopMacroRecording} onDiscardRecording={discardMacroRecording}
      onCommit={commitWithoutRecording} onClose={() => setInspector(null)} />
  ) : inspector === 'pivot' ? (
    selectedPivot ? (
      <OfficePivotPanel
        embedded ar={ar} pivot={selectedPivot}
        result={buildPivot(sheet, selectedPivot, doc)}
        onChange={(patch) => { let w = updatePivot(doc, selectedPivot.id, patch); w = refreshPivotToSheet(w, selectedPivot.id); commit(w, true); }}
        onRefresh={() => commit(refreshPivotToSheet(doc, selectedPivot.id), true)}
        onDelete={() => { commit(deletePivotTable(doc, selectedPivot.id), true); setDialog({ selectedPivotId: null }); }}
        onClose={() => setInspector(null)}
      />
    ) : (
      <aside className="flex h-full w-full min-w-0 flex-col overflow-hidden bg-white text-[13px]" dir={ar ? 'rtl' : 'ltr'}>
        <div className="flex items-center justify-between border-b px-4 py-3">
          <h2 className="text-[15px] font-semibold">{t('Pivot table', 'الجدول المحوري')}</h2>
          <button type="button" className="rounded px-2 py-1 text-[12px] text-[#6d7278] hover:bg-[#f3f5f7]" onClick={() => setInspector(null)}>{t('Close', 'إغلاق')}</button>
        </div>
        <div className="space-y-3 p-4">
          <p className="text-[12px] leading-5 text-[#6d7278]">
            {sheet.pivotTables?.length
              ? t('Select a cell inside a pivot table to edit it here, or create a new one from the current selection.', 'حدد خلية داخل جدول محوري لتحريره هنا، أو أنشئ جدولًا جديدًا من التحديد الحالي.')
              : t('No pivot table on this sheet yet. Create one from the current selection.', 'لا يوجد جدول محوري في هذه الورقة بعد. أنشئ واحدًا من التحديد الحالي.')}
          </p>
          <button type="button" className="w-full rounded bg-[var(--wd-primary)] px-3 py-1.5 text-[12px] font-medium text-white" onClick={() => setDialog({ createPivot: true })}>
            {t('Create pivot table…', 'إنشاء جدول محوري…')}
          </button>
        </div>
      </aside>
    )
  ) : undefined;

  return <div id="office-main" dir={ar?'rtl':'ltr'} className="imkan-sheet h-dvh overflow-hidden">
    <OfficeShell type="SHEET" fileId={fileId} title={doc.title} revision={revision} saved={saved} saving={saving} ar={ar} presence={<OfficePresenceView items={presence} ar={ar}/>}/>
    <OfficeZohoShell
      app="sheet"
      ar={ar}
      title={doc.title}
      saveLabel={saving ? t('Saving…', 'جارٍ الحفظ…') : saved && offlineQueueCount(fileId)===0 ? t('Saved', 'تم الحفظ') : officeSyncStatusText(ar,{online:typeof navigator==='undefined'?true:navigator.onLine,queueCount:offlineQueueCount(fileId),failed:Boolean(error)&&isOfficeSyncErrorText(error)})}
      presence={<OfficePresenceView items={presence} ar={ar} />}
      titleBarExtra={<OfficeSignApprovalBar fileId={fileId} ar={ar} app="sheet" />}
      menus={menus}
      toolbar={(
        <SheetZohoToolbar
          ar={ar} gridlines={gridlines} canUndo={!!history.length} canRedo={!!future.length}
          fontFamily={fontFamily} fontSize={fontSize} numberFormat={numberFormat}
          verticalAlign={verticalAlign} wrap={wrap} paintActive={!!paintFormatActive}
          cellFormat={selectedCell?.format} ribbonTab={sheetTab} onRibbonTabChange={setSheetTab}
          onOpenFunctions={() => setInspector('functions')}
          onFindReplace={openFind} onAutoSum={autoSum} onSortAsc={sortAsc} onSortDesc={sortDesc}
          onDecimalIncrease={() => adjustDecimals(1)} onDecimalDecrease={() => adjustDecimals(-1)}
          onUnmerge={() => commit(unmergeRange(doc, bounds.start, bounds.end), true)}
          onFillDown={fillDown} onChartType={addChartOfType}
          onFreezeTopRow={() => commit(freeze(doc, 1, 0), true)}
          onFreezeFirstColumn={() => commit(freeze(doc, 0, 1), true)}
          onAutoFitColumn={() => { const p = parseKey(selected)!; onAutoFitColumn(p.col); }}
          onFontFamily={applyFontFamily} onFontSize={applyFontSize} onNumberFormat={applyNumberFormat}
          onVerticalAlign={applyVerticalAlign} onWrap={applyWrap}
          onUndo={undo} onRedo={redo}
          onCopy={() => void copy()} onCut={() => void cut()} onPaste={() => void paste()}
          onPasteSpecial={() => setDialog({ pasteSpecial: true })} onClear={clearSelected}
          onPaint={paintFormat} onBorder={addBorder}
          onBold={() => commit(patchRangeFormat(doc, bounds.start, bounds.end, { bold: !selectedCell?.format?.bold }))}
          onItalic={() => commit(patchRangeFormat(doc, bounds.start, bounds.end, { italic: !selectedCell?.format?.italic }))}
          onUnderline={() => commit(patchRangeFormat(doc, bounds.start, bounds.end, { underline: !selectedCell?.format?.underline }))}
          onStrike={() => commit(patchRangeFormat(doc, bounds.start, bounds.end, { strike: !selectedCell?.format?.strike }))}
          onColor={(v) => commit(patchRangeFormat(doc, bounds.start, bounds.end, { color: v }))}
          onBg={(v) => commit(patchRangeFormat(doc, bounds.start, bounds.end, { background: v }))}
          onAlign={(v) => commit(patchRangeFormat(doc, bounds.start, bounds.end, { align: v }))}
          onMerge={() => commit(mergeRange(doc, bounds.start, bounds.end), true)}
          onFilter={toggleColumnFilter} onValidation={openDataValidation} onConditional={addConditional}
          onNamedRange={addNewNamedRange}
          onTable={() => setDialog({ createTable: true })}
          onPivot={() => setDialog({ createPivot: true })}
          onFreeze={() => commit(toggleFreeze(doc, 1, 1), true)}
          onGridlines={() => setGridlines((v) => !v)}
          onInsertRows={() => { const p = parseKey(selected)!; commitMacroStep({ type: 'insertRows', atRow: p.row, count: 1, sheetName: sheet.name }, insertRows(doc, p.row, 1)); }}
          onDeleteRows={() => { const p = parseKey(selected)!; commitMacroStep({ type: 'deleteRows', atRow: p.row, count: 1, sheetName: sheet.name }, deleteRows(doc, p.row, 1)); }}
          onInsertColumns={() => { const p = parseKey(selected)!; commit(insertColumns(doc, p.col, 1), true); }}
          onDeleteColumns={() => { const p = parseKey(selected)!; commit(deleteColumns(doc, p.col, 1), true); }}
          onHideRow={() => { const p = parseKey(selected)!; commit(hideRows(doc, p.row, p.row), true); }}
          onHideColumn={() => commit(hideColumns(doc, colNameFor(parseKey(selected)!.col)), true)}
          onUnhideRows={() => commit(unhideRows(doc), true)}
          onUnhideColumns={() => commit(unhideColumns(doc), true)}
          onRemoveDuplicates={() => setDialog({ removeDuplicates: true })}
          onTextToColumns={() => setDialog({ textToColumns: true })}
          onCellNote={openCellNote}
          onCleaning={() => setDeep({ cleaning: true })}
          onWhatIf={() => setDeep({ whatIf: true })}
          onProtection={() => setDeep({ protection: true })}
          onExternalData={() => setDeep({ externalData: true })}
          onImage={() => setDeep({ image: true })}
          onSparkline={() => setDeep({ sparkline: true })}
          onPrintPreview={() => setDeep({ printPreview: true })}
        />
      )}
      rail={rail}
      inspector={inspectorNode}
      inspectorLabel={t('Panel', 'اللوحة')}
      onInspectorClose={() => setInspector(null)}
      statusLeft={(
        <span className="truncate">
          {sheet.name} · {rangeLabel} · {t('Count', 'العدد')} {selectionStats.nonEmpty}
          {revision ? ` · R${revision}` : ''}
        </span>
      )}
      statusRight={(
        <span className="flex min-w-0 items-center gap-2">
          {selectionStats.numeric > 0 ? (
            <span className="truncate">
              {t('Sum', 'المجموع')} {fmtStat(selectionStats.sum)} · {t('Average', 'المتوسط')} {fmtStat(selectionStats.average)} · {t('Count', 'العدد')} {selectionStats.nonEmpty}
            </span>
          ) : null}
          <span className="flex shrink-0 items-center gap-1" dir="ltr">
            <button type="button" aria-label={t('Zoom out', 'تصغير')} disabled={zoom <= 50} onClick={() => setZoom((z) => Math.max(50, z - 25))} className="px-1 disabled:opacity-40">−</button>
            <button type="button" aria-label={t('Zoom to 100%', 'التكبير إلى 100٪')} onClick={() => setZoom(100)}>{zoom}%</button>
            <button type="button" aria-label={t('Zoom in', 'تكبير')} disabled={zoom >= 200} onClick={() => setZoom((z) => Math.min(200, z + 25))} className="px-1 disabled:opacity-40">+</button>
          </span>
        </span>
      )}
      onShare={() => setShareOpen(true)}
      shareLabel={t('Share', 'مشاركة')}
      backHref="/files"
    >
      <div className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden">
    <SheetFormulaBar
      ar={ar} selected={selected} formulaValue={input} display={display} customFunctions={doc.customFunctions ?? []}
      onFormulaChange={setInput}
      onFormulaCommit={(move) => { if (move === 'cancel') { cancelEdit(); return; } if (editing) finish(move); else begin(selected); }}
      onBeginEdit={() => begin(selected)}
      onOpenFunctions={() => setInspector('functions')}
      onNameBoxSubmit={(value) => {
        const target = resolveNameBoxTarget(doc, sheet.id, value);
        if (target) { setAnchor(target.anchor); setSelected(target.focus); gridFocusRef.current?.focus(); }
        else setError(t(`"${value}" is not a cell reference or named range.`, `"${value}" ليس مرجع خلية أو نطاقًا مسمى.`));
      }}
    />
    <style>{printSetupCss(sheet.printSettings)}</style>
    <OfficeTemplateFields templateId={templateId} ar={ar} onInsert={insertTemplateField} />
    <OfficeMobile type="SHEET" ar={ar} undo={undo} redo={redo} bold={()=>commit(patchFormat(doc,selected,{bold:!selectedCell?.format?.bold}))} italic={()=>commit(patchFormat(doc,selected,{italic:!selectedCell?.format?.italic}))} underline={()=>commit(patchFormat(doc,selected,{underline:!selectedCell?.format?.underline}))} selectedCell={selected} formulaValue={input} editingCell={editing} onFormulaChange={setInput} onFormulaCommit={(move)=>{if(move==='cancel'){cancelEdit();return;}if(editing)finish(move);else begin(selected);}} onBeginCellEdit={()=>begin(selected)} find={()=>setFindOpen(true)} onPanel={()=>setInspector('properties')} save={()=>persist(ref.current!)} />
      <div className="sheet-workspace flex min-h-0 flex-1 flex-col">
      <div ref={gridFocusRef}  className="relative flex min-h-0 flex-1 flex-col overflow-hidden outline-none" tabIndex={0} onKeyDown={gridKeyDown}>
        <div className="flex min-h-0 flex-col" style={{ zoom: zoom / 100, height: `${10000 / zoom}%`, width: `${10000 / zoom}%` } as React.CSSProperties}>
        <SheetGrid
          ar={ar}
          unlockedProtection={unlockedProtection}
          selectedImageId={selectedImageId}
          onSelectImage={setSelectedImageId}
          onImageChange={(id, patch) => commit(updateImage(doc, id, patch), true)}
          onDeleteImage={(id) => { commit(deleteImage(doc, id), true); setSelectedImageId(null); }}
          sheet={sheet}
          workbook={doc}
          rows={ROWS}
          cols={COLS}
          gridlines={gridlines}
          anchor={anchor}
          focus={selected}
          editing={editing}
          editingKey={editingKey}
          editValue={input}
          onSelect={(nextAnchor, nextFocus) => {
            applyPaintedFormat(nextAnchor, nextFocus);
            setSelectedChartId(null);
            const pivot = findPivotAtCell(sheet, nextFocus);
            setDialog({
              chartPanel: false,
              selectedPivotId: pivot?.id ?? null,
            });
            if (pivot) setInspector('pivot');
            setAnchor(nextAnchor);
            setSelected(nextFocus);
            gridFocusRef.current?.focus();
          }}
          onBeginEdit={begin}
          onEditValueChange={setInput}
          onCommitEdit={finish}
          onCancelEdit={cancelEdit}
          onContextMenu={(key, x, y) => setContextMenu({ x, y, key })}
          onColumnWidthChange={onColumnWidthChange}
          onRowHeightChange={onRowHeightChange}
          onAutoFitColumn={onAutoFitColumn}
          formatCell={formatCell}
          hiddenTableRows={tableHiddenRows}
          remoteCursors={remoteCursors(presence, 'sheet', session.current || undefined).filter((c) => c.cursor.app === 'sheet' && (!c.cursor.sheetId || c.cursor.sheetId === doc.activeSheet)).map((c) => ({ cell: c.cursor.app === 'sheet' ? c.cursor.cell : '', name: c.name, color: c.color }))}
          onFill={(start, end) => { if (guardRange(start, end)) commit(fillRange(doc, start, end), true); }}
          chartOverlay={(
            <SheetChartOverlay
              ar={ar}
              sheet={sheet}
              workbook={doc}
              charts={sheet.charts ?? []}
              selectedChartId={selectedChartId}
              maxRow={ROWS - 1}
              maxCol={COLS - 1}
              onSelectChart={(id) => { setSelectedChartId(id); if (id) setDialog({ chartPanel: true }); }}
              onCommitLayout={(id, patch) => commit(updateChart(doc, id, patch), true)}
              onDeleteChart={(id) => { commit(deleteChart(doc, id), true); if (selectedChartId === id) { setSelectedChartId(null); setDialog({ chartPanel: false }); } }}
              onEditChart={(id) => { setSelectedChartId(id); setDialog({ chartPanel: true }); }}
            />
          )}
        />
        </div>
      </div>
      <div className="sheet-bottom">
        <div className="sheet-tabs" role="tablist" aria-label={t('Worksheets', 'أوراق العمل')}>
          {doc.sheets.map(s => (
            <button key={s.id} type="button" role="tab" aria-selected={s.id === doc.activeSheet} onClick={() => commit(setActiveSheet(doc, s.id))} className="sheet-tab">{s.name}</button>
          ))}
        </div>
        <button type="button" className="sheet-add" aria-label={t('Add sheet', 'إضافة ورقة')} onClick={() => commit(addSheet(doc), true)}>+</button>
      </div>
    </div>
      </div>
    </OfficeZohoShell>
    {contextMenu ? (
      <OfficeContextMenu open x={contextMenu.x} y={contextMenu.y} onClose={() => setContextMenu(null)}>
        {contextItem(t('Cut','قص'), () => void cut(), 'Ctrl+X')}
        {contextItem(t('Copy','نسخ'), () => void copy(), 'Ctrl+C')}
        {contextItem(t('Paste','لصق'), () => void paste(), 'Ctrl+V')}
        {contextItem(t('Paste Values','لصق القيم'), () => pasteSpecial('values'))}
        {contextItem(t('Paste Formulas','لصق الصيغ'), () => pasteSpecial('formulas'))}
        {contextItem(t('Paste Formats','لصق التنسيق'), () => pasteSpecial('formats'))}
        {contextItem(t('Paste Special…','لصق خاص…'), () => setDialog({ pasteSpecial: true }))}
        {contextItem(t('Clear','مسح'), clearSelected)}
        <div className="my-1 h-px bg-[#e8eaed]" />
        {contextItem(t('Merge','دمج'), () => commit(mergeRange(doc, bounds.start, bounds.end), true))}
        {contextItem(t('Unmerge','إلغاء الدمج'), () => commit(unmergeRange(doc, bounds.start, bounds.end), true))}
        {contextItem(t('Sort A→Z','ترتيب تصاعدي'), sortAsc)}
        {contextItem(t('Sort Z→A','ترتيب تنازلي'), sortDesc)}
        {contextItem(t('Filter','تصفية'), toggleColumnFilter)}
        {contextItem(t('Cell Note…','ملاحظة…'), openCellNote)}
        <div className="my-1 h-px bg-[#e8eaed]" />
        {contextItem(t('Insert Row','إدراج صف'), () => { const p = parseKey(contextMenu.key)!; commitMacroStep({ type: 'insertRows', atRow: p.row, count: 1, sheetName: sheet.name }, insertRows(doc, p.row, 1)); })}
        {contextItem(t('Delete Row','حذف صف'), () => { const p = parseKey(contextMenu.key)!; commitMacroStep({ type: 'deleteRows', atRow: p.row, count: 1, sheetName: sheet.name }, deleteRows(doc, p.row, 1)); })}
        {contextItem(t('Insert Column','إدراج عمود'), () => { const p = parseKey(contextMenu.key)!; commit(insertColumns(doc, p.col, 1), true); })}
        {contextItem(t('Delete Column','حذف عمود'), () => { const p = parseKey(contextMenu.key)!; commit(deleteColumns(doc, p.col, 1), true); })}
      </OfficeContextMenu>
    ) : null}
    <SheetWorkspacePanels
      doc={doc}
      sheet={sheet}
      selected={selected}
      rangeStart={bounds.start}
      rangeEnd={bounds.end}
      selectedChartId={selectedChartId}
      dialogs={dialogs}
      textPreview={textSplitPreview}
      textOverwriteCount={textOverwriteCount}
      duplicateColumns={duplicateColumns}
      noteText={selectedCell?.note ?? ''}
      namedRanges={doc.namedRanges ?? []}
      conditionalRules={sheet.conditionalFormats ?? []}
      validationRule={selectedCell?.validation}
      sheetName={sheet.name}
      sheetNames={doc.sheets.map((s) => s.name)}
      ar={ar}
      hidePivotPanel={inspector === 'pivot'}
      onCloseDialog={setDialog}
      onCreateTable={({ range, name, hasHeader, style }) => {
        const parts = range.split(':');
        let w = addTable(doc, parts[0], parts[1] ?? parts[0], name, hasHeader);
        const created = activeSheet(w)?.tables?.find((tbl) => tbl.name.toLowerCase() === name.trim().replace(/\s+/g, '_').toLowerCase());
        if (created && style) w = updateTable(w, created.id, { style });
        commit(w, true);
        if (created) setDialog({ selectedTableId: created.id });
      }}
      onCreatePivot={(input) => {
        let w = addPivotTable(
          doc,
          input.sourceRange,
          input.name,
          input.rowField,
          input.valueField,
          input.aggregation ?? 'sum',
          input.destinationRange,
        );
        const created = activeSheet(w)?.pivotTables?.at(-1);
        if (created) {
          w = refreshPivotToSheet(w, created.id);
          commit(w, true);
          setDialog({ selectedPivotId: created.id });
        } else {
          commit(w, true);
        }
      }}
      onPasteSpecial={(mode) => pasteSpecial(mode)}
      onRemoveDuplicates={({ range, columnIndexes, hasHeader }) => {
        const parts = range.split(':');
        const { workbook: next, removed } = removeDuplicates(doc, parts[0], parts[1] ?? parts[0], columnIndexes, hasHeader);
        commit(next, true);
        setError(t(`Removed ${removed} duplicate row(s).`, `تمت إزالة ${removed} صف(وف) مكرر.`));
        return removed;
      }}
      onTextToColumns={({ delimiter, custom }) => {
        if (textOverwriteCount > 0) {
          setError(t('Text to Columns would overwrite existing data. Clear destination cells first.', 'سيؤدي تقسيم النص إلى أعمدة إلى الكتابة فوق بيانات موجودة. امسح الخلايا الهدف أولاً.'));
          return;
        }
        commit(applyTextToColumns(doc, selected, delimiter, custom), true);
        setDialog({ textToColumns: false });
      }}
      onSaveNote={saveCellNote}
      onChartChange={(patch) => { if (selectedChartId) commit(updateChart(doc, selectedChartId, patch), true); }}
      onTableChange={(id, patch) => commit(updateTable(doc, id, patch), true)}
      onTableSort={(id, direction, colOffset) => commit(sortTableWorkbook(doc, id, colOffset, direction), true)}
      onTableFilter={(id, column, values) => {
        const table = sheet.tables?.find((tbl) => tbl.id === id);
        if (!table) return;
        const nextFilter = { ...(table.filter ?? {}) };
        if (values === null) delete nextFilter[column];
        else nextFilter[column] = values.join('\u0001');
        commit(updateTable(doc, id, { filter: Object.keys(nextFilter).length ? nextFilter : undefined }), true);
      }}
      onTableDelete={(id) => { commit(deleteTableById(doc, id), true); setDialog({ selectedTableId: null }); }}
      onPivotChange={(id, patch) => {
        let w = updatePivot(doc, id, patch);
        w = refreshPivotToSheet(w, id);
        commit(w, true);
      }}
      onPivotRefresh={(id) => commit(refreshPivotToSheet(doc, id), true)}
      onPivotDelete={(id) => { commit(deletePivotTable(doc, id), true); setDialog({ selectedPivotId: null }); }}
      onNamedRangeCreate={({ name, reference }) => {
        commit(addNamedRange(doc, name, reference, sheet.id), true);
        setDialog({ namedRange: false });
      }}
      onNamedRangeUpdate={(oldName, { name, reference }) => {
        commit(updateNamedRange(doc, oldName, name, reference, sheet.id), true);
      }}
      onNamedRangeDelete={(name) => commit(deleteNamedRange(doc, name), true)}
      onConditionalAdd={(input) => {
        commit(
          addConditionalFormat(doc, input.range, input.type, input.operator, input.value, input.format, input.value2),
          true,
        );
        setDialog({ conditionalFormat: false });
      }}
      onConditionalUpdate={(id, patch) => commit(updateConditionalFormat(doc, id, patch), true)}
      onConditionalDelete={(id) => commit(deleteConditionalFormat(doc, id), true)}
      onValidationApply={(rule) => {
        commit(setValidationRange(doc, bounds.start, bounds.end, rule ?? undefined), true);
        setDialog({ dataValidation: false });
      }}
      sortColumns={Array.from({ length: parseKey(bounds.end)!.col - parseKey(bounds.start)!.col + 1 }, (_, i) => {
        const col = parseKey(bounds.start)!.col + i;
        const header = sheet.cells[cellKey(parseKey(bounds.start)!.row, col)];
        const label = header ? formulaDisplay(header, sheet, doc) : '';
        return label.trim() !== '' ? label : colNameFor(col);
      })}
      filterColumnName={selected.replace(/\d+$/, '')}
      filterDistinctValues={columnDistinctValues(sheet, doc, selected.replace(/\d+$/, ''))}
      onSortRange={(keys, hasHeader) => commit(sortRangeWorkbook(doc, bounds.start, bounds.end, keys, hasHeader), true)}
      onFilterApply={(query) => commit(setFilter(doc, selected.replace(/\d+$/, ''), query), true)}
      onFilterClearColumn={() => commit(clearFilter(doc, selected.replace(/\d+$/, '')), true)}
      onFilterClearAll={() => commit(clearFilter(doc), true)}
      onPrintSettingsApply={(settings) => commit(setPrintSettings(doc, settings), true)}
      onPrint={() => window.print()}
      onRenameSheet={(name) => {
        commit(renameSheet(doc, name), true);
        setDialog({ renameSheet: false });
      }}
    />
    <SheetCleaningDialog
      open={deepDialogs.cleaning} ar={ar} rangeLabel={rangeLabel}
      onClose={() => setDeep({ cleaning: false })}
      onTrim={() => {
        const blocked = firstProtectedInRange(sheet, bounds.start, bounds.end, unlockedProtection);
        if (blocked) return protectedMessage(blocked);
        const result = trimRange(doc, bounds.start, bounds.end);
        commit(result.workbook, true);
        return t(`Trimmed ${result.changed} cell(s).`, `تم قصّ ${result.changed} خلية.`);
      }}
      onCase={(mode) => {
        const blocked = firstProtectedInRange(sheet, bounds.start, bounds.end, unlockedProtection);
        if (blocked) return protectedMessage(blocked);
        const result = caseRange(doc, bounds.start, bounds.end, mode);
        commit(result.workbook, true);
        return t(`Converted case in ${result.changed} cell(s).`, `تم تحويل حالة الأحرف في ${result.changed} خلية.`);
      }}
      onFillBlanks={(mode, value) => {
        const blocked = firstProtectedInRange(sheet, bounds.start, bounds.end, unlockedProtection);
        if (blocked) return protectedMessage(blocked);
        const result = fillBlanks(doc, bounds.start, bounds.end, mode, value);
        commit(result.workbook, true);
        return t(`Filled ${result.changed} blank cell(s).`, `تم ملء ${result.changed} خلية فارغة.`);
      }}
      onFindReplace={(find, replace, opts) => {
        const range = opts.wholeSheet ? null : { start: bounds.start, end: bounds.end };
        if (range) {
          const blocked = firstProtectedInRange(sheet, range.start, range.end, unlockedProtection);
          if (blocked) return protectedMessage(blocked);
        }
        const result = findReplaceInRange(doc, range, find, replace, opts);
        commit(result.workbook, true);
        return t(`Replaced in ${result.changed} cell(s).`, `تم الاستبدال في ${result.changed} خلية.`);
      }}
      onRemoveDuplicates={() => setDialog({ removeDuplicates: true })}
      onTextToColumns={() => setDialog({ textToColumns: true })}
    />
    <SheetWhatIfDialog
      open={deepDialogs.whatIf} ar={ar} selected={selected} rangeLabel={rangeLabel}
      scenarios={(doc.scenarios ?? []).filter((sc) => sc.sheetId === sheet.id)}
      onClose={() => setDeep({ whatIf: false })}
      onGoalSeek={(targetCell, targetValue, inputCell) => {
        if (!parseKey(targetCell) || !parseKey(inputCell)) {
          return { ok: false, message: t('Enter valid cell references such as B2 and A1.', 'أدخل مراجع خلايا صالحة مثل B2 و A1.') };
        }
        const result = goalSeek(doc, targetCell, targetValue, inputCell);
        if (!result.ok) {
          return { ok: false, message: t(`Goal seek could not reach ${targetValue}. ${result.message ?? ''}`, `تعذر على البحث عن هدف الوصول إلى ${targetValue}.`) };
        }
        return {
          ok: true,
          inputValue: result.inputValue,
          message: t(
            `Setting ${inputCell} to ${result.inputValue} makes ${targetCell} equal ${result.achievedValue} (${result.iterations} iterations).`,
            `تعيين ${inputCell} إلى ${result.inputValue} يجعل ${targetCell} يساوي ${result.achievedValue} (${result.iterations} تكرار).`,
          ),
        };
      }}
      onApplyGoalSeek={(inputCell, value) => {
        if (guardKeys([inputCell])) commit(applyGoalSeek(doc, inputCell, value), true);
      }}
      onDataTable={(inputCell, valuesText, resultCellsText, writeAnchor) => {
        if (!parseKey(inputCell)) return t('Enter a valid input cell such as A1.', 'أدخل خلية إدخال صالحة مثل A1.');
        const resultCells = resultCellsText.split(',').map((x) => x.trim().toUpperCase()).filter(Boolean);
        if (!resultCells.length || resultCells.some((key) => !parseKey(key))) {
          return t('Enter valid result cells such as B1,C1.', 'أدخل خلايا نتائج صالحة مثل B1,C1.');
        }
        let values: number[] = [];
        const rangeParts = valuesText.trim().toUpperCase().split(':');
        if (rangeParts.length === 2 && parseKey(rangeParts[0]) && parseKey(rangeParts[1])) {
          const a = parseKey(rangeParts[0])!, b = parseKey(rangeParts[1])!;
          for (let r = Math.min(a.row, b.row); r <= Math.max(a.row, b.row); r++) {
            for (let c = Math.min(a.col, b.col); c <= Math.max(a.col, b.col); c++) {
              const cell = sheet.cells[cellKey(r, c)];
              const n = cell?.formula
                ? Number((() => { try { return evalFormula(cell.formula, sheet, new Set(), doc); } catch { return NaN; } })())
                : Number(cell?.value);
              if (Number.isFinite(n)) values.push(n);
            }
          }
        } else {
          values = valuesText.split(',').map((x) => Number(x.trim())).filter((n) => Number.isFinite(n));
        }
        if (!values.length) return t('Enter at least one numeric input value.', 'أدخل قيمة إدخال رقمية واحدة على الأقل.');
        const table = dataTableOneVariable(doc, inputCell, values, resultCells);
        const lines = [
          [inputCell, ...resultCells].join('\t'),
          ...table.map((row) => [row.input, ...row.results.map((value) => value ?? '')].join('\t')),
        ];
        if (writeAnchor.trim()) {
          const anchorKey = writeAnchor.trim().toUpperCase();
          if (!parseKey(anchorKey)) return t('Enter a valid anchor cell such as E1.', 'أدخل خلية مرساة صالحة مثل E1.');
          const a = parseKey(anchorKey)!;
          const blocked = firstProtectedInRange(sheet, anchorKey, cellKey(a.row + table.length, a.col + resultCells.length), unlockedProtection);
          if (blocked) return protectedMessage(blocked);
          commit(writeDataTable(doc, anchorKey, inputCell, resultCells, table), true);
          return `${t(`Data table written at ${anchorKey}.`, `تمت كتابة جدول البيانات في ${anchorKey}.`)}\n${lines.join('\n')}`;
        }
        return lines.join('\n');
      }}
      onSaveScenario={(name) => {
        commit(captureScenario(doc, name, bounds.start, bounds.end), true);
        return t(`Scenario "${name.trim()}" saved from ${rangeLabel}.`, `تم حفظ السيناريو "${name.trim()}" من ${rangeLabel}.`);
      }}
      onApplyScenario={(id) => {
        const scenario = (doc.scenarios ?? []).find((sc) => sc.id === id);
        if (scenario && guardKeys(Object.keys(scenario.values))) commit(applyScenario(doc, id), true);
      }}
      onDeleteScenario={(id) => commit(deleteScenario(doc, id), true)}
      onCompareScenario={(id) => compareScenario(doc, id)}
    />
    <SheetProtectionDialog
      open={deepDialogs.protection} ar={ar} sheet={sheet} rangeLabel={rangeLabel}
      unlocked={unlockedProtection}
      onClose={() => setDeep({ protection: false })}
      onProtectSheet={(password) => commit(protectSheet(doc, password || undefined), true)}
      onUnprotectSheet={(password) => {
        const result = unprotectSheet(doc, password);
        if (result.ok) {
          commit(result.workbook, true);
          setUnlockedProtection((prev) => { const next = new Set(prev); next.delete(`sheet:${sheet.id}`); return next; });
        }
        return result.ok;
      }}
      onUnlockSheet={(password) => {
        const protection = sheet.protection;
        const ok = !protection?.passwordHash || verifyPassword(password, protection.salt ?? '', protection.passwordHash);
        if (ok) setUnlockedProtection((prev) => new Set(prev).add(`sheet:${sheet.id}`));
        return ok;
      }}
      onLockAgain={() => setUnlockedProtection((prev) => { const next = new Set(prev); next.delete(`sheet:${sheet.id}`); return next; })}
      onProtectRange={(password) => commit(protectRange(doc, bounds.start, bounds.end, password || undefined), true)}
      onRemoveRange={(id, password) => {
        const result = removeRangeProtection(doc, id, password);
        if (result.ok) commit(result.workbook, true);
        return result.ok;
      }}
      onUnlockRange={(id, password) => {
        const entry = sheet.protection?.ranges?.find((r) => r.id === id);
        const ok = !!entry && (!entry.passwordHash || verifyPassword(password, entry.salt ?? '', entry.passwordHash));
        if (ok) setUnlockedProtection((prev) => new Set(prev).add(`range:${id}`));
        return ok;
      }}
      onSetLocked={(locked) => commit(setCellsLocked(doc, bounds.start, bounds.end, locked), true)}
    />
    <SheetImageDialog
      open={deepDialogs.image} ar={ar} selected={selected}
      onClose={() => setDeep({ image: false })}
      onInsert={(src, alt, width, height) => {
        const problem = validateImageSrc(src);
        if (problem) return ar ? 'الصورة غير صالحة أو كبيرة جدًا (الحد الأقصى نحو 1.3 ميغابايت).' : problem;
        const next = addImage(doc, src, selected, { alt, width, height });
        commit(next, true);
        const created = activeSheet(next)?.images?.at(-1);
        if (created) setSelectedImageId(created.id);
        return null;
      }}
    />
    <SheetSparklineDialog
      open={deepDialogs.sparkline} ar={ar} selected={selected} defaultRange={rangeLabel}
      existing={sheet.sparklines?.find((sp) => sp.cell === selected) ?? null}
      onClose={() => setDeep({ sparkline: false })}
      onInsert={(range, type, color) => {
        if (guardKeys([selected])) commit(addSparkline(doc, selected, range, type, color), true);
      }}
      onDelete={() => {
        const existing = sheet.sparklines?.find((sp) => sp.cell === selected);
        if (existing) commit(deleteSparkline(doc, existing.id), true);
      }}
    />
    <SheetExternalDataDialog
      open={deepDialogs.externalData} ar={ar} selected={selected} sheet={sheet}
      onClose={() => setDeep({ externalData: false })}
      onImport={({ text, name, kind, url, fileName, anchor, delimiter, hasHeader, mappingText }) => {
        const anchorKey = anchor.trim().toUpperCase();
        if (!parseKey(anchorKey)) return t('Enter a valid anchor cell such as A1.', 'أدخل خلية مرساة صالحة مثل A1.');
        const mapping = mappingText.trim() ? parseMappingText(mappingText) : undefined;
        if (mappingText.trim() && !mapping) return t('Invalid column mapping. Use numbers and skip, e.g. 1,3,skip,2.', 'تخطيط أعمدة غير صالح. استخدم أرقامًا و skip، مثال 1,3,skip,2.');
        const a = parseKey(anchorKey)!;
        const approxRows = Math.max(1, text.split(/\r\n|\r|\n/).length);
        const blocked = firstProtectedInRange(sheet, anchorKey, cellKey(a.row + approxRows, a.col + 20), unlockedProtection);
        if (blocked) return protectedMessage(blocked);
        const result = importCsv(doc, text, {
          anchor: anchorKey,
          delimiter: delimiter || undefined,
          hasHeader,
          mapping: mapping ?? undefined,
          source: { name, kind, url, fileName },
        });
        commit(result.workbook, true);
        return t(
          `Imported ${result.rows} row(s) × ${result.cols} column(s) at ${anchorKey}. Source saved for refresh.`,
          `تم استيراد ${result.rows} صف × ${result.cols} عمود في ${anchorKey}. حُفظ المصدر للتحديث.`,
        );
      }}
      onRefresh={(sourceId, text) => {
        const source = sheet.externalData?.find((entry) => entry.id === sourceId);
        if (source) {
          const a = parseKey(source.anchor);
          if (a) {
            const blocked = firstProtectedInRange(sheet, source.anchor, cellKey(a.row + (source.rowCount ?? 50), a.col + (source.colCount ?? 20)), unlockedProtection);
            if (blocked) return protectedMessage(blocked);
          }
        }
        const result = refreshExternalData(doc, sourceId, text);
        commit(result.workbook, true);
        return t(`Refreshed: ${result.rows} row(s) × ${result.cols} column(s).`, `تم التحديث: ${result.rows} صف × ${result.cols} عمود.`);
      }}
      onDeleteSource={(sourceId) => commit(deleteExternalData(doc, sourceId), true)}
    />
    <SheetPrintPreviewDialog
      open={deepDialogs.printPreview} ar={ar} sheet={sheet} workbook={doc}
      onClose={() => setDeep({ printPreview: false })}
      onPrint={() => window.print()}
      onOpenSetup={() => setDialog({ printSetup: true })}
    />
    <OfficeFindReplace
      open={findOpen}
      mode={findMode}
      onClose={() => setFindOpen(false)}
      onFindNext={handleFindNext}
      onFindPrevious={handleFindPrevious}
      onReplace={handleReplace}
      onReplaceAll={handleReplaceAll}
    />
    {error&&<div role="status" className="fixed inset-x-0 bottom-0 z-[160] border-t bg-amber-50 px-4 py-1 text-xs text-amber-800">{error}</div>}
    {conflict&&<OfficeConflictDialog conflict={conflict} queuedCount={offlineQueueCount(fileId)} ar={ar} onKeepLocal={()=>void resolveConflict('local')} onUseRemote={()=>void resolveConflict('remote')} onDismiss={()=>setConflict(null)}/>}
    {shareOpen&&<ShareModal resourceType="FILE" resourceId={fileId} resourceName={doc.title} onClose={()=>setShareOpen(false)}/>}
  </div>;
}
