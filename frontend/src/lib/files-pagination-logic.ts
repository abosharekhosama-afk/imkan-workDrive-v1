/**
 * Infinite-scroll pagination for file listings (owner spec 2026-12-20):
 * first page 30 items, then 15 more each time the user scrolls to the end.
 * Pure helpers so the paging rules are unit-tested without the component.
 */
export const FILES_INITIAL_PAGE_SIZE = 30;
export const FILES_NEXT_PAGE_SIZE = 15;

export type ListingPagination = {
  hasMore: boolean;
  nextCursor: string | null;
  /** Search listings page by offset instead of cursor. */
  nextOffset: number | null;
};

export const EMPTY_PAGINATION: ListingPagination = {
  hasMore: false,
  nextCursor: null,
  nextOffset: null,
};

type PageLike = {
  has_more?: boolean | null;
  hasMore?: boolean | null;
  next_cursor?: string | null;
  nextCursor?: string | null;
};

/** Normalise a folder-listing page response into pagination state. */
export function paginationFromListingPage(page: PageLike): ListingPagination {
  const cursor = page.next_cursor ?? page.nextCursor ?? null;
  const hasMore = Boolean(page.has_more ?? page.hasMore) && Boolean(cursor);
  return { hasMore, nextCursor: hasMore ? cursor : null, nextOffset: null };
}

/** Normalise a search page (offset-based) into pagination state. */
export function paginationFromSearchPage(input: {
  offset: number;
  limit: number;
  returnedFolders: number;
  returnedFiles: number;
  totalFolders?: number;
  totalFiles?: number;
}): ListingPagination {
  const moreFolders =
    typeof input.totalFolders === "number"
      ? input.offset + input.returnedFolders < input.totalFolders
      : input.returnedFolders >= input.limit;
  const moreFiles =
    typeof input.totalFiles === "number"
      ? input.offset + input.returnedFiles < input.totalFiles
      : input.returnedFiles >= input.limit;
  const hasMore = moreFolders || moreFiles;
  return {
    hasMore,
    nextCursor: null,
    nextOffset: hasMore ? input.offset + input.limit : null,
  };
}

/** Guard: only fetch the next page when there is one and none is in flight. */
export function shouldLoadMore(input: {
  pagination: ListingPagination;
  loading: boolean;
  loadingMore: boolean;
}): boolean {
  return input.pagination.hasMore && !input.loading && !input.loadingMore;
}

/**
 * Append a fetched page, dropping duplicates by id (a row created/moved
 * between page fetches can reappear across the cursor boundary; the copy
 * already on screen wins so selection/scroll state stays stable).
 */
export function appendPageItems<T extends { id: string }>(
  current: T[],
  next: T[],
): T[] {
  if (!next.length) return current;
  const seen = new Set(current.map((item) => item.id));
  const fresh = next.filter((item) => !seen.has(item.id));
  return fresh.length ? [...current, ...fresh] : current;
}

/**
 * What may enter the SWR listing cache: the first page only. Appended
 * pages are never cached, so a return visit revalidates from page one
 * instead of mixing stale appended rows with a fresh first page.
 */
export function firstPageForCache<T extends { folders: unknown[]; files: unknown[] }>(
  contents: T,
): T {
  return {
    ...contents,
    folders: contents.folders.slice(0, FILES_INITIAL_PAGE_SIZE),
    files: contents.files.slice(0, FILES_INITIAL_PAGE_SIZE),
  };
}
