import {cloneShow,activeSlide,type ShowDocument,type ShowLayout,type ShowElement,type ShowElementType,type ShowTransition,type ShowThemePreset,type ShowShape,type ShowChart,type ShowChartType} from './model.ts';
import {defaultChart,sanitizeChart} from './chart-logic.ts';
import {addDiagramNode,defaultDiagram,removeDiagramNode,sanitizeDiagram,setDiagramKind,updateDiagramNode} from './diagram-logic.ts';
import {scheduleAnimations} from './animation-logic.ts';
import {defaultMasterStyles,type ShowDiagramKind,type ShowMaster,type ShowMasterPlaceholder,type ShowMasterTextStyle} from './model.ts';
const uid=(p:string)=>`${p}-${Date.now()}-${Math.random().toString(36).slice(2,7)}`;
function layoutElements(layout:ShowLayout):ShowElement[]{if(layout==='blank')return[];if(layout==='title')return[{id:uid('el'),name:'Title',placeholderRole:'title',type:'text',x:10,y:25,width:80,height:25,text:'Title',fontSize:38,bold:true,align:'center',color:'#111827'}];if(layout==='two-column')return[{id:uid('el'),name:'Title',placeholderRole:'title',type:'text',x:8,y:10,width:84,height:15,text:'Title',fontSize:30,bold:true,align:'center',color:'#111827'},{id:uid('el'),name:'Content left',placeholderRole:'body',type:'text',x:8,y:32,width:38,height:40,text:'Left content',fontSize:20,color:'#334155'},{id:uid('el'),type:'text',x:54,y:32,width:38,height:40,text:'Right content',fontSize:20,color:'#334155'}];if(layout==='image-text')return[{id:uid('el'),type:'shape',shape:'roundRect',x:8,y:18,width:40,height:55,fill:'#e2e8f0'},{id:uid('el'),name:'Title',placeholderRole:'title',type:'text',x:55,y:18,width:38,height:18,text:'Title',fontSize:30,bold:true,color:'#111827'},{id:uid('el'),name:'Content',placeholderRole:'body',type:'text',x:55,y:40,width:38,height:30,text:'Describe the image or topic here',fontSize:18,color:'#475569'}];if(layout==='section-header')return[{id:uid('el'),type:'shape',shape:'rect',x:0,y:38,width:100,height:24,fill:'#2563eb'},{id:uid('el'),name:'Title',placeholderRole:'title',type:'text',x:8,y:42,width:84,height:16,text:'Section title',fontSize:36,bold:true,color:'#ffffff'}];if(layout==='quote')return[{id:uid('el'),type:'text',x:14,y:26,width:72,height:30,text:'“Quote text”',fontSize:30,italic:true,align:'center',color:'#1e293b'},{id:uid('el'),type:'text',x:14,y:60,width:72,height:10,text:'— Attribution',fontSize:16,align:'center',color:'#64748b'}];return[{id:uid('el'),name:'Title',placeholderRole:'title',type:'text',x:8,y:10,width:84,height:18,text:'Title',fontSize:32,bold:true,align:'center',color:'#111827'},{id:uid('el'),name:'Content',placeholderRole:'body',type:'text',x:12,y:38,width:76,height:30,text:'Add your content here',fontSize:20,align:'center'}]}
export function addSlide(d:ShowDocument,layout:ShowLayout='title-content'){const n=cloneShow(d),id=uid('slide');n.slides.push({id,layout,background:n.theme.background,master:n.masters[0]?.id,transition:'fade',transitionDuration:300,elements:layoutElements(layout)});n.activeSlide=id;return n}
export function deleteSlide(d:ShowDocument){if(d.slides.length<=1)return d;const n=cloneShow(d),i=n.slides.findIndex(s=>s.id===n.activeSlide);n.slides.splice(i,1);n.activeSlide=n.slides[Math.max(0,i-1)].id;return n}
export function duplicateSlide(d:ShowDocument){const n=cloneShow(d),s=activeSlide(n);if(!s)return d;const copy=JSON.parse(JSON.stringify(s));copy.id=uid('slide');copy.elements=copy.elements.map((e:any)=>({...e,id:uid('el')}));const i=n.slides.findIndex(x=>x.id===s.id);n.slides.splice(i+1,0,copy);n.activeSlide=copy.id;return n}
export function setActiveSlide(d:ShowDocument,id:string){const n=cloneShow(d);if(n.slides.some(s=>s.id===id))n.activeSlide=id;return n}
export function moveSlide(d:ShowDocument,from:number,to:number){const n=cloneShow(d);if(from<0||to<0||from>=n.slides.length||to>=n.slides.length)return n;const [s]=n.slides.splice(from,1);n.slides.splice(to,0,s);return n}
export function setLayout(d:ShowDocument,layout:ShowLayout){const n=cloneShow(d),s=activeSlide(n);if(s){s.layout=layout;s.elements=layoutElements(layout)}return n}
export function addElement(d:ShowDocument,type:ShowElementType){const n=cloneShow(d),s=activeSlide(n);if(!s)return d;const el:ShowElement=type==='text'?{id:uid('el'),type,x:25,y:35,width:50,height:18,text:'Text',fontSize:22,fontFamily:n.theme.fontFamily,color:'#111827'}:type==='image'?{id:uid('el'),type,x:25,y:25,width:50,height:35,src:'',border:true}:type==='video'?{id:uid('el'),type,x:20,y:20,width:60,height:40,src:'',border:true,mediaAutoplay:false,mediaLoop:false,mediaMuted:true}:type==='audio'?{id:uid('el'),type,x:25,y:40,width:50,height:12,src:'',border:true,mediaAutoplay:false,mediaLoop:false,mediaMuted:false}:type==='line'?{id:uid('el'),type,x:20,y:50,width:60,height:1,color:'#64748b'}:type==='table'?{id:uid('el'),type,x:15,y:25,width:70,height:40,rows:[['A','B'],['1','2'],['3','4']],border:true}:type==='chart'?{id:uid('el'),type,x:18,y:18,width:64,height:56,chart:defaultChart('column'),border:true}:type==='diagram'?{id:uid('el'),name:'Diagram',type,x:14,y:20,width:72,height:58,diagram:defaultDiagram('process'),border:false}:{id:uid('el'),type,x:25,y:30,width:50,height:25,shape:'roundRect',fill:'#dbeafe',color:'#1e3a8a',border:true};s.elements.push(el);return n}
export function updateElement(d:ShowDocument,id:string,patch:Partial<ShowElement>){const n=cloneShow(d),s=activeSlide(n),e=s?.elements.find(x=>x.id===id);if(e)Object.assign(e,patch);return n}
export function updateElements(d:ShowDocument,ids:string[],patch:Partial<ShowElement>){let n=cloneShow(d);for(const id of ids)n=updateElement(n,id,patch);return n}
export function deleteElement(d:ShowDocument,id:string){const n=cloneShow(d),s=activeSlide(n);if(s)s.elements=s.elements.filter(e=>e.id!==id);return n}
export function deleteElements(d:ShowDocument,ids:string[]){const n=cloneShow(d),s=activeSlide(n);if(s)s.elements=s.elements.filter(e=>!ids.includes(e.id));return n}
export function setSlideBackground(d:ShowDocument,color:string){const n=cloneShow(d),s=activeSlide(n);if(s)s.background=color;return n}
export function setAspectRatio(d:ShowDocument,v:'16:9'|'4:3'){const n=cloneShow(d);n.aspectRatio=v;return n}
export function setTheme(d:ShowDocument,patch:Partial<ShowDocument['theme']>){const n=cloneShow(d);n.theme={...n.theme,...patch};return n}
export function reorderElement(d:ShowDocument,id:string,direction:'forward'|'backward'|'front'|'back'){const n=cloneShow(d),s=activeSlide(n);if(!s)return n;const i=s.elements.findIndex(e=>e.id===id);if(i<0)return n;const [e]=s.elements.splice(i,1);let target=direction==='front'?s.elements.length:direction==='back'?0:direction==='forward'?Math.min(i+1,s.elements.length):Math.max(i-1,0);s.elements.splice(target,0,e);return n}
export function groupElements(d:ShowDocument,ids:string[]){if(ids.length<2)return d;const n=cloneShow(d),s=activeSlide(n);const groupId=uid('group');for(const e of s.elements)if(ids.includes(e.id))e.groupId=groupId;return n}
export function ungroupElements(d:ShowDocument,ids:string[]){const n=cloneShow(d),s=activeSlide(n);for(const e of s.elements)if(ids.includes(e.id))delete e.groupId;return n}
export function setSlideNotes(d:ShowDocument,notes:string){const n=cloneShow(d),s=activeSlide(n);if(s)s.notes=notes;return n}
export function setSlideTransition(d:ShowDocument,transition:ShowTransition,duration=300){const n=cloneShow(d),s=activeSlide(n);if(s){s.transition=transition;s.transitionDuration=Math.max(0,Math.min(5000,duration))}return n}
export function addMaster(d:ShowDocument,name='Master'){const n=cloneShow(d);n.masters.push({id:uid('master'),name,background:n.theme.background,elements:[],...defaultMasterStyles()});return n}
export function assignMaster(d:ShowDocument,masterId:string){const n=cloneShow(d),s=activeSlide(n),m=n.masters.find(x=>x.id===masterId);if(s&&m){s.master=masterId;s.background=m.background;}return n}

