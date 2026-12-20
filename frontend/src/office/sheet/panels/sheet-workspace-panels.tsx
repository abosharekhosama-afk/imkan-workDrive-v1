'use client';

import type { PivotTable, Sheet, SheetChart, SheetTable, Workbook } from '../model';
import { buildPivot, tableHeaders } from '../table-pivot';
import { pivotSourceFields } from '../pivot/pivot-logic';
import { findTableAtCell, tableColumnIndex, tableColumnValues } from '../tables/table-logic';
import { OfficeCellNote } from './office-cell-note';
import { OfficeChartPanel } from './office-chart-panel';
import { OfficeConditionalFormatDialog } from './office-conditional-format-dialog';
import { OfficeCreatePivotDialog } from './office-create-pivot-dialog';
import { OfficeCreateTableDialog } from './office-create-table-dialog';
import { OfficeDataValidationDialog } from './office-data-validation-dialog';
import { OfficeNamedRangeDialog } from './office-named-range-dialog';
import { OfficePasteSpecial } from './office-paste-special';
import { OfficePivotPanel } from './office-pivot-panel';
import { OfficeRemoveDuplicates } from './office-remove-duplicates';
import { OfficeRenameSheetDialog } from './office-rename-sheet-dialog';
import { OfficeSheetHelpDialog } from './office-sheet-help-dialog';
import { OfficeTablePanel } from './office-table-panel';
import { OfficeTextToColumns } from './office-text-to-columns';
import { OfficeSortDialog } from './office-sort-dialog';
import { OfficeFilterDialog } from './office-filter-dialog';
import { OfficePrintSetupDialog } from './office-print-setup-dialog';
import type { SortKey } from '../data/sort-filter-logic';
import type { SheetPrintSettings } from '../model';
import type { ConditionalFormat, NamedRange, ValidationRule } from '../model';
import type { PasteMode } from '../clipboard/paste-special-logic';
import type { TextSplitDelimiter } from '../data/text-to-columns-logic';

export type SheetDialogState = {
  createTable: boolean;
  createPivot: boolean;
  pasteSpecial: boolean;
  removeDuplicates: boolean;
  textToColumns: boolean;
  cellNote: boolean;
  chartPanel: boolean;
  namedRange: boolean;
  conditionalFormat: boolean;
  dataValidation: boolean;
  renameSheet: boolean;
  help: boolean;
  sortRange: boolean;
  filterColumn: boolean;
  printSetup: boolean;
  selectedPivotId: string | null;
  selectedTableId: string | null;
};

type SheetWorkspacePanelsProps = {
  doc: Workbook;
  sheet: Sheet;
  selected: string;
  rangeStart: string;
  rangeEnd: string;
  selectedChartId: string | null;
  dialogs: SheetDialogState;
  textPreview: string[][];
  textOverwriteCount: number;
  duplicateColumns: { index: number; label: string }[];
  noteText: string;
  namedRanges: NamedRange[];
  conditionalRules: ConditionalFormat[];
  validationRule?: ValidationRule;
  sheetName: string;
  sheetNames: string[];
  ar?: boolean;
  /** Suppress the fixed pivot drawer when the pivot is shown in the shell inspector. */
  hidePivotPanel?: boolean;
  onCloseDialog: (patch: Partial<SheetDialogState>) => void;
  onCreateTable: (input: { range: string; name: string; hasHeader: boolean; style: SheetTable['style'] }) => void;
  onCreatePivot: (input: Omit<PivotTable, 'id'>) => void;
  onPasteSpecial: (mode: PasteMode) => void;
  onRemoveDuplicates: (input: { range: string; columnIndexes: number[]; hasHeader: boolean }) => number;
  onTextToColumns: (input: { delimiter: TextSplitDelimiter; custom?: string }) => void;
  onSaveNote: (note: string) => void;
  onChartChange: (patch: Partial<SheetChart>) => void;
  onTableChange: (id: string, patch: Partial<SheetTable>) => void;
  onTableSort: (id: string, direction: 'asc' | 'desc', colOffset: number) => void;
  onTableFilter: (id: string, column: string, values: string[] | null) => void;
  onTableDelete: (id: string) => void;
  onPivotChange: (id: string, patch: Partial<PivotTable>) => void;
  onPivotRefresh: (id: string) => void;
  onPivotDelete: (id: string) => void;
  onNamedRangeCreate: (input: { name: string; reference: string }) => void;
  onNamedRangeUpdate: (oldName: string, input: { name: string; reference: string }) => void;
  onNamedRangeDelete: (name: string) => void;
  onConditionalAdd: (input: Omit<ConditionalFormat, 'id'>) => void;
  onConditionalUpdate: (id: string, patch: Partial<ConditionalFormat>) => void;
  onConditionalDelete: (id: string) => void;
  onValidationApply: (rule: ValidationRule | null) => void;
  sortColumns: string[];
  filterColumnName: string;
  filterDistinctValues: string[];
  onSortRange: (keys: SortKey[], hasHeader: boolean) => void;
  onFilterApply: (query: string) => void;
  onFilterClearColumn: () => void;
  onFilterClearAll: () => void;
  onPrintSettingsApply: (settings: SheetPrintSettings) => void;
  onPrint: () => void;
  onRenameSheet: (name: string) => void;
};

