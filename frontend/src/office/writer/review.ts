import type { WriterBlock, WriterChange, WriterComment, WriterDocument, WriterRun, WriterSnapshot } from './model.ts';
import { cloneWriterDocument } from './commands.ts';

export function textOfRuns(runs: WriterRun[]) { return runs.map(r => r.text).join(''); }
export function textOfBlock(block: WriterBlock) { return block.runs?.length ? textOfRuns(block.runs) : ''; }

export function addComment(doc: WriterDocument, blockId: string, text: string, author?: {id?: string; name?: string}): WriterDocument {
  const next = cloneWriterDocument(doc); const value=text.trim(); if(!value) return next;
  const mentions=[...value.matchAll(/@([\w.-]{2,80})/g)].map(m=>m[1]);
  next.review.comments.push({ id: crypto.randomUUID(), blockId, text:value.slice(0,4000), authorId:author?.id, authorName:author?.name, createdAt:new Date().toISOString(), resolved:false, replies:[], mentions });
  return next;
}
export function replyComment(doc: WriterDocument, commentId: string, text: string, author?: {id?: string; name?: string}): WriterDocument {
  const next=cloneWriterDocument(doc); const c=next.review.comments.find(x=>x.id===commentId); if(!c||!text.trim()||c.deleted) return next;
  c.replies ??=[]; c.replies.push({id:crypto.randomUUID(),text:text.trim().slice(0,2000),authorId:author?.id,authorName:author?.name,createdAt:new Date().toISOString()}); return next;
}
export function toggleCommentResolved(doc: WriterDocument, commentId: string): WriterDocument { const next=cloneWriterDocument(doc); const c=next.review.comments.find(x=>x.id===commentId); if(c&&!c.deleted)c.resolved=!c.resolved; return next; }
export function toggleTrackChanges(doc: WriterDocument): WriterDocument { const next=cloneWriterDocument(doc); next.review.trackChanges=!next.review.trackChanges; return next; }

export function recordChange(doc: WriterDocument, blockId: string, before: WriterRun[], after: WriterRun[], kind: WriterChange['kind']): WriterDocument {
  const next=cloneWriterDocument(doc); if(!next.review.trackChanges) return next;
  if(JSON.stringify(before)===JSON.stringify(after)) return next;
  // Coalesce a typing run: consecutive edits to the same block whose
  // "before" is the previous pending change's "after" merge into that
  // change, so accept/reject act on the whole run, not one keystroke.
  // Editing back to the original text removes the change entirely.
  const last=[...next.review.changes].reverse().find(c=>c.status==='pending');
  if(last&&last.blockId===blockId&&JSON.stringify(last.after)===JSON.stringify(before)){
    last.after=cloneRuns(after);
    last.kind=changeKind(last.before,last.after);
    if(JSON.stringify(last.before)===JSON.stringify(last.after)){
      next.review.changes=next.review.changes.filter(c=>c.id!==last.id);
    }
    return next;
  }
  next.review.changes.push({id:crypto.randomUUID(),blockId,kind,before:cloneRuns(before),after:cloneRuns(after),createdAt:new Date().toISOString(),status:'pending'});
  next.review.changes=next.review.changes.slice(-500); return next;
}
function changeKind(before: WriterRun[], after: WriterRun[]): WriterChange['kind'] {
  const b=textOfRuns(before).length, a=textOfRuns(after).length;
  return a>b?'insert':a<b?'delete':'format';
}
function runsEqual(a: WriterRun[], b: WriterRun[]) { return JSON.stringify(a)===JSON.stringify(b); }
/** Common prefix/suffix diff segment between two plain texts. */
function diffSegment(before: string, after: string) {
  let start=0;
  while(start<before.length&&start<after.length&&before[start]===after[start])start++;
  let endBefore=before.length, endAfter=after.length;
  while(endBefore>start&&endAfter>start&&before[endBefore-1]===after[endAfter-1]){endBefore--;endAfter--;}
  return {start, removed:before.slice(start,endBefore), inserted:after.slice(start,endAfter)};
}
function spliceRuns(runs: WriterRun[], start: number, end: number, replacement: string): WriterRun[] {
  const out: WriterRun[]=[]; let offset=0; let inserted=false;
  for(const run of runs){
    const runStart=offset, runEnd=offset+run.text.length; offset=runEnd;
    if(runEnd<=start||runStart>=end){ out.push({...run}); continue; }
    const left=run.text.slice(0,Math.max(0,start-runStart));
    const right=run.text.slice(Math.max(0,end-runStart));
    if(left)out.push({...run,text:left});
    if(!inserted&&replacement){out.push({...run,text:replacement});inserted=true;}
    if(right)out.push({...run,text:right});
  }
  if(!inserted&&replacement)out.push({text:replacement});
  return out.length?out:[{text:''}];
}
export function acceptChange(doc: WriterDocument, id: string): WriterDocument {
  const next=cloneWriterDocument(doc); const c=next.review.changes.find(x=>x.id===id);
  if(!c||c.status!=='pending') return next;
  const block=next.blocks.find(b=>b.id===c.blockId);
  // The document already contains the "after" text (changes are recorded
  // after the edit), so accepting normally changes no text and must not
  // clobber later edits by restoring a stale snapshot. Only a block that
  // still holds the exact "before" runs gets the "after" applied.
  if(block&&runsEqual(block.runs,c.before)&&!runsEqual(block.runs,c.after)) block.runs=cloneRuns(c.after);
  c.status='accepted'; return next;
}
export function rejectChange(doc: WriterDocument, id: string): WriterDocument {
  const next=cloneWriterDocument(doc); const c=next.review.changes.find(x=>x.id===id);
  if(!c||c.status!=='pending') return next;
  const block=next.blocks.find(b=>b.id===c.blockId);
  if(block&&!runsEqual(block.runs,c.before)){
    if(runsEqual(block.runs,c.after)){
      block.runs=cloneRuns(c.before);
    }else{
      // Later edits exist: undo only this change's diff segment in the
      // current text, preserving everything edited since.
      const seg=diffSegment(textOfRuns(c.before),textOfRuns(c.after));
      const current=textOfRuns(block.runs);
      const at=seg.inserted?current.indexOf(seg.inserted,Math.min(seg.start,current.length)):seg.start;
      const found=at>=0?at:(seg.inserted?current.indexOf(seg.inserted):-1);
      if(found>=0) block.runs=spliceRuns(block.runs,found,found+seg.inserted.length,seg.removed);
      else if(!seg.inserted&&seg.removed) block.runs=spliceRuns(block.runs,Math.min(seg.start,current.length),Math.min(seg.start,current.length),seg.removed);
    }
  }
  c.status='rejected'; return next;
}
export function addSnapshot(doc: WriterDocument, revision: number): WriterDocument { const next=cloneWriterDocument(doc); const snapshot:WriterSnapshot={id:crypto.randomUUID(),revision,title:doc.title,createdAt:new Date().toISOString(),blocks:cloneWriterDocument(doc).blocks}; next.review.snapshots=[...next.review.snapshots,snapshot].slice(-20); return next; }
export function compareSnapshot(doc: WriterDocument, snapshotId: string) {
  const snap=doc.review.snapshots.find(x=>x.id===snapshotId); if(!snap)return [] as {blockId:string;before:string;after:string;changed:boolean}[];
  const ids=new Set([...snap.blocks.map(x=>x.id),...doc.blocks.map(x=>x.id)]);
  return [...ids].map(blockId=>{const before=snap.blocks.find(x=>x.id===blockId);const after=doc.blocks.find(x=>x.id===blockId);const b=before?textOfBlock(before):'';const a=after?textOfBlock(after):'';return {blockId,before:b,after:a,changed:b!==a};}).filter(x=>x.changed);
}
function cloneRuns(runs:WriterRun[]){return JSON.parse(JSON.stringify(runs)) as WriterRun[];}


