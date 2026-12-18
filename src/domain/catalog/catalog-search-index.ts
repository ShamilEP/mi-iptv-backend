import { foldIdentityText } from './canonical-identity.js';

/**
 * Title + genre index for Home list pages and Search (BE-054).
 * Rows are ordered by folded title, then contentId. Genre buckets keep that
 * order so exact/prefix search can merge a page without sorting the catalog.
 */
export type TitleIdentity = {
  readonly contentId: string;
  readonly title: string;
  readonly genres: readonly string[];
};

export type SearchIndexedRow<T> = {
  readonly value: T;
  readonly foldedTitle: string;
};

export type CatalogSearchIndex<T extends TitleIdentity> = {
  readonly values: readonly T[];
  readonly rows: readonly SearchIndexedRow<T>[];
  readonly byGenre: ReadonlyMap<string, readonly number[]>;
  readonly byId: ReadonlyMap<string, T>;
};

export function compareTitleThenId<T extends TitleIdentity>(
  left: T,
  right: T,
): number {
  return (
    foldIdentityText(left.title).localeCompare(foldIdentityText(right.title)) ||
    left.contentId.localeCompare(right.contentId)
  );
}

export function buildCatalogSearchIndex<T extends TitleIdentity>(
  values: readonly T[],
  compare: (left: T, right: T) => number = compareTitleThenId,
): CatalogSearchIndex<T> {
  const sorted = [...values].sort(compare);
  const rows: SearchIndexedRow<T>[] = [];
  const byGenre = new Map<string, number[]>();
  const byId = new Map<string, T>();
  for (const value of sorted) {
    const rowIndex = rows.length;
    rows.push({
      value,
      foldedTitle: foldIdentityText(value.title),
    });
    byId.set(value.contentId, value);
    const seenGenres = new Set<string>();
    for (const genre of value.genres) {
      const folded = foldIdentityText(genre);
      if (folded.length === 0 || seenGenres.has(folded)) {
        continue;
      }
      seenGenres.add(folded);
      const bucket = byGenre.get(folded);
      if (bucket === undefined) {
        byGenre.set(folded, [rowIndex]);
      } else {
        bucket.push(rowIndex);
      }
    }
  }
  return { values: sorted, rows, byGenre, byId };
}

/**
 * Yields matches in search order: exact (title or genre), then prefix,
 * each group by folded title / contentId. Lazy — callers can stop after a page.
 */
export function* iterateIndexedSearch<T extends TitleIdentity>(
  index: CatalogSearchIndex<T>,
  foldedQuery: string,
): Generator<T> {
  const emitted = new Set<string>();
  yield* mergeRowIndexes(index, exactPulls(index, foldedQuery), emitted);
  yield* mergeRowIndexes(index, prefixPulls(index, foldedQuery), emitted);
}

export function pageSortedValues<T extends TitleIdentity>(input: {
  readonly values: readonly T[];
  readonly cursor: string | null;
  readonly limit: number;
  readonly matches: (row: T) => boolean;
  readonly compare: (left: T, right: T) => number;
  readonly findById: (contentId: string) => T | undefined;
  readonly invalidCursor: () => Error;
}): { readonly items: T[]; readonly nextCursor: string | null } {
  let start = 0;
  if (input.cursor !== null) {
    const cursorRow = input.findById(input.cursor);
    if (cursorRow === undefined || !input.matches(cursorRow)) {
      throw input.invalidCursor();
    }
    start = upperBound(input.values, cursorRow, input.compare);
  }

  const items: T[] = [];
  let index = start;
  for (
    ;
    index < input.values.length && items.length < input.limit;
    index += 1
  ) {
    const row = input.values[index];
    if (row !== undefined && input.matches(row)) {
      items.push(row);
    }
  }

  let hasMore = false;
  for (; index < input.values.length; index += 1) {
    const row = input.values[index];
    if (row !== undefined && input.matches(row)) {
      hasMore = true;
      break;
    }
  }

  const last = items[items.length - 1];
  return {
    items,
    nextCursor: hasMore && last !== undefined ? last.contentId : null,
  };
}

type RowPull = () => number | null;

