/**
 * Pages a concatenation of already-ordered sections (BE-054 search).
 * Sections are pulled lazily so a short page does not materialize the catalog.
 */
export function pageOrderedSections<T>(input: {
  readonly sections: readonly Iterable<T>[];
  readonly cursor: string | null;
  readonly limit: number;
  readonly contentId: (item: T) => string;
  readonly invalidCursor: () => Error;
}): { readonly items: T[]; readonly nextCursor: string | null } {
  const items: T[] = [];
  let skipping = input.cursor !== null;
  let foundCursor = input.cursor === null;
  let pending: T | null = null;

  for (const item of concatSections(input.sections)) {
    if (skipping) {
      if (input.contentId(item) === input.cursor) {
        skipping = false;
        foundCursor = true;
      }
      continue;
    }
    if (items.length < input.limit) {
      items.push(item);
      continue;
    }
    pending = item;
    break;
  }

  if (!foundCursor) {
    throw input.invalidCursor();
  }

  const last = items[items.length - 1];
  return {
    items,
    nextCursor:
      pending !== null && last !== undefined ? input.contentId(last) : null,
  };
}

function* concatSections<T>(sections: readonly Iterable<T>[]): Generator<T> {
  for (const section of sections) {
    yield* section;
  }
}
