import { FileBrowser } from "../../../components/file-browser";

/**
 * Folder browsing loads in the browser. The session lives in browser storage
 * and is refreshed there; a server fetch cannot rotate that session, and
 * waiting on it froze the previous folder until the listing returned.
 */
export default async function FolderPage({
  params,
}: {
  params: Promise<{ folderId: string }>;
}) {
  const { folderId } = await params;
  return <FileBrowser folderId={folderId} />;
}
