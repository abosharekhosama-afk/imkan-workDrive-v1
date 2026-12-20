/**
 * Office editor routing — IMKAN Writer/Sheet/Show are the only editors
 * (owner decision, 2026-12-20). Univer is DISABLED: its code and deps are
 * retained in the repo, but no route or UI may reach it. Any legacy
 * `?engine=univer` parameter or /office/univer URL is rewritten to the
 * matching IMKAN editor below (and by the /office/univer redirect stub).
 */

export type OfficeEditorSegment = "writer" | "sheet" | "show";

const SEGMENTS_BY_DOCUMENT_TYPE: Record<string, OfficeEditorSegment> = {
  WRITER: "writer",
  SHEET: "sheet",
  SHOW: "show",
};

const SEGMENTS_BY_EXTENSION: Record<string, OfficeEditorSegment> = {
  doc: "writer", docx: "writer", docm: "writer", odt: "writer", rtf: "writer", txt: "writer",
  xls: "sheet", xlsx: "sheet", xlsm: "sheet", ods: "sheet", csv: "sheet",
  ppt: "show", pptx: "show", pptm: "show", odp: "show", pps: "show", ppsx: "show",
  imkan: "writer",
};

const SEGMENTS_BY_MIME_TYPE: Record<string, OfficeEditorSegment> = {
  "application/msword": "writer",
  "application/rtf": "writer",
  "text/plain": "writer",
  "application/vnd.oasis.opendocument.text": "writer",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "writer",
  "application/vnd.ms-excel": "sheet",
  "text/csv": "sheet",
  "application/vnd.oasis.opendocument.spreadsheet": "sheet",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "sheet",
  "application/vnd.ms-powerpoint": "show",
  "application/vnd.oasis.opendocument.presentation": "show",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "show",
  "application/vnd.imkan.writer+json": "writer",
  "application/vnd.imkan.sheet+json": "sheet",
  "application/vnd.imkan.show+json": "show",
};

export function officeExtensionOf(fileName?: string | null): string | null {
  const match = /\.([A-Za-z0-9]{1,8})$/.exec((fileName ?? "").trim());
  return match?.[1] ? match[1].toLowerCase() : null;
}

export function resolveOfficeEditorSegment(input: {
  documentType?: string | null;
  extension?: string | null;
  fileName?: string | null;
  mimeType?: string | null;
}): OfficeEditorSegment | null {
  const documentType = input.documentType?.trim().toUpperCase();
  if (documentType) {
    const byType = SEGMENTS_BY_DOCUMENT_TYPE[documentType];
    if (byType) return byType;
  }
  const mimeType = input.mimeType?.trim().toLowerCase();
  if (mimeType) {
    const byMimeType = SEGMENTS_BY_MIME_TYPE[mimeType];
    if (byMimeType) return byMimeType;
    if (mimeType.includes("imkan.writer")) return "writer";
    if (mimeType.includes("imkan.sheet")) return "sheet";
    if (mimeType.includes("imkan.show")) return "show";
  }
  const extension = (input.extension ?? officeExtensionOf(input.fileName))?.replace(/^\./, "").trim().toLowerCase();
  if (extension) {
    const byExtension = SEGMENTS_BY_EXTENSION[extension];
    if (byExtension) return byExtension;
  }
  return null;
}

/**
 * Editor URL — IMKAN Writer/Sheet/Show only. The legacy `engine` field is
 * accepted for call-site compatibility and always ignored (Univer disabled).
 */
export function officeEditorHref(input: {
  fileId: string | null | undefined;
  documentType?: string | null;
  extension?: string | null;
  fileName?: string | null;
  mimeType?: string | null;
  templateId?: string | null;
  engine?: string | null;
}): string | null {
  const fileId = input.fileId?.trim();
  if (!fileId) return null;
  const segment = resolveOfficeEditorSegment(input);
  if (!segment) return null;
  const templateId = input.templateId?.trim();
  const qs = new URLSearchParams();
  if (templateId) qs.set("templateId", templateId);
  const query = qs.toString();
  return `/office/${segment}/${encodeURIComponent(fileId)}${query ? `?${query}` : ""}`;
}

/**
 * Kept for call-site compatibility only. Univer is disabled, so this now
 * returns the IMKAN editor URL — it must never produce a Univer route.
 */
export function univerOfficeEditorHref(input: Parameters<typeof officeEditorHref>[0]): string | null {
  return officeEditorHref(input);
}

