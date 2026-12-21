'use client';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import dynamic from 'next/dynamic';
import { OfficeOpeningProgress, type OfficeOpenStage } from '@/components/office-opening-progress';
import {useParams,useRouter,useSearchParams} from 'next/navigation';
import {closeOfficeSession,getOfficePresence,heartbeatOfficePresence,openOfficeDocument,openOfficeSession,saveOfficeDocument,streamOfficeEvents,touchOfficeSession,type OfficePresence} from '@/lib/api/office';
import { cacheOfficeSnapshot, readOfficeSnapshot, queueDocumentChange, offlineQueueCount, installOfflineSync, readOfflineConflict, prepareOfflineConflict, rebaseOfflineQueue, discardOfflineQueue } from '@/office/offline';
import { OFFICE_AUTOMATION_TICK_MS, OFFICE_PRESENCE_HEARTBEAT_MS, OFFICE_PRESENCE_POLL_MS, isOfficeSyncErrorText, officeSyncStatusText } from '@/office/office-sync-logic';
import {OfficePresence as OfficePresenceView} from '@/components/office-presence';
import {OfficeConflictDialog} from '@/components/office-conflict-dialog';
import {ShowDocument,ShowElement,ShowLayout,activeSlide,cloneShow,defaultShow,defaultMasterStyles,SHOW_LAYOUTS,SHOW_SHAPES,SHOW_TRANSITION_TYPES,SHOW_ANIMATION_EFFECTS} from '@/office/show/model';
import {clampSlideIndex,firstVisibleIndex,formatPresenterTime,nextVisibleIndex,presenterCurrent,presenterMode,presenterNext,presenterUrl,transitionAnimationName,ShowPresenterMode} from '@/office/show/presenter';
import {OfficeTransferControls} from '@/components/office-transfer-controls';
import { OfficeMobile } from '@/components/office-mobile';
import {OfficeTemplateFields} from '@/components/office-template-fields';
import {OfficeSignApprovalBar,openSignApproval} from '@/components/office-sign-approval';
import {openOfficeHelp} from '@/components/office-help-panel';
import {addChart,addDiagram,addElement,addMaster,addMasterElement,addShape,addSlide,clearMasterElements,renameMaster,setMasterBackground,setSlideFooter,setSlideHidden,setSlideNumberVisible,assignMaster,deleteElement,deleteElements,deleteSlide,duplicateSlide,groupElements,moveSlide,reorderElement,setActiveSlide,setAspectRatio,setLayout,setSlideBackground,setSlideNotes,setSlideTransition,setSlideAutoAdvance,setTheme,setThemePreset,addSection,renameSection,deleteSection,assignSlideSection,duplicateMaster,setElementAnimation,setElementAnimations,addElementAnimation,removeElementAnimation,ungroupElements,updateElement,addComment,resolveComment,deleteComment,addCommentReply,nudgeElements,bringToFront,sendToBack,duplicateElements,alignObjects,distributeObjects,rotateElements,flipElements,bringForward,sendBackward,matchObjectSize,reorderElementAnimation,updateElementAnimation,reorderSlideAnimation,setMasterStyle,setMasterPlaceholder,setMasterFooter,applyMaster} from '@/office/show/commands';
import {OfficeZohoShell,type OfficeMenu,type OfficeRailItem} from '@/components/office-zoho-shell';
import {ShowInsertToolbar} from '@/office/show/show-zoho-toolbar';
import type {ShowInspectorTab} from '@/office/show/show-inspectors';
import {extractMentions,normalizeAutomationClient,remoteCursors,type OfficeAutomation} from '@/office/collab/collab-logic';
import {checkApprovalTrigger,fireAutomation,fireDueScheduledRules} from '@/office/collab/automate-runner';
import {notifyOfficeMentions} from '@/lib/api/office';
// Lazy inspectors/dialogs: loaded on first open, not in the editor's first bundle.
const ShowCommentsInspector=dynamic(()=>import('@/office/show/show-inspectors').then(m=>m.ShowCommentsInspector),{ssr:false});
const ShowMotionInspector=dynamic(()=>import('@/office/show/show-inspectors').then(m=>m.ShowMotionInspector),{ssr:false});
const ShowSlideInspector=dynamic(()=>import('@/office/show/show-inspectors').then(m=>m.ShowSlideInspector),{ssr:false});
const OfficeVersionsPanel=dynamic(()=>import('@/office/collab/collab-panels').then(m=>m.OfficeVersionsPanel),{ssr:false});
const OfficeAutomatePanel=dynamic(()=>import('@/office/collab/collab-panels').then(m=>m.OfficeAutomatePanel),{ssr:false});
const AiAssistantPanel=dynamic(()=>import('@/office/shared/ai-assistant-panel').then(m=>m.AiAssistantPanel),{ssr:false});
import {ShowIcons} from '@/office/show/show-icons';
import {SHOW_SHAPE_LABELS,shapeBorderRadius,shapeClipPath} from '@/office/show/shapes';
import {sanitizeChart} from '@/office/show/chart-logic';
import {ShowChartView} from '@/office/show/show-chart';
import {buildPrintHtml,buildSlideSvg,createZip} from '@/office/show/show-export';
import {ShowDiagramView} from '@/office/show/show-diagram';
import {sanitizeDiagram} from '@/office/show/diagram-logic';
import {planMorph,morphFrame} from '@/office/show/morph-logic';
import {scheduleAnimations,elementVisibleAt,type ScheduledAnimation} from '@/office/show/animation-logic';
import {downloadOfficeFile} from '@/lib/api/office-conversion';
const ShareModal=dynamic(()=>import('@/components/share-modal').then(m=>m.ShareModal),{ssr:false});
const WorkflowPicker=dynamic(()=>import('@/components/workflow-picker').then(m=>m.WorkflowPicker),{ssr:false});
import '@/office/show/show-ui.css';
import { ShowPropertiesPanel } from '@/office/show/properties-panel';
import { computeSmartGuides } from '@/office/show/smart-guides';
import { copyElementsToClipboard, pasteElements, cutElements } from '@/office/show/object-clipboard';
import { normalizeRect, elementsInMarquee } from '@/office/show/marquee-select';
import { setTableCell, addTableRow, addTableColumn, deleteTableRow, deleteTableColumn, toggleTableHeader } from '@/office/show/table-ops';
import { AnimationTimelinePanel } from '@/office/show/animation-timeline';
import { visibleMarkupText } from '@/office/markup-text-logic';
import { useLocale } from '@/components/locale-provider';
import { officeOpenErrorMessage } from '@/lib/office-editor-route';
const normalize=(raw:any):ShowDocument=>{
  let source=raw;
  if(typeof source==='string'){
    try{source=JSON.parse(source)}catch{source=null}
  }
  const base=defaultShow();
  const d=source&&typeof source==='object'&&source.type==='SHOW'?source:{};
  const rawMasters=Array.isArray(d.masters)?d.masters:[];
  const masters=rawMasters.map((m:any,i:number)=>({
    id:typeof m?.id==='string'&&m.id?m.id:`master-${i+1}`,
    name:typeof m?.name==='string'&&m.name?m.name:`Master ${i+1}`,
    background:typeof m?.background==='string'?m.background:'#ffffff',
    elements:Array.isArray(m?.elements)?m.elements:[],
    ...defaultMasterStyles(),
    ...(m?.titleStyle?{titleStyle:{...defaultMasterStyles().titleStyle,...m.titleStyle}}:{}),
    ...(m?.bodyStyle?{bodyStyle:{...defaultMasterStyles().bodyStyle,...m.bodyStyle}}:{}),
    ...(m?.titlePlaceholder?{titlePlaceholder:{...defaultMasterStyles().titlePlaceholder,...m.titlePlaceholder}}:{}),
    ...(m?.bodyPlaceholder?{bodyPlaceholder:{...defaultMasterStyles().bodyPlaceholder,...m.bodyPlaceholder}}:{}),
    footerText:typeof m?.footerText==='string'?m.footerText.slice(0,120):undefined,
    logoSrc:typeof m?.logoSrc==='string'?m.logoSrc.slice(0,2000000):undefined,
    showFooter:typeof m?.showFooter==='boolean'?m.showFooter:undefined,
    showSlideNumber:typeof m?.showSlideNumber==='boolean'?m.showSlideNumber:undefined,
  }));
  const normalizeElement=(raw:any,i:number):ShowElement=>{
    const type=['text','shape','image','video','audio','line','table','chart','diagram'].includes(String(raw?.type))?String(raw.type) as ShowElement['type']:'text';
    const num=(value:any,fallback:number,min:number,max:number)=>{const n=Number(value);return Number.isFinite(n)?Math.max(min,Math.min(max,n)):fallback};
    const animations=Array.isArray(raw?.animations)?raw.animations.filter((a:any)=>a&&typeof a==='object').slice(0,20).map((a:any,j:number)=>({type:(SHOW_ANIMATION_EFFECTS as readonly string[]).includes(String(a.type))?String(a.type):'fade',duration:num(a.duration,500,50,10000),delay:num(a.delay,0,0,60000),phase:['entrance','emphasis','exit'].includes(String(a.phase))?String(a.phase):'entrance',order:num(a.order,j+1,1,100),trigger:['with-previous','after-previous','on-click'].includes(String(a.trigger))?String(a.trigger):'on-click'})):undefined;
    const rx=Number(raw?.x),ry=Number(raw?.y),rw=Number(raw?.width),rh=Number(raw?.height);
    const looksEmu=[rx,ry,rw,rh].some(v=>Number.isFinite(v)&&Math.abs(v)>100);
    // Standard 16:9 slide in EMUs (PowerPoint default)
    const emuW=12192000,emuH=6858000;
    const gx=looksEmu&&Number.isFinite(rx)?Math.max(0,Math.min(100,rx/emuW*100)):num(raw?.x,10,0,100);
    const gy=looksEmu&&Number.isFinite(ry)?Math.max(0,Math.min(100,ry/emuH*100)):num(raw?.y,10,0,100);
    const gw=looksEmu&&Number.isFinite(rw)?Math.max(0.5,Math.min(100,rw/emuW*100)):num(raw?.width,40,0.5,100);
    const gh=looksEmu&&Number.isFinite(rh)?Math.max(0.5,Math.min(100,rh/emuH*100)):num(raw?.height,20,0.5,100);
    return {
      id:typeof raw?.id==='string'&&raw.id?raw.id:`element-${i+1}`,type,x:gx,y:gy,width:gw,height:gh,rotation:num(raw?.rotation,0,-360,360),
      text:typeof raw?.text==='string'?visibleMarkupText(raw.text).slice(0,20000):undefined,src:typeof raw?.src==='string'?raw.src.slice(0,2000000):undefined,poster:typeof raw?.poster==='string'?raw.poster.slice(0,2000000):undefined,direction:raw?.direction==='rtl'||raw?.textDirection==='rtl'?'rtl':raw?.direction==='ltr'||raw?.textDirection==='ltr'?'ltr':undefined,
      shape:(SHOW_SHAPES as readonly string[]).includes(String(raw?.shape))?String(raw.shape) as any:undefined,chart:type==='chart'?sanitizeChart(raw?.chart):undefined,diagram:type==='diagram'?sanitizeDiagram(raw?.diagram):undefined,name:typeof raw?.name==='string'?raw.name.slice(0,120):undefined,opacity:Number.isFinite(Number(raw?.opacity))?num(raw.opacity,1,0,1):undefined,placeholderRole:['title','body','footer','logo'].includes(String(raw?.placeholderRole))?String(raw.placeholderRole) as any:undefined,mediaName:typeof raw?.mediaName==='string'?raw.mediaName.slice(0,200):undefined,fill:typeof raw?.fill==='string'?raw.fill:undefined,color:typeof raw?.color==='string'?raw.color:undefined,fontSize:num(raw?.fontSize,20,8,120),fontFamily:typeof raw?.fontFamily==='string'?raw.fontFamily.slice(0,80):'Arial',bold:Boolean(raw?.bold),italic:Boolean(raw?.italic),underline:Boolean(raw?.underline),strike:Boolean(raw?.strike),align:['start','center','end'].includes(String(raw?.align))?String(raw.align) as any:'start',lineHeight:num(raw?.lineHeight,1.2,.8,3),bullet:['none','bullet','number'].includes(String(raw?.bullet))?String(raw.bullet) as any:'none',border:Boolean(raw?.border),
      rows:type==='table'&&Array.isArray(raw?.rows)?raw.rows.slice(0,30).map((r:any)=>Array.isArray(r)?r.slice(0,20).map((c:any)=>visibleMarkupText(String(c??'')).slice(0,500)):[]):undefined,
      animation:raw?.animation&&typeof raw.animation==='object'?{type:(SHOW_ANIMATION_EFFECTS as readonly string[]).includes(String(raw.animation.type))?String(raw.animation.type) as any:'fade',duration:num(raw.animation.duration,500,50,10000),delay:num(raw.animation.delay,0,0,60000),phase:['entrance','emphasis','exit'].includes(String(raw.animation.phase))?String(raw.animation.phase) as any:'entrance',order:num(raw.animation.order,1,1,100),trigger:['with-previous','after-previous','on-click'].includes(String(raw.animation.trigger))?String(raw.animation.trigger) as any:'on-click'}:undefined,animations,mediaAutoplay:Boolean(raw?.mediaAutoplay),mediaLoop:Boolean(raw?.mediaLoop),mediaMuted:Boolean(raw?.mediaMuted),mediaVolume:num(raw?.mediaVolume,1,0,1),mediaTrimStart:num(raw?.mediaTrimStart,0,0,86400),mediaTrimEnd:num(raw?.mediaTrimEnd,0,0,86400),groupId:typeof raw?.groupId==='string'?raw.groupId.slice(0,100):undefined,
    };
  };
  const rawSlides=Array.isArray(d.slides)?d.slides:[];
  const slides=rawSlides.map((s:any,i:number)=>({
    id:typeof s?.id==='string'&&s.id?s.id:`slide-${i+1}`,
    layout:(SHOW_LAYOUTS as readonly string[]).includes(String(s?.layout))?String(s.layout):'blank',
    background:typeof s?.background==='string'?s.background:'#ffffff',
    elements:Array.isArray(s?.elements)?s.elements.slice(0,200).map(normalizeElement):[],
    notes:typeof s?.notes==='string'?visibleMarkupText(s.notes):'',
    master:typeof s?.master==='string'?s.master:undefined,
    section:typeof s?.section==='string'?s.section:undefined,
    transition:(SHOW_TRANSITION_TYPES as readonly string[]).includes(String(s?.transition))?String(s.transition):'none',hidden:Boolean(s?.hidden),footer:typeof s?.footer==='string'?s.footer.slice(0,120):undefined,showSlideNumber:Boolean(s?.showSlideNumber),
    transitionDuration:Number.isFinite(Number(s?.transitionDuration))?Number(s.transitionDuration):300,
    autoAdvanceMs:Number.isFinite(Number(s?.autoAdvanceMs))?Math.max(0,Number(s.autoAdvanceMs)):0,
  })) as ShowDocument['slides'];
  const safeSlides=slides.length?slides:base.slides;
  const active=typeof d.activeSlide==='string'&&safeSlides.some((s:any)=>s.id===d.activeSlide)?d.activeSlide:safeSlides[0].id;
  const comments=Array.isArray(d.comments)?d.comments.filter((c:any)=>c&&typeof c==='object').map((c:any)=>({...c,id:typeof c.id==='string'&&c.id?c.id:`comment-${Math.random().toString(36).slice(2)}`,slideId:typeof c.slideId==='string'?c.slideId:safeSlides[0].id,text:typeof c.text==='string'?c.text:'',createdAt:typeof c.createdAt==='string'?c.createdAt:new Date().toISOString(),resolved:Boolean(c.resolved),replies:Array.isArray(c.replies)?c.replies:[]})):[];
  return {
    ...base,
    ...d,
    schema:6,
    type:'SHOW',
    title:typeof d.title==='string'&&d.title?d.title:'Untitled presentation',
    aspectRatio:d.aspectRatio==='4:3'?'4:3':'16:9',
    activeSlide:active,
    theme:{...base.theme,...(d.theme&&typeof d.theme==='object'?d.theme:{}),fontFamily:typeof d.theme?.fontFamily==='string'?d.theme.fontFamily:base.theme.fontFamily,headingFont:typeof d.theme?.headingFont==='string'?d.theme.headingFont:base.theme.headingFont},
    masters:(masters.length?masters:base.masters).map((m:any)=>({...m,elements:Array.isArray(m.elements)?m.elements.slice(0,50).map(normalizeElement):[]})),
    sections:Array.isArray(d.sections)?d.sections.filter((s:any)=>s&&typeof s==='object').map((s:any,i:number)=>({id:typeof s.id==='string'&&s.id?s.id:`section-${i+1}`,name:typeof s.name==='string'&&s.name?s.name:`Section ${i+1}`,collapsed:Boolean(s.collapsed)})):[],
    comments,
    slides:safeSlides,
  };
};
function ElementView({e,selected,onSelect,onChange,onDragStart,theme,playItems,forceOpacity,hiddenByAnimation,interactiveMedia}:{e:ShowElement;selected:boolean;onSelect:(ev:React.MouseEvent)=>void;onChange:(p:Partial<ShowElement>)=>void;onDragStart:(ev:React.PointerEvent)=>void;theme?:ShowDocument['theme'];playItems?:Array<{animation:any;startOffset:number}>;forceOpacity?:number;hiddenByAnimation?:boolean;interactiveMedia?:boolean}){
  const a=playItems?.length?playItems[playItems.length-1].animation:undefined;
  const playDelay=playItems?.length?playItems[playItems.length-1].startOffset+(a?.delay||0)*0:0;
  const animationName=a?.type==='fade'?'imkanFade':a?.type==='zoom'?'imkanZoom':a?.type==='slide-in'?'imkanSlideIn':a?.type==='float'?'imkanFloat':a?.type==='pulse'?'imkanPulse':a?.type==='spin'?'imkanSpin':a?.type==='bounce'?'imkanBounce':a?.type==='swivel'?'imkanSwivel':undefined;
  const style:any={left:`${e.x}%`,top:`${e.y}%`,width:`${e.width}%`,height:`${e.height}%`,color:e.color||'#111827',fontSize:`clamp(10px, calc((var(--show-stage-w, 960px) / 960) * ${e.fontSize||20}px), ${Math.max(12,e.fontSize||20)*1.4}px)`,fontWeight:e.bold?700:400,fontStyle:e.italic?'italic':'normal',textDecoration:[e.underline?'underline':'',e.strike?'line-through':''].filter(Boolean).join(' '),textAlign:e.align||'start',fontFamily:e.fontFamily||'inherit',lineHeight:e.lineHeight||1.2,transform:`rotate(${e.rotation||0}deg) scale(${(e as any).flipH?-1:1}, ${(e as any).flipV?-1:1})`,animationName,animationDuration:a?`${a.duration}ms`:undefined,animationDelay:a?`${playDelay}ms`:undefined,animationFillMode:'both',opacity:hiddenByAnimation?0:(forceOpacity??e.opacity??1),visibility:hiddenByAnimation?'hidden':'visible'};
  const cls=`absolute ${selected?'show-object':''} cursor-move`;const elDataAttrs={'data-el-id':e.id} as any;const startResize=(corner:string)=>(ev:React.PointerEvent)=>{
  ev.stopPropagation();ev.preventDefault();
  const startX=ev.clientX,startY=ev.clientY,ox=e.x,oy=e.y,sw=e.width,sh=e.height;
  const stage=(ev.currentTarget.parentElement?.parentElement) as HTMLElement|null;
  if(!stage)return;
  const node=ev.currentTarget.parentElement as HTMLElement;
  let nx=ox,ny=oy,nw=sw,nh=sh;
  const move=(p:PointerEvent)=>{
    const rect=stage.getBoundingClientRect();
    const dx=(p.clientX-startX)/rect.width*100;
    const dy=(p.clientY-startY)/rect.height*100;
    const keep=(p.shiftKey);
    nw=sw;nh=sh;nx=ox;ny=oy;
    if(corner.includes('e')) nw=Math.max(3,Math.min(100,sw+dx));
    if(corner.includes('s')) nh=Math.max(3,Math.min(100,sh+dy));
    if(corner.includes('w')){ nw=Math.max(3,Math.min(100,sw-dx)); nx=ox+(sw-nw); }
    if(corner.includes('n')){ nh=Math.max(3,Math.min(100,sh-dy)); ny=oy+(sh-nh); }
    if(keep){ const ratio=sw/Math.max(0.01,sh); if(Math.abs(dx)>=Math.abs(dy)) nh=nw/ratio; else nw=nh*ratio; }
    nx=Math.max(0,Math.min(100-nw,nx)); ny=Math.max(0,Math.min(100-nh,ny));
    node.style.left=nx+'%';node.style.top=ny+'%';node.style.width=nw+'%';node.style.height=nh+'%';
  };
  const up=()=>{window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',up);onChange({x:nx,y:ny,width:nw,height:nh})};
  window.addEventListener('pointermove',move);window.addEventListener('pointerup',up);
};
const startRotate=(ev:React.PointerEvent)=>{
  ev.stopPropagation();ev.preventDefault();
  const stage=(ev.currentTarget.parentElement?.parentElement) as HTMLElement|null;
  if(!stage)return;
  const rect=stage.getBoundingClientRect();
  const cx=rect.left+((e.x+e.width/2)/100)*rect.width;
  const cy=rect.top+((e.y+e.height/2)/100)*rect.height;
  const startAng=Math.atan2(ev.clientY-cy,ev.clientX-cx);
  const base=e.rotation||0;
  const node=ev.currentTarget.parentElement as HTMLElement;
  let next=base;
  const move=(p:PointerEvent)=>{
    const ang=Math.atan2(p.clientY-cy,p.clientX-cx);
    next=((base+(ang-startAng)*180/Math.PI)%360+360)%360;
    if(p.shiftKey) next=Math.round(next/15)*15;
    node.style.transform=`rotate(${next}deg) scale(${(e as any).flipH?-1:1}, ${(e as any).flipV?-1:1})`;
  };
  const up=()=>{window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',up);onChange({rotation:next})};
  window.addEventListener('pointermove',move);window.addEventListener('pointerup',up);
};
const handle=selected?<>
  <span className="show-handle show-handle-nw" data-c="nw" onPointerDown={startResize('nw')}/>
  <span className="show-handle show-handle-n" data-c="n" onPointerDown={startResize('n')}/>
  <span className="show-handle show-handle-ne" data-c="ne" onPointerDown={startResize('ne')}/>
  <span className="show-handle show-handle-e" data-c="e" onPointerDown={startResize('e')}/>
  <span className="show-handle show-handle-se" data-c="se" onPointerDown={startResize('se')}/>
  <span className="show-handle show-handle-s" data-c="s" onPointerDown={startResize('s')}/>
  <span className="show-handle show-handle-sw" data-c="sw" onPointerDown={startResize('sw')}/>
  <span className="show-handle show-handle-w" data-c="w" onPointerDown={startResize('w')}/>
  <span className="show-handle-rotate" title="Rotate" onPointerDown={startRotate}/>
</>:null;
  const mediaTime=(el:HTMLMediaElement)=>{const start=Math.max(0,e.mediaTrimStart||0),end=e.mediaTrimEnd&&e.mediaTrimEnd>start?e.mediaTrimEnd:Infinity;if(el.currentTime<start)el.currentTime=start;if(el.currentTime>=end){el.pause();el.currentTime=start;}};
  if(e.type==='shape')return <div onClick={onSelect} onKeyDown={ev=>{if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();onSelect(ev as any)}}} tabIndex={0} aria-label={`${e.type} ${e.id}`} onPointerDown={onDragStart} className={cls} {...elDataAttrs} style={{...style,minWidth:4,minHeight:4,background:e.fill||'#dbeafe',border:e.border!==false?'1px solid #94a3b8':'none',borderRadius:shapeBorderRadius(e.shape),clipPath:shapeClipPath(e.shape),boxSizing:'border-box',display:'flex',alignItems:'center',justifyContent:'center',textAlign:'center',color:e.color||'#111827',fontSize:e.fontSize||18,fontWeight:e.bold?700:400,direction:e.direction||e.textDirection||'ltr',padding:6,overflow:'hidden'}}>{e.text?<span>{e.text}</span>:null}{handle}</div>;
  if(e.type==='diagram')return <div onClick={onSelect} onKeyDown={ev=>{if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();onSelect(ev as any)}}} tabIndex={0} aria-label={`${e.type} ${e.id}`} onPointerDown={onDragStart} {...elDataAttrs} className={`${cls} overflow-hidden`} style={style}><ShowDiagramView diagram={e.diagram} theme={theme||{accent:'#2563eb',secondary:'#64748b'}} fontFamily={e.fontFamily}/>{handle}</div>;
  if(e.type==='chart')return <div onClick={onSelect} onKeyDown={ev=>{if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();onSelect(ev as any)}}} tabIndex={0} aria-label={`${e.type} ${e.id}`} onPointerDown={onDragStart} {...elDataAttrs} className={`${cls} overflow-hidden bg-white`} style={{...style,border:e.border?'1px solid #e2e8f0':'none'}}><ShowChartView chart={e.chart}/>{handle}</div>;
  if(e.type==='line')return <div onClick={onSelect} onKeyDown={ev=>{if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();onSelect(ev as any)}}} tabIndex={0} aria-label={`${e.type} ${e.id}`} onPointerDown={onDragStart} className={cls} {...elDataAttrs} style={{...style,height:2,background:e.color||'#64748b'}}>{handle}</div>;
  if(e.type==='video')return <div onClick={onSelect} onKeyDown={ev=>{if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();onSelect(ev as any)}}} tabIndex={0} aria-label={`${e.type} ${e.id}`} onPointerDown={onDragStart} {...elDataAttrs} className={`${cls} overflow-hidden bg-black`} style={{...style,border:e.border?'1px dashed #94a3b8':'none'}}>{e.src?<video src={e.src} poster={e.poster} className="h-full w-full object-fill" controls playsInline preload="metadata" autoPlay={!!e.mediaAutoplay} loop={!!e.mediaLoop} muted={!!e.mediaMuted} defaultMuted={!!e.mediaMuted} onLoadedMetadata={ev=>{ev.currentTarget.volume=Math.max(0,Math.min(1,e.mediaVolume??1));mediaTime(ev.currentTarget)}} onTimeUpdate={ev=>mediaTime(ev.currentTarget)}/>:<div className="flex h-full items-center justify-center text-xs text-white">{e.poster?<img src={e.poster} alt="" className="h-full w-full object-cover"/>:'Video — add https URL or upload'}</div>}{interactiveMedia?null:<div className="absolute inset-0" aria-hidden="true"/>}{handle}</div>;
  if(e.type==='audio')return <div onClick={onSelect} onKeyDown={ev=>{if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();onSelect(ev as any)}}} tabIndex={0} aria-label={`${e.type} ${e.id}`} onPointerDown={onDragStart} {...elDataAttrs} className={`${cls} flex items-center overflow-hidden bg-slate-100 p-2`} style={{...style,border:e.border?'1px dashed #94a3b8':'none'}}>{e.src?<audio src={e.src} className="w-full" controls preload="metadata" autoPlay={!!e.mediaAutoplay} loop={!!e.mediaLoop} muted={!!e.mediaMuted} onLoadedMetadata={ev=>{ev.currentTarget.volume=Math.max(0,Math.min(1,e.mediaVolume??1));mediaTime(ev.currentTarget)}} onTimeUpdate={ev=>mediaTime(ev.currentTarget)}/>:<div className="text-xs text-slate-400">Audio — add https URL or upload</div>}{e.mediaName?<span className="ml-2 truncate text-xs text-slate-500">{e.mediaName}</span>:null}{interactiveMedia?null:<div className="absolute inset-0" aria-hidden="true"/>}{handle}</div>;
  if(e.type==='image'){
    const cx=e.cropX??0,cy=e.cropY??0,cw=e.cropW??100,ch=e.cropH??100;
    const replace=(ev:React.MouseEvent)=>{ev.stopPropagation();const input=document.createElement('input');input.type='file';input.accept='image/*';input.onchange=()=>{const f=input.files?.[0];if(!f)return;const r=new FileReader();r.onload=()=>onChange({src:String(r.result||'')});r.readAsDataURL(f)};input.click()};
    return <div onClick={onSelect} onKeyDown={ev=>{if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();onSelect(ev as any)}}} tabIndex={0} aria-label={`${e.type} ${e.id}`} onPointerDown={onDragStart} {...elDataAttrs} className={`${cls} overflow-hidden`} style={{...style,minWidth:4,minHeight:4,border:e.border?'1px solid #cbd5e1':'none',background:'#f8fafc'}}>
      {e.src?<div className="h-full w-full overflow-hidden relative"><img src={e.src} alt={e.text||'Slide image'} draggable={false} className="pointer-events-none absolute max-w-none" style={{left:`${-cx*(100/cw)}%`,top:`${-cy*(100/ch)}%`,width:`${10000/cw}%`,height:`${10000/ch}%`,objectFit:'fill'}}/></div>:<div className="flex h-full items-center justify-center text-xs text-slate-400">Image</div>}
      {selected?<div className="show-img-tools" onPointerDown={ev=>ev.stopPropagation()}><button type="button" className="show-img-btn" onClick={replace}>Replace</button><button type="button" className="show-img-btn" onClick={(ev)=>{ev.stopPropagation();onChange({cropX:10,cropY:10,cropW:80,cropH:80})}}>Crop</button><button type="button" className="show-img-btn" onClick={(ev)=>{ev.stopPropagation();onChange({cropX:0,cropY:0,cropW:100,cropH:100})}}>Reset</button></div>:null}
      {handle}
    </div>;
  }
  if(e.type==='table'){
    const header=!!e.tableHeader;
    return <div onClick={onSelect} onKeyDown={ev=>{if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();onSelect(ev as any)}}} tabIndex={0} aria-label={`${e.type} ${e.id}`} onPointerDown={onDragStart} {...elDataAttrs} className={`${cls} overflow-hidden`} style={style}>
      <table className="h-full w-full border-collapse text-xs">
        <tbody>
          {(e.rows||[]).map((r,ri)=><tr key={ri}>{r.map((c,ci)=><td key={ci} className={`border border-slate-300 px-1 py-0.5 ${header&&ri===0?'bg-slate-100 font-semibold':''}`}>
            {selected?<input className="show-table-cell" value={c} onPointerDown={ev=>ev.stopPropagation()} onClick={ev=>ev.stopPropagation()} onChange={ev=>onChange({rows:(e.rows||[]).map((row,rri)=>rri===ri?row.map((cell,cci)=>cci===ci?ev.target.value:cell):row)})}/>:<span className="whitespace-pre-wrap">{c}</span>}
          </td>)}</tr>)}
        </tbody>
      </table>
      {selected?<div className="show-table-tools" onPointerDown={ev=>ev.stopPropagation()}>
        <button type="button" className="show-img-btn" onClick={()=>onChange({rows:[...(e.rows||[]),Array.from({length:(e.rows?.[0]?.length||2)},()=>'') ]})}>+ Row</button>
        <button type="button" className="show-img-btn" onClick={()=>onChange({rows:(e.rows||[]).map(r=>[...r,''])})}>+ Col</button>
        <button type="button" className="show-img-btn" onClick={()=>onChange({tableHeader:!e.tableHeader})}>{e.tableHeader?'No header':'Header'}</button>
      </div>:null}
      {handle}
    </div>;
  }
  
  return <div onClick={onSelect} onKeyDown={ev=>{if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();onSelect(ev as any)}}} tabIndex={0} aria-label={`${e.type} ${e.id}`} onPointerDown={onDragStart} contentEditable role="textbox" aria-multiline="true" aria-label="Slide text" suppressContentEditableWarning dir={e.direction==='rtl'?'rtl':e.direction==='ltr'?'ltr':undefined} onBlur={ev=>onChange({text:ev.currentTarget.innerText||''})} {...elDataAttrs} className={`${cls} overflow-hidden whitespace-pre-wrap outline-none`} style={{...style,unicodeBidi:'plaintext',direction:e.direction}}>{e.bullet&&e.bullet!=='none'?`${e.bullet==='number'?'1.':'•'} `:''}{e.text}{handle}</div>
}
export default function Page(){const {locale}=useLocale();const ar=locale==='ar';const {fileId}=useParams<{fileId:string}>(),router=useRouter(),searchParams=useSearchParams();const templateId=searchParams.get('templateId');const [doc,setDoc]=useState<ShowDocument|null>(null);const [openStage,setOpenStage]=useState<OfficeOpenStage>('connecting');const [revision,setRevision]=useState(1);const [sessionId,setSessionId]=useState('');const [selected,setSelected]=useState<string[]>([]);const [guides,setGuides]=useState<Array<{axis:'x'|'y';pos:number}>>([]);const [marquee,setMarquee]=useState<{x:number;y:number;width:number;height:number}|null>(null);const [history,setHistory]=useState<ShowDocument[]>([]);const [future,setFuture]=useState<ShowDocument[]>([]);const [saving,setSaving]=useState(false);const [saved,setSaved]=useState(true);const [lastSavedAt,setLastSavedAt]=useState<number|null>(null);const [error,setError]=useState('');const [present,setPresent]=useState(false);const [blackout,setBlackout]=useState<false|true|'white'>(false);const [presentIndex,setPresentIndex]=useState(0);const [presentStep,setPresentStep]=useState(0);const [animPreviewKey,setAnimPreviewKey]=useState(0);const [syncState,setSyncState]=useState<'off'|'presenter'|'audience'>('off');const presentStepRef=useRef(0);presentStepRef.current=presentStep;const presentIndexRef=useRef(0);presentIndexRef.current=presentIndex;const [presenterModeState,setPresenterModeState]=useState<ShowPresenterMode>('editor');const [timerStartedAt,setTimerStartedAt]=useState<number|null>(null);const [timerPaused,setTimerPaused]=useState(false);const [elapsed,setElapsed]=useState(0);const [presence,setPresence]=useState<OfficePresence[]>([]);const [remoteRevision,setRemoteRevision]=useState<number|null>(null);const [conflict,setConflict]=useState<any>(()=>readOfflineConflict(fileId));const [commentText,setCommentText]=useState('');const [commentReply,setCommentReply]=useState<Record<string,string>>({});const [inspectorTab,setInspectorTab]=useState<ShowInspectorTab|null>(()=>typeof window!=='undefined'&&window.innerWidth<=760?null:'properties');const [thumbsOpen,setThumbsOpen]=useState(true);const [shareOpen,setShareOpen]=useState(false);const [workflowOpen,setWorkflowOpen]=useState(false);const [zoom,setZoom]=useState(1);const [notesOpen,setNotesOpen]=useState(true);const [aiOpen,setAiOpen]=useState(false);const [sectionDraft,setSectionDraft]=useState('');const undoRef=useRef<()=>void>(()=>{});const redoRef=useRef<()=>void>(()=>{});const saveRef=useRef<()=>void>(()=>{});const deleteRef=useRef<()=>void>(()=>{});const presentRef=useRef<()=>void>(()=>{});const ref=useRef<ShowDocument|null>(null);const openedShow=useRef<{doc:ShowDocument;revision:number;sessionId:string}|null>(null);const timer=useRef<any>(null);const drag=useRef<{id:string;x:number;y:number;startX:number;startY:number}|null>(null);
const finishOpen=useCallback(()=>{const opened=openedShow.current;if(!opened)return;openedShow.current=null;ref.current=opened.doc;setDoc(opened.doc);setRevision(opened.revision);setSessionId(opened.sessionId);cacheOfficeSnapshot(fileId,'SHOW',opened.revision,opened.doc);},[fileId]);
useEffect(()=>{let dead=false;const wait=(ms)=>new Promise((resolve)=>window.setTimeout(resolve,ms));setDoc(null);setOpenStage('connecting');void (async()=>{await wait(40);if(dead)return;setOpenStage('session');const r=await openOfficeSession(fileId);if(dead)return;setOpenStage('document');await wait(40);if(dead)return;const d=normalize(r.document.content);openedShow.current={doc:d,revision:r.document.revision,sessionId:r.sessionId};setOpenStage('ready');window.setTimeout(()=>{if(!dead)finishOpen();},480);})().catch(e=>{if(dead)return;const cached=readOfficeSnapshot(fileId);if(cached?.document?.type==='SHOW'){const d=normalize(cached.document);openedShow.current={doc:d,revision:cached.revision,sessionId:''};setSaved(offlineQueueCount(fileId)===0);setError('Offline mode: using the latest local copy.');setOpenStage('ready');window.setTimeout(()=>{if(!dead)finishOpen();},480);return;}setOpenStage('error');setError(officeOpenErrorMessage(e?.message,ar)??e?.message??(ar?'تعذر فتح IMKAN Show.':'Unable to open IMKAN Show.'))});return()=>{dead=true;};},[fileId]);
useEffect(()=>installOfflineSync(fileId,()=>sessionId||undefined,{onOnline:()=>{void import('@/office/collaboration-v2').then(({flushOfficeQueue})=>flushOfficeQueue(fileId,sessionId||undefined,r=>setRevision(r),e=>e?.status===409?void prepareOfflineConflict(fileId,'SHOW',e?.code||'OFFICE_OPERATION_CONFLICT').then(setConflict):setError(officeSyncStatusText(ar,{online:true,queueCount:offlineQueueCount(fileId),failed:true})),()=>{setSaved(true);setSaving(false);setLastSavedAt(Date.now());setError(prev=>isOfficeSyncErrorText(prev)?'':prev);},{force:true})).catch(()=>{})},onOffline:()=>setError(officeSyncStatusText(ar,{online:false,queueCount:offlineQueueCount(fileId)})) }),[fileId,sessionId,ar]);
useEffect(()=>{if(!sessionId)return;let idleBeatSent=false;const beat=()=>{if(document.hidden){if(idleBeatSent)return;idleBeatSent=true;}else idleBeatSent=false;heartbeatOfficePresence(sessionId,{status:document.hidden?'IDLE':'ACTIVE',cursor:{slideId:doc?.activeSlide,elementId:selected[0]},selection:{slideId:doc?.activeSlide,elementIds:selected}}).catch(()=>{});};beat();const timer=setInterval(beat,OFFICE_PRESENCE_HEARTBEAT_MS);const vis=()=>beat();document.addEventListener('visibilitychange',vis);return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',vis)}},[sessionId,doc?.activeSlide,selected.join(',')]);
useEffect(()=>{if(!fileId||!sessionId)return;let dead=false;let idlePollSent=false;const refresh=()=>{if(document.hidden){if(idlePollSent)return;idlePollSent=true;}else idlePollSent=false;getOfficePresence(fileId).then(x=>{if(!dead)setPresence(x)}).catch(()=>{});};refresh();const timer=setInterval(refresh,OFFICE_PRESENCE_POLL_MS);const visPoll=()=>{if(!document.hidden)refresh();};document.addEventListener('visibilitychange',visPoll);const controller=new AbortController();streamOfficeEvents(fileId,e=>{if(e.type==='presence-cursor'&&e.sessionId!==sessionId){setPresence(prev=>prev.map(x=>x.sessionId===e.sessionId?{...x,cursor:e.cursor,selection:e.selection,status:(e.status as any)||x.status}:x));}if(e.type==='document-saved'&&e.sessionId!==sessionId&&e.revision){setRemoteRevision(e.revision);if(saved&&!saving){openOfficeDocument(fileId).then(r=>{if(dead)return;const d=normalize(r.content);ref.current=d;setDoc(d);setRevision(r.revision);setRemoteRevision(null);setSaved(true);setLastSavedAt(Date.now())}).catch(()=>{})}}},controller.signal).catch(()=>{});return()=>{dead=true;clearInterval(timer);document.removeEventListener('visibilitychange',visPoll);controller.abort()}},[fileId,sessionId,saved,saving]);
useEffect(()=>{const mode=presenterMode(searchParams.get('mode'));const isPresent=searchParams.get('present')==='1'&&mode!=='editor';setPresenterModeState(mode);setPresent(isPresent);const requested=Number(searchParams.get('slide'));if(Number.isFinite(requested))setPresentIndex(Math.max(0,requested));},[searchParams]);
useEffect(()=>{if(!present||presenterModeState==='editor')return;const tick=()=>{if(timerStartedAt!==null&&!timerPaused)setElapsed(Math.floor((Date.now()-timerStartedAt)/1000));};tick();const id=window.setInterval(tick,1000);return()=>window.clearInterval(id)},[present,presenterModeState,timerStartedAt,timerPaused]);
useEffect(()=>{if(!present||!doc)return;setPresentIndex(i=>clampSlideIndex(doc,i));},[present,doc?.slides.length]);
const presentSchedule=useMemo(()=>doc&&present?scheduleAnimations(doc.slides[presentIndex]):null,[doc,present,presentIndex]);
const initialStep=(slideIdx:number)=>{if(!doc)return 0;const sc=scheduleAnimations(doc.slides[slideIdx]);return sc.autoStart?1:0;};
const goPresent=useCallback((idx:number,step?:number)=>{if(!doc)return;const clamped=clampSlideIndex(doc,idx);setPresentIndex(clamped);setPresentStep(step!==undefined?step:initialStep(clamped));},[doc]);
const advancePresent=useCallback((dir:1|-1)=>{
  if(!doc)return;
  const sc=scheduleAnimations(doc.slides[presentIndexRef.current]);
  if(dir===1){
    if(presentStepRef.current<sc.totalSteps){setPresentStep(presentStepRef.current+1);return;}
    const n=nextVisibleIndex(doc,presentIndexRef.current,1);
    if(n!==presentIndexRef.current)goPresent(n);
  }else{
    const init=sc.autoStart?1:0;
    if(presentStepRef.current>init){setPresentStep(presentStepRef.current-1);return;}
    const n=nextVisibleIndex(doc,presentIndexRef.current,-1);
    if(n!==presentIndexRef.current)goPresent(n,scheduleAnimations(doc.slides[n]).totalSteps);
  }
},[doc,goPresent]);
const advanceRef=useRef(advancePresent);advanceRef.current=advancePresent;
// Presenter remote sync: presenter window drives audience window (same origin).
useEffect(()=>{
  if(!present||presenterModeState==='editor'||typeof BroadcastChannel==='undefined')return;
  const channel=new BroadcastChannel(`imkan-show-present-${fileId}`);
  if(presenterModeState==='presenter'){
    setSyncState('presenter');
    const post=()=>channel.postMessage({type:'state',index:presentIndexRef.current,step:presentStepRef.current,blackout});
    channel.onmessage=(ev)=>{if(ev.data?.type==='hello')post();};
    post();
    const id=window.setInterval(post,2000);
    return ()=>{window.clearInterval(id);channel.close();setSyncState('off');};
  }
  setSyncState('audience');
  channel.onmessage=(ev)=>{
    if(ev.data?.type!=='state')return;
    if(Number.isFinite(ev.data.index))setPresentIndex(ev.data.index);
    if(Number.isFinite(ev.data.step))setPresentStep(ev.data.step);
    if('blackout' in ev.data)setBlackout(ev.data.blackout);
  };
  channel.postMessage({type:'hello'});
  return ()=>{channel.close();setSyncState('off');};
},[present,presenterModeState,fileId,blackout]);
// Broadcast on every presenter navigation.
useEffect(()=>{
  if(!present||presenterModeState!=='presenter'||typeof BroadcastChannel==='undefined')return;
  const channel=new BroadcastChannel(`imkan-show-present-${fileId}`);
  channel.postMessage({type:'state',index:presentIndex,step:presentStep,blackout});
  channel.close();
},[present,presenterModeState,fileId,presentIndex,presentStep,blackout]);

const automationBusy=useRef(false);
const applyAutomationDoc=(automation:OfficeAutomation)=>{const current=ref.current;if(!current)return;const next={...current,automation};ref.current=next;setDoc(next);setSaved(false);cacheOfficeSnapshot(fileId,'SHOW',revision,next);persist(next,current);};
const fireShowRules=async(trigger:'on-save'|'on-comment')=>{const current=ref.current;if(!current||automationBusy.current)return;automationBusy.current=true;try{const updated=await fireAutomation(normalizeAutomationClient(current.automation),trigger,{fileId,title:current.title});if(updated)applyAutomationDoc(updated);}catch{}finally{automationBusy.current=false;}};
useEffect(()=>{const tick=async()=>{if(document.hidden)return;const current=ref.current;if(!current||automationBusy.current)return;automationBusy.current=true;try{const due=await fireDueScheduledRules(normalizeAutomationClient(current.automation),{fileId,title:current.title});if(due)applyAutomationDoc(due);const after=ref.current;if(after){const u=await checkApprovalTrigger(normalizeAutomationClient(after.automation),{fileId,title:after.title});if(u)applyAutomationDoc(u);}}catch{}finally{automationBusy.current=false;}};const first=window.setTimeout(()=>void tick(),1500);const id=window.setInterval(()=>void tick(),OFFICE_AUTOMATION_TICK_MS);return()=>{window.clearTimeout(first);window.clearInterval(id);};},[fileId]);
const persist=useCallback((d:ShowDocument,previous:ShowDocument|null=null,force=false)=>{if(timer.current)clearTimeout(timer.current);const run=async()=>{const op=queueDocumentChange(fileId,'SHOW',revision,previous,d);cacheOfficeSnapshot(fileId,'SHOW',revision,d);if(!op&&offlineQueueCount(fileId)===0){setSaved(true);setSaving(false);setError(prev=>isOfficeSyncErrorText(prev)?'':prev);return;}setSaved(false);setSaving(true);try{const {flushOfficeQueue}=await import('@/office/collaboration-v2');await flushOfficeQueue(fileId,sessionId||undefined,r=>{setRevision(r);setLastSavedAt(Date.now());cacheOfficeSnapshot(fileId,'SHOW',r,d)},e=>{setSaved(false);if(e?.status===409)void prepareOfflineConflict(fileId,'SHOW',e?.code||'OFFICE_OPERATION_CONFLICT').then(setConflict);else setError(officeSyncStatusText(ar,{online:typeof navigator==='undefined'?true:navigator.onLine,queueCount:offlineQueueCount(fileId),failed:true}));},()=>{setSaved(true);setLastSavedAt(Date.now());setError(prev=>isOfficeSyncErrorText(prev)?'':prev);},{force});setSaved(offlineQueueCount(fileId)===0);if(!previous||JSON.stringify({...previous,automation:undefined})!==JSON.stringify({...d,automation:undefined}))void fireShowRules('on-save');}finally{setSaving(false)}};if(force){void run();}else{setSaved(false);timer.current=setTimeout(()=>void run(),600);}},[fileId,revision,sessionId,ar]);
const commit=useCallback((next:ShowDocument)=>{const cur=ref.current;if(cur)setHistory(h=>[...h.slice(-99),cloneShow(cur)]);ref.current=next;setDoc(next);setFuture([]);setSaved(false);cacheOfficeSnapshot(fileId,'SHOW',revision,next);persist(next,cur)},[persist,fileId,revision]);
useEffect(()=>{const onKey=(e:KeyboardEvent)=>{if(present)return;const t=e.target as HTMLElement|null;const typing=!!t&&(t.isContentEditable||t.tagName==='INPUT'||t.tagName==='TEXTAREA'||t.tagName==='SELECT');if(e.key==='Escape'&&!typing){e.preventDefault();setSelected([]);setMarquee(null);setGuides([]);return}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'&&!e.shiftKey){e.preventDefault();undoRef.current();return}if((e.ctrlKey||e.metaKey)&&(e.key.toLowerCase()==='y'||(e.shiftKey&&e.key.toLowerCase()==='z'))){e.preventDefault();redoRef.current();return}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();saveRef.current();return}if(!typing&&(e.key==='Delete'||e.key==='Backspace')){e.preventDefault();deleteRef.current();return}if(!typing&&e.key==='F5'){e.preventDefault();presentRef.current()}};window.addEventListener('keydown',onKey);return()=>window.removeEventListener('keydown',onKey)},[present]);
useEffect(()=>{const onKey=(e:KeyboardEvent)=>{if(present||!doc)return;const slide=activeSlide(doc);if(!slide)return;const target=e.target as HTMLElement|null;const typing=!!target&&(target.isContentEditable||target.tagName==='INPUT'||target.tagName==='TEXTAREA'||target.tagName==='SELECT');if(typing)return;const k=e.key.toLowerCase();const mod=e.ctrlKey||e.metaKey;
if(mod&&k==='p'){e.preventDefault();exportPdf(false);return}
if(mod&&k==='a'){e.preventDefault();setSelected(slide.elements.map(el=>el.id));return}
if(mod&&(k==='b'||k==='i'||k==='u')&&selected.length){e.preventDefault();const field=k==='b'?'bold':k==='i'?'italic':'underline';const targets=slide.elements.filter(el=>selected.includes(el.id));const nextValue=!targets.every(el=>Boolean((el as any)[field]));let next=doc;for(const el of targets)next=updateElement(next,el.id,{[field]:nextValue} as any);commit(next);return}
if(e.key==='PageDown'||e.key==='PageUp'){e.preventDefault();const idx=doc.slides.findIndex(x=>x.id===doc.activeSlide);const dest=doc.slides[e.key==='PageDown'?Math.min(doc.slides.length-1,idx+1):Math.max(0,idx-1)];if(dest&&dest.id!==doc.activeSlide){setSelected([]);commit(setActiveSlide(doc,dest.id))}}};
window.addEventListener('keydown',onKey);return()=>window.removeEventListener('keydown',onKey)},[present,doc,selected]);useEffect(()=>{if(!sessionId)return;const i=setInterval(()=>void touchOfficeSession(sessionId).catch(()=>{}),30000);return()=>clearInterval(i)},[sessionId]);useEffect(()=>()=>{if(timer.current)clearTimeout(timer.current);if(sessionId)void closeOfficeSession(sessionId).catch(()=>{})},[sessionId]);
const slide=useMemo(()=>doc?activeSlide(doc):null,[doc]);useEffect(()=>{if(!present||!doc)return;const fromUrl=Number(searchParams.get('slide'));setPresentIndex(Number.isFinite(fromUrl)?clampSlideIndex(doc,fromUrl):Math.max(0,doc.slides.findIndex(s=>s.id===doc.activeSlide)));},[present,doc?.activeSlide]);useEffect(()=>{if(!present||!doc)return;const s=doc.slides[presentIndex];if(!s?.autoAdvanceMs)return;const t=setTimeout(()=>advanceRef.current(1),s.autoAdvanceMs);return()=>clearTimeout(t)},[present,presentIndex,doc]);useEffect(()=>{if(!present)return;const h=(e:KeyboardEvent)=>{if(e.key==='Escape'){if(window.opener){window.close();return}setPresent(false);return}if(e.key==='ArrowRight'||e.key==='PageDown'||e.key==='Enter')advanceRef.current(1);if(e.key==='ArrowLeft'||e.key==='PageUp')advanceRef.current(-1);if(e.key.toLowerCase()==='b'){e.preventDefault();setBlackout(v=>v===true?'white':v==='white'?false:true as any);}if(e.key.toLowerCase()==='w'){e.preventDefault();setBlackout(v=>v==='white'?false:'white' as any);}if(e.key===' '&&presenterModeState==='presenter'){e.preventDefault();setTimerPaused(v=>!v)}};window.addEventListener('keydown',h);return()=>window.removeEventListener('keydown',h)},[present,doc?.slides.length,presenterModeState]);
useEffect(()=>{const h=(e:KeyboardEvent)=>{if(present)return;const t=e.target as HTMLElement|null;if(t&&(t.tagName==='INPUT'||t.tagName==='TEXTAREA'||t.isContentEditable))return;if(!doc)return;if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='m'){e.preventDefault();commit(addSlide(doc));return}if((e.ctrlKey||e.metaKey)&&e.shiftKey&&e.key.toLowerCase()==='d'){e.preventDefault();commit(duplicateSlide(doc));return}if(!selected.length)return;const step=e.shiftKey?5:1;if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();const dx=e.key==='ArrowLeft'?-step:e.key==='ArrowRight'?step:0;const dy=e.key==='ArrowUp'?-step:e.key==='ArrowDown'?step:0;commit(nudgeElements(doc,selected,dx,dy));}if((e.key==='Delete'||e.key==='Backspace')&&selected.length){e.preventDefault();commit(deleteElements(doc,selected));setSelected([]);}if((e.ctrlKey||e.metaKey)&&e.shiftKey&&e.key.toLowerCase()===']'){e.preventDefault();commit(bringToFront(doc,selected));}else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()===']'){e.preventDefault();commit(bringForward(doc,selected));}if((e.ctrlKey||e.metaKey)&&e.shiftKey&&e.key.toLowerCase()==='['){e.preventDefault();commit(sendToBack(doc,selected));}else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='['){e.preventDefault();commit(sendBackward(doc,selected));}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='d'){e.preventDefault();commit(duplicateElements(doc,selected));}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='c'){e.preventDefault();copyElementsToClipboard(doc,selected);}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='x'){e.preventDefault();commit(cutElements(doc,selected));setSelected([]);}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='v'){e.preventDefault();const r=pasteElements(doc);commit(r.doc);if(r.pastedIds.length)setSelected(r.pastedIds);}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='g'&&!e.shiftKey){e.preventDefault();if(selected.length>1)commit(groupElements(doc,selected));}if((e.ctrlKey||e.metaKey)&&e.shiftKey&&e.key.toLowerCase()==='g'){e.preventDefault();commit(ungroupElements(doc,selected));}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='r'){e.preventDefault();commit(rotateElements(doc,selected,90));}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='m'){e.preventDefault();commit(addSlide(doc));}if((e.ctrlKey||e.metaKey)&&e.shiftKey&&e.key.toLowerCase()==='d'){e.preventDefault();commit(duplicateSlide(doc));}};window.addEventListener('keydown',h);return()=>window.removeEventListener('keydown',h);},[present,selected,doc]);if(!doc||!slide)return <OfficeOpeningProgress stage={openStage==='ready'?'layout':openStage} product="IMKAN Show" error={openStage==='error'?(typeof error==='string'?error:null):null} />;
const insertTemplateField=(placeholder:string)=>{if(!doc||!slide||selected.length!==1)return;const id=selected[0];const el=slide.elements.find(x=>x.id===id);if(!el||el.type!=='text')return;commit(updateElement(doc,id,{text:`${el.text||''}${placeholder}`}));};
const undo=()=>{const p=history.at(-1);if(!p||!ref.current)return;setHistory(h=>h.slice(0,-1));setFuture(f=>[cloneShow(ref.current!),...f]);ref.current=p;setDoc(p);persist(p)};const redo=()=>{const n=future[0];if(!n||!ref.current)return;setFuture(f=>f.slice(1));setHistory(h=>[...h.slice(-99),cloneShow(ref.current!)]);ref.current=n;setDoc(n);persist(n)};undoRef.current=undo;redoRef.current=redo;saveRef.current=()=>{const cur=ref.current;if(cur)persist(cur,cur,true)};deleteRef.current=()=>{if(selected.length)commit(deleteElements(doc,selected))};presentRef.current=()=>{const idx=firstVisibleIndex(doc,Math.max(0,doc.slides.findIndex(s=>s.id===doc.activeSlide)));setPresentIndex(idx);setPresentStep(scheduleAnimations(doc.slides[idx]).autoStart?1:0);setPresenterModeState('audience');setPresent(true)};
const startDrag=(e:React.PointerEvent,id:string)=>{
  e.stopPropagation();e.preventDefault();
  let dragId=id;
  let el=slide.elements.find(x=>x.id===dragId);
  if((e.ctrlKey||e.metaKey) && el){
    commit(duplicateElements(ref.current||doc,[id]));
    const s= (ref.current||doc).slides.find(x=>x.id===(ref.current||doc).activeSlide)||(ref.current||doc).slides[0];
    const copy=s?.elements[s.elements.length-1];
    if(copy){ dragId=copy.id; el=copy; setSelected([copy.id]); }
  }
  if(!el)return;
  const stage=e.currentTarget.parentElement as HTMLElement|null;if(!stage)return;
  const rect=stage.getBoundingClientRect();
  const origin={id:dragId,x:el.x,y:el.y,w:el.width,h:el.height,startX:e.clientX,startY:e.clientY};
  drag.current=origin as any;
  (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  const others=slide.elements.filter(x=>x.id!==id).map(x=>({id:x.id,x:x.x,y:x.y,width:x.width,height:x.height}));
  const onMove=(ev:PointerEvent)=>{
    if(!drag.current)return;
    const dx=(ev.clientX-origin.startX)/rect.width*100;
    const dy=(ev.clientY-origin.startY)/rect.height*100;
    const proposedX=Math.max(0,Math.min(100,origin.x+dx));
    const proposedY=Math.max(0,Math.min(100,origin.y+dy));
    const snapped=computeSmartGuides({id,x:origin.x,y:origin.y,width:origin.w,height:origin.h},others,proposedX,proposedY);
    setGuides(snapped.guides);
    const node=stage.querySelector(`[data-el-id="${origin.id}"]`) as HTMLElement|null;
    if(node){node.style.left=snapped.x+'%';node.style.top=snapped.y+'%';}
    (drag.current as any).x=snapped.x;(drag.current as any).y=snapped.y;
  };
  const onUp=()=>{
    window.removeEventListener('pointermove',onMove);
    window.removeEventListener('pointerup',onUp);
    setGuides([]);
    const d=drag.current as any;drag.current=null;
    if(d&&(d.x!==origin.x||d.y!==origin.y))commit(updateElement(ref.current||doc,origin.id,{x:d.x,y:d.y}));
  };
  window.addEventListener('pointermove',onMove);
  window.addEventListener('pointerup',onUp);
};
const move=(_e:React.PointerEvent)=>{/* continuous drag via window listeners */};
if(present&&doc)return <PresenterOverlay doc={doc} fileId={fileId} mode={presenterModeState} index={presentIndex} setIndex={setPresentIndex} blackout={blackout} setBlackout={setBlackout} close={()=>{if(window.opener)window.close();else {setPresent(false);setBlackout(false)}}} ar={ar} step={presentStep} advance={advancePresent} goTo={goPresent} syncState={syncState} elapsed={elapsed} timerStartedAt={timerStartedAt} setTimerStartedAt={setTimerStartedAt} timerPaused={timerPaused} setTimerPaused={setTimerPaused} setElapsed={setElapsed} onNotesChange={v=>commit(setSlideNotes(doc,v))}/>;
const resolveConflict = async (choice:'local'|'remote') => {
 if(choice==='remote'&&conflict?.remote){discardOfflineQueue(fileId);setDoc(conflict.remote);ref.current=conflict.remote;setRevision(conflict.remoteRevision);cacheOfficeSnapshot(fileId,'SHOW',conflict.remoteRevision,conflict.remote);setSaved(true);setLastSavedAt(Date.now());setConflict(null);return;}
 const result=await rebaseOfflineQueue(fileId,'adopt');if(result.ok){setDoc(result.document);ref.current=result.document;setRevision(result.revision);setConflict(result.pendingCount?conflict:null);setError(result.pendingCount?'Safe edits were synced. Overlapping edits stayed pending.':'');const {flushOfficeQueue}=await import('@/office/collaboration-v2');await flushOfficeQueue(fileId,sessionId||undefined,r=>setRevision(r),async e=>{if(e?.status===409)setConflict(await prepareOfflineConflict(fileId,'SHOW',e?.code||'OFFICE_OPERATION_CONFLICT'));});setSaved(offlineQueueCount(fileId)===0);}else setError('These changes overlap the remote edit. Reconcile manually.');
};

if(!doc)return <OfficeOpeningProgress stage={openStage} product="IMKAN Show" error={openStage==='error'?(error||null):null} onReady={finishOpen} />;
const t=(en:string,arText:string)=>ar?arText:en;
const slideIndex=Math.max(0,doc.slides.findIndex(s=>s.id===slide.id));
const selectedElement=slide.elements.find(e=>e.id===selected[0])||null;
const master=doc.masters.find(m=>m.id===slide.master)||doc.masters[0];
const slideAiText=(sl:typeof slide)=>{const texts=sl.elements.filter(e=>(e.type==='text'||e.type==='shape')&&e.text?.trim());const titleEl=texts.find(e=>e.placeholderRole==='title')||texts[0];const bodyEls=texts.filter(e=>e!==titleEl);return{title:titleEl?.text?.trim()??'',bullets:bodyEls.flatMap(e=>(e.text??'').split('\n').map(x=>x.trim()).filter(Boolean)),bodyText:bodyEls.map(e=>e.text?.trim()).filter(Boolean).join('\n'),hasImage:sl.elements.some(e=>e.type==='image'||e.type==='video'),imageCount:sl.elements.filter(e=>e.type==='image').length,hasChartOrTable:sl.elements.some(e=>e.type==='chart'||e.type==='table')};};
const getShowAiContext=()=>{const idx=doc.slides.findIndex(x=>x.id===slide.id);const prev=idx>0?doc.slides[idx-1]:undefined;return{slide:{...slideAiText(slide),text:slideAiText(slide).bodyText,notes:slide.notes??'',layout:slide.layout,isSectionStart:slide.layout==='section-header'||Boolean(slide.section&&slide.section!==prev?.section)},deck:doc.slides.map(sl=>{const info=slideAiText(sl);return{title:info.title,text:info.bodyText,bullets:info.bullets,notes:sl.notes??''};}),deckTitle:doc.title||''};};
const applyShowAiLayout=(layoutId:ShowLayout)=>{const next=cloneShow(doc);const target=next.slides.find(x=>x.id===next.activeSlide);if(!target)return;target.layout=layoutId;commit(next);};
const addShowAiSlides=(outline:Array<{title:string;bullets:string[]}>)=>{let next=doc;for(const item of outline){next=addSlide(next,'title-content');const added=next.slides[next.slides.length-1];const titleEl=added.elements.find(e=>e.placeholderRole==='title');if(titleEl)titleEl.text=item.title;const bodyEl=added.elements.find(e=>e.placeholderRole==='body');if(bodyEl){bodyEl.text=item.bullets.join('\n');bodyEl.bullet='bullet';bodyEl.align='start';}}commit(next);setSelected([]);};

const startPresent=(fromBeginning=false)=>{const idx=firstVisibleIndex(doc,fromBeginning?0:slideIndex);setPresentIndex(idx);setPresentStep(scheduleAnimations(doc.slides[idx]).autoStart?1:0);setPresenterModeState('audience');setPresent(true)};
const openPresenter=()=>window.open(presenterUrl(fileId,'presenter',firstVisibleIndex(doc,slideIndex)),'_blank','noopener,noreferrer');
const saveNow=()=>persist(doc,doc,true);
const exportPptx=async()=>{try{await downloadOfficeFile(fileId,'pptx')}catch(e:any){setError(e?.message||t('Export failed','فشل التصدير'))}};
const exportOdp=async()=>{try{await downloadOfficeFile(fileId,'odp')}catch(e:any){setError(e?.message||t('Export failed','فشل التصدير'))}};
const downloadBlob=(blob:Blob,name:string)=>{const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
const exportSlideSvg=()=>downloadBlob(new Blob([buildSlideSvg(doc,slide,slideIndex+1)],{type:'image/svg+xml'}),`slide-${slideIndex+1}.svg`);
const exportSlidePng=()=>{const svg=buildSlideSvg(doc,slide,slideIndex+1);const img=new Image();img.onload=()=>{try{const canvas=document.createElement('canvas');canvas.width=img.width*1.5;canvas.height=img.height*1.5;const ctx=canvas.getContext('2d');if(!ctx)throw new Error('canvas');ctx.fillStyle=slide.background||'#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);canvas.toBlob(b=>{if(b)downloadBlob(b,`slide-${slideIndex+1}.png`);else exportSlideSvg()},'image/png')}catch{exportSlideSvg()}};img.onerror=()=>exportSlideSvg();img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg)};
const exportPdf=(notes=false)=>{const win=window.open('','_blank');if(!win){setError(t('Allow pop-ups to export PDF (print dialog).','اسمح بالنوافذ المنبثقة لتصدير PDF (حوار الطباعة).'));return}win.document.write(buildPrintHtml(doc,{notes}));win.document.close();win.focus();setTimeout(()=>win.print(),350)};
const slidePngBytes=(targetSlide:any,idx:number)=>new Promise<Uint8Array|null>((resolve)=>{
  const svg=buildSlideSvg(doc,targetSlide,idx+1);const img=new Image();
  img.onload=()=>{try{const canvas=document.createElement('canvas');canvas.width=img.width*1.5;canvas.height=img.height*1.5;const ctx=canvas.getContext('2d');if(!ctx)return resolve(null);ctx.fillStyle=targetSlide.background||'#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);canvas.toBlob(async b=>resolve(b?new Uint8Array(await b.arrayBuffer()):null),'image/png')}catch{resolve(null)}};
  img.onerror=()=>resolve(null);
  img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
});
const exportImagesZip=async()=>{
  const visible=doc.slides.map((sl,i)=>({sl,i})).filter(({sl})=>!sl.hidden);
  const entries:Array<{name:string;data:Uint8Array}>=[];
  for(const {sl,i} of visible){
    const png=await slidePngBytes(sl,i);
    if(png)entries.push({name:`slide-${String(i+1).padStart(2,'0')}.png`,data:png});
    else entries.push({name:`slide-${String(i+1).padStart(2,'0')}.svg`,data:new TextEncoder().encode(buildSlideSvg(doc,sl,i+1))});
  }
  if(!entries.length){setError(t('No visible slides to export.','لا شرائح ظاهرة للتصدير.'));return;}
  downloadBlob(new Blob([createZip(entries) as BlobPart],{type:'application/zip'}),`${(doc.title||'presentation').replace(/[^\w\u0600-\u06FF-]+/g,'-')}-slides.zip`);
};
const insertAndSelect=(next:ShowDocument)=>{const before=new Set(slide.elements.map(e=>e.id));const nextSlide=next.slides.find(s=>s.id===next.activeSlide);commit(next);const added=(nextSlide?.elements||[]).filter(e=>!before.has(e.id));if(added.length)setSelected(added.map(e=>e.id))};
const insertElement=(type:ShowElement['type'])=>insertAndSelect(addElement(doc,type));
const toggleInspector=(tab:ShowInspectorTab)=>{setAiOpen(false);setInspectorTab(cur=>cur===tab?null:tab);};
const openInspector=(tab:ShowInspectorTab)=>setInspectorTab(tab);
const objectPatch=(patch:Partial<ShowElement>)=>{for(const id of selected)commit(updateElement(doc,id,patch))};
const stats=()=>{const objects=doc.slides.reduce((n,s)=>n+s.elements.length,0);const words=doc.slides.reduce((n,s)=>n+s.elements.reduce((m,e)=>m+((e.text||'').trim()?e.text!.trim().split(/\s+/).length:0),0),0);window.alert(`${doc.title}\n${t('Slides','الشرائح')}: ${doc.slides.length} (${doc.slides.filter(s=>s.hidden).length} ${t('hidden','مخفية')})\n${t('Objects','العناصر')}: ${objects}\n${t('Words','الكلمات')}: ${words}\n${t('Comments','التعليقات')}: ${(doc.comments||[]).length}\n${t('Revision','المراجعة')}: ${revision}`)};
const shortcuts=()=>window.alert([t('Keyboard shortcuts','اختصارات لوحة المفاتيح'),'Ctrl+S — '+t('Save','حفظ'),'Ctrl+Z / Ctrl+Y — '+t('Undo / Redo','تراجع / إعادة'),'Ctrl+M — '+t('New slide','شريحة جديدة'),'Ctrl+Shift+D — '+t('Duplicate slide','تكرار الشريحة'),'Ctrl+C/X/V/D — '+t('Copy / Cut / Paste / Duplicate object','نسخ / قص / لصق / تكرار عنصر'),'Ctrl+G / Ctrl+Shift+G — '+t('Group / Ungroup','تجميع / فك التجميع'),'Delete — '+t('Delete selection','حذف التحديد'),'F5 — '+t('Present','عرض'),'Esc — '+t('Clear selection / exit presentation','مسح التحديد / خروج من العرض')].join('\n'));
const sep={label:'',separator:true} as const;
const menus:OfficeMenu[]=[
 {label:t('File','ملف'),items:[
  {label:t('Save','حفظ'),shortcut:'Ctrl+S',onClick:saveNow},
  sep,
  {label:t('Export PPTX','تصدير PPTX'),onClick:()=>void exportPptx()},
  {label:t('Export ODP (OpenDocument)','تصدير ODP (OpenDocument)'),onClick:()=>void exportOdp()},
  {label:t('Export PDF (all visible slides)','تصدير PDF (كل الشرائح الظاهرة)'),onClick:()=>exportPdf(false)},
  {label:t('Export PDF with speaker notes','تصدير PDF مع ملاحظات المقدم'),onClick:()=>exportPdf(true)},
  {label:t('Export slides as images ZIP (PNG)','تصدير الشرائح صوراً ZIP (PNG)'),onClick:()=>void exportImagesZip()},
  {label:t('Export slide as PNG','تصدير الشريحة PNG'),onClick:exportSlidePng},
  {label:t('Export slide as SVG','تصدير الشريحة SVG'),onClick:exportSlideSvg},
  {label:t('Print','طباعة'),shortcut:'Ctrl+P',onClick:()=>exportPdf(false)},
  sep,
  {label:t('Version history','سجل الإصدارات'),onClick:()=>openInspector('history')},
  {label:t('Import / compatibility…','استيراد / التوافق…'),onClick:()=>openInspector('history')},
  sep,
  {label:t('Share…','مشاركة…'),onClick:()=>setShareOpen(true)},
  {label:t('Back to files','العودة إلى الملفات'),onClick:()=>router.push('/files')},
 ]},
 {label:t('Edit','تحرير'),items:[
  {label:t('Undo','تراجع'),shortcut:'Ctrl+Z',disabled:!history.length,onClick:undo},
  {label:t('Redo','إعادة'),shortcut:'Ctrl+Y',disabled:!future.length,onClick:redo},
  sep,
  {label:t('Cut','قص'),shortcut:'Ctrl+X',disabled:!selected.length,onClick:()=>{commit(cutElements(doc,selected));setSelected([])}},
  {label:t('Copy','نسخ'),shortcut:'Ctrl+C',disabled:!selected.length,onClick:()=>copyElementsToClipboard(doc,selected)},
  {label:t('Paste','لصق'),shortcut:'Ctrl+V',onClick:()=>{const r=pasteElements(doc);commit(r.doc);if(r.pastedIds.length)setSelected(r.pastedIds)}},
  {label:t('Duplicate object','تكرار العنصر'),shortcut:'Ctrl+D',disabled:!selected.length,onClick:()=>insertAndSelect(duplicateElements(doc,selected))},
  {label:t('Delete object','حذف العنصر'),shortcut:'Del',disabled:!selected.length,onClick:()=>{commit(deleteElements(doc,selected));setSelected([])}},
  sep,
  {label:t('Select all objects','تحديد كل العناصر'),onClick:()=>setSelected(slide.elements.map(e=>e.id))},
  {label:t('Group','تجميع'),shortcut:'Ctrl+G',disabled:selected.length<2,onClick:()=>commit(groupElements(doc,selected))},
  {label:t('Ungroup','فك التجميع'),shortcut:'Ctrl+Shift+G',disabled:!selected.length,onClick:()=>commit(ungroupElements(doc,selected))},
 ]},
 {label:t('View','عرض'),items:[
  {label:t('Present from current slide','العرض من الشريحة الحالية'),shortcut:'F5',onClick:()=>startPresent(false)},
  {label:t('Present from beginning','العرض من البداية'),onClick:()=>startPresent(true)},
  {label:t('Presenter view (notes + timer)','عرض المقدم (ملاحظات + مؤقت)'),onClick:openPresenter},
  sep,
  {label:t('Zoom in','تكبير'),onClick:()=>setZoom(z=>Math.min(2,+(z+0.1).toFixed(2)))},
  {label:t('Zoom out','تصغير'),onClick:()=>setZoom(z=>Math.max(0.5,+(z-0.1).toFixed(2)))},
  {label:t('Fit slide','ملاءمة الشريحة'),onClick:()=>setZoom(1)},
  sep,
  {label:(notesOpen?'✓ ':'')+t('Speaker notes','ملاحظات المقدم'),onClick:()=>setNotesOpen(v=>!v)},
  {label:(thumbsOpen?'✓ ':'')+t('Slide thumbnails','مصغرات الشرائح'),onClick:()=>setThumbsOpen(v=>!v)},
  sep,
  {label:t('Properties pane','لوحة الخصائص'),onClick:()=>openInspector('properties')},
  {label:t('Slide pane','لوحة الشريحة'),onClick:()=>openInspector('slide')},
  {label:t('Comments pane','لوحة التعليقات'),onClick:()=>openInspector('comments')},
  {label:t('Transitions & animations','الانتقالات والحركات'),onClick:()=>openInspector('motion')},
 ]},
 {label:t('Insert','إدراج'),items:[
  {label:t('New slide','شريحة جديدة'),shortcut:'Ctrl+M',onClick:()=>commit(addSlide(doc))},
  {label:t('Duplicate slide','تكرار الشريحة'),shortcut:'Ctrl+Shift+D',onClick:()=>commit(duplicateSlide(doc))},
  sep,
  {label:t('Text box','مربع نص'),onClick:()=>insertElement('text')},
  {label:t('Signature block / request signatures…','مربع توقيع / طلب توقيعات…'),onClick:()=>openSignApproval('signatures')},
  {label:t('Image','صورة'),onClick:()=>insertElement('image')},
  {label:t('Video','فيديو'),onClick:()=>insertElement('video')},
  {label:t('Audio','صوت'),onClick:()=>insertElement('audio')},
  {label:t('Table','جدول'),onClick:()=>insertElement('table')},
  {label:t('Line','خط'),onClick:()=>insertElement('line')},
  sep,
  ...SHOW_SHAPES.map(shape=>({label:`${t('Shape','شكل')}: ${ar?SHOW_SHAPE_LABELS[shape].ar:SHOW_SHAPE_LABELS[shape].en}`,onClick:()=>insertAndSelect(addShape(doc,shape))})),
  sep,
  {label:t('Chart: Column','رسم بياني: أعمدة'),onClick:()=>insertAndSelect(addChart(doc,'column'))},
  {label:t('Chart: Bar','رسم بياني: أشرطة'),onClick:()=>insertAndSelect(addChart(doc,'bar'))},
  {label:t('Chart: Line','رسم بياني: خطي'),onClick:()=>insertAndSelect(addChart(doc,'line'))},
  {label:t('Chart: Pie','رسم بياني: دائري'),onClick:()=>insertAndSelect(addChart(doc,'pie'))},
  {label:t('Diagram: Process','مخطط: عملية'),onClick:()=>insertAndSelect(addDiagram(doc,'process'))},
  {label:t('Diagram: Cycle','مخطط: دورة'),onClick:()=>insertAndSelect(addDiagram(doc,'cycle'))},
  {label:t('Diagram: Hierarchy / org','مخطط: هيكل تنظيمي'),onClick:()=>insertAndSelect(addDiagram(doc,'hierarchy'))},
  {label:t('Diagram: Pyramid','مخطط: هرم'),onClick:()=>insertAndSelect(addDiagram(doc,'pyramid'))},
  {label:t('Diagram: Relationship','مخطط: علاقات'),onClick:()=>insertAndSelect(addDiagram(doc,'relationship'))},
  sep,
  {label:t('Duplicate slide for Morph','تكرار الشريحة من أجل Morph'),onClick:()=>{const dup=duplicateSlide(doc);const next=dup.slides.find(x=>x.id===dup.activeSlide);if(next){next.transition='morph';next.transitionDuration=Math.max(next.transitionDuration||0,900);}commit(dup);}},
 ]},
 {label:t('Format','تنسيق'),items:[
  {label:t('Bold','عريض'),disabled:!selectedElement,onClick:()=>selectedElement&&objectPatch({bold:!selectedElement.bold})},
  {label:t('Italic','مائل'),disabled:!selectedElement,onClick:()=>selectedElement&&objectPatch({italic:!selectedElement.italic})},
  {label:t('Underline','تسطير'),disabled:!selectedElement,onClick:()=>selectedElement&&objectPatch({underline:!selectedElement.underline})},
  {label:t('Strikethrough','يتوسطه خط'),disabled:!selectedElement,onClick:()=>selectedElement&&objectPatch({strike:!selectedElement.strike})},
  sep,
  {label:t('Align text start','محاذاة النص للبداية'),disabled:!selected.length,onClick:()=>objectPatch({align:'start'})},
  {label:t('Align text center','توسيط النص'),disabled:!selected.length,onClick:()=>objectPatch({align:'center'})},
  {label:t('Align text end','محاذاة النص للنهاية'),disabled:!selected.length,onClick:()=>objectPatch({align:'end'})},
  sep,
  {label:t('Bring to front','إحضار للأمام'),disabled:!selected.length,onClick:()=>commit(bringToFront(doc,selected))},
  {label:t('Bring forward','تقديم'),disabled:!selected.length,onClick:()=>commit(bringForward(doc,selected))},
  {label:t('Send backward','إرجاع'),disabled:!selected.length,onClick:()=>commit(sendBackward(doc,selected))},
  {label:t('Send to back','إرسال للخلف'),disabled:!selected.length,onClick:()=>commit(sendToBack(doc,selected))},
  sep,
  {label:t('Align objects left','محاذاة العناصر يساراً'),disabled:!selected.length,onClick:()=>commit(alignObjects(doc,selected,'left'))},
  {label:t('Align objects center','توسيط العناصر'),disabled:!selected.length,onClick:()=>commit(alignObjects(doc,selected,'center'))},
  {label:t('Align objects right','محاذاة العناصر يميناً'),disabled:!selected.length,onClick:()=>commit(alignObjects(doc,selected,'right'))},
  {label:t('Align objects top','محاذاة العناصر أعلى'),disabled:!selected.length,onClick:()=>commit(alignObjects(doc,selected,'top'))},
  {label:t('Align objects middle','محاذاة العناصر وسطاً'),disabled:!selected.length,onClick:()=>commit(alignObjects(doc,selected,'middle'))},
  {label:t('Align objects bottom','محاذاة العناصر أسفل'),disabled:!selected.length,onClick:()=>commit(alignObjects(doc,selected,'bottom'))},
  {label:t('Distribute horizontally','توزيع أفقي'),disabled:selected.length<3,onClick:()=>commit(distributeObjects(doc,selected,'horizontal'))},
  {label:t('Distribute vertically','توزيع عمودي'),disabled:selected.length<3,onClick:()=>commit(distributeObjects(doc,selected,'vertical'))},
  {label:t('Match width','مطابقة العرض'),disabled:selected.length<2,onClick:()=>commit(matchObjectSize(doc,selected,'width'))},
  {label:t('Match height','مطابقة الارتفاع'),disabled:selected.length<2,onClick:()=>commit(matchObjectSize(doc,selected,'height'))},
  sep,
  {label:t('Rotate 90°','تدوير 90°'),disabled:!selected.length,onClick:()=>commit(rotateElements(doc,selected,90))},
  {label:t('Flip horizontally','قلب أفقي'),disabled:!selected.length,onClick:()=>commit(flipElements(doc,selected,'horizontal'))},
  {label:t('Flip vertically','قلب عمودي'),disabled:!selected.length,onClick:()=>commit(flipElements(doc,selected,'vertical'))},
  sep,
  {label:t('Table: add row','جدول: إضافة صف'),disabled:selectedElement?.type!=='table',onClick:()=>selectedElement&&objectPatch({rows:[...(selectedElement.rows||[]),Array.from({length:selectedElement.rows?.[0]?.length||2},()=>'')]})},
  {label:t('Table: add column','جدول: إضافة عمود'),disabled:selectedElement?.type!=='table',onClick:()=>selectedElement&&objectPatch({rows:(selectedElement.rows||[]).map(r=>[...r,''])})},
  {label:t('Table: toggle header row','جدول: تبديل صف العنوان'),disabled:selectedElement?.type!=='table',onClick:()=>selectedElement&&objectPatch({tableHeader:!selectedElement.tableHeader})},
 ]},
 {label:t('Slide','شريحة'),items:[
  {label:t('New slide','شريحة جديدة'),shortcut:'Ctrl+M',onClick:()=>commit(addSlide(doc))},
  {label:t('Duplicate slide','تكرار الشريحة'),onClick:()=>commit(duplicateSlide(doc))},
  {label:t('Delete slide','حذف الشريحة'),disabled:doc.slides.length<=1,onClick:()=>commit(deleteSlide(doc))},
  {label:t('Move slide up','نقل الشريحة لأعلى'),disabled:slideIndex<=0,onClick:()=>commit(moveSlide(doc,slideIndex,slideIndex-1))},
  {label:t('Move slide down','نقل الشريحة لأسفل'),disabled:slideIndex>=doc.slides.length-1,onClick:()=>commit(moveSlide(doc,slideIndex,slideIndex+1))},
  sep,
  ...SHOW_LAYOUTS.map(layout=>({label:`${t('Layout','التخطيط')}: ${layout}`,onClick:()=>commit(setLayout(doc,layout))})),
  sep,
  {label:slide.hidden?t('Unhide slide','إظهار الشريحة'):t('Hide slide','إخفاء الشريحة'),onClick:()=>commit(setSlideHidden(doc,!slide.hidden))},
  {label:t('Background, theme, master, footer…','الخلفية والسمة والرئيسية والتذييل…'),onClick:()=>openInspector('slide')},
  {label:t('Transition & animation…','الانتقال والحركة…'),onClick:()=>openInspector('motion')},
 ]},
 {label:t('Review','مراجعة'),items:[
  {label:t('Add comment','إضافة تعليق'),onClick:()=>openInspector('comments')},
  {label:`${t('Comments','التعليقات')} (${(doc.comments||[]).filter(c=>!c.resolved).length} ${t('open','مفتوح')})`,onClick:()=>openInspector('comments')},
  sep,
  {label:t('Version history','سجل الإصدارات'),onClick:()=>openInspector('history')},
  {label:t('Share…','مشاركة…'),onClick:()=>setShareOpen(true)},
  sep,
  {label:t('Spell check (not available yet)','التدقيق الإملائي (غير متاح بعد)'),disabled:true},
 ]},
 {label:t('Tools','أدوات'),items:[
  {label:t('Present','عرض'),shortcut:'F5',onClick:()=>startPresent(false)},
  {label:t('Presenter view','عرض المقدم'),onClick:openPresenter},
  sep,
  {label:t('Presentation statistics','إحصاءات العرض'),onClick:stats},
  {label:t('Import / export / compatibility…','استيراد / تصدير / التوافق…'),onClick:()=>openInspector('history')},
  {label:t('Export PPTX','تصدير PPTX'),onClick:()=>void exportPptx()},
  {label:t('Export ODP (OpenDocument)','تصدير ODP (OpenDocument)'),onClick:()=>void exportOdp()},
  {label:t('Export PDF','تصدير PDF'),onClick:exportPdf},
 ]},
 {label:t('Automate','أتمتة'),items:[
  {label:t('Start workflow / approval…','بدء سير عمل / موافقة…'),onClick:()=>setWorkflowOpen(true)},
  {label:t('Approval status & decision…','حالة الموافقة والقرار…'),onClick:()=>openSignApproval('approval')},
  {label:t('Request signatures…','طلب توقيعات…'),onClick:()=>openSignApproval('signatures')},
  {label:t('Templates…','القوالب…'),onClick:()=>router.push('/office/templates')},
  {label:t('Save as template…','حفظ كقالب…'),onClick:()=>router.push(`/office/templates?sourceFileId=${encodeURIComponent(fileId)}&sourceName=${encodeURIComponent(ref.current?.title||'Presentation')}`)},
  {label:t('Insert template field','إدراج حقل قالب'),disabled:selectedElement?.type!=='text',onClick:()=>insertTemplateField('{{Field}}')},
  sep,
  {label:t('Automation rules…','قواعد الأتمتة…'),onClick:()=>openInspector('automate')},
 ]},
 {label:t('Help','مساعدة'),items:[
  {label:t('Keyboard shortcuts…','اختصارات لوحة المفاتيح…'),onClick:shortcuts},
  {label:t('Presentation statistics…','إحصاءات العرض…'),onClick:stats},
  sep,
  {label:t('Help centre…','مركز المساعدة…'),shortcut:'F1',onClick:()=>openOfficeHelp()},
 ]},
];
const rail:OfficeRailItem[]=[
 {id:'properties',label:t('Properties','الخصائص'),icon:<ShowIcons.shape size={17}/>,active:inspectorTab==='properties',onClick:()=>toggleInspector('properties')},
 {id:'slide',label:t('Slide','الشريحة'),icon:<ShowIcons.newSlide size={17}/>,active:inspectorTab==='slide',onClick:()=>toggleInspector('slide')},
 {id:'comments',label:`${t('Comments','التعليقات')}${(doc.comments||[]).some(c=>!c.resolved)?` (${(doc.comments||[]).filter(c=>!c.resolved).length})`:''}`,icon:<ShowIcons.textBox size={17}/>,active:inspectorTab==='comments',onClick:()=>toggleInspector('comments')},
 {id:'motion',label:t('Transitions & animations','الانتقالات والحركات'),icon:<ShowIcons.transition size={17}/>,active:inspectorTab==='motion',onClick:()=>toggleInspector('motion')},
 {id:'history',label:t('History & versions','السجل والإصدارات'),icon:<ShowIcons.duplicate size={17}/>,active:inspectorTab==='history',onClick:()=>toggleInspector('history')},
 {id:'automate',label:t('Automate','أتمتة'),icon:<ShowIcons.transition size={17}/>,active:inspectorTab==='automate',onClick:()=>toggleInspector('automate')},
 {id:'ai',label:t('AI assistant','مساعد الذكاء الاصطناعي'),icon:'✦',active:aiOpen,onClick:()=>{if(aiOpen)setAiOpen(false);else{setInspectorTab(null);setAiOpen(true);}}},
];
const inspectorNode=aiOpen?(<AiAssistantPanel ar={ar} app="show" onClose={()=>setAiOpen(false)} getShowContext={getShowAiContext} onShowApplyLayout={applyShowAiLayout} onShowApplyNotes={notes=>commit(setSlideNotes(doc,notes))} onShowAddSlides={addShowAiSlides}/>):inspectorTab==='properties'?(
 <div className="show-insp-properties">
  <ShowPropertiesPanel ar={ar} element={selectedElement} selectionCount={selected.length} onChange={p=>{const id=selected[0];if(id)commit(updateElement(doc,id,p))}} onApplyStyle={p=>objectPatch(p)} onClose={()=>setSelected([])}/>
  {selected.length===1&&selectedElement?<div className="show-insp"><Inspector e={selectedElement} onChange={p=>commit(updateElement(doc,selected[0],p))}/></div>:null}
 </div>
):inspectorTab==='slide'?(
 <ShowSlideInspector ar={ar} doc={doc} slide={slide} sectionDraft={sectionDraft} onSectionDraft={setSectionDraft}
  onLayout={v=>commit(setLayout(doc,v))} onBackground={c=>commit(setSlideBackground(doc,c))} onAspect={v=>commit(setAspectRatio(doc,v))}
  onTheme={preset=>commit(setThemePreset(doc,preset))} onAssignMaster={id=>commit(assignMaster(doc,id))}
  onAddMaster={()=>commit(addMaster(doc,`Master ${doc.masters.length+1}`))} onDuplicateMaster={()=>master&&commit(duplicateMaster(doc,master.id))}
  onRenameMaster={name=>master&&commit(renameMaster(doc,master.id,name))} onMasterBackground={c=>master&&commit(setMasterBackground(doc,master.id,c))}
  onAddMasterElement={kind=>master&&commit(addMasterElement(doc,master.id,kind))} onClearMasterElements={()=>master&&commit(clearMasterElements(doc,master.id))} onMasterStyle={(role,patch)=>master&&commit(setMasterStyle(doc,master.id,role,patch))} onMasterPlaceholder={(role,patch)=>master&&commit(setMasterPlaceholder(doc,master.id,role,patch))} onMasterFooter={patch=>master&&commit(setMasterFooter(doc,master.id,patch))} onApplyMaster={scope=>master&&commit(applyMaster(doc,master.id,scope))}
  onAddSection={()=>commit(addSection(doc,`Section ${(doc.sections||[]).length+1}`))} onAssignSection={id=>commit(assignSlideSection(doc,slide.id,id))}
  onRenameSection={()=>{const current=(doc.sections||[]).find(x=>x.id===slide.section);const n=sectionDraft.trim()||current?.name;if(n&&slide.section)commit(renameSection(doc,slide.section,n))}}
  onDeleteSection={()=>slide.section&&commit(deleteSection(doc,slide.section))}
  onHidden={v=>commit(setSlideHidden(doc,v))} onFooter={v=>commit(setSlideFooter(doc,v))} onSlideNumber={v=>commit(setSlideNumberVisible(doc,v))}
  onDuplicateSlide={()=>commit(duplicateSlide(doc))} onDeleteSlide={()=>commit(deleteSlide(doc))}
  onMoveUp={()=>slideIndex>0&&commit(moveSlide(doc,slideIndex,slideIndex-1))} onMoveDown={()=>slideIndex<doc.slides.length-1&&commit(moveSlide(doc,slideIndex,slideIndex+1))}/>
):inspectorTab==='comments'?(
 <ShowCommentsInspector ar={ar} doc={doc} slide={slide} commentText={commentText} onCommentText={setCommentText}
  onAddComment={()=>{const v=commentText.trim();if(v){commit(addComment(doc,v,selected[0]));setCommentText('');if(extractMentions(v).length)void notifyOfficeMentions(fileId,v,ar?'تعليق Show':'Show comment').then(r=>{if(r.unmatched.length)setError(ar?`لم يُعثر على: ${r.unmatched.map(m=>'@'+m).join('، ')}`:`Mention not found: ${r.unmatched.map(m=>'@'+m).join(', ')}`)}).catch(()=>{});void fireShowRules('on-comment');}}}
  replies={commentReply} onReplyText={(id,v)=>setCommentReply(s=>({...s,[id]:v}))}
  onReply={id=>{const v=(commentReply[id]||'').trim();if(v){commit(addCommentReply(doc,id,v));setCommentReply(s=>({...s,[id]:''}));if(extractMentions(v).length)void notifyOfficeMentions(fileId,v,ar?'رد Show':'Show reply').catch(()=>{});void fireShowRules('on-comment');}}}
  onResolve={(id,resolved)=>commit(resolveComment(doc,id,resolved))} onDelete={id=>commit(deleteComment(doc,id))}/>
):inspectorTab==='motion'?(
 <ShowMotionInspector ar={ar} slide={slide} hasSelection={!!selected.length}
  onTransition={v=>commit(setSlideTransition(doc,v,slide.transitionDuration||300))}
  onTransitionDuration={ms=>commit(setSlideTransition(doc,slide.transition||'none',ms))}
  onAutoAdvance={ms=>commit(setSlideAutoAdvance(doc,ms))}
  onAnimation={type=>{if(!selected[0])return;commit(setElementAnimation(doc,selected[0],type==='none'?undefined:{type,duration:500,delay:0,phase:'entrance',trigger:'on-click'}))}}
  onPreview={()=>startPresent(false)}>
  <AnimationTimelinePanel doc={doc} ar={ar} selectedIds={selected} onSelect={id=>setSelected([id])} onUpdate={(id,i,p)=>commit(updateElementAnimation(doc,id,i,p))} onRemove={(id,i)=>commit(removeElementAnimation(doc,id,i))} onAdd={id=>commit(addElementAnimation(doc,id,{type:'fade',duration:500,delay:0,phase:'entrance',trigger:'on-click'}))} onReorder={(id,i,dir)=>commit(reorderSlideAnimation(doc,id,i,dir))} onPreview={()=>setAnimPreviewKey(k=>k+1)}/>
 </ShowMotionInspector>
):inspectorTab==='history'?(
 <div className="flex h-full min-h-0 w-full min-w-0 flex-col">
  <div className="min-h-0 flex-1"><OfficeVersionsPanel ar={ar} kind="show" fileId={fileId} revision={revision} currentContent={doc} onRestored={()=>{openOfficeDocument(fileId).then(r=>{const d=normalize(r.content);ref.current=d;setDoc(d);setRevision(r.revision);setSaved(true);setSelected([])}).catch(()=>{})}} onClose={()=>setInspectorTab(null)}/></div>
  <div className="show-insp"><OfficeTransferControls fileId={fileId} type="SHOW" ar={ar}/></div>
 </div>
):inspectorTab==='automate'?(
 <OfficeAutomatePanel ar={ar} fileId={fileId} automation={normalizeAutomationClient(doc.automation)} onChange={automation=>commit({...doc,automation})} onClose={()=>setInspectorTab(null)}/>
):undefined;
const saveLabel=saving?t('Saving…','جارٍ الحفظ…'):saved&&offlineQueueCount(fileId)===0?(lastSavedAt?`${t('Saved','تم الحفظ')} ${new Date(lastSavedAt).toLocaleTimeString(ar?'ar':'en')}`:t('Saved','تم الحفظ')):officeSyncStatusText(ar,{online:typeof navigator==='undefined'?true:navigator.onLine,queueCount:offlineQueueCount(fileId),failed:Boolean(error)&&isOfficeSyncErrorText(error)});
 return <div className="imkan-show"><OfficeZohoShell app="show" ar={ar} title={doc.title||t('Untitled presentation','عرض بدون عنوان')} saveLabel={saveLabel} presence={<OfficePresenceView items={presence}/>} titleBarExtra={<OfficeSignApprovalBar fileId={fileId} ar={ar} app="show" onDocumentChanged={()=>{openOfficeDocument(fileId).then(r=>{const d=normalize(r.content);ref.current=d;setDoc(d);setRevision(r.revision);setSaved(true);setSelected([])}).catch(()=>{})}}/>} mode={inspectorTab==='comments'?'review':'compose'} onModeChange={m=>setInspectorTab(m==='review'?'comments':'properties')} modeLabels={{compose:t('Edit','تحرير'),review:t('Review','مراجعة')}} menus={menus} toolbar={<ShowInsertToolbar ar={ar} layout={slide.layout} onLayout={v=>commit(setLayout(doc,v))} onNewSlide={()=>commit(addSlide(doc))} onDuplicateSlide={()=>commit(duplicateSlide(doc))} onAdd={insertElement} onAddShape={shape=>insertAndSelect(addShape(doc,shape))} onAddChart={type=>insertAndSelect(addChart(doc,type))} onAddDiagram={kind=>insertAndSelect(addDiagram(doc,kind))} onPresent={()=>startPresent(false)}/>} rail={rail} inspector={inspectorNode} inspectorLabel={t('Panel','اللوحة')} onInspectorClose={()=>{setInspectorTab(null);setAiOpen(false);}} statusLeft={<span className="show-status-inline"><span>{ar?`الشريحة ${slideIndex+1} من ${doc.slides.length}`:`Slide ${slideIndex+1} of ${doc.slides.length}`}</span>{slide.hidden?<span>{t('Hidden','مخفية')}</span>:null}<span>{t('Revision','المراجعة')} {revision}</span><span>{saveLabel}</span></span>} statusRight={<span className="show-status-inline"><button type="button" aria-pressed={notesOpen} onClick={()=>setNotesOpen(v=>!v)}>{t('Notes','الملاحظات')}</button><button type="button" aria-label={t('Zoom out','تصغير')} onClick={()=>setZoom(z=>Math.max(0.5,+(z-0.1).toFixed(2)))}>−</button><span>{Math.round(zoom*100)}%</span><button type="button" aria-label={t('Zoom in','تكبير')} onClick={()=>setZoom(z=>Math.min(2,+(z+0.1).toFixed(2)))}>+</button><button type="button" onClick={()=>setZoom(1)}>{t('Fit','ملاءمة')}</button></span>} onShare={()=>setShareOpen(true)} shareLabel={t('Share','مشاركة')} backHref="/files"><div className="show-shell-children">{error?<div className="show-error-banner" role="alert">{error}</div>:null}<OfficeMobile type="SHOW" ar={ar} undo={undo} redo={redo} showIndex={slideIndex} showCount={doc.slides.length} onPrevSlide={()=>{const i=Math.max(0,slideIndex-1);setSelected([]);commit(setActiveSlide(doc,doc.slides[i].id))}} onNextSlide={()=>{const i=Math.min(doc.slides.length-1,slideIndex+1);setSelected([]);commit(setActiveSlide(doc,doc.slides[i].id))}} onPresent={()=>startPresent(false)} onEdit={()=>document.querySelector('main')?.scrollIntoView({behavior:'smooth'})} note={slide.notes||''} onNoteChange={v=>commit(setSlideNotes(doc,v))} onPanel={()=>setInspectorTab('properties')} slides={doc.slides.map((s,i)=>({id:s.id,title:(s.elements.find(e=>e.text?.trim())?.text||`${t('Slide','شريحة')} ${i+1}`).slice(0,60),background:s.background}))} activeSlideId={slide.id} onSelectSlide={id=>{setSelected([]);commit(setActiveSlide(doc,id));}} save={saveNow}/><OfficeTemplateFields templateId={templateId} ar={ar} onInsert={insertTemplateField}/><div className="show-workspace-row flex-1 min-h-0">{thumbsOpen?<aside className="show-thumbs" aria-label={t('Slides','الشرائح')}><button type="button" className="show-thumbs-add" aria-label={t('New slide','شريحة جديدة')} onClick={()=>commit(addSlide(doc))}>+ {t('New Slide','شريحة جديدة')}</button>{doc.slides.map((s,i)=>{
  const active=s.id===doc.activeSlide;
  // Lightweight thumbs: skip heavy preview for far slides
  const near=Math.abs(doc.slides.findIndex(x=>x.id===doc.activeSlide)-i)<=8 || active;
  return <button type="button" key={s.id} className="show-thumb" data-active={active} data-hidden={Boolean(s.hidden)} aria-current={active?'true':undefined} aria-label={`${i+1} ${s.title||''}`} onClick={()=>{setSelected([]);commit(setActiveSlide(doc,s.id))}} title={s.notes?`Notes: ${s.notes.slice(0,40)}`:undefined}>
    <div className="show-thumb-slide" style={{background:s.backgroundImage?undefined:s.background,backgroundImage:s.backgroundImage&&near?`url(${s.backgroundImage})`:undefined,backgroundSize:'cover'}}>
      <span className="show-thumb-num">{i+1}</span>{s.hidden?<span className="show-thumb-hidden">{t('Hidden','مخفية')}</span>:null}
      {near&&s.elements.slice(0,4).map(el=><span key={el.id} className="show-thumb-dot" style={{left:`${el.x}%`,top:`${el.y}%`,width:`${Math.max(4,el.width/2)}%`,height:`${Math.max(3,el.height/2)}%`,background:el.type==='shape'?(el.fill||'#94a3b8'):el.type==='image'?'#cbd5e1':'#64748b'}}/>)}
    </div>
  </button>})}</aside>:null}<div className="show-center-col" onPointerDown={(ev)=>{if((ev.target as HTMLElement).closest('.show-slide,.show-props-panel,.show-anim-timeline,.show-notes-panel,.show-img-tools,.show-table-tools'))return;setSelected([]);setMarquee(null)}}><div id="office-main" className="show-canvas-wrap"><div className="show-slide" data-aspect={doc.aspectRatio==="4:3"?"4:3":"16:9"} style={{aspectRatio:doc.aspectRatio==='16:9'?16/9:4/3,background:slide.backgroundImage?undefined:slide.background,backgroundImage:slide.backgroundImage?`url(${slide.backgroundImage})`:undefined,backgroundSize:slide.backgroundImage?'cover':undefined,backgroundPosition:'center',fontFamily:doc.theme.fontFamily,transform:`scale(${zoom})`}} onPointerDown={(ev)=>{
  if(ev.target!==ev.currentTarget)return;
  const rect=ev.currentTarget.getBoundingClientRect();
  const x0=((ev.clientX-rect.left)/rect.width)*100;
  const y0=((ev.clientY-rect.top)/rect.height)*100;
  setMarquee({x:x0,y:y0,width:0,height:0});
  const start={x0,y0,rect};
  const onMove=(p:PointerEvent)=>{
    const x1=((p.clientX-start.rect.left)/start.rect.width)*100;
    const y1=((p.clientY-start.rect.top)/start.rect.height)*100;
    setMarquee(normalizeRect(start.x0,start.y0,x1,y1));
  };
  const onUp=(p:PointerEvent)=>{
    window.removeEventListener('pointermove',onMove);
    window.removeEventListener('pointerup',onUp);
    const x1=((p.clientX-start.rect.left)/start.rect.width)*100;
    const y1=((p.clientY-start.rect.top)/start.rect.height)*100;
    const box=normalizeRect(start.x0,start.y0,x1,y1);
    setMarquee(null);
    if(box.width<0.4&&box.height<0.4){ if(!p.shiftKey)setSelected([]); return; }
    const ids=elementsInMarquee(slide.elements,box);
    setSelected(p.shiftKey?Array.from(new Set([...selected,...ids])):ids);
  };
  window.addEventListener('pointermove',onMove);
  window.addEventListener('pointerup',onUp);
}} onPointerMove={move} onPointerUp={()=>{drag.current=null}}>{master&&master.elements.length?<div className="pointer-events-none absolute inset-0" aria-hidden="true">{master.elements.map(e=><ElementView key={e.id} e={e} selected={false} onSelect={()=>{}} onChange={()=>{}} onDragStart={()=>{}}/>)}</div>:null}{master?.logoSrc?<img src={master.logoSrc} alt="" className="pointer-events-none absolute" style={{insetInlineEnd:'3%',top:'3%',width:'7%',height:'7%',objectFit:'contain',zIndex:2}}/>:null}{slide.elements.map(e=>{const previewItems=animPreviewKey>0?scheduleAnimations(slide).items.filter(i=>i.elementId===e.id).map(i=>({animation:i.animation,startOffset:i.step*900+i.startOffset})):undefined;return <ElementView key={`${e.id}-${animPreviewKey}`} e={e} theme={doc.theme} playItems={previewItems?.length?previewItems:undefined} selected={selected.includes(e.id)} onSelect={ev=>{ev.stopPropagation();setSelected(ev.shiftKey?(selected.includes(e.id)?selected.filter(x=>x!==e.id):[...selected,e.id]):[e.id])}} onDragStart={ev=>startDrag(ev,e.id)} onChange={p=>commit(updateElement(doc,e.id,p))}/>})}{remoteCursors(presence,'show',sessionId||undefined).filter(c=>c.cursor.app==='show'&&(!c.cursor.slideId||c.cursor.slideId===slide.id)&&c.cursor.elementId).map(c=>{const el=slide.elements.find(x=>x.id===(c.cursor.app==='show'?c.cursor.elementId:''));if(!el)return null;return <div key={c.sessionId} data-presence-tag={el.id} title={c.name} className="pointer-events-none absolute z-[8]" style={{left:`${el.x}%`,top:`${el.y}%`,width:`${el.width}%`,height:`${el.height}%`,border:`2px solid ${c.color}`,borderRadius:4}}><span className="absolute px-1 text-[9px] font-bold leading-[14px] text-white" style={{background:c.color,top:-15,insetInlineStart:0,maxWidth:'100%',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{c.name}</span></div>;})}{guides.map((g,i)=>g.axis==='x'?<div key={i} className="show-guide-x" style={{left:`${g.pos}%`}}/>:<div key={i} className="show-guide-y" style={{top:`${g.pos}%`}}/>)}{marquee&&marquee.width>0.2?<div className="show-marquee" style={{left:`${marquee.x}%`,top:`${marquee.y}%`,width:`${marquee.width}%`,height:`${marquee.height}%`}}/>:null}{(slide.footer||slide.showSlideNumber||(master?.showFooter&&master.footerText))?<div className="show-slide-footer"><span>{slide.footer||(master?.showFooter?master.footerText:'')||''}</span><span>{slide.showSlideNumber?slideIndex+1:''}</span></div>:null}</div></div>{notesOpen?<div className="show-notes-panel"><div className="show-notes-header">{t('Speaker notes','ملاحظات المقدم')}</div><div className="show-notes-body"><textarea aria-label={t('Speaker notes','ملاحظات المقدم')} placeholder={t('Click to add speaker notes','انقر لإضافة ملاحظات المقدم')} value={slide.notes||''} onChange={e=>commit(setSlideNotes(doc,e.target.value))}/></div></div>:null}</div>{conflict&&<OfficeConflictDialog conflict={conflict} queuedCount={offlineQueueCount(fileId)} onKeepLocal={()=>void resolveConflict('local')} onUseRemote={()=>void resolveConflict('remote')} onDismiss={()=>setConflict(null)}/>}</div>{shareOpen&&<ShareModal resourceType="FILE" resourceId={fileId} onClose={()=>setShareOpen(false)}/>}{workflowOpen&&<WorkflowPicker resourceType="FILE" resourceId={fileId} resourceName={doc.title} onClose={()=>setWorkflowOpen(false)} onStarted={()=>undefined}/>}</div></OfficeZohoShell><style jsx>{`.tool{border:1px solid #e2e8f0;border-radius:6px;padding:5px 8px;background:#fff}.tool:hover{background:#f8fafc}.primary{background:var(--wd-primary);color:#fff}`}</style><style>{`@keyframes imkanFade{from{opacity:0}to{opacity:1}}@keyframes imkanZoom{from{opacity:0;transform:scale(.86)}to{opacity:1}}@keyframes imkanSlideIn{from{opacity:0;transform:translateX(-8%)}to{opacity:1}}@keyframes imkanFloat{0%{opacity:0;transform:translateY(8%)}100%{opacity:1;transform:translateY(0)}}@keyframes imkanPulse{0%,100%{transform:scale(1)}50%{transform:scale(1.05)}}@keyframes imkanSpin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}@keyframes imkanWipe{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0 0 0 0)}}@keyframes imkanFlip{from{transform:perspective(900px) rotateY(90deg);opacity:.4}to{transform:perspective(900px) rotateY(0);opacity:1}}@keyframes imkanBounce{0%{transform:translateY(-18%);opacity:0}55%{transform:translateY(3%);opacity:1}75%{transform:translateY(-2%)}100%{transform:translateY(0)}}@keyframes imkanSwivel{from{transform:perspective(700px) rotateY(80deg);opacity:0}to{transform:perspective(700px) rotateY(0);opacity:1}}`}</style></div>
}
function PresenterOverlay({doc,fileId,mode,index,setIndex,close,elapsed,timerStartedAt,setTimerStartedAt,timerPaused,setTimerPaused,setElapsed,blackout,setBlackout,onNotesChange,ar=false,step=0,advance,goTo,syncState='off'}:{doc:ShowDocument;fileId:string;mode:ShowPresenterMode;index:number;setIndex:(n:number)=>void;close:()=>void;elapsed:number;timerStartedAt:number|null;setTimerStartedAt:(n:number|null)=>void;timerPaused:boolean;setTimerPaused:(v:boolean|((prev:boolean)=>boolean))=>void;setElapsed:(n:number)=>void;blackout?:false|true|'white';setBlackout?:(v:any)=>void;onNotesChange?:(v:string)=>void;ar?:boolean;step?:number;advance?:(dir:1|-1)=>void;goTo?:(idx:number,step?:number)=>void;syncState?:string}){
  const t=(en:string,arText:string)=>ar?arText:en;
  const current=presenterCurrent(doc,index); const next=presenterNext(doc,index);
  const schedule=scheduleAnimations(current);
  const go=(n:number)=>goTo?goTo(n):setIndex(clampSlideIndex(doc,n));
  const goStep=(dir:1|-1)=>advance?advance(dir):setIndex(nextVisibleIndex(doc,index,dir));
  const master=doc.masters.find(m=>m.id===current.master);
  const masterLayer=master&&master.elements.length?<div className="pointer-events-none absolute inset-0" aria-hidden="true">{master.elements.map(e=><ElementView key={e.id} e={e} theme={doc.theme} selected={false} onSelect={()=>{}} onChange={()=>{}} onDragStart={()=>{}}/>)}</div>:null;
  const logoLayer=master?.logoSrc?<img src={master.logoSrc} alt="" className="pointer-events-none absolute" style={{insetInlineEnd:'3%',top:'3%',width:'7%',height:'7%',objectFit:'contain',zIndex:2}}/>:null;
  const footerText=current.footer||(master?.showFooter?master.footerText:'');
  const footerLayer=(footerText||current.showSlideNumber)?<div className="show-slide-footer"><span>{footerText||''}</span><span>{current.showSlideNumber?index+1:''}</span></div>:null;
  // Morph: interpolate from the previous visible slide when this slide's transition is morph.
  const prevIndex=nextVisibleIndex(doc,index,-1);
  const prevSlide=prevIndex!==index?doc.slides[prevIndex]:undefined;
  const morphPlan=current.transition==='morph'&&prevSlide?planMorph(prevSlide,current):null;
  const [morphT,setMorphT]=useState(1);
  const morphKey=`${index}-${current.id}`;
  useEffect(()=>{
    if(!morphPlan?.hasMatches){setMorphT(1);return;}
    setMorphT(0);
    const duration=Math.max(500,current.transitionDuration||900);
    const started=performance.now();let raf=0;
    const tick=(now:number)=>{const v=Math.min(1,(now-started)/duration);setMorphT(v);if(v<1)raf=requestAnimationFrame(tick);};
    raf=requestAnimationFrame(tick);
    return ()=>cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[morphKey]);
  const morphing=Boolean(morphPlan?.hasMatches&&morphT<1);
  const transitionStyle=morphPlan?.hasMatches?{}:{animationName:transitionAnimationName(current.transition),animationDuration:`${current.transitionDuration||300}ms`,animationFillMode:'both' as const};
  const slideElements=morphing&&morphPlan
    ? morphFrame(morphPlan,morphT).map(({element,opacity},i)=><ElementView key={`morph-${element.id}-${i}`} e={element} theme={doc.theme} forceOpacity={opacity} interactiveMedia selected={false} onSelect={()=>{}} onChange={()=>{}} onDragStart={()=>{}}/>)
    : current.elements.map(e=>{
        const played=schedule.items.filter(i=>i.elementId===e.id&&i.step<step);
        const currentStepItems=played.filter(i=>i.step===step-1);
        return <ElementView key={`${e.id}-${step}`} e={e} theme={doc.theme} hiddenByAnimation={!elementVisibleAt(schedule,e.id,step)} playItems={currentStepItems.length?currentStepItems:undefined} interactiveMedia selected={false} onSelect={()=>{}} onChange={()=>{}} onDragStart={()=>{}}/>;
      });
  const stepLabel=schedule.totalSteps?` · ${t('Step','خطوة')} ${Math.min(step,schedule.totalSteps)}/${schedule.totalSteps}`:'';
  if(mode==='audience') return <div className="fixed inset-0 z-50 flex items-center justify-center bg-black" dir={ar?'rtl':'ltr'} onClick={close}><div key={index} className="relative h-[94vh] w-[min(98vw,1600px)] overflow-hidden bg-white shadow-2xl" onClick={e=>{e.stopPropagation();if(!(e.target as HTMLElement).closest('video,audio,button'))goStep(1);}} style={{aspectRatio:doc.aspectRatio==='16:9'?16/9:4/3,background:current.backgroundImage?undefined:current.background,backgroundImage:current.backgroundImage?`url(${current.backgroundImage})`:undefined,backgroundSize:'cover',...transitionStyle}}>{masterLayer}{logoLayer}{slideElements}{footerLayer}{blackout?<div className="absolute inset-0 z-20" style={{background:blackout==='white'?'#fff':'#000'}}/>:null}<div className="absolute bottom-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-black/60 px-3 py-1 text-xs text-white">{t('Click / → next · ← back · B blackout · W white · Esc exit','نقر / ← التالي · → رجوع · B تعتيم · W أبيض · Esc خروج')} · {t('Slide','شريحة')} {index+1}/{doc.slides.length}{stepLabel}{syncState==='audience'?` · ${t('synced with presenter','متزامن مع المقدم')}`:''}</div></div></div>;
  return <div className="show-presenter-grid fixed inset-0 z-50 bg-slate-950 text-white" dir={ar?'rtl':'ltr'}><section className="flex min-w-0 flex-col"><div className="flex h-12 flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 text-sm"><span>{t('Presenter view','عرض المقدم')} · {doc.title}{syncState==='presenter'?` · ${t('remote sync on','مزامنة التحكم مفعّلة')}`:''}</span><div className="flex items-center gap-2"><span className="font-mono" aria-label={t('Elapsed time','الوقت المنقضي')}>{formatPresenterTime(elapsed)}</span><button className="rounded border border-white/20 px-2 py-1 text-xs" onClick={()=>{if(timerStartedAt===null)setTimerStartedAt(Date.now());else{setTimerStartedAt(null);setTimerPaused(false);setElapsed(0)}}}> {timerStartedAt===null?t('Start timer','بدء المؤقت'):t('Reset timer','تصفير المؤقت')}</button><button className="rounded border border-white/20 px-2 py-1 text-xs" onClick={()=>setTimerPaused(v=>!v)}>{timerPaused?t('Resume','استئناف'):t('Pause','إيقاف مؤقت')}</button><button className="rounded border border-white/20 px-2 py-1 text-xs" onClick={close}>{t('Exit','خروج')}</button></div></div><div className="flex flex-1 items-center justify-center p-4 sm:p-6"><div key={index} className="relative w-full max-w-[1100px] overflow-hidden bg-white shadow-2xl" onClick={e=>{if(!(e.target as HTMLElement).closest('video,audio,button'))goStep(1);}} style={{aspectRatio:doc.aspectRatio==='16:9'?16/9:4/3,background:current.backgroundImage?undefined:current.background,backgroundImage:current.backgroundImage?`url(${current.backgroundImage})`:undefined,backgroundSize:'cover',...transitionStyle}}>{masterLayer}{logoLayer}{slideElements}{footerLayer}{blackout?<div className="absolute inset-0 z-20" style={{background:blackout==='white'?'#fff':'#000'}}/>:null}<div className="absolute bottom-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-black/60 px-3 py-1 text-xs">{t('Slide','شريحة')} {index+1}/{doc.slides.length}{stepLabel} · B {t('blackout','تعتيم')}</div></div></div><div className="flex flex-wrap items-center justify-center gap-2 border-t border-white/10 p-3"><button className="rounded border border-white/20 px-3 py-1" onClick={()=>goStep(-1)}>{ar?'→ السابق':'← Previous'}</button><button className="rounded border border-white/20 px-3 py-1" onClick={()=>goStep(1)}>{step<schedule.totalSteps?t('Next step →','الخطوة التالية'):ar?'الشريحة التالية ←':'Next slide →'}</button><button className="rounded border border-white/20 px-3 py-1" onClick={()=>window.open(presenterUrl(fileId,'audience',index),'_blank','noopener,noreferrer')}>{t('Open audience window (synced)','فتح نافذة الجمهور (متزامنة)')}</button></div></section><aside className="overflow-auto border-t border-white/10 bg-slate-900 p-3 lg:border-s lg:border-t-0"><div className="mb-2 text-xs font-semibold">{t('Current slide · speaker notes','الشريحة الحالية · ملاحظات المقدم')}</div><textarea aria-label={t('Speaker notes','ملاحظات المقدم')} className="mb-4 h-28 w-full rounded border border-white/10 bg-white/5 p-2 text-xs text-white outline-none" value={current.notes||''} placeholder={t('No speaker notes for this slide. Type to add notes…','لا ملاحظات لهذه الشريحة. اكتب لإضافة ملاحظات…')} onChange={e=>onNotesChange?.(e.target.value)}/><div className="mb-2 text-xs font-semibold">{t('Next slide','الشريحة التالية')}</div>{next?<div className="mb-4"><div className="relative mb-2 aspect-video overflow-hidden rounded border border-white/10 bg-white" style={{background:next.backgroundImage?undefined:next.background,backgroundImage:next.backgroundImage?`url(${next.backgroundImage})`:undefined,backgroundSize:'cover'}}>{next.elements.slice(0,12).map(e=><div key={e.id} className="absolute overflow-hidden text-[6px] leading-tight text-black" style={{left:`${e.x}%`,top:`${e.y}%`,width:`${e.width}%`,height:`${e.height}%`,background:e.type==='shape'?e.fill:undefined}}>{(e.type==='text'||e.type==='shape')?(e.text||'').slice(0,40):e.type==='diagram'?(e.diagram?.nodes[0]?.text||''):''}</div>)}</div><div className="rounded border border-white/10 bg-white/5 p-2 text-xs">{t('Slide','شريحة')} {doc.slides.indexOf(next)+1}: {next.notes||t('No notes','لا ملاحظات')}</div></div>:<div className="mb-4 text-xs text-slate-400">{t('End of presentation','نهاية العرض')}</div>}<div className="mb-2 text-xs font-semibold">{t('Slide list — tap to jump','قائمة الشرائح — انقر للانتقال')}</div><div className="grid grid-cols-4 gap-2">{doc.slides.map((sl,i)=><button key={sl.id} onClick={()=>go(i)} aria-current={i===index} className={`aspect-video overflow-hidden rounded border text-[10px] ${i===index?'border-blue-400 ring-1 ring-blue-400':'border-white/10 bg-white/5'} ${sl.hidden?'opacity-40':''}`}>{i+1}{sl.hidden?` · ${t('hidden','مخفية')}`:''}</button>)}</div></aside></div>;
}

function Inspector({e,onChange}:{e:ShowElement;onChange:(p:Partial<ShowElement>)=>void}){if(!e)return null;const animations=e.animations?.length?e.animations:(e.animation?[e.animation]:[]);return <div className="mt-4 space-y-2 border-t pt-3 text-xs"><div className="font-semibold">Object</div>{e.type==='text'&&<textarea className="w-full rounded border p-2" rows={4} value={e.text||''} onChange={x=>onChange({text:x.target.value})}/>}<div className="grid grid-cols-2 gap-2">{(['x','y','width','height','rotation'] as const).map(k=><label key={k}>{k}<input className="mt-1 w-full rounded border p-1" type="number" value={e[k]||0} onChange={x=>onChange({[k]:Number(x.target.value)} as any)}/></label>)}</div>{(e.type==='image'||e.type==='video'||e.type==='audio')&&<label>Media URL<input className="mt-1 w-full rounded border p-1" value={e.src||''} onChange={x=>onChange({src:x.target.value})}/></label>}{e.type==='video'&&<label>Poster image<input className="mt-1 w-full rounded border p-1" value={e.poster||''} onChange={x=>onChange({poster:x.target.value})}/></label>}{(e.type==='video'||e.type==='audio')&&<div className="space-y-2 rounded border p-2"><div className="font-semibold">Media controls</div><div className="flex flex-wrap gap-2"><label><input type="checkbox" checked={!!e.mediaAutoplay} onChange={x=>onChange({mediaAutoplay:x.target.checked})}/> Autoplay</label><label><input type="checkbox" checked={!!e.mediaLoop} onChange={x=>onChange({mediaLoop:x.target.checked})}/> Loop</label><label><input type="checkbox" checked={!!e.mediaMuted} onChange={x=>onChange({mediaMuted:x.target.checked})}/> Mute</label></div><label className="block">Volume {Math.round((e.mediaVolume??1)*100)}%<input className="w-full" type="range" min="0" max="1" step="0.05" value={e.mediaVolume??1} onChange={x=>onChange({mediaVolume:Number(x.target.value)})}/></label><div className="grid grid-cols-2 gap-2"><label>Trim start<input className="mt-1 w-full rounded border p-1" type="number" min="0" step="0.1" value={e.mediaTrimStart||0} onChange={x=>onChange({mediaTrimStart:Math.max(0,Number(x.target.value)||0)})}/></label><label>Trim end<input className="mt-1 w-full rounded border p-1" type="number" min="0" step="0.1" value={e.mediaTrimEnd||0} onChange={x=>onChange({mediaTrimEnd:Math.max(0,Number(x.target.value)||0)})}/></label></div></div>}{e.type==='text'&&<><label>Font<input className="mt-1 w-full rounded border p-1" value={e.fontFamily||'Arial'} onChange={x=>onChange({fontFamily:x.target.value})}/></label><label>Size<input className="mt-1 w-full rounded border p-1" type="number" value={e.fontSize||20} onChange={x=>onChange({fontSize:Number(x.target.value)})}/></label></>}<div className="flex flex-wrap gap-2"><label><input type="checkbox" checked={!!e.bold} onChange={x=>onChange({bold:x.target.checked})}/> Bold</label><label><input type="checkbox" checked={!!e.italic} onChange={x=>onChange({italic:x.target.checked})}/> Italic</label><label><input type="checkbox" checked={!!e.underline} onChange={x=>onChange({underline:x.target.checked})}/> Underline</label></div><div className="rounded border p-2"><div className="mb-2 font-semibold">Animation timeline</div><div className="mb-2 grid grid-cols-3 gap-1"><button className="tool" onClick={()=>onChange({animations:[...animations,{type:'fade',phase:'entrance',duration:500,delay:0,order:animations.length+1,trigger:'on-click'}]})}>Entrance</button><button className="tool" onClick={()=>onChange({animations:[...animations,{type:'pulse',phase:'emphasis',duration:500,delay:0,order:animations.length+1,trigger:'after-previous'}]})}>Emphasis</button><button className="tool" onClick={()=>onChange({animations:[...animations,{type:'fade',phase:'exit',duration:500,delay:0,order:animations.length+1,trigger:'after-previous'}]})}>Exit</button></div>{animations.map((a:any,i:number)=><div key={i} className="mb-2 rounded border bg-slate-50 p-2"><div className="flex items-center justify-between"><span>#{i+1} {a.phase}</span><button className="text-red-600" onClick={()=>onChange({animations:animations.filter((_:any,j:number)=>j!==i)})}>Remove</button></div><div className="grid grid-cols-2 gap-2"><label>Effect<select className="mt-1 w-full rounded border p-1" value={a.type} onChange={x=>onChange({animations:animations.map((v:any,j:number)=>j===i?{...v,type:x.target.value}:v)})}><option value="fade">Fade</option><option value="zoom">Zoom</option><option value="slide-in">Slide In</option><option value="float">Float</option><option value="pulse">Pulse</option><option value="spin">Spin</option><option value="bounce">Bounce</option><option value="swivel">Swivel</option></select></label><label>Phase<select className="mt-1 w-full rounded border p-1" value={a.phase||'entrance'} onChange={x=>onChange({animations:animations.map((v:any,j:number)=>j===i?{...v,phase:x.target.value}:v)})}><option value="entrance">Entrance</option><option value="emphasis">Emphasis</option><option value="exit">Exit</option></select></label><label>Duration<input className="mt-1 w-full rounded border p-1" type="number" value={a.duration} onChange={x=>onChange({animations:animations.map((v:any,j:number)=>j===i?{...v,duration:Number(x.target.value)}:v)})}/></label><label>Delay<input className="mt-1 w-full rounded border p-1" type="number" value={a.delay} onChange={x=>onChange({animations:animations.map((v:any,j:number)=>j===i?{...v,delay:Number(x.target.value)}:v)})}/></label><label>Order<input className="mt-1 w-full rounded border p-1" type="number" min="1" value={a.order||i+1} onChange={x=>onChange({animations:animations.map((v:any,j:number)=>j===i?{...v,order:Number(x.target.value)}:v)})}/></label><label>Trigger<select className="mt-1 w-full rounded border p-1" value={a.trigger||'on-click'} onChange={x=>onChange({animations:animations.map((v:any,j:number)=>j===i?{...v,trigger:x.target.value}:v)})}><option value="on-click">On click</option><option value="with-previous">With previous</option><option value="after-previous">After previous</option></select></label></div></div>)}</div></div>}

