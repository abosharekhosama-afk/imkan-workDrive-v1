import type {ShowDocument, ShowSlide, ShowTransition} from './model.ts';

export type ShowPresenterMode='editor'|'audience'|'presenter';
export type ShowPresenterState={index:number;startedAt:number;elapsedSeconds:number;paused:boolean};

export const presenterMode=(value:string|null):ShowPresenterMode=>value==='audience'||value==='presenter'?value:'editor';
export const clampSlideIndex=(doc:ShowDocument,index:number)=>Math.max(0,Math.min(Math.max(0,doc.slides.length-1),index));
export const presenterCurrent=(doc:ShowDocument,index:number)=>doc.slides[clampSlideIndex(doc,index)];
export const presenterNext=(doc:ShowDocument,index:number):ShowSlide|undefined=>{const n=nextVisibleIndex(doc,clampSlideIndex(doc,index),1);return n===clampSlideIndex(doc,index)?undefined:doc.slides[n];};
export const formatPresenterTime=(seconds:number)=>{const s=Math.max(0,Math.floor(seconds));const h=Math.floor(s/3600),m=Math.floor((s%3600)/60),r=s%60;return h?`${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(r).padStart(2,'0')}`:`${String(m).padStart(2,'0')}:${String(r).padStart(2,'0')}`};
export const presenterUrl=(fileId:string,mode:'audience'|'presenter',index:number)=>`/office/show/${encodeURIComponent(fileId)}?present=1&mode=${mode}&slide=${Math.max(0,index)}`;

export const presenterProgress=(doc:ShowDocument,index:number)=>doc.slides.length?((clampSlideIndex(doc,index)+1)/doc.slides.length)*100:0;
export const presenterRemaining=(doc:ShowDocument,index:number)=>Math.max(0,doc.slides.length-clampSlideIndex(doc,index)-1);
export const presenterNextIndex=(doc:ShowDocument,index:number)=>{const n=nextVisibleIndex(doc,index,1);return n===index?-1:n};
export const presenterPrevIndex=(doc:ShowDocument,index:number)=>nextVisibleIndex(doc,index,-1);
export const rehearsalDuration=(doc:ShowDocument)=>doc.slides.reduce((sum,s)=>sum+Math.max(0,s.autoAdvanceMs||0),0);

/** Next visible (non-hidden) slide index in a direction; stays put if none. */
export function nextVisibleIndex(doc:ShowDocument,from:number,dir:1|-1):number{
  for(let i=from+dir;i>=0&&i<doc.slides.length;i+=dir){if(!doc.slides[i].hidden)return i;}
  return clampSlideIndex(doc,from);
}
export function firstVisibleIndex(doc:ShowDocument,from=0):number{
  if(doc.slides[from]&&!doc.slides[from].hidden)return from;
  const after=doc.slides.findIndex((s,i)=>i>from&&!s.hidden);
  if(after>=0)return after;
  const any=doc.slides.findIndex(s=>!s.hidden);
  return any>=0?any:clampSlideIndex(doc,from);
}
/** CSS keyframe name (defined in the Show page) for a slide transition. */
export function transitionAnimationName(t:ShowTransition|undefined):string|undefined{
  switch(t){
    case 'fade':return 'imkanFade';
    case 'slide':return 'imkanSlideIn';
    case 'zoom':return 'imkanZoom';
    case 'wipe':return 'imkanWipe';
    case 'flip':return 'imkanFlip';
    case 'morph':return 'imkanFade'; // fallback when no objects match; matched morph is interpolated
    default:return undefined;
  }
}