export function setElementAnimation(d:ShowDocument,id:string,animation:ShowElement['animation']){const n=cloneShow(d),s=activeSlide(n),e=s?.elements.find(x=>x.id===id);if(e)e.animation=animation;return n}
export function setElementAnimations(d:ShowDocument,id:string,animations:NonNullable<ShowElement['animations']>){const n=cloneShow(d),s=activeSlide(n),e=s?.elements.find(x=>x.id===id);if(e){e.animations=animations.map((a,i)=>({...a,order:a.order??i+1,phase:a.phase??'entrance',trigger:a.trigger??'on-click'}));e.animation=e.animations[0]??e.animation;}return n}
export function addElementAnimation(d:ShowDocument,id:string,animation:ShowElement['animation']){const n=cloneShow(d),s=activeSlide(n),e=s?.elements.find(x=>x.id===id);if(!e||!animation)return n;const list=[...(e.animations||[]),{...animation,order:(e.animations?.length||0)+1}];e.animations=list;e.animation=list[0];return n}
export function removeElementAnimation(d:ShowDocument,id:string,index:number){const n=cloneShow(d),s=activeSlide(n),e=s?.elements.find(x=>x.id===id);if(!e)return n;const list=(e.animations||[]).filter((_,i)=>i!==index);e.animations=list;e.animation=list[0];return n}
export function clearElementAnimation(d:ShowDocument,id:string){return setElementAnimation(d,id,undefined)}
export function setMediaSource(d:ShowDocument,id:string,src:string,patch:Partial<ShowElement>={}){const n=cloneShow(d),s=activeSlide(n),e=s?.elements.find(x=>x.id===id);if(e)Object.assign(e,{src, ...patch});return n}
export function setSlideAutoAdvance(d:ShowDocument,ms:number|undefined){const n=cloneShow(d),s=activeSlide(n);if(s)s.autoAdvanceMs=ms===undefined?undefined:Math.max(0,Math.min(600000,Math.round(ms)));return n}

