import type { CatalogSourceRef } from './canonical-content.js';
import {
  collectDraft,
  createCanonicalDraft,
  type CanonicalDraft,
  type CatalogMapResult,
} from './canonical-draft.js';
import { normalizeDisplayText } from './display-text.js';
import type {
  XtreamCatalogSnapshot,
  XtreamCategory,
} from './xtream-catalog.js';

export function mapXtreamCatalog(
  ref: CatalogSourceRef,
  catalog: XtreamCatalogSnapshot,
): CatalogMapResult {
  const liveCategories = indexCategories(catalog.liveCategories);
  const vodCategories = indexCategories(catalog.vodCategories);
  const seriesCategories = indexCategories(catalog.seriesCategories);
  const drafts: CanonicalDraft[] = [];
  let skippedCount = 0;

  for (const stream of catalog.liveStreams) {
    const genres = genresFor(liveCategories, stream.categoryId);
    skippedCount += collectDraft(
      drafts,
      createCanonicalDraft({
        type: 'channel',
        title: stream.name,
        epgId: stream.epgChannelId,
        genres,
        poster: stream.streamIcon,
        providerItemId: stream.streamId,
        group: genres[0] ?? null,
        source: source(ref, stream.streamUrl),
      }),
    );
  }

  for (const stream of catalog.vodStreams) {
    skippedCount += collectDraft(
      drafts,
      createCanonicalDraft({
        type: 'vod_movie',
        title: stream.name,
        genres: genresFor(vodCategories, stream.categoryId),
        poster: stream.streamIcon,
        providerItemId: stream.streamId,
        source: source(ref, stream.streamUrl),
      }),
    );
  }

  for (const series of catalog.series) {
    skippedCount += collectDraft(
      drafts,
      createCanonicalDraft({
        type: 'vod_series',
        title: series.name,
        genres: genresFor(seriesCategories, series.categoryId),
        poster: series.cover,
        providerItemId: series.seriesId,
        source: source(ref, null),
      }),
    );
  }

  return { drafts, skippedCount };
}

function source(
  ref: CatalogSourceRef,
  streamUri: string | null,
): CanonicalDraft['source'] {
  return {
    sourceId: ref.sourceId,
    kind: ref.kind,
    streamUri,
    protocol: null,
    priority: ref.priority,
  };
}

function indexCategories(
  categories: readonly XtreamCategory[],
): ReadonlyMap<string, string> {
  const index = new Map<string, string>();
  for (const category of categories) {
    const id = category.categoryId.trim();
    const name = normalizeDisplayText(category.categoryName);
    if (id.length === 0 || name.length === 0 || index.has(id)) {
      continue;
    }
    index.set(id, name);
  }
  return index;
}

function genresFor(
  categories: ReadonlyMap<string, string>,
  categoryId: string | null,
): readonly string[] {
  if (categoryId === null) {
    return [];
  }
  const name = categories.get(categoryId.trim());
  return name === undefined ? [] : [name];
}
