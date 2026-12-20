import type { Workbook, Sheet, SheetTable, PivotTable } from './model.ts';
import { cellKey, parseKey, formulaDisplay } from './model.ts';

export type PivotResult = { headers:string[]; rows:(string|number)[][]; grandTotal:number };

function bounds(start:string,end:string){const a=parseKey(start),b=parseKey(end);if(!a||!b)return null;return {r0:Math.min(a.row,b.row),r1:Math.max(a.row,b.row),c0:Math.min(a.col,b.col),c1:Math.max(a.col,b.col)};}
export function tableMatrix(sheet:Sheet, table:SheetTable, workbook:Workbook){
  const b=bounds(table.start,table.end); if(!b)return [] as string[][];
  const out:string[][]=[]; for(let r=b.r0;r<=b.r1;r++){const row:string[]=[];for(let c=b.c0;c<=b.c1;c++){const cell=sheet.cells[cellKey(r,c)];row.push(cell?String(formulaDisplay(cell,sheet,workbook)):'');}out.push(row);}return out;
}
export function tableHeaders(sheet:Sheet, table:SheetTable, workbook:Workbook){const m=tableMatrix(sheet,table,workbook);return (table.hasHeader&&m.length?m[0]:m.length?m[0].map((_,i)=>`Column${i+1}`):[]);}
export function buildPivot(sheet:Sheet, pivot:PivotTable, workbook:Workbook):PivotResult {
  const b=bounds(...pivot.sourceRange.split(':') as [string,string]); if(!b)return {headers:['Row Labels','Values'],rows:[],grandTotal:0};
  const raw:string[][]=[]; for(let r=b.r0;r<=b.r1;r++){const row:string[]=[];for(let c=b.c0;c<=b.c1;c++){const cell=sheet.cells[cellKey(r,c)];row.push(cell?String(formulaDisplay(cell,sheet,workbook)):'');}raw.push(row);}
  if(!raw.length)return {headers:['Row Labels','Values'],rows:[],grandTotal:0};
  const headers=raw[0];
  const fieldIndex=(field?:string,fallback=0)=>{const i=field?headers.findIndex(h=>h.toLowerCase()===field.toLowerCase()):-1;return i>=0?i:fallback;};
  const ri=fieldIndex(pivot.rowField,0), vi=fieldIndex(pivot.valueField,Math.min(1,headers.length-1));
  const ci=pivot.columnField?fieldIndex(pivot.columnField,-1):-1;
  const fi=pivot.filterField?fieldIndex(pivot.filterField,-1):-1;
  let data=raw.slice(1);
  if(fi>=0 && pivot.filterValue!==undefined && pivot.filterValue!==''){
    data=data.filter(row=>String(row[fi]??'').toLowerCase()===String(pivot.filterValue).toLowerCase());
  }
  type Agg={sum:number;count:number;min:number;max:number};
  const newAgg=():Agg=>({sum:0,count:0,min:Number.POSITIVE_INFINITY,max:Number.NEGATIVE_INFINITY});
  const add=(g:Agg,n:number)=>{if(Number.isFinite(n)){g.sum+=n;g.count++;g.min=Math.min(g.min,n);g.max=Math.max(g.max,n);}};
  const aggValue=(g:Agg)=>pivot.aggregation==='count'?g.count:pivot.aggregation==='average'?(g.count?g.sum/g.count:0):pivot.aggregation==='min'?(g.count?g.min:0):pivot.aggregation==='max'?(g.count?g.max:0):g.sum;
  if(ci<0){
    const groups=new Map<string,Agg>();
    for(const row of data){const key=row[ri]??'';const g=groups.get(key)??newAgg();add(g,Number(row[vi]));groups.set(key,g);}
    const rows=[...groups.entries()].sort((a,b)=>a[0].localeCompare(b[0],undefined,{numeric:true})).map(([k,g])=>[k,aggValue(g)]);
    return {headers:[pivot.rowField||headers[ri]||'Row Labels',pivot.valueField||headers[vi]||'Values'],rows,grandTotal:rows.reduce((sum,r)=>sum+Number(r[1]||0),0)};
  }
  // Cross-tab: one column per distinct column-field value, plus a row total.
  const colValues=[...new Set(data.map(row=>row[ci]??''))].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
  const groups=new Map<string,Map<string,Agg>>();
  for(const row of data){
    const key=row[ri]??'', col=row[ci]??'';
    if(!groups.has(key))groups.set(key,new Map());
    const byCol=groups.get(key)!; const g=byCol.get(col)??newAgg(); add(g,Number(row[vi])); byCol.set(col,g);
  }
  const rows=[...groups.entries()].sort((a,b)=>a[0].localeCompare(b[0],undefined,{numeric:true})).map(([key,byCol])=>{
    const values=colValues.map(col=>{const g=byCol.get(col);return g?aggValue(g):0;});
    return [key,...values,values.reduce((sum,v)=>sum+Number(v||0),0)];
  });
  return {
    headers:[pivot.rowField||headers[ri]||'Row Labels',...colValues,'Grand Total'],
    rows,
    grandTotal:rows.reduce((sum,r)=>sum+Number(r[r.length-1]||0),0),
  };
}
export function updateTable(workbook:Workbook,id:string,patch:Partial<SheetTable>){const n=JSON.parse(JSON.stringify(workbook)) as Workbook;const s=n.sheets.find(x=>x.id===n.activeSheet);const t=s?.tables?.find(x=>x.id===id);if(t)Object.assign(t,patch);return n;}
export function deletePivotTable(workbook:Workbook,id:string){const n=JSON.parse(JSON.stringify(workbook)) as Workbook;const s=n.sheets.find(x=>x.id===n.activeSheet);if(s)s.pivotTables=(s.pivotTables??[]).filter(p=>p.id!==id);return n;}