export function setThemePreset(d:ShowDocument,preset:ShowThemePreset){
  const n=cloneShow(d);
  const themes:Record<ShowThemePreset,ShowDocument['theme']>={
    office:{fontFamily:'Arial',accent:'#2563eb',secondary:'#64748b',background:'#ffffff',headingFont:'Arial'},
    midnight:{fontFamily:'Inter',accent:'#60a5fa',secondary:'#94a3b8',background:'#0f172a',headingFont:'Inter'},
    ocean:{fontFamily:'Inter',accent:'#0891b2',secondary:'#0e7490',background:'#ecfeff',headingFont:'Inter'},
    forest:{fontFamily:'Inter',accent:'#16a34a',secondary:'#166534',background:'#f0fdf4',headingFont:'Inter'},
    sunset:{fontFamily:'Arial',accent:'#ea580c',secondary:'#9a3412',background:'#fff7ed',headingFont:'Arial'},
    slate:{fontFamily:'Calibri',accent:'#475569',secondary:'#94a3b8',background:'#f8fafc',headingFont:'Calibri'},
    rose:{fontFamily:'Georgia',accent:'#e11d48',secondary:'#9f1239',background:'#fff1f2',headingFont:'Georgia'},
    royal:{fontFamily:'Georgia',accent:'#7c3aed',secondary:'#5b21b6',background:'#f5f3ff',headingFont:'Georgia'},
  };
  const theme=themes[preset]||themes.office;
  n.theme=theme;
  const dark=theme.background.toLowerCase()==='#0f172a';
  const titleColor=dark?'#f8fafc':('#111827');
  const bodyColor=dark?'#cbd5e1':('#334155');
  for(const s of n.slides){
    // Only replace neutral/default backgrounds so custom backgrounds are preserved when possible
    const bg=(s.background||'').toLowerCase();
    if(!bg || bg==='#ffffff' || bg==='#fff' || bg==='#f8fafc' || bg==='#0f172a' || bg==='#ecfeff' || bg==='#f0fdf4' || bg==='#fff7ed' || bg==='#fff1f2' || bg==='#f5f3ff'){
      s.background=theme.background;
    }
    for(const e of s.elements){
      if(e.type==='text'){
        e.fontFamily=theme.fontFamily;
        if((e.fontSize||0)>=28){ e.color=theme.accent; e.fontFamily=theme.headingFont; }
        else if(!e.color || e.color==='#111827' || e.color==='#334155' || e.color==='#475569' || e.color==='#f8fafc' || e.color==='#cbd5e1'){
          e.color=(e.fontSize||0)>=22?titleColor:bodyColor;
        }
      }
      if(e.type==='shape'){
        if(!e.fill || e.fill==='#e2e8f0' || e.fill==='#dbeafe' || e.fill==='#ffffff'){
          e.fill=dark?'#1e293b':theme.accent+'22';
        }
      }
    }
  }
  return n;
}

