import { evaluateFormulaBody, isMatrix, type FormulaContext } from './formula-engine.ts';
import type { OfficeAutomation } from '../collab/collab-logic.ts';

export type CellValue = string | number | boolean | null;
export type NumberFormat = 'general'|'number'|'currency'|'accounting'|'percent'|'date'|'time'|'datetime'|'scientific';
export type ValidationRule = { type:'list'|'number'|'text'|'date'|'whole'; values?:string[]; min?:number; max?:number; minDate?:string; maxDate?:string; allowBlank?:boolean; errorMessage?:string };
export type ConditionalFormat = { id:string; range:string; type:'cellIs'|'containsText'|'between'|'duplicate'|'topN'|'blank'|'notBlank'; operator:'>'|'>='|'<'|'<='|'='|'!='|'contains'; value:string; value2?:string; format:CellFormat };
export type SheetPrintSettings = { orientation?:'portrait'|'landscape'; paperSize?:'A4'|'A3'|'Letter'|'Legal'; marginMm?:number; fitToPage?:boolean; scalePercent?:number; printArea?:string; header?:string; footer?:string; printGridlines?:boolean; repeatRows?:number };
export type CellFormat = { fontFamily?: string; fontSize?: number; bold?: boolean; italic?: boolean; underline?: boolean; strike?: boolean; color?: string; background?: string; align?: 'start'|'center'|'end'; verticalAlign?: 'top'|'middle'|'bottom'; wrap?: boolean; numberFormat?: NumberFormat; decimals?: number; border?: boolean; borderColor?: string };
export type SheetCell = { value: CellValue; formula?: string; format?: CellFormat; validation?: ValidationRule; mergedInto?: string; note?: string; locked?: boolean; arrayFormula?: boolean; arrayRange?: string };
export type SheetImage = { id:string; src:string; alt?:string; anchor:{row:number;col:number}; x?:number; y?:number; width:number; height:number };
export type SparklineType = 'line'|'column'|'winLoss';
export type SheetSparkline = { id:string; cell:string; range:string; type:SparklineType; color?:string; markers?:boolean };
export type SheetProtectionRange = { id:string; range:string; passwordHash?:string; salt?:string };
export type SheetProtection = { enabled:boolean; passwordHash?:string; salt?:string; ranges?:SheetProtectionRange[] };
export type SheetScenario = { id:string; name:string; sheetId:string; values:Record<string,CellValue>; createdAt?:string };
export type ExternalDataSource = { id:string; name:string; kind:'url'|'file'; url?:string; fileName?:string; anchor:string; delimiter:string; hasHeader:boolean; mapping?:(number|null)[]; rowCount?:number; colCount?:number; lastRefreshed?:string };
export type NamedRange = { name:string; reference:string; scopeSheetId?:string };
export type SheetTable = { id:string; name:string; start:string; end:string; hasHeader:boolean; style?:'plain'|'banded'|'minimal'; totalRow?:boolean; filter?:Record<string,string>; };
export type PivotTable = { id:string; name:string; sourceRange:string; destinationRange?:string; rowField?:string; columnField?:string; valueField?:string; filterField?:string; filterValue?:string; aggregation?:'sum'|'count'|'average'|'min'|'max' };
export type ChartType = 'column'|'bar'|'line'|'area'|'pie'|'doughnut'|'scatter'|'combo';
export type ChartStackMode = 'none'|'stacked'|'percent';
export type ChartAxis = { min?:number; max?:number; tick?:number; title?:string; labels?:boolean; grid?:boolean };
export type ChartTrendline = { enabled:boolean; type:'linear'; seriesIndex?:number };
export type SheetChart = { id:string; type:ChartType; title:string; rangeStart:string; rangeEnd:string; position:{row:number;col:number}; x?:number; y?:number; width:number;height:number;legend:boolean;showLabels:boolean;series?:string[]; seriesTypes?:('column'|'line'|'bar')[]; stackMode?:ChartStackMode; theme?:string; colors?:string[]; xAxis?:ChartAxis; yAxis?:ChartAxis; trendline?:ChartTrendline; showMarkers?:boolean; showValues?:boolean };
export type Sheet = { id:string; name:string; cells:Record<string,SheetCell>; hiddenRows?:number[]; hiddenColumns?:string[]; conditionalFormats?:ConditionalFormat[]; tables?:SheetTable[]; pivotTables?:PivotTable[]; rowHeights?:Record<number,number>; columnWidths?:Record<string,number>; frozenRows?:number; frozenColumns?:number; rightToLeft?:boolean; validations?:{type:string;operator?:string;allowBlank?:boolean;formula1?:string;formula2?:string;range:string}[]; conditionalFormatting?:{range:string;type:string;operator?:string;formula?:string[]}[]; filters?:Record<string,string>|null; filterHiddenRows?:number[]; printSettings?:SheetPrintSettings; sort?:{column:string;direction:'asc'|'desc'}|null; merges?:{start:string;end:string}[]; charts?:SheetChart[]; images?:SheetImage[]; sparklines?:SheetSparkline[]; protection?:SheetProtection; externalData?:ExternalDataSource[] };
export type SheetCustomFunction = { id:string; name:string; params:string[]; body:string; description?:string; createdAt?:string; updatedAt?:string };
export type MacroStepType = 'setValue'|'setFormula'|'format'|'sort'|'filter'|'insertRows'|'deleteRows'|'clearRange';
export type MacroStep = { type:MacroStepType; cell?:string; range?:string; sheetName?:string; value?:CellValue; formula?:string; format?:CellFormat; column?:string; direction?:'asc'|'desc'; atRow?:number; count?:number };
export type SheetMacroParameter = { name:string; label:string; defaultValue?:string };
export type SheetMacro = { id:string; name:string; description?:string; steps:MacroStep[]; parameters?:SheetMacroParameter[]; createdAt?:string; updatedAt?:string };
export type Workbook = { schema:7; type:'SHEET'; title:string; activeSheet:string; sheets:Sheet[]; namedRanges?:NamedRange[]; scenarios?:SheetScenario[]; automation?:OfficeAutomation; customFunctions?:SheetCustomFunction[]; macros?:SheetMacro[] };
export const colName=(n:number)=>{let s='';for(let x=n+1;x>0;x=Math.floor((x-1)/26))s=String.fromCharCode(65+(x-1)%26)+s;return s};
export const colIndex=(s:string)=>{let n=0;for(const c of s.toUpperCase())n=n*26+c.charCodeAt(0)-64;return n-1};
export const cellKey=(r:number,c:number)=>`${colName(c)}${r+1}`;
export const parseKey=(key:string)=>{const m=/^\$?([A-Z]+)\$?(\d+)$/i.exec(key);return m?{row:Number(m[2])-1,col:colIndex(m[1])}:null};
export function defaultWorkbook():Workbook{const cells:Record<string,SheetCell>={A1:{value:'Welcome to IMKAN Sheet',format:{bold:true}},A3:{value:'Try =SUM(A1:A5), =IF(A1>0,"Yes","No")'}};return{schema:7,type:'SHEET',title:'Untitled spreadsheet',activeSheet:'sheet-1',sheets:[{id:'sheet-1',name:'Sheet1',cells}]};}
export const cloneWorkbook=(w:Workbook):Workbook=>JSON.parse(JSON.stringify(w));
export const activeSheet=(w:Workbook)=>w.sheets.find(s=>s.id===w.activeSheet)??w.sheets[0];
export function setCell(w:Workbook,sheetId:string,key:string,cell:SheetCell|null){const n=cloneWorkbook(w),s=n.sheets.find(x=>x.id===sheetId);if(!s)return w;if(cell===null)delete s.cells[key];else s.cells[key]=cell;return n;}
function splitArgs(s:string){const out:string[]=[];let q=false,depth=0,start=0;for(let i=0;i<s.length;i++){const ch=s[i];if(ch==='"')q=!q;else if(!q&&ch==='(')depth++;else if(!q&&ch===')')depth--;else if(!q&&depth===0&&ch===','){out.push(s.slice(start,i).trim());start=i+1}}out.push(s.slice(start).trim());return out.filter(Boolean)}
function unquoteSheet(s:string){return s.replace(/^'|'$/g,'').replace(/''/g,"'")}
function refInfo(token:string,current:Sheet){const m=/^(?:'((?:[^']|'')+)'|([A-Za-z_][\w ]*))!\$?([A-Z]+)\$?(\d+)$/i.exec(token);if(m){const name=unquoteSheet(m[1]??m[2]);return {sheetName:name,key:`${m[3].toUpperCase()}${m[4]}`,absoluteRow:/\$\d+/.test(token),absoluteCol:/\$[A-Z]+/.test(token)}}const p=parseKey(token);return p?{sheetName:current.name,key:`${colName(p.col)}${p.row+1}`,absoluteRow:/\$\d+/.test(token),absoluteCol:/\$[A-Z]+/.test(token)}:null}
function rawValue(token:string,w:Workbook,current:Sheet,stack:Set<string>):any{const ri=refInfo(token,current);if(ri){const s=w.sheets.find(x=>x.name===ri.sheetName)||w.sheets.find(x=>x.name.toLowerCase()===ri.sheetName.toLowerCase())||current;const id=`${s.id}!${ri.key}`;if(stack.has(id))throw new Error('cycle');const c=s.cells[ri.key];if(!c)return 0;if(c.formula){const n=new Set(stack);n.add(id);return evalFormula(c.formula,s,n,w)}return c.value??0}return undefined}
function scalar(a:string,w:Workbook,sheet:Sheet,stack:Set<string>):any{const x=a.trim(); const nr=w.namedRanges?.find(n=>n.name.toLowerCase()===x.toLowerCase() && (!n.scopeSheetId || n.scopeSheetId===sheet.id)); if(nr){ const rr=rangeRefs(nr.reference,sheet,w,stack); return rr.keys.length>1?rawValue(rr.keys[0],w,rr.sheet,stack):rawValue(rr.keys[0]??nr.reference,w,rr.sheet,stack); }if(/^".*"$/.test(x))return x.slice(1,-1);if(/^TRUE$/i.test(x))return true;if(/^FALSE$/i.test(x))return false;if(/^[-+]?\d+(\.\d+)?$/.test(x))return Number(x);if(/^(?:'[^']+'|[A-Za-z_][\w ]*)!\$?[A-Z]+\$?\d+$/i.test(x)||/^\$?[A-Z]+\$?\d+$/i.test(x))return rawValue(x,w,sheet,stack);return evalFormula('='+x,sheet,stack,w)}
function expandRange(token:string,sheet:Sheet,w:Workbook,stack:Set<string>):any[]{const named=w.namedRanges?.find(n=>n.name.toLowerCase()===token.trim().toLowerCase() && (!n.scopeSheetId || n.scopeSheetId===sheet.id)); if(named) token=named.reference; const parts=token.split(':');if(parts.length!==2)return [scalar(token,w,sheet,stack)];const a=refInfo(parts[0],sheet),b=refInfo(parts[1],sheet);if(!a||!b)return [scalar(token,w,sheet,stack)];const target=w.sheets.find(s=>s.name.toLowerCase()===a.sheetName.toLowerCase())||sheet;const p1=parseKey(a.key)!,p2=parseKey(b.key)!;const out:any[]=[];for(let r=Math.min(p1.row,p2.row);r<=Math.max(p1.row,p2.row);r++)for(let c=Math.min(p1.col,p2.col);c<=Math.max(p1.col,p2.col);c++)out.push(rawValue(cellKey(r,c),w,target,stack));return out}
function rangeRefs(token:string,sheet:Sheet,w:Workbook,stack:Set<string>):{sheet:Sheet;keys:string[]} {
  const parts=token.split(':');
  if(parts.length!==2) return {sheet,keys:[token.trim()]};
  const a=refInfo(parts[0].trim(),sheet), b=refInfo(parts[1].trim(),sheet);
  if(!a||!b) return {sheet,keys:[]};
  const target=w.sheets.find(x=>x.name.toLowerCase()===a.sheetName.toLowerCase())||sheet;
  const p1=parseKey(a.key)!,p2=parseKey(b.key)!; const keys:string[]=[];
  for(let r=Math.min(p1.row,p2.row);r<=Math.max(p1.row,p2.row);r++) for(let c=Math.min(p1.col,p2.col);c<=Math.max(p1.col,p2.col);c++) keys.push(cellKey(r,c));
  return {sheet:target,keys};
}
function textScalar(a:string,w:Workbook,sheet:Sheet,stack:Set<string>):string { return String(scalar(a,w,sheet,stack)??''); }
function criterionMatch(value:any,criterion:any):boolean {
  const c=String(criterion??''); const m=c.match(/^(<=|>=|<>|=|<|>)(.*)$/);
  if(!m) return String(value??'').toLowerCase()===c.toLowerCase();
  const rhs=m[2], nv=Number(value), nr=Number(rhs); const numeric=rhs!==''&&Number.isFinite(nv)&&Number.isFinite(nr); const a=numeric?nv:String(value??'').toLowerCase(), b=numeric?nr:rhs.toLowerCase();
  switch(m[1]){case '=':return a===b;case '<>':return a!==b;case '<':return a<b;case '>':return a>b;case '<=':return a<=b;default:return a>=b;}
}
function evalFormulaLegacy(formula:string,sheet:Sheet,stack=new Set<string>(),workbook?:Workbook):any{
  const w=workbook??({schema:7,type:'SHEET',title:'',activeSheet:sheet.id,sheets:[sheet]} as Workbook); let f=formula.trim(); if(!f.startsWith('=')) return formula; f=f.slice(1).trim();
  const fn=f.match(/^([A-Z][A-Z0-9_.]*)\((.*)\)$/i);
  if(fn){ const name=fn[1].toUpperCase(),args=splitArgs(fn[2]);
    if(name==='IF'){if(args.length<2)throw Error('IF');return scalar(args[0],w,sheet,stack)?scalar(args[1],w,sheet,stack):(args[2]?scalar(args[2],w,sheet,stack):false)}
    if(name==='AND')return args.every(a=>Boolean(scalar(a,w,sheet,stack))); if(name==='OR')return args.some(a=>Boolean(scalar(a,w,sheet,stack))); if(name==='NOT')return !Boolean(scalar(args[0]??'FALSE',w,sheet,stack));
    if(['LEFT','RIGHT','MID','LEN','UPPER','LOWER','TRIM'].includes(name)){const str=textScalar(args[0]??'""',w,sheet,stack); if(name==='LEN')return str.length;if(name==='UPPER')return str.toUpperCase();if(name==='LOWER')return str.toLowerCase();if(name==='TRIM')return str.trim();if(name==='LEFT')return str.slice(0,Math.max(0,Number(scalar(args[1]??'1',w,sheet,stack))));if(name==='RIGHT')return str.slice(-Math.max(0,Number(scalar(args[1]??'1',w,sheet,stack))));return str.slice(Math.max(0,Number(scalar(args[1]??'1',w,sheet,stack))-1),Math.max(0,Number(scalar(args[1]??'1',w,sheet,stack))-1)+Math.max(0,Number(scalar(args[2]??'1',w,sheet,stack))));}
    if(name==='CONCAT'||name==='CONCATENATE')return args.map(a=>textScalar(a,w,sheet,stack)).join('');
    if(['ABS','POWER','MOD','ROUND','ROUNDUP','ROUNDDOWN'].includes(name)){const a=Number(scalar(args[0]??'0',w,sheet,stack));const b=Number(scalar(args[1]??'0',w,sheet,stack));if(name==='ABS')return Math.abs(a);if(name==='POWER')return Math.pow(a,b);if(name==='MOD')return b===0?0:a%b;if(name==='ROUND')return Math.round(a*10**b)/10**b;if(name==='ROUNDUP')return Math.ceil(a*10**b)/10**b;return Math.floor(a*10**b)/10**b;}
    if(name==='IFERROR'){ try { const value=scalar(args[0]??'0',w,sheet,stack); return value===undefined||String(value).startsWith('#') ? (args[1]?scalar(args[1],w,sheet,stack):'') : value; } catch { return args[1]?scalar(args[1],w,sheet,stack):''; } }
    if(name==='DATE'){ const y=Number(scalar(args[0]??'0',w,sheet,stack)),m=Number(scalar(args[1]??'1',w,sheet,stack)),d=Number(scalar(args[2]??'1',w,sheet,stack)); return new Date(Date.UTC(y,m-1,d)).toISOString().slice(0,10); }
    if(name==='TODAY'||name==='NOW'){ const d=new Date(); return name==='TODAY'?d.toISOString().slice(0,10):d.toISOString(); }
    if(name==='YEAR'||name==='MONTH'||name==='DAY'){ const raw=scalar(args[0]??'0',w,sheet,stack); const d=new Date(String(raw)); if(Number.isNaN(d.getTime())) return '#VALUE!'; if(name==='YEAR') return d.getUTCFullYear(); if(name==='MONTH') return d.getUTCMonth()+1; return d.getUTCDate(); }
    if(name==='SUMPRODUCT'){ const arrays=args.map(a=>expandRange(a,sheet,w,stack)); const len=Math.max(0,...arrays.map(a=>a.length)); let total=0; for(let i=0;i<len;i++){ let product=1; for(const arr of arrays) product*=Number(arr[i]??0)||0; total+=product; } return total; }
    if(name==='COUNTIF'||name==='SUMIF'){const rr=rangeRefs(args[0]??'',sheet,w,stack);const crit=scalar(args[1]??'""',w,sheet,stack);const vals=rr.keys.map(k=>rawValue(k,w,rr.sheet,stack));const matched=vals.map((v,i)=>({v,k:rr.keys[i]})).filter(x=>criterionMatch(x.v,crit));if(name==='COUNTIF')return matched.length;const sumRange=args[2]?rangeRefs(args[2],sheet,w,stack):rr;return matched.reduce((n,x)=>n+Number(rawValue(sumRange.keys[rr.keys.indexOf(x.k)]??x.k,w,sumRange.sheet,stack)||0),0);}
    if(name==='COUNTIFS'||name==='SUMIFS'){const offset=name==='SUMIFS'?1:0;if(args.length<offset+2||(args.length-offset)%2!==0)throw Error(name);const target=name==='SUMIFS'?rangeRefs(args[0],sheet,w,stack):null;const pairs:number[][]=[];for(let i=offset;i<args.length;i+=2){const rr=rangeRefs(args[i],sheet,w,stack);const crit=scalar(args[i+1],w,sheet,stack);pairs.push(rr.keys.map(k=>criterionMatch(rawValue(k,w,rr.sheet,stack),crit)?1:-1));}const len=pairs[0]?.length??0;const matched:number[]=[];for(let i=0;i<len;i++)if(pairs.every(p=>p[i]>=0))matched.push(i);if(name==='COUNTIFS')return matched.length;return matched.reduce((n,i)=>n+Number(rawValue(target!.keys[i]??'',w,target!.sheet,stack)||0),0);}
    if(name==='AVERAGEIF'||name==='MAXIFS'||name==='MINIFS'){const offset=name==='AVERAGEIF'?0:1;const rr=name==='AVERAGEIF'?rangeRefs(args[0]??'',sheet,w,stack):rangeRefs(args[1]??'',sheet,w,stack);const crit=name==='AVERAGEIF'?scalar(args[1]??'""',w,sheet,stack):scalar(args[2]??'""',w,sheet,stack);const target=name==='AVERAGEIF'?(args[2]?rangeRefs(args[2],sheet,w,stack):rr):rangeRefs(args[0]??'',sheet,w,stack);const vals=rr.keys.map(k=>rawValue(k,w,rr.sheet,stack));const matched=vals.map((v,i)=>criterionMatch(v,crit)?i:-1).filter(i=>i>=0);const nums=matched.map(i=>Number(rawValue(target.keys[i]??'',w,target.sheet,stack))).filter(Number.isFinite);if(!nums.length)return 0;if(name==='AVERAGEIF')return nums.reduce((a,b)=>a+b,0)/nums.length;return name==='MAXIFS'?Math.max(...nums):Math.min(...nums);}
    if(name==='IFNA'){try{const value=scalar(args[0]??'',w,sheet,stack);return String(value)==='#N/A'?(args[1]?scalar(args[1],w,sheet,stack):''):value;}catch{return args[1]?scalar(args[1],w,sheet,stack):'';}}
    if(name==='RANK'||name==='RANK.EQ'){const value=Number(scalar(args[0]??'0',w,sheet,stack));const rr=expandRange(args[1]??'',sheet,w,stack).map(Number).filter(Number.isFinite).sort((a,b)=>Number(scalar(args[2]??'0',w,sheet,stack))?a-b:b-a);const idx=rr.findIndex(x=>x===value);return idx<0?'#N/A':idx+1;}
    if(name==='LARGE'||name==='SMALL'){const rr=expandRange(args[0]??'',sheet,w,stack).map(Number).filter(Number.isFinite).sort((a,b)=>a-b);const k=Math.max(1,Number(scalar(args[1]??'1',w,sheet,stack)));return rr.length>=k?(name==='LARGE'?rr[rr.length-k]:rr[k-1]):'#NUM!';}
    if(name==='VALUE'){const value=textScalar(args[0]??'""',w,sheet,stack).replace(/[$,% ,]/g,'');const n=Number(value);return Number.isFinite(n)?n:'#VALUE!';}
    if(name==='TEXT'){const value=scalar(args[0]??'0',w,sheet,stack);const pattern=textScalar(args[1]??'"General"',w,sheet,stack);if(pattern.includes('%'))return `${(Number(value)*100).toFixed(Math.max(0,(pattern.split('.')[1]||'').replace(/[^0#]/g,'').length))}%`;if(/0\.0+/.test(pattern))return Number(value).toFixed((pattern.match(/0\.(0+)/)?.[1].length)??1);return String(value??'');}

    if(name==='VLOOKUP'||name==='HLOOKUP'||name==='XLOOKUP'||name==='INDEX'||name==='MATCH'){
      if(name==='MATCH'){const needle=scalar(args[0]??'""',w,sheet,stack), rr=rangeRefs(args[1]??'',sheet,w,stack);const exact=Number(scalar(args[2]??'0',w,sheet,stack))===0;for(let i=0;i<rr.keys.length;i++){const v=rawValue(rr.keys[i],w,rr.sheet,stack);if(exact?String(v??'').toLowerCase()===String(needle??'').toLowerCase():Number(v)<=Number(needle))return i+1;}return '#N/A';}
      if(name==='INDEX'){const rr=rangeRefs(args[0]??'',sheet,w,stack);const row=Math.max(1,Number(scalar(args[1]??'1',w,sheet,stack))),col=Math.max(1,Number(scalar(args[2]??'1',w,sheet,stack)));const a=parseKey(rr.keys[0]);if(!a)return '#N/A';return rawValue(cellKey(a.row+row-1,a.col+col-1),w,rr.sheet,stack);}
      const needle=scalar(args[0]??'""',w,sheet,stack); if(name==='XLOOKUP'){const lookup=rangeRefs(args[1]??'',sheet,w,stack),ret=rangeRefs(args[2]??'',sheet,w,stack);for(let i=0;i<lookup.keys.length;i++)if(String(rawValue(lookup.keys[i],w,lookup.sheet,stack)??'').toLowerCase()===String(needle??'').toLowerCase())return rawValue(ret.keys[i]??'',w,ret.sheet,stack)??(args[3]?scalar(args[3],w,sheet,stack):'#N/A');return args[3]?scalar(args[3],w,sheet,stack):'#N/A';}
      const rr=rangeRefs(args[1]??'',sheet,w,stack);const p=parseKey(rr.keys[0]);if(!p)return '#N/A';const idx=Number(scalar(args[2]??'1',w,sheet,stack));if(name==='HLOOKUP'){const row=parseKey(rr.keys[Math.min(idx-1,rr.keys.length-1)])?.row??p.row;for(let c=p.col;c<=p.col+30;c++){const v=rawValue(cellKey(p.row,c),w,rr.sheet,stack);if(String(v).toLowerCase()===String(needle).toLowerCase())return rawValue(cellKey(row,c),w,rr.sheet,stack);}return '#N/A';}for(let r=p.row;r<=p.row+100;r++){const v=rawValue(cellKey(r,p.col),w,rr.sheet,stack);if(String(v).toLowerCase()===String(needle).toLowerCase())return rawValue(cellKey(r,p.col+idx-1),w,rr.sheet,stack);}return '#N/A';
    }
    if(name==='TRUE')return true; if(name==='FALSE')return false; if(name==='NA')return '#N/A'; if(name==='PI')return Math.PI; if(name==='RAND')return Math.random();
    if(name==='XOR'){const t=args.filter(a=>Boolean(scalar(a,w,sheet,stack))).length;return t%2===1;}
    if(name==='IFS'){for(let i=0;i+1<args.length;i+=2){if(scalar(args[i],w,sheet,stack))return scalar(args[i+1],w,sheet,stack);}return '#N/A';}
    if(name==='SWITCH'){const expr=scalar(args[0]??'""',w,sheet,stack);for(let i=1;i+1<args.length;i+=2){if(String(scalar(args[i],w,sheet,stack)??'').toLowerCase()===String(expr??'').toLowerCase())return scalar(args[i+1],w,sheet,stack);}return args.length%2===0&&args.length>2?scalar(args[args.length-1],w,sheet,stack):'#N/A';}
    if(name==='CHOOSE'){const idx=Math.trunc(Number(scalar(args[0]??'0',w,sheet,stack)));return idx>=1&&idx<args.length?scalar(args[idx],w,sheet,stack):'#VALUE!';}
    if(['PROPER','REPT','EXACT','FIND','SEARCH','SUBSTITUTE','CHAR','CODE','CLEAN','T','TEXTJOIN'].includes(name)){
      if(name==='PROPER')return textScalar(args[0]??'""',w,sheet,stack).toLowerCase().replace(/(^|[^A-Za-zÀ-ÖØ-öø-ÿ'])([a-zà-öø-ÿ])/g,(_m,p,c)=>p+c.toUpperCase());
      if(name==='REPT'){const n=Math.max(0,Math.trunc(Number(scalar(args[1]??'0',w,sheet,stack))));const s=textScalar(args[0]??'""',w,sheet,stack).repeat(n);return s.length>32767?'#VALUE!':s;}
      if(name==='EXACT')return textScalar(args[0]??'""',w,sheet,stack)===textScalar(args[1]??'""',w,sheet,stack);
      if(name==='FIND'||name==='SEARCH'){const needle=textScalar(args[0]??'""',w,sheet,stack),hay=textScalar(args[1]??'""',w,sheet,stack),start=Math.max(1,Math.trunc(Number(scalar(args[2]??'1',w,sheet,stack))));const idx=name==='FIND'?hay.indexOf(needle,start-1):hay.toLowerCase().indexOf(needle.toLowerCase(),start-1);return idx<0?'#VALUE!':idx+1;}
      if(name==='SUBSTITUTE'){const src=textScalar(args[0]??'""',w,sheet,stack),oldT=textScalar(args[1]??'""',w,sheet,stack),newT=textScalar(args[2]??'""',w,sheet,stack);if(!oldT)return src;if(args[3]===undefined)return src.split(oldT).join(newT);const inst=Math.trunc(Number(scalar(args[3],w,sheet,stack)));let seen=0,pos=0;while(true){const idx=src.indexOf(oldT,pos);if(idx<0)return src;seen++;if(seen===inst)return src.slice(0,idx)+newT+src.slice(idx+oldT.length);pos=idx+oldT.length;}}
      if(name==='CHAR'){const n=Math.trunc(Number(scalar(args[0]??'0',w,sheet,stack)));return n>=1&&n<=255?String.fromCharCode(n):'#VALUE!';}
      if(name==='CODE'){const s=textScalar(args[0]??'""',w,sheet,stack);return s?s.charCodeAt(0):'#VALUE!';}
      if(name==='CLEAN')return textScalar(args[0]??'""',w,sheet,stack).replace(/[\u0000-\u001f\u007f]/g,'');
      if(name==='T'){const v=scalar(args[0]??'""',w,sheet,stack);return typeof v==='string'?v:'';}
      const delim=textScalar(args[0]??'""',w,sheet,stack),ignore=Boolean(scalar(args[1]??'TRUE',w,sheet,stack));const parts:any[]=[];for(const a of args.slice(2))parts.push(...expandRange(a,sheet,w,stack));return parts.map(v=>String(v??'')).filter(v=>!ignore||v!=='').join(delim);
    }
    if(['SQRT','INT','TRUNC','SIGN','EVEN','ODD','EXP','LN','LOG','LOG10','SIN','COS','TAN','CEILING','FLOOR','FACT','COMBIN','PERMUT','RANDBETWEEN','N'].includes(name)){
      const a=Number(scalar(args[0]??'0',w,sheet,stack)),b=args[1]!==undefined?Number(scalar(args[1],w,sheet,stack)):undefined;
      if(name==='N'){const v=scalar(args[0]??'0',w,sheet,stack);return typeof v==='number'?v:typeof v==='boolean'?(v?1:0):Number.isFinite(Number(v))&&v!==''&&v!==null?Number(v):0;}
      if(name==='SQRT')return a<0?'#NUM!':Math.sqrt(a); if(name==='INT')return Math.floor(a); if(name==='SIGN')return Math.sign(a);
      if(name==='TRUNC'){const f=10**(b??0);return Math.trunc(a*f)/f;}
      if(name==='EVEN'){const n=Math.ceil(Math.abs(a)/2)*2;return a<0?-n:n;} if(name==='ODD'){let n=Math.ceil(Math.abs(a));if(n%2===0)n++;return a<0?-n:n;}
      if(name==='EXP')return Math.exp(a); if(name==='LN')return a<=0?'#NUM!':Math.log(a); if(name==='LOG10')return a<=0?'#NUM!':Math.log10(a);
      if(name==='LOG'){const base=b??10;return a<=0||base<=0||base===1?'#NUM!':Math.log(a)/Math.log(base);}
      if(name==='SIN')return Math.sin(a); if(name==='COS')return Math.cos(a); if(name==='TAN')return Math.tan(a);
      if(name==='CEILING'||name==='FLOOR'){const sig=Math.abs(b??1);if(!sig)return '#DIV/0!';const q=a/sig;return (name==='CEILING'?Math.ceil(q):Math.floor(q))*sig;}
      if(name==='FACT'){if(a<0)return '#NUM!';let r=1;for(let i=2;i<=Math.trunc(a);i++)r*=i;return r;}
      if(name==='COMBIN'||name==='PERMUT'){const n=Math.trunc(a),k=Math.trunc(b??0);if(n<0||k<0||k>n)return '#NUM!';let r=1;for(let i=0;i<k;i++)r*=n-i;if(name==='PERMUT')return r;let d=1;for(let i=2;i<=k;i++)d*=i;return r/d;}
      const lo=Math.ceil(a),hi=Math.floor(b??a);return hi<lo?'#NUM!':lo+Math.floor(Math.random()*(hi-lo+1));
    }
    if(name==='GCD'||name==='LCM'){const vals:any[]=[];for(const a of args)vals.push(...expandRange(a,sheet,w,stack));const ints=vals.map(v=>Math.abs(Math.trunc(Number(v)||0)));const gcd=(x:number,y:number):number=>y?gcd(y,x%y):x;if(name==='GCD')return ints.reduce(gcd,0);return ints.some(v=>v===0)?0:ints.reduce((acc,v)=>acc/gcd(acc,v)*v,1);}
    if(['TIME','HOUR','MINUTE','SECOND','WEEKDAY','DATEVALUE','EDATE','EOMONTH','DAYS','DATEDIF','NETWORKDAYS'].includes(name)){
      const parseDate=(raw:any):Date|null=>{const s=String(raw??'').trim();let d=new Date(s);if(Number.isNaN(d.getTime())&&/^\d{1,2}:\d{2}/.test(s))d=new Date(`1970-01-01T${s}`);return Number.isNaN(d.getTime())?null:d;};
      if(name==='TIME'){const h=Math.trunc(Number(scalar(args[0]??'0',w,sheet,stack))),m=Math.trunc(Number(scalar(args[1]??'0',w,sheet,stack))),s=Math.trunc(Number(scalar(args[2]??'0',w,sheet,stack)));const total=((h*3600+m*60+s)%86400+86400)%86400;const pad=(n:number)=>String(n).padStart(2,'0');return `${pad(Math.floor(total/3600))}:${pad(Math.floor(total%3600/60))}:${pad(total%60)}`;}
      if(name==='HOUR'||name==='MINUTE'||name==='SECOND'){const d=parseDate(scalar(args[0]??'""',w,sheet,stack));if(!d)return '#VALUE!';return name==='HOUR'?d.getUTCHours():name==='MINUTE'?d.getUTCMinutes():d.getUTCSeconds();}
      if(name==='DATEVALUE'){const d=parseDate(scalar(args[0]??'""',w,sheet,stack));return d?d.toISOString().slice(0,10):'#VALUE!';}
      if(name==='WEEKDAY'){const d=parseDate(scalar(args[0]??'""',w,sheet,stack));if(!d)return '#VALUE!';const type=Math.trunc(Number(scalar(args[1]??'1',w,sheet,stack))),day=d.getUTCDay();return type===2?(day===0?7:day):type===3?(day===0?6:day-1):day+1;}
      if(name==='EDATE'||name==='EOMONTH'){const d=parseDate(scalar(args[0]??'""',w,sheet,stack));if(!d)return '#VALUE!';const months=Math.trunc(Number(scalar(args[1]??'0',w,sheet,stack)));const out=name==='EOMONTH'?new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+months+1,0)):new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+months,d.getUTCDate()));return out.toISOString().slice(0,10);}
      const start=parseDate(scalar(args[0]??'""',w,sheet,stack)),end=parseDate(scalar(args[1]??'""',w,sheet,stack));if(!start||!end)return '#VALUE!';
      if(name==='DAYS')return Math.round((start.getTime()-end.getTime())/86400000); /* DAYS(end_date, start_date) */
      if(name==='NETWORKDAYS'){let count=0;const step=end>=start?1:-1;for(let t=start.getTime();step>0?t<=end.getTime():t>=end.getTime();t+=step*86400000){const day=new Date(t).getUTCDay();if(day!==0&&day!==6)count+=step;}return count;}
      const unit=textScalar(args[2]??'"D"',w,sheet,stack).toUpperCase();if(end<start)return '#NUM!';
      if(unit==='D')return Math.round((end.getTime()-start.getTime())/86400000);
      let months=(end.getUTCFullYear()-start.getUTCFullYear())*12+end.getUTCMonth()-start.getUTCMonth();if(end.getUTCDate()<start.getUTCDate())months--;
      if(unit==='M')return months; if(unit==='Y')return Math.floor(months/12); return '#VALUE!';
    }
    if(['ROW','COLUMN','ROWS','COLUMNS'].includes(name)){
      if(!args[0])return '#VALUE!';const rr=rangeRefs(args[0],sheet,w,stack);const first=parseKey(rr.keys[0]??'');if(!first)return '#VALUE!';
      if(name==='ROW')return first.row+1; if(name==='COLUMN')return first.col+1;
      const last=parseKey(rr.keys[rr.keys.length-1]??'')!;return name==='ROWS'?Math.abs(last.row-first.row)+1:Math.abs(last.col-first.col)+1;
    }
    if(['ISBLANK','ISNUMBER','ISTEXT','ISLOGICAL','ISERROR','ISNA'].includes(name)){
      if(name==='ISBLANK'){const rr=rangeRefs(args[0]??'',sheet,w,stack);const cell=rr.sheet.cells[rr.keys[0]??''];if(!cell)return true;if(cell.formula){try{const v=evalFormula(cell.formula,rr.sheet,new Set(stack),w);return v===null||v===undefined||v==='';}catch{return false;}}return cell.value===null||cell.value===undefined||cell.value==='';}
      try{const v=scalar(args[0]??'""',w,sheet,stack);if(name==='ISNUMBER')return typeof v==='number'&&Number.isFinite(v);if(name==='ISTEXT')return typeof v==='string'&&!v.startsWith('#');if(name==='ISLOGICAL')return typeof v==='boolean';if(name==='ISNA')return v==='#N/A';return typeof v==='string'&&v.startsWith('#');}
      catch{return name==='ISERROR'||name==='ISNA';}
    }
    if(['PMT','FV','PV','NPV','IRR'].includes(name)){
      if(name==='NPV'){const rate=Number(scalar(args[0]??'0',w,sheet,stack));const vals:any[]=[];for(const a of args.slice(1))vals.push(...expandRange(a,sheet,w,stack));return vals.reduce((sum,v,i)=>sum+(Number(v)||0)/((1+rate)**(i+1)),0);}
      if(name==='IRR'){const vals:any[]=[];for(const a of args.slice(0,1))vals.push(...expandRange(a,sheet,w,stack));const nums=vals.map(v=>Number(v)||0);let rate=args[1]!==undefined?Number(scalar(args[1],w,sheet,stack)):0.1;for(let iter=0;iter<100;iter++){let npv=0,d=0;nums.forEach((v,i)=>{npv+=v/((1+rate)**i);if(i>0)d-=i*v/((1+rate)**(i+1));});if(Math.abs(npv)<1e-10)return rate;if(d===0)break;rate-=npv/d;if(rate<=-0.999999)break;}return '#NUM!';}
      const rate=Number(scalar(args[0]??'0',w,sheet,stack)),nper=Number(scalar(args[1]??'0',w,sheet,stack));
      if(name==='PMT'){const pv=Number(scalar(args[2]??'0',w,sheet,stack)),fv=args[3]!==undefined?Number(scalar(args[3],w,sheet,stack)):0,type=args[4]!==undefined?Number(scalar(args[4],w,sheet,stack)):0;if(rate===0)return -(pv+fv)/nper;return -(rate*(fv+pv*(1+rate)**nper))/((1+rate*type)*((1+rate)**nper-1));}
      if(name==='FV'){const pmt=Number(scalar(args[2]??'0',w,sheet,stack)),pv=args[3]!==undefined?Number(scalar(args[3],w,sheet,stack)):0,type=args[4]!==undefined?Number(scalar(args[4],w,sheet,stack)):0;if(rate===0)return -(pv+pmt*nper);return -(pv*(1+rate)**nper+pmt*(1+rate*type)*(((1+rate)**nper-1)/rate));}
      const pmt=Number(scalar(args[2]??'0',w,sheet,stack)),fv=args[3]!==undefined?Number(scalar(args[3],w,sheet,stack)):0,type=args[4]!==undefined?Number(scalar(args[4],w,sheet,stack)):0;if(rate===0)return -(fv+pmt*nper);return -(fv+pmt*(1+rate*type)*(((1+rate)**nper-1)/rate))/((1+rate)**nper);
    }
    if(['WORKDAY','WEEKNUM','ISOWEEKNUM'].includes(name)){
      const raw=scalar(args[0]??'""',w,sheet,stack);const d=new Date(String(raw));if(Number.isNaN(d.getTime()))return '#VALUE!';
      if(name==='WORKDAY'){let days=Math.trunc(Number(scalar(args[1]??'0',w,sheet,stack)));const step=days>=0?1:-1;const out=new Date(d);while(days!==0){out.setUTCDate(out.getUTCDate()+step);const day=out.getUTCDay();if(day!==0&&day!==6)days-=step;}return out.toISOString().slice(0,10);}
      if(name==='ISOWEEKNUM'){const out=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate()));const day=out.getUTCDay()||7;out.setUTCDate(out.getUTCDate()+4-day);const yearStart=new Date(Date.UTC(out.getUTCFullYear(),0,1));return Math.ceil(((out.getTime()-yearStart.getTime())/86400000+1)/7);}
      const type=args[1]!==undefined?Math.trunc(Number(scalar(args[1],w,sheet,stack))):1;const jan1=new Date(Date.UTC(d.getUTCFullYear(),0,1));const offset=type===2?(jan1.getUTCDay()+6)%7:jan1.getUTCDay();return Math.floor(((d.getTime()-jan1.getTime())/86400000+offset)/7)+1;
    }
    if(name==='ADDRESS'){const row=Math.trunc(Number(scalar(args[0]??'0',w,sheet,stack))),col=Math.trunc(Number(scalar(args[1]??'0',w,sheet,stack)));if(row<1||col<1)return '#VALUE!';const abs=args[2]!==undefined?Math.trunc(Number(scalar(args[2],w,sheet,stack))):1;const colPart=(abs===1||abs===3?'$':'')+colName(col-1);const rowPart=(abs===1||abs===2?'$':'')+row;return colPart+rowPart;}
    if(name==='INDIRECT'){const ref=textScalar(args[0]??'""',w,sheet,stack).trim();const rr=rangeRefs(ref,sheet,w,stack);if(!rr.keys.length||!parseKey(rr.keys[0]))return '#REF!';return rawValue(rr.keys[0],w,rr.sheet,stack);}
    if(name==='FORMULATEXT'){const rr=rangeRefs(args[0]??'',sheet,w,stack);const cell=rr.sheet.cells[rr.keys[0]??''];return cell?.formula??'#N/A';}
    if(name==='TEXTBEFORE'||name==='TEXTAFTER'){const text=textScalar(args[0]??'""',w,sheet,stack),delim=textScalar(args[1]??'""',w,sheet,stack);if(!delim)return '#VALUE!';const idx=text.indexOf(delim);if(idx<0)return '#N/A';return name==='TEXTBEFORE'?text.slice(0,idx):text.slice(idx+delim.length);}
    if(['MROUND','QUOTIENT','DEGREES','RADIANS','ASIN','ACOS','ATAN','ATAN2'].includes(name)){
      const a=Number(scalar(args[0]??'0',w,sheet,stack)),b=args[1]!==undefined?Number(scalar(args[1],w,sheet,stack)):0;
      if(name==='MROUND')return b===0?0:Math.round(a/b)*b;
      if(name==='QUOTIENT')return b===0?'#DIV/0!':Math.trunc(a/b);
      if(name==='DEGREES')return a*180/Math.PI; if(name==='RADIANS')return a*Math.PI/180;
      if(name==='ASIN')return a<-1||a>1?'#NUM!':Math.asin(a);
      if(name==='ACOS')return a<-1||a>1?'#NUM!':Math.acos(a);
      if(name==='ATAN')return Math.atan(a);
      return Math.atan2(a,b);
    }
    if(name==='TYPE'){try{const v=scalar(args[0]??'""',w,sheet,stack);if(typeof v==='number')return 1;if(typeof v==='string')return v.startsWith('#')?16:2;if(typeof v==='boolean')return 4;return 1;}catch{return 16;}}
    if(name==='COUNTBLANK'){let count=0;for(const a of args){const rr=rangeRefs(a,sheet,w,stack);for(const k of rr.keys){const cell=rr.sheet.cells[k];if(!cell||((!cell.formula)&&(cell.value===null||cell.value===undefined||cell.value==='')))count++;else if(cell.formula){try{const v=evalFormula(cell.formula,rr.sheet,new Set(stack),w);if(v===null||v===undefined||v==='')count++;}catch{}}}}return count;}
    if(name==='PERCENTILE'||name==='QUARTILE'){const vals=expandRange(args[0]??'',sheet,w,stack).map(Number).filter(Number.isFinite).sort((x,y)=>x-y);if(!vals.length)return '#NUM!';const k=name==='QUARTILE'?Math.trunc(Number(scalar(args[1]??'0',w,sheet,stack)))/4:Number(scalar(args[1]??'0',w,sheet,stack));if(k<0||k>1)return '#NUM!';const pos=k*(vals.length-1),lo=Math.floor(pos),hi=Math.ceil(pos);return vals[lo]+(vals[hi]-vals[lo])*(pos-lo);}
    const vals:any[]=[]; for(const a of args) vals.push(...expandRange(a,sheet,w,stack)); const nums=vals.filter(v=>typeof v==='number'||(typeof v==='string'&&v!==''&&!Number.isNaN(Number(v)))).map(Number);
    if(name==='SUM')return nums.reduce((a,b)=>a+b,0);if(name==='AVERAGE')return nums.length?nums.reduce((a,b)=>a+b,0)/nums.length:0;if(name==='MIN')return nums.length?Math.min(...nums):0;if(name==='MAX')return nums.length?Math.max(...nums):0;if(name==='COUNT')return nums.length;if(name==='COUNTA')return vals.filter(v=>v!==null&&v!==undefined&&v!=='').length;
    if(name==='PRODUCT')return nums.length?nums.reduce((a,b)=>a*b,1):0;if(name==='SUMSQ')return nums.reduce((a,b)=>a+b*b,0);
    if(name==='MEDIAN'){if(!nums.length)return '#NUM!';const s=[...nums].sort((x,y)=>x-y),mid=Math.floor(s.length/2);return s.length%2?s[mid]:(s[mid-1]+s[mid])/2;}
    if(name==='MODE'){const freq=new Map<number,number>();for(const n of nums)freq.set(n,(freq.get(n)??0)+1);let best:number|undefined,bestCount=1;for(const [n,c] of freq)if(c>bestCount){best=n;bestCount=c;}return best===undefined?'#N/A':best;}
    if(name==='STDEV'||name==='STDEVP'||name==='VAR'||name==='VARP'){const pop=name.endsWith('P');if(nums.length<(pop?1:2))return '#DIV/0!';const mean=nums.reduce((a,b)=>a+b,0)/nums.length;const variance=nums.reduce((a,b)=>a+(b-mean)**2,0)/(nums.length-(pop?0:1));return name.startsWith('STDEV')?Math.sqrt(variance):variance;}
    if(name==='AVERAGEA')return vals.length?vals.reduce((sum,v)=>sum+(typeof v==='number'?v:typeof v==='boolean'?(v?1:0):Number.isFinite(Number(v))&&v!==''?Number(v):0),0)/vals.length:0;
    if(name==='MAXA'||name==='MINA'){const ns=vals.map(v=>typeof v==='number'?v:typeof v==='boolean'?(v?1:0):0);return ns.length?(name==='MAXA'?Math.max(...ns):Math.min(...ns)):0;}
    if(name==='GEOMEAN')return nums.length&&nums.every(n=>n>0)?Math.exp(nums.reduce((sum,n)=>sum+Math.log(n),0)/nums.length):'#NUM!';
    if(name==='HARMEAN')return nums.length&&nums.every(n=>n>0)?nums.length/nums.reduce((sum,n)=>sum+1/n,0):'#NUM!';
    if(name==='COUNTUNIQUE'){const seen=new Set(vals.filter(v=>v!==null&&v!==undefined&&v!=='').map(v=>String(v).toLowerCase()));return seen.size;}
    throw Error('function');
  }
  const tokens=f.match(/"[^"]*"|'(?:[^']|'')+'![A-Z]+\$?\d+:[A-Z]+\$?\d+|'(?:[^']|'')+'![A-Z]+\$?\d+|[A-Za-z_][\w ]*![A-Z]+\$?\d+:[A-Z]+\$?\d+|[A-Za-z_][\w ]*![A-Z]+\$?\d+|\$?[A-Z]+\$?\d+(?::\$?[A-Z]+\$?\d+)?|\d+(?:\.\d+)?|[+\-*/><=()]|<>|<=|>=/gi);if(!tokens)throw Error('formula');let expr='';for(const t of tokens){if(/^"/.test(t))expr+=JSON.stringify(t.slice(1,-1));else if(/(?:!|\$?[A-Z]+\$?\d+)/i.test(t)){const v=t.includes(':')?expandRange(t,sheet,w,stack)[0]:rawValue(t,w,sheet,stack);expr+=typeof v==='number'?String(v):JSON.stringify(v??0);}else expr+=t;}if(!/^[0-9+\-*/><=()." A-Za-z_]+$/.test(expr))throw Error('unsafe');return Function(`"use strict";return (${expr.replace(/<>/g,'!==')})`)();
}

const SPILL_FUNCTIONS = ['FILTER','SORT','SORTBY','UNIQUE','SEQUENCE','RANDARRAY','TAKE','DROP','HSTACK','VSTACK','TOROW','TOCOL','WRAPROWS','WRAPCOLS','CHOOSECOLS','CHOOSEROWS','TRANSPOSE','TEXTSPLIT','MMULT','MINVERSE','MUNIT','MODE.MULT','FREQUENCY','TREND','REGEXEXTRACT'];
export function isSpillFormula(formula?:string):boolean{
  if(!formula||!formula.startsWith('='))return false;
  const body=formula.slice(1).trim();
  if(body.startsWith('{'))return true;
  const upper=body.toUpperCase();
  if(SPILL_FUNCTIONS.some(fn=>upper.includes(fn+'(')))return true;
  // range arithmetic / comparison spills, e.g. =A1:A5*2 or =A1:A5>2
  return /[A-Z]+\d+\s*:\s*[A-Z]+\d+/.test(upper) && /[+\-*/^&<>=]/.test(upper.replace(/[A-Z]+\d+\s*:\s*[A-Z]+\d+/g,''));
}
function formulaContext(sheet:Sheet,stack:Set<string>,w:Workbook):FormulaContext{
  return {
    workbook:w, sheet, stack,
    legacy:(f:string)=>evalFormulaLegacy(f,sheet,stack,w),
    cellValue:(target:Sheet,key:string)=>{
      const id=`${target.id}!${key}`;
      if(stack.has(id))throw new Error('cycle');
      const cell=target.cells[key];
      if(!cell)return 0;
      if(cell.formula){const next=new Set(stack);next.add(id);return evalFormula(cell.formula,target,next,w);}
      return cell.value??0;
    },
    spillArray:(target:Sheet,key:string)=>{
      const cell=target.cells[key];
      if(!cell?.formula)return null;
      const id=`${target.id}!${key}`;
      if(stack.has(id))throw new Error('cycle');
      const next=new Set(stack);next.add(id);
      const arr=evalFormulaArray(cell.formula,target,next,w);
      return arr.length>1||(arr[0]?.length??0)>1?arr:null;
    },
  };
}
/** Evaluate a formula; array results collapse to their top-left value (origin cell). */
export function evalFormula(formula:string,sheet:Sheet,stack=new Set<string>(),workbook?:Workbook):any{
  const w=workbook??({schema:7,type:'SHEET',title:'',activeSheet:sheet.id,sheets:[sheet]} as Workbook);
  const f=formula.trim();
  if(!f.startsWith('='))return formula;
  try{
    const result=evaluateFormulaBody(f.slice(1),formulaContext(sheet,stack,w));
    if(isMatrix(result))return result[0]?.[0]??'#CALC!';
    return result;
  }catch(e:any){
    if(e?.message==='parse')return evalFormulaLegacy(formula,sheet,stack,w);
    throw e;
  }
}
/** Evaluate a formula as an array (dynamic spill / CSE). Scalars become 1x1. */
export function evalFormulaArray(formula:string,sheet:Sheet,stack=new Set<string>(),workbook?:Workbook):any[][]{
  const w=workbook??({schema:7,type:'SHEET',title:'',activeSheet:sheet.id,sheets:[sheet]} as Workbook);
  const f=formula.trim();
  if(!f.startsWith('='))return [[formula]];
  try{
    const result=evaluateFormulaBody(f.slice(1),formulaContext(sheet,stack,w));
    return isMatrix(result)?result:[[result]];
  }catch(e:any){
    if(e?.message==='parse'){const v=evalFormulaLegacy(formula,sheet,stack,w);return [[v]];}
    throw e;
  }
}
export type SpillEntry={value:any;origin:string};
export type SpillState={values:Map<string,SpillEntry>;blockedOrigins:Set<string>};
/** Compute dynamic-array spill values for a sheet. Blocked spills report their origin. */
export function computeSpillState(sheet:Sheet,workbook?:Workbook):SpillState{
  const values=new Map<string,SpillEntry>();const blockedOrigins=new Set<string>();
  for(const [key,cell] of Object.entries(sheet.cells)){
    if(!cell.formula||cell.arrayFormula||!isSpillFormula(cell.formula))continue;
    let arr:any[][];
    try{arr=evalFormulaArray(cell.formula,sheet,new Set([`${sheet.id}!${key}`]),workbook);}catch{continue;}
    const rows=arr.length,cols=arr[0]?.length??0;
    if(rows<=1&&cols<=1)continue;
    const origin=parseKey(key);if(!origin)continue;
    let blocked=false;
    for(let r=0;r<rows&&!blocked;r++)for(let c=0;c<cols;c++){
      if(r===0&&c===0)continue;
      const target=sheet.cells[cellKey(origin.row+r,origin.col+c)];
      if(target&&(target.formula||(target.value!==null&&target.value!==undefined&&target.value!==''))){blocked=true;break;}
    }
    if(blocked){blockedOrigins.add(key);continue;}
    for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){
      if(r===0&&c===0)continue;
      values.set(cellKey(origin.row+r,origin.col+c),{value:arr[r][c],origin:key});
    }
  }
  return {values,blockedOrigins};
}