export function deleteComment(doc: WriterDocument, commentId: string): WriterDocument { const next=cloneWriterDocument(doc); const c=next.review.comments.find(x=>x.id===commentId); if(c){c.deleted=true;c.resolved=true;} return next; }
export function reopenComment(doc: WriterDocument, commentId: string): WriterDocument { const next=cloneWriterDocument(doc); const c=next.review.comments.find(x=>x.id===commentId); if(c&&!c.deleted)c.resolved=false; return next; }
export function acceptAllChanges(doc: WriterDocument): WriterDocument {
  let next=cloneWriterDocument(doc);
  for(const c of [...next.review.changes]) if(c.status==='pending') next=acceptChange(next,c.id);
  return next;
}
export function rejectAllChanges(doc: WriterDocument): WriterDocument {
  // Reverse order: rejecting newest-first walks each block back through
  // every recorded state to its original text.
  let next=cloneWriterDocument(doc);
  for(const c of [...next.review.changes].reverse()) if(c.status==='pending') next=rejectChange(next,c.id);
  return next;
}
export function resolveAllComments(doc: WriterDocument): WriterDocument {
  const next=cloneWriterDocument(doc);
  for(const c of next.review.comments) if(!c.deleted) c.resolved=true;
  return next;
}
export function reopenAllComments(doc: WriterDocument): WriterDocument {
  const next=cloneWriterDocument(doc);
  for(const c of next.review.comments) if(!c.deleted) c.resolved=false;
  return next;
}
export function setReviewDisplayMode(doc: WriterDocument, displayMode: 'simple'|'all'|'original'): WriterDocument { const next=cloneWriterDocument(doc); next.review.displayMode=displayMode; return next; }
export function setShowFormattingChanges(doc: WriterDocument, value: boolean): WriterDocument { const next=cloneWriterDocument(doc); next.review.showFormattingChanges=value; return next; }

export function setMarkupColor(doc: WriterDocument, color: string): WriterDocument { const next=cloneWriterDocument(doc); next.review.markupColor=color; return next; }