export function addSection(d:ShowDocument,name='Section'){const n=cloneShow(d);n.sections=[...(n.sections||[]),{id:uid('section'),name}];return n}
export function renameSection(d:ShowDocument,id:string,name:string){const n=cloneShow(d);const s=(n.sections||[]).find(x=>x.id===id);if(s&&name.trim())s.name=name.trim();return n}
export function deleteSection(d:ShowDocument,id:string){const n=cloneShow(d);n.sections=(n.sections||[]).filter(x=>x.id!==id);for(const s of n.slides)if(s.section===id)s.section=undefined;return n}
export function assignSlideSection(d:ShowDocument,slideId:string,sectionId?:string){const n=cloneShow(d);const s=n.slides.find(x=>x.id===slideId);if(s)s.section=sectionId;return n}
export function duplicateMaster(d:ShowDocument,masterId:string){const n=cloneShow(d),m=n.masters.find(x=>x.id===masterId);if(!m)return n;const copy=JSON.parse(JSON.stringify(m));copy.id=uid('master');copy.name=`${m.name} Copy`;copy.elements=copy.elements.map((e:any)=>({...e,id:uid('el')}));n.masters.push(copy);return n}

export function addComment(d:ShowDocument,text:string,elementId?:string,authorId?:string){const n=cloneShow(d),s=activeSlide(n);if(!s||!text.trim())return n;n.comments=[...(n.comments||[]),{id:uid('comment'),slideId:s.id,elementId,text:text.trim(),authorId,createdAt:new Date().toISOString(),resolved:false,replies:[]}];return n}
export function resolveComment(d:ShowDocument,id:string,resolved=true){const n=cloneShow(d),c=(n.comments||[]).find(x=>x.id===id);if(c)c.resolved=resolved;return n}
export function deleteComment(d:ShowDocument,id:string){const n=cloneShow(d);n.comments=(n.comments||[]).filter(x=>x.id!==id);return n}
export function addCommentReply(d:ShowDocument,id:string,text:string,authorId?:string){const n=cloneShow(d),c=(n.comments||[]).find(x=>x.id===id);if(c&&text.trim()){c.replies=[...(c.replies||[]),{id:uid('reply'),authorId,text:text.trim(),createdAt:new Date().toISOString()}];}return n}


export function duplicateElements(d: ShowDocument, ids: string[]) {
  const n = cloneShow(d);
  const s = activeSlide(n);
  if (!s || !ids.length) return n;
  const copies = s.elements
    .filter((e) => ids.includes(e.id))
    .map((e) => ({
      ...JSON.parse(JSON.stringify(e)),
      id: uid('el'),
      x: Math.min(95, (e.x || 0) + 2),
      y: Math.min(95, (e.y || 0) + 2),
    }));
  s.elements = [...s.elements, ...copies];
  return n;
}

export function bringToFront(d: ShowDocument, ids: string[]) {
  const n = cloneShow(d);
  const s = activeSlide(n);
  if (!s || !ids.length) return n;
  const moving = s.elements.filter((e) => ids.includes(e.id));
  const rest = s.elements.filter((e) => !ids.includes(e.id));
  s.elements = [...rest, ...moving];
  return n;
}

