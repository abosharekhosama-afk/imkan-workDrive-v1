import { apiRequest, getAccessToken, getApiBaseUrl, ApiError } from './client';

export type OfficeExport = { filename: string; mimeType: string; dataBase64: string };
export type OfficeConversionReport = { sourceFormat:string; targetFormat:string; converterVersion:string; nativeSchemaVersion:number; diagnostics:{code:string;severity:'info'|'warning'|'loss';message:string;path?:string;category?:'preserved'|'converted'|'warning'|'unsupported'}[]; summary:{info:number;warning:number;loss:number;preserved:number;converted:number;unsupported:number}; roundTrip?:{performed:boolean;exportedBytes:number;reimportedType:'WRITER'|'SHEET'|'SHOW';sourceMetrics:Record<string,number>;roundTripMetrics:Record<string,number>;metricDiffs:Record<string,number>;structurallyStable:boolean} };
export async function importOfficeFile(file: File, folderId?: string | null) {
  const dataBase64 = await new Promise<string>((resolve,reject)=>{const r=new FileReader();r.onerror=()=>reject(r.error);r.onload=()=>resolve(String(r.result).split(',')[1]||'');r.readAsDataURL(file);});
  return apiRequest<{fileId:string;type:string;content:any;revision:number;importedFrom:string}>('/office/import',{method:'POST',body:JSON.stringify({filename:file.name,dataBase64,folderId})});
}
export type OfficeExportFormat='docx'|'xlsx'|'pptx'|'csv'|'txt'|'odt'|'ods'|'odp'|'pdf';
export function exportOfficeFile(fileId:string,format:OfficeExportFormat){return apiRequest<OfficeExport>(`/office/files/${fileId}/export`,{method:'POST',body:JSON.stringify({format})});}
/** Binary export (no base64 +33%): POST ?download=1, filename from Content-Disposition. Falls back to legacy JSON only if an older backend ignores the flag and returns JSON. */
export async function downloadOfficeFile(fileId:string,format:OfficeExportFormat):Promise<void>{
  const token=await getAccessToken(); if(!token) throw new ApiError(401,'UNAUTHENTICATED');
  const res=await fetch(`${getApiBaseUrl()}/office/files/${fileId}/export?download=1`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({format})});
  if(!res.ok){let msg='Export failed';try{const j=await res.json();msg=j?.message||msg}catch{} throw new ApiError(res.status,msg);}
  const type=res.headers.get('content-type')||'';
  if(type.includes('application/json')){downloadOfficeExport(await res.json() as OfficeExport);return;}
  const blob=await res.blob();
  const disp=res.headers.get('content-disposition')||'';
  const m=/filename\*=UTF-8''([^;]+)/i.exec(disp)||/filename="?([^";]+)"?/i.exec(disp);
  const filename=m?decodeURIComponent(m[1]):`document.${format}`;
  const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export function downloadOfficeExport(result:OfficeExport){const bytes=Uint8Array.from(atob(result.dataBase64),c=>c.charCodeAt(0));const url=URL.createObjectURL(new Blob([bytes],{type:result.mimeType}));const a=document.createElement('a');a.href=url;a.download=result.filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}

export function getOfficeConversionDiagnostics(fileId:string, format:'docx'|'xlsx'|'pptx'|'csv'|'txt'|'odt'|'ods'|'odp'|'pdf'){return apiRequest<OfficeConversionReport>(`/office/files/${fileId}/conversion-diagnostics?format=${format}`,{method:'GET'});}

export function runOfficeConversionRoundTrip(fileId:string, format:'docx'|'xlsx'|'pptx'|'csv'|'txt'|'odt'|'ods'|'odp'|'pdf'){return apiRequest<OfficeConversionReport>(`/office/files/${fileId}/conversion-roundtrip`,{method:'POST',body:JSON.stringify({format})});}
