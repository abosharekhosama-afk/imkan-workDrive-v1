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
  /** Total items across all pages, when the API reports one (search). */
  total?: number | null;
  /**
   * The API said more items exist but gave no way to page to them
   * (has_more without a cursor). The list is NOT complete — the UI must
   * not claim "all shown"; it offers a reload instead.
   */
  incomplete?: boolean;
};

export const EMPTY_PAGINATION: ListingPagination = {
  hasMore: false,
  nextCursor: null,
  nextOffset: null,
  total: null,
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
  const reportedMore = Boolean(page.has_more ?? page.hasMore);
  const hasMore = reportedMore && Boolean(cursor);
  return {
    hasMore,
    nextCursor: hasMore ? cursor : null,
    nextOffset: null,
    total: null,
    incomplete: reportedMore && !cursor,
  };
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
  const total =
    typeof input.totalFolders === "number" && typeof input.totalFiles === "number"
      ? input.totalFolders + input.totalFiles
      : null;
  return {
    hasMore,
    nextCursor: null,
    nextOffset: hasMore ? input.offset + input.limit : null,
    total,
  };
}

export type PaginationEndState =
  | { kind: "more"; loaded: number; total: number | null }
  | { kind: "all-shown"; loaded: number; total: number }
  | { kind: "incomplete"; loaded: number; total: number | null }
  | { kind: "empty"; loaded: 0; total: number | null };

/**
 * Footer state for a paginated listing: keep offering "+15" while has_more,
 * say "all shown" (with the total when known) only once truly exhausted,
 * and never claim completeness when the API stranded the remaining pages.
 */
export function paginationEndState(input: {
  pagination: ListingPagination;
  loadedCount: number;
}): PaginationEndState {
  const { pagination, loadedCount } = input;
  if (pagination.hasMore) {
    return { kind: "more", loaded: loadedCount, total: pagination.total ?? null };
  }
  if (pagination.incomplete) {
    return { kind: "incomplete", loaded: loadedCount, total: pagination.total ?? null };
  }
  if (loadedCount === 0) {
    return { kind: "empty", loaded: 0, total: pagination.total ?? null };
  }
  return {
    kind: "all-shown",
    loaded: loadedCount,
    total: pagination.total ?? loadedCount,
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