export function sendToBack(d: ShowDocument, ids: string[]) {
  const n = cloneShow(d);
  const s = activeSlide(n);
  if (!s || !ids.length) return n;
  const moving = s.elements.filter((e) => ids.includes(e.id));
  const rest = s.elements.filter((e) => !ids.includes(e.id));
  s.elements = [...moving, ...rest];
  return n;
}

export function nudgeElements(d: ShowDocument, ids: string[], dx: number, dy: number) {
  const n = cloneShow(d);
  const s = activeSlide(n);
  if (!s || !ids.length) return n;
  const clamp = (v: number) => Math.max(0, Math.min(100, v));
  s.elements = s.elements.map((e) =>
    ids.includes(e.id) ? { ...e, x: clamp((e.x || 0) + dx), y: clamp((e.y || 0) + dy) } : e,
  );
  return n;
}


export type ObjectAlign = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';

function selectedOnSlide(d: ShowDocument, ids: string[]) {
  const n = cloneShow(d);
  const s = activeSlide(n);
  if (!s || !ids.length) return { n, s: null as any, els: [] as any[] };
  const els = s.elements.filter((e) => ids.includes(e.id));
  return { n, s, els };
}

/** Align selected objects to each other (Zoho/PowerPoint Arrange behavior). */
export function alignObjects(d: ShowDocument, ids: string[], align: ObjectAlign) {
  const { n, s, els } = selectedOnSlide(d, ids);
  if (!s || els.length < 1) return n;
  if (els.length === 1) {
    // Single object: align to slide
    const e = els[0];
    if (align === 'left') e.x = 0;
    if (align === 'center') e.x = Math.max(0, (100 - (e.width || 0)) / 2);
    if (align === 'right') e.x = Math.max(0, 100 - (e.width || 0));
    if (align === 'top') e.y = 0;
    if (align === 'middle') e.y = Math.max(0, (100 - (e.height || 0)) / 2);
    if (align === 'bottom') e.y = Math.max(0, 100 - (e.height || 0));
    return n;
  }
  const minX = Math.min(...els.map((e) => e.x || 0));
  const maxR = Math.max(...els.map((e) => (e.x || 0) + (e.width || 0)));
  const minY = Math.min(...els.map((e) => e.y || 0));
  const maxB = Math.max(...els.map((e) => (e.y || 0) + (e.height || 0)));
  const midX = (minX + maxR) / 2;
  const midY = (minY + maxB) / 2;
  for (const e of els) {
    if (align === 'left') e.x = minX;
    if (align === 'center') e.x = midX - (e.width || 0) / 2;
    if (align === 'right') e.x = maxR - (e.width || 0);
    if (align === 'top') e.y = minY;
    if (align === 'middle') e.y = midY - (e.height || 0) / 2;
    if (align === 'bottom') e.y = maxB - (e.height || 0);
    e.x = Math.max(0, Math.min(100, e.x || 0));
    e.y = Math.max(0, Math.min(100, e.y || 0));
  }
  return n;
}

/** Evenly distribute selected objects horizontally or vertically. */
export function distributeObjects(d: ShowDocument, ids: string[], axis: 'horizontal' | 'vertical') {
  const { n, s, els } = selectedOnSlide(d, ids);
  if (!s || els.length < 3) return n;
  if (axis === 'horizontal') {
    const sorted = [...els].sort((a, b) => (a.x || 0) - (b.x || 0));
    const first = sorted[0];
    const last = sorted[sorted.length - 1];
    const span = (last.x || 0) - (first.x || 0);
    for (let i = 1; i < sorted.length - 1; i++) {
      sorted[i].x = (first.x || 0) + (span * i) / (sorted.length - 1);
    }
  } else {
    const sorted = [...els].sort((a, b) => (a.y || 0) - (b.y || 0));
    const first = sorted[0];
    const last = sorted[sorted.length - 1];
    const span = (last.y || 0) - (first.y || 0);
    for (let i = 1; i < sorted.length - 1; i++) {
      sorted[i].y = (first.y || 0) + (span * i) / (sorted.length - 1);
    }
  }
  return n;
}

export function rotateElements(d: ShowDocument, ids: string[], degrees: number) {
  const { n, s, els } = selectedOnSlide(d, ids);
  if (!s || !els.length) return n;
  for (const e of els) {
    const next = ((e.rotation || 0) + degrees) % 360;
    e.rotation = next < 0 ? next + 360 : next;
  }
  return n;
}