function* mergeRowIndexes<T extends TitleIdentity>(
  index: CatalogSearchIndex<T>,
  pulls: readonly RowPull[],
  emitted: Set<string>,
): Generator<T> {
  const heads: { rowIndex: number; pull: RowPull }[] = [];
  for (const pull of pulls) {
    const rowIndex = pull();
    if (rowIndex !== null) {
      heads.push({ rowIndex, pull });
    }
  }
  while (heads.length > 0) {
    let best = 0;
    for (let i = 1; i < heads.length; i += 1) {
      const head = heads[i];
      const bestHead = heads[best];
      if (
        head !== undefined &&
        bestHead !== undefined &&
        head.rowIndex < bestHead.rowIndex
      ) {
        best = i;
      }
    }
    const head = heads[best];
    if (head === undefined) {
      break;
    }
    const row = index.rows[head.rowIndex];
    if (row !== undefined && !emitted.has(row.value.contentId)) {
      emitted.add(row.value.contentId);
      yield row.value;
    }
    const next = head.pull();
    if (next === null) {
      heads.splice(best, 1);
    } else {
      head.rowIndex = next;
    }
  }
}

function exactPulls<T extends TitleIdentity>(
  index: CatalogSearchIndex<T>,
  foldedQuery: string,
): RowPull[] {
  const pulls: RowPull[] = [];
  const title = equalTitlePull(index.rows, foldedQuery);
  if (title !== null) {
    pulls.push(title);
  }
  for (const [genre, list] of index.byGenre) {
    if (genre === foldedQuery && list.length > 0) {
      pulls.push(listPull(list));
    }
  }
  return pulls;
}

function prefixPulls<T extends TitleIdentity>(
  index: CatalogSearchIndex<T>,
  foldedQuery: string,
): RowPull[] {
  const pulls: RowPull[] = [];
  const title = prefixTitlePull(index.rows, foldedQuery);
  if (title !== null) {
    pulls.push(title);
  }
  for (const [genre, list] of index.byGenre) {
    if (
      genre !== foldedQuery &&
      genre.startsWith(foldedQuery) &&
      list.length > 0
    ) {
      pulls.push(listPull(list));
    }
  }
  return pulls;
}

function equalTitlePull(
  rows: readonly SearchIndexedRow<unknown>[],
  foldedQuery: string,
): RowPull | null {
  let index = lowerBoundTitle(rows, foldedQuery);
  if (
    index >= rows.length ||
    rows[index]?.foldedTitle.localeCompare(foldedQuery) !== 0
  ) {
    return null;
  }
  return () => {
    if (
      index >= rows.length ||
      rows[index]?.foldedTitle.localeCompare(foldedQuery) !== 0
    ) {
      return null;
    }
    const current = index;
    index += 1;
    return current;
  };
}

function prefixTitlePull(
  rows: readonly SearchIndexedRow<unknown>[],
  foldedQuery: string,
): RowPull | null {
  let index = lowerBoundTitle(rows, foldedQuery);
  while (
    index < rows.length &&
    rows[index]?.foldedTitle.localeCompare(foldedQuery) === 0
  ) {
    index += 1;
  }
  if (
    index >= rows.length ||
    !rows[index]?.foldedTitle.startsWith(foldedQuery)
  ) {
    return null;
  }
  return () => {
    if (
      index >= rows.length ||
      !rows[index]?.foldedTitle.startsWith(foldedQuery)
    ) {
      return null;
    }
    const current = index;
    index += 1;
    return current;
  };
}

function listPull(list: readonly number[]): RowPull {
  let index = 0;
  return () => {
    if (index >= list.length) {
      return null;
    }
    const current = list[index];
    index += 1;
    return current ?? null;
  };
}

function lowerBoundTitle(
  rows: readonly SearchIndexedRow<unknown>[],
  foldedQuery: string,
): number {
  let lo = 0;
  let hi = rows.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    const folded = rows[mid]?.foldedTitle ?? '';
    if (folded.localeCompare(foldedQuery) < 0) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  return lo;
}

function upperBound<T>(
  values: readonly T[],
  cursor: T,
  compare: (left: T, right: T) => number,
): number {
  let lo = 0;
  let hi = values.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    const row = values[mid];
    if (row !== undefined && compare(row, cursor) <= 0) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  return lo;
}