export function SheetWorkspacePanels(p: SheetWorkspacePanelsProps) {
  const table = p.sheet.tables?.find((t) => t.id === p.dialogs.selectedTableId) ?? findTableAtCell(p.sheet, p.selected);
  const pivot = p.sheet.pivotTables?.find((pv) => pv.id === p.dialogs.selectedPivotId) ?? null;
  const chart = p.sheet.charts?.find((c) => c.id === p.selectedChartId);
  const pivotFields = pivotSourceFields(p.sheet, pivot?.sourceRange ?? `${p.rangeStart}:${p.rangeEnd}`, p.doc);
  const pivotResult = pivot ? buildPivot(p.sheet, pivot, p.doc) : null;

  return (
    <>
      <OfficeCreateTableDialog
        ar={p.ar}
        open={p.dialogs.createTable}
        defaultRange={`${p.rangeStart}:${p.rangeEnd}`}
        defaultName={`Table${(p.sheet.tables?.length ?? 0) + 1}`}
        existingTables={p.sheet.tables ?? []}
        onClose={() => p.onCloseDialog({ createTable: false })}
        onCreate={p.onCreateTable}
      />
      <OfficeCreatePivotDialog
        ar={p.ar}
        open={p.dialogs.createPivot}
        defaultRange={`${p.rangeStart}:${p.rangeEnd}`}
        fields={pivotFields.length ? pivotFields : ['Column1', 'Column2']}
        onClose={() => p.onCloseDialog({ createPivot: false })}
        onCreate={p.onCreatePivot}
      />
      <OfficePasteSpecial ar={p.ar} open={p.dialogs.pasteSpecial} onClose={() => p.onCloseDialog({ pasteSpecial: false })} onApply={p.onPasteSpecial} />
      <OfficeRemoveDuplicates
        ar={p.ar}
        open={p.dialogs.removeDuplicates}
        defaultRange={`${p.rangeStart}:${p.rangeEnd}`}
        columns={p.duplicateColumns}
        onClose={() => p.onCloseDialog({ removeDuplicates: false })}
        onApply={p.onRemoveDuplicates}
      />
      <OfficeTextToColumns
        ar={p.ar}
        open={p.dialogs.textToColumns}
        preview={p.textPreview}
        overwriteCount={p.textOverwriteCount}
        onClose={() => p.onCloseDialog({ textToColumns: false })}
        onApply={p.onTextToColumns}
      />
      <OfficeCellNote
        ar={p.ar}
        open={p.dialogs.cellNote}
        cellKey={p.selected}
        note={p.noteText}
        onClose={() => p.onCloseDialog({ cellNote: false })}
        onSave={p.onSaveNote}
      />
      <OfficeNamedRangeDialog
        ar={p.ar}
        open={p.dialogs.namedRange}
        defaultRange={`${p.rangeStart}:${p.rangeEnd}`}
        sheetId={p.sheet.id}
        ranges={p.namedRanges}
        onClose={() => p.onCloseDialog({ namedRange: false })}
        onCreate={p.onNamedRangeCreate}
        onUpdate={p.onNamedRangeUpdate}
        onDelete={p.onNamedRangeDelete}
      />
      <OfficeConditionalFormatDialog
        ar={p.ar}
        open={p.dialogs.conditionalFormat}
        defaultRange={`${p.rangeStart}:${p.rangeEnd}`}
        rules={p.conditionalRules}
        onClose={() => p.onCloseDialog({ conditionalFormat: false })}
        onAdd={p.onConditionalAdd}
        onUpdate={p.onConditionalUpdate}
        onDelete={p.onConditionalDelete}
      />
      <OfficeDataValidationDialog
        open={p.dialogs.dataValidation}
        ar={p.ar}
        rangeLabel={`${p.rangeStart}:${p.rangeEnd}`}
        validation={p.validationRule}
        onClose={() => p.onCloseDialog({ dataValidation: false })}
        onApply={p.onValidationApply}
      />
      <OfficeSortDialog
        open={p.dialogs.sortRange}
        ar={p.ar}
        rangeLabel={`${p.rangeStart}:${p.rangeEnd}`}
        columns={p.sortColumns}
        onClose={() => p.onCloseDialog({ sortRange: false })}
        onSort={p.onSortRange}
      />
      <OfficeFilterDialog
        open={p.dialogs.filterColumn}
        ar={p.ar}
        column={p.filterColumnName}
        currentQuery={p.sheet.filters?.[p.filterColumnName] ?? ''}
        distinctValues={p.filterDistinctValues}
        activeFilters={p.sheet.filters ?? {}}
        onClose={() => p.onCloseDialog({ filterColumn: false })}
        onApply={p.onFilterApply}
        onClearColumn={p.onFilterClearColumn}
        onClearAll={p.onFilterClearAll}
      />
      <OfficePrintSetupDialog
        open={p.dialogs.printSetup}
        ar={p.ar}
        settings={p.sheet.printSettings}
        selectionRange={`${p.rangeStart}:${p.rangeEnd}`}
        onClose={() => p.onCloseDialog({ printSetup: false })}
        onApply={p.onPrintSettingsApply}
        onPrint={p.onPrint}
      />
      <OfficeRenameSheetDialog
        ar={p.ar}
        open={p.dialogs.renameSheet}
        currentName={p.sheetName}
        existingNames={p.sheetNames}
        onClose={() => p.onCloseDialog({ renameSheet: false })}
        onRename={p.onRenameSheet}
      />
      <OfficeSheetHelpDialog open={p.dialogs.help} ar={p.ar} onClose={() => p.onCloseDialog({ help: false })} />
      {chart && p.dialogs.chartPanel ? (
        <OfficeChartPanel ar={p.ar} chart={chart} open onClose={() => p.onCloseDialog({ chartPanel: false })} onChange={p.onChartChange} />
      ) : null}
      {table && p.dialogs.selectedTableId ? (
        <OfficeTablePanel
          ar={p.ar}
          table={table}
          headers={tableHeaders(p.sheet, table, p.doc)}
          columnValues={(columnIndex) => tableColumnValues(p.sheet, table, columnIndex, p.doc)}
          onChange={(patch) => p.onTableChange(table.id, patch)}
          onSort={(direction) => p.onTableSort(table.id, direction, Math.max(0, tableColumnIndex(table, p.selected)))}
          onFilter={(column, values) => p.onTableFilter(table.id, column, values)}
          onDelete={() => p.onTableDelete(table.id)}
          onClose={() => p.onCloseDialog({ selectedTableId: null })}
        />
      ) : null}
      {pivot && p.dialogs.selectedPivotId && !p.hidePivotPanel ? (
        <OfficePivotPanel
          ar={p.ar}
          pivot={pivot}
          result={pivotResult ?? { headers: [], rows: [], grandTotal: 0 }}
          onChange={(patch) => p.onPivotChange(pivot.id, patch)}
          onRefresh={() => p.onPivotRefresh(pivot.id)}
          onDelete={() => p.onPivotDelete(pivot.id)}
          onClose={() => p.onCloseDialog({ selectedPivotId: null })}
        />
      ) : null}
    </>
  );
}