export function flipElements(d: ShowDocument, ids: string[], axis: 'horizontal' | 'vertical') {
  const { n, s, els } = selectedOnSlide(d, ids);
  if (!s || !els.length) return n;
  for (const e of els) {
    // Represent flip as 180° rotation on the opposite axis via rotation + scale flags if present
    if (axis === 'horizontal') {
      (e as any).flipH = !(e as any).flipH;
      e.rotation = (e.rotation || 0);
    } else {
      (e as any).flipV = !(e as any).flipV;
    }
  }
  return n;
}

export function bringForward(d: ShowDocument, ids: string[]) {
  const n = cloneShow(d);
  const s = activeSlide(n);
  if (!s || !ids.length) return n;
  // Move each selected element one step forward (preserve relative order)
  for (let i = s.elements.length - 2; i >= 0; i--) {
    if (ids.includes(s.elements[i].id) && !ids.includes(s.elements[i + 1].id)) {
      const tmp = s.elements[i];
      s.elements[i] = s.elements[i + 1];
      s.elements[i + 1] = tmp;
    }
  }
  return n;
}

export function sendBackward(d: ShowDocument, ids: string[]) {
  const n = cloneShow(d);
  const s = activeSlide(n);
  if (!s || !ids.length) return n;
  for (let i = 1; i < s.elements.length; i++) {
    if (ids.includes(s.elements[i].id) && !ids.includes(s.elements[i - 1].id)) {
      const tmp = s.elements[i];
      s.elements[i] = s.elements[i - 1];
      s.elements[i - 1] = tmp;
    }
  }
  return n;
}

/** Match width/height of selected objects to the first selected (primary). */
export function matchObjectSize(d: ShowDocument, ids: string[], mode: 'width' | 'height' | 'both') {
  const { n, s, els } = selectedOnSlide(d, ids);
  if (!s || els.length < 2) return n;
  const primary = els[0];
  for (const e of els.slice(1)) {
    if (mode === 'width' || mode === 'both') e.width = primary.width;
    if (mode === 'height' || mode === 'both') e.height = primary.height;
  }
  return n;
}



export function reorderElementAnimation(d: ShowDocument, id: string, index: number, direction: -1 | 1) {
  const n = cloneShow(d);
  const s = activeSlide(n);
  const e = s?.elements.find((x) => x.id === id);
  if (!e) return n;
  const list = [...(e.animations || (e.animation ? [e.animation] : []))];
  const j = index + direction;
  if (j < 0 || j >= list.length) return n;
  const tmp = list[index];
  list[index] = list[j];
  list[j] = tmp;
  e.animations = list.map((a, i) => ({ ...a, order: i + 1 }));
  e.animation = e.animations[0];
  return n;
}

export function updateElementAnimation(d: ShowDocument, id: string, index: number, patch: Partial<NonNullable<ShowElement['animation']>>) {
  const n = cloneShow(d);
  const s = activeSlide(n);
  const e = s?.elements.find((x) => x.id === id);
  if (!e) return n;
  const list = [...(e.animations || (e.animation ? [e.animation] : []))];
  if (!list[index]) return n;
  list[index] = { ...list[index], ...patch } as any;
  e.animations = list;
  e.animation = list[0];
  return n;
}


export function addShape(d:ShowDocument,shape:ShowShape){
  const n=cloneShow(d),s=activeSlide(n);if(!s)return d;
  const wide=shape==='arrowRight'||shape==='parallelogram'||shape==='trapezoid';
  s.elements.push({id:uid('el'),type:'shape',shape,x:32,y:30,width:wide?36:26,height:wide?20:30,fill:'#dbeafe',color:'#1e3a8a',border:true,fontSize:18,align:'center'});
  return n;
}

export function addChart(d:ShowDocument,type:ShowChartType='column'){
  const n=cloneShow(d),s=activeSlide(n);if(!s)return d;
  s.elements.push({id:uid('el'),type:'chart',x:18,y:18,width:64,height:56,chart:defaultChart(type),border:true});
  return n;
}
function chartElement(n:ShowDocument,id:string){const s=activeSlide(n);return s?.elements.find(x=>x.id===id&&x.type==='chart');}
export function updateChart(d:ShowDocument,id:string,patch:Partial<ShowChart>){
  const n=cloneShow(d),e=chartElement(n,id);if(!e)return n;
  e.chart=sanitizeChart({...(e.chart||defaultChart()),...patch});return n;
}
export function setChartData(d:ShowDocument,id:string,categories:string[],series:ShowChart['series']){
  return updateChart(d,id,{categories,series});
}
export function bindChartToSheet(d:ShowDocument,id:string,source:NonNullable<ShowChart['source']>){
  return updateChart(d,id,{source});
}