export { formulaDisplay } from './formula-display.ts';
export function listDependencies(formula:string):string[]{
  if(!formula)return [];
  const out:string[]=[];
  // Ignore quoted strings; capture cell refs and the individual endpoints of ranges.
  const cleaned=formula.replace(/"(?:""|[^"])*"/g,'""');
  const re=/(?:(?:'((?:[^']|'')+)'|([A-Za-z_][\w ]*))!)?\$?([A-Z]+)\$?(\d+)/gi;
  for(const m of cleaned.matchAll(re)) out.push(`${m[1]??m[2] ? `${m[1]??m[2]}!` : ''}${m[3].toUpperCase()}${m[4]}`);
  return [...new Set(out)];
}

export type DependencyGraph = Record<string,string[]>;

/** Build a workbook-wide dependency graph. Keys are sheet-id!A1; edges point to referenced cells. */
export function buildDependencyGraph(w:Workbook):DependencyGraph{
  const graph:DependencyGraph={};
  for(const s of w.sheets){
    for(const [key,cell] of Object.entries(s.cells)){
      if(!cell.formula) continue;
      const deps=listDependencies(cell.formula);
      const resolved:string[]=[];
      for(const dep of deps){
        const bang=dep.lastIndexOf('!');
        const sheetName=bang>=0?dep.slice(0,bang).replace(/^'|'$/g,'').replace(/''/g,"'"):s.name;
        const ref=bang>=0?dep.slice(bang+1):dep;
        const target=w.sheets.find(x=>x.name.toLowerCase()===sheetName.toLowerCase());
        if(target && parseKey(ref)) resolved.push(`${target.id}!${ref.toUpperCase()}`);
      }
      graph[`${s.id}!${key}`]=[...new Set(resolved)];
    }
  }
  return graph;
}

/** Return every cycle as an ordered path of workbook cell ids. */
export function findCircularReferences(w:Workbook):string[][]{
  const graph=buildDependencyGraph(w), state=new Map<string,0|1|2>(), stack:string[]=[], cycles:string[][]=[];
  const visit=(node:string)=>{
    if(state.get(node)===1){const i=stack.indexOf(node);if(i>=0)cycles.push([...stack.slice(i),node]);return;}
    if(state.get(node)===2)return;
    state.set(node,1);stack.push(node);
    for(const dep of graph[node]??[]) visit(dep);
    stack.pop();state.set(node,2);
  };
  Object.keys(graph).forEach(visit);
  return cycles;
}