/** Kept for compatibility; same as officeEditorHref (custom IMKAN editor). */
export function imkanOfficeEditorHref(input: Parameters<typeof officeEditorHref>[0]): string | null {
  return officeEditorHref(input);
}

/**
 * Legacy helper kept for call-site compatibility (name unchanged). Univer is
 * disabled, so this now normalises AWAY from it: a stored /office/univer/:id
 * path or a ?engine=univer parameter rewrites to the matching IMKAN editor,
 * preserving other query parameters (e.g. templateId). Non-Office paths
 * pass through unchanged.
 */
export function normalizeEditorPathToUniver(editorPath: string | null | undefined): string | null {
  if (!editorPath) return null;
  const trimmed = editorPath.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed, "https://imkan.local");
    const univerMatch = url.pathname.match(/^\/office\/univer\/([^/]+)/i);
    const primaryMatch = url.pathname.match(/^\/office\/(writer|sheet|show)\/([^/]+)/i);
    if (!univerMatch && !primaryMatch) return trimmed;
    const kindParam = url.searchParams.get("kind")?.toLowerCase();
    const segment = univerMatch
      ? kindParam === "sheet" || kindParam === "show" || kindParam === "writer"
        ? kindParam
        : "writer"
      : primaryMatch![1].toLowerCase();
    const fileId = decodeURIComponent(univerMatch ? univerMatch[1] : primaryMatch![2]);
    url.searchParams.delete("engine");
    url.searchParams.delete("kind");
    const query = url.searchParams.toString();
    return `/office/${segment}/${encodeURIComponent(fileId)}${query ? `?${query}` : ""}${url.hash}`;
  } catch {
    return trimmed;
  }
}

/** Formats recognised for routing but not yet convertible — never open these as a blank document. */
export const UNSUPPORTED_OFFICE_EXTENSIONS = ["doc", "xls", "ppt", "docm", "xlsm", "pptm", "rtf", "pps", "ppsx"] as const;

export function unsupportedOfficeFormatMessage(fileName: string | null | undefined, ar: boolean): string | null {
  const ext = officeExtensionOf(fileName);
  if (!ext || !(UNSUPPORTED_OFFICE_EXTENSIONS as readonly string[]).includes(ext)) return null;
  const target = ext.startsWith("xls") ? "XLSX" : ext.startsWith("ppt") || ext.startsWith("pps") ? "PPTX" : "DOCX";
  return ar
    ? `صيغة .${ext} غير مدعومة للتحرير بعد، ولن تُفتح كمستند فارغ. احفظ الملف بصيغة ${target} ثم أعد فتحه. الملف الأصلي لم يتغير.`
    : `The .${ext} format is not supported for editing yet and will not be opened as a blank document. Save the file as ${target} and reopen it. Your original file is unchanged.`;
}

/** Translate backend Office open/conversion errors into an honest ar/en message. */
export function officeOpenErrorMessage(message: string | null | undefined, ar: boolean): string | null {
  const text = String(message ?? "");
  const legacy = /Legacy format \.(\w+)|format \(\.(\w+)\)|\.([a-z0-9]+) format is not supported/i.exec(text);
  if (/OFFICE_UNSUPPORTED_FORMAT|not supported for editing|binary conversion is not available|Legacy format/i.test(text)) {
    const ext = (legacy?.[1] || legacy?.[2] || legacy?.[3] || "").toLowerCase();
    return unsupportedOfficeFormatMessage(ext ? `file.${ext}` : null, ar)
      ?? (ar ? "هذه الصيغة غير مدعومة للتحرير بعد، ولن تُفتح كمستند فارغ. احفظ الملف بصيغة DOCX أو XLSX أو PPTX ثم أعد فتحه." : "This format is not supported for editing yet and will not be opened as a blank document. Save it as DOCX, XLSX, PPTX, ODT, ODS or ODP and reopen it.");
  }
  if (/OFFICE_CONVERSION_FAILED|conversion failed|could not be converted/i.test(text)) {
    return ar
      ? "تعذر تحويل محتوى هذا الملف، لذلك لم يُفتح كمستند فارغ. الملف الأصلي لم يتغير؛ جرّب إعادة حفظه بصيغة DOCX أو XLSX أو PPTX."
      : "This file could not be converted, so it was not opened as a blank document. Your original file is unchanged; try re-saving it as DOCX, XLSX or PPTX.";
  }
  return null;
}