export type {ShowDiagramKind};
/** SmartArt-like diagram: one element, nodes auto-layout from theme colours. */
export function addDiagram(d:ShowDocument,kind:ShowDiagramKind='process'){
  const n=cloneShow(d),s=activeSlide(n);if(!s)return d;
  s.elements.push({id:uid('el'),name:'Diagram',type:'diagram',x:14,y:20,width:72,height:58,diagram:defaultDiagram(kind),fontSize:16,align:'center'});
  return n;
}
function diagramElement(n:ShowDocument,id:string){const s=activeSlide(n);return s?.elements.find(x=>x.id===id&&x.type==='diagram');}
export function setDiagramKindCommand(d:ShowDocument,id:string,kind:ShowDiagramKind){const n=cloneShow(d),e=diagramElement(n,id);if(e)e.diagram=setDiagramKind(e.diagram||defaultDiagram(kind),kind);return n;}
export function addDiagramNodeCommand(d:ShowDocument,id:string){const n=cloneShow(d),e=diagramElement(n,id);if(e)e.diagram=addDiagramNode(e.diagram||defaultDiagram('process'));return n;}
export function removeDiagramNodeCommand(d:ShowDocument,id:string,nodeId:string){const n=cloneShow(d),e=diagramElement(n,id);if(e&&e.diagram)e.diagram=removeDiagramNode(e.diagram,nodeId);return n;}
export function updateDiagramNodeCommand(d:ShowDocument,id:string,nodeId:string,text:string){const n=cloneShow(d),e=diagramElement(n,id);if(e&&e.diagram)e.diagram=updateDiagramNode(e.diagram,nodeId,text);return n;}
export function setElementDiagram(d:ShowDocument,id:string,diagram:ShowElement['diagram']){const n=cloneShow(d),e=diagramElement(n,id);if(e&&diagram)e.diagram=sanitizeDiagram(diagram);return n;}

/** Cross-object animation reorder: swaps global order with the neighbour in the slide schedule. */
export function reorderSlideAnimation(d:ShowDocument,elementId:string,animIndex:number,direction:-1|1){
  const n=cloneShow(d),s=activeSlide(n);if(!s)return n;
  const schedule=scheduleAnimations(s);
  const pos=schedule.items.findIndex(i=>i.elementId===elementId&&i.index===animIndex);
  const swap=pos+direction;
  if(pos<0||swap<0||swap>=schedule.items.length)return n;
  const ordered=[...schedule.items];
  [ordered[pos],ordered[swap]]=[ordered[swap],ordered[pos]];
  ordered.forEach((item,i)=>{
    const el=s.elements.find(x=>x.id===item.elementId);if(!el)return;
    const list=el.animations?.length?el.animations:(el.animation?[el.animation]:[]);
    if(list[item.index])list[item.index]={...list[item.index],order:i+1};
    el.animations=list;el.animation=list[0];
  });
  return n;
}

export function setSlideHidden(d:ShowDocument,hidden:boolean){
  const n=cloneShow(d),s=activeSlide(n);if(s)s.hidden=hidden;return n;
}
export function setSlideFooter(d:ShowDocument,footer:string){
  const n=cloneShow(d),s=activeSlide(n);if(s)s.footer=footer.slice(0,120);return n;
}
export function setSlideNumberVisible(d:ShowDocument,visible:boolean){
  const n=cloneShow(d),s=activeSlide(n);if(s)s.showSlideNumber=visible;return n;
}


export function renameMaster(d:ShowDocument,masterId:string,name:string){
  const n=cloneShow(d),m=n.masters.find(x=>x.id===masterId);if(m&&name.trim())m.name=name.trim().slice(0,60);return n;
}
/** Master background flows to every slide using that master. */
export function setMasterBackground(d:ShowDocument,masterId:string,background:string){
  const n=cloneShow(d),m=n.masters.find(x=>x.id===masterId);if(!m)return n;
  m.background=background;
  for(const s of n.slides)if(s.master===masterId)s.background=background;
  return n;
}
/** Add a placeholder element rendered behind content on every slide using the master. */
export function addMasterElement(d:ShowDocument,masterId:string,kind:'text'|'shape'){
  const n=cloneShow(d),m=n.masters.find(x=>x.id===masterId);if(!m)return n;
  m.elements.push(kind==='text'
    ?{id:uid('el'),type:'text',x:4,y:90,width:60,height:7,text:'Master footer',fontSize:12,color:'#64748b'}
    :{id:uid('el'),type:'shape',shape:'rect',x:0,y:0,width:100,height:4,fill:'#2563eb',border:false});
  return n;
}
export function clearMasterElements(d:ShowDocument,masterId:string){
  const n=cloneShow(d),m=n.masters.find(x=>x.id===masterId);if(m)m.elements=[];return n;
}

