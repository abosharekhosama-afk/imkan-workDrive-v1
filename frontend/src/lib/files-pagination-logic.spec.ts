import test from "node:test";
import assert from "node:assert/strict";
import {
  FILES_INITIAL_PAGE_SIZE,
  FILES_NEXT_PAGE_SIZE,
  appendPageItems,
  firstPageForCache,
  paginationEndState,
  paginationFromListingPage,
  paginationFromSearchPage,
  shouldLoadMore,
} from "./files-pagination-logic.ts";

test("owner spec: first page 30, scroll pages of 15", () => {
  assert.equal(FILES_INITIAL_PAGE_SIZE, 30);
  assert.equal(FILES_NEXT_PAGE_SIZE, 15);
});

test("listing page normalises has_more/next_cursor and requires a cursor", () => {
  assert.deepEqual(
    paginationFromListingPage({ has_more: true, next_cursor: "file:f30" }),
    { hasMore: true, nextCursor: "file:f30", nextOffset: null, total: null, incomplete: false },
  );
  assert.deepEqual(
    paginationFromListingPage({ has_more: false, next_cursor: null }),
    { hasMore: false, nextCursor: null, nextOffset: null, total: null, incomplete: false },
  );
  // has_more without a cursor cannot be paged: stop instead of looping,
  // and flag it incomplete so the UI never claims "all shown".
  const stranded = paginationFromListingPage({ has_more: true });
  assert.equal(stranded.hasMore, false);
  assert.equal(stranded.incomplete, true);
});

test("search pages advance by offset 30 then 15 until totals are covered", () => {
  const first = paginationFromSearchPage({
    offset: 0, limit: 30, returnedFolders: 2, returnedFiles: 30,
    totalFolders: 2, totalFiles: 50,
  });
  assert.deepEqual(first, { hasMore: true, nextCursor: null, nextOffset: 30, total: 52 });
  const second = paginationFromSearchPage({
    offset: 30, limit: 15, returnedFolders: 0, returnedFiles: 15,
    totalFolders: 2, totalFiles: 50,
  });
  assert.equal(second.nextOffset, 45);
  const last = paginationFromSearchPage({
    offset: 45, limit: 15, returnedFolders: 0, returnedFiles: 5,
    totalFolders: 2, totalFiles: 50,
  });
  assert.equal(last.hasMore, false);
  assert.equal(last.nextOffset, null);
});

test("shouldLoadMore blocks while loading or when exhausted", () => {
  const more = { hasMore: true, nextCursor: "file:x", nextOffset: null };
  assert.equal(shouldLoadMore({ pagination: more, loading: false, loadingMore: false }), true);
  assert.equal(shouldLoadMore({ pagination: more, loading: true, loadingMore: false }), false);
  assert.equal(shouldLoadMore({ pagination: more, loading: false, loadingMore: true }), false);
  assert.equal(
    shouldLoadMore({ pagination: { hasMore: false, nextCursor: null, nextOffset: null }, loading: false, loadingMore: false }),
    false,
  );
});

test("appendPageItems appends in order and drops duplicate ids", () => {
  const current = [{ id: "a" }, { id: "b" }];
  assert.deepEqual(
    appendPageItems(current, [{ id: "b" }, { id: "c" }, { id: "d" }]).map((i) => i.id),
    ["a", "b", "c", "d"],
  );
  assert.equal(appendPageItems(current, []), current);
  assert.equal(appendPageItems(current, [{ id: "a" }]), current);
});

test("cache keeps only the first page, never appended rows", () => {
  const folders = Array.from({ length: 40 }, (_, i) => ({ id: `d${i}` }));
  const files = Array.from({ length: 45 }, (_, i) => ({ id: `f${i}` }));
  const cached = firstPageForCache({ folders, files, name: "x" });
  assert.equal(cached.folders.length, 30);
  assert.equal(cached.files.length, 30);
  assert.equal(cached.name, "x");
});

test("paginationEndState: more / all-shown with total / incomplete / empty", () => {
  assert.deepEqual(
    paginationEndState({
      pagination: { hasMore: true, nextCursor: "file:x", nextOffset: null, total: null },
      loadedCount: 30,
    }),
    { kind: "more", loaded: 30, total: null },
  );
  // Exhausted listing without a reported total: loaded count is the total.
  assert.deepEqual(
    paginationEndState({
      pagination: { hasMore: false, nextCursor: null, nextOffset: null, total: null },
      loadedCount: 47,
    }),
    { kind: "all-shown", loaded: 47, total: 47 },
  );
  // Search reports a total across pages.
  assert.deepEqual(
    paginationEndState({
      pagination: { hasMore: false, nextCursor: null, nextOffset: null, total: 52 },
      loadedCount: 52,
    }),
    { kind: "all-shown", loaded: 52, total: 52 },
  );
  assert.equal(
    paginationEndState({
      pagination: paginationFromListingPage({ has_more: true }),
      loadedCount: 30,
    }).kind,
    "incomplete",
  );
  assert.equal(
    paginationEndState({
      pagination: { hasMore: false, nextCursor: null, nextOffset: null, total: null },
      loadedCount: 0,
    }).kind,
    "empty",
  );
});