export function setMasterStyle(d:ShowDocument,masterId:string,role:'title'|'body',patch:Partial<ShowMasterTextStyle>){
  const n=cloneShow(d),m=n.masters.find(x=>x.id===masterId);if(!m)return n;
  const key=role==='title'?'titleStyle':'bodyStyle';
  m[key]={...(m[key]||defaultMasterStyles()[key]),...patch};
  return n;
}
export function setMasterPlaceholder(d:ShowDocument,masterId:string,role:'title'|'body',patch:Partial<ShowMasterPlaceholder>){
  const n=cloneShow(d),m=n.masters.find(x=>x.id===masterId);if(!m)return n;
  const key=role==='title'?'titlePlaceholder':'bodyPlaceholder';
  const cur={...(m[key]||defaultMasterStyles()[key]),...patch};
  const clamp=(v:number,min:number,max:number)=>Math.max(min,Math.min(max,Number.isFinite(v)?v:min));
  m[key]={x:clamp(cur.x,0,95),y:clamp(cur.y,0,95),width:clamp(cur.width,5,100),height:clamp(cur.height,3,100)};
  return n;
}
export function setMasterFooter(d:ShowDocument,masterId:string,patch:Partial<Pick<ShowMaster,'footerText'|'logoSrc'|'showFooter'|'showSlideNumber'>>){
  const n=cloneShow(d),m=n.masters.find(x=>x.id===masterId);if(!m)return n;
  if(patch.footerText!==undefined)m.footerText=patch.footerText.slice(0,120);
  if(patch.logoSrc!==undefined)m.logoSrc=patch.logoSrc;
  if(patch.showFooter!==undefined)m.showFooter=patch.showFooter;
  if(patch.showSlideNumber!==undefined)m.showSlideNumber=patch.showSlideNumber;
  return n;
}
/**
 * Apply a master to slides: background, footer/number, and title/body
 * placeholder position + text style. Scope 'using' = slides already on this
 * master; 'all' also reassigns every slide to it.
 */
export function applyMaster(d:ShowDocument,masterId:string,scope:'using'|'all'='using'){
  const n=cloneShow(d),m=n.masters.find(x=>x.id===masterId);if(!m)return n;
  const styles={...defaultMasterStyles(),titleStyle:m.titleStyle||defaultMasterStyles().titleStyle,bodyStyle:m.bodyStyle||defaultMasterStyles().bodyStyle,titlePlaceholder:m.titlePlaceholder||defaultMasterStyles().titlePlaceholder,bodyPlaceholder:m.bodyPlaceholder||defaultMasterStyles().bodyPlaceholder};
  for(const s of n.slides){
    if(scope==='all')s.master=masterId;
    if(s.master!==masterId)continue;
    s.background=m.background;
    if(m.showFooter!==undefined&&m.footerText!==undefined)s.footer=m.showFooter?m.footerText:s.footer;
    if(m.showSlideNumber!==undefined)s.showSlideNumber=m.showSlideNumber;
    for(const e of s.elements){
      const role=e.placeholderRole||(e.id==='title'?'title':e.id==='content'?'body':undefined);
      if(e.type!=='text'||!role||(role!=='title'&&role!=='body'))continue;
      const style=role==='title'?styles.titleStyle:styles.bodyStyle;
      const ph=role==='title'?styles.titlePlaceholder:styles.bodyPlaceholder;
      e.fontSize=style.fontSize;e.color=style.color;e.fontFamily=style.fontFamily;e.bold=style.bold;
      // Only the primary title/body placeholder moves; extra body columns keep place.
      const primary=s.elements.find(x=>x.type==='text'&&(x.placeholderRole===role||(role==='title'?x.id==='title':x.id==='content')));
      if(primary&&primary.id===e.id){e.x=ph.x;e.y=ph.y;e.width=ph.width;e.height=ph.height;}
    }
  }
  return n;
}
