import { mapM3uEntries } from '../../domain/catalog/map-m3u-content.js';
import { mapProprietaryCatalog } from '../../domain/catalog/map-proprietary-content.js';
import { mapXtreamCatalog } from '../../domain/catalog/map-xtream-content.js';
import {
  assembleCanonicalContent,
  type CanonicalDraft,
} from '../../domain/catalog/canonical-draft.js';
import {
  assertCatalogSourceRef,
  type CanonicalNormalizeResult,
  type CatalogSourceRef,
} from '../../domain/catalog/canonical-content.js';
import type { M3uEntry } from '../../domain/catalog/m3u-entry.js';
import type { ProprietaryCatalogSnapshot } from '../../domain/catalog/proprietary-catalog.js';
import type { XtreamCatalogSnapshot } from '../../domain/catalog/xtream-catalog.js';

export type CatalogNormalizeInput =
  | {
      readonly kind: 'm3u';
      readonly sourceId: string;
      readonly priority: number;
      readonly entries: readonly M3uEntry[];
    }
  | {
      readonly kind: 'xtream';
      readonly sourceId: string;
      readonly priority: number;
      readonly catalog: XtreamCatalogSnapshot;
    }
  | {
      readonly kind: 'proprietary';
      readonly sourceId: string;
      readonly priority: number;
      readonly catalog: ProprietaryCatalogSnapshot;
    };

/**
 * Maps M3U, Xtream, and proprietary payloads onto one canonical catalog.
 * Items that share an identity key collapse, including across sources.
 */
export class NormalizeCanonicalCatalog {
  execute(inputs: readonly CatalogNormalizeInput[]): CanonicalNormalizeResult {
    const drafts: CanonicalDraft[] = [];
    let skippedCount = 0;
    for (const input of inputs) {
      const ref = assertCatalogSourceRef({
        sourceId: input.sourceId,
        kind: input.kind,
        priority: input.priority,
      });
      const mapped = mapInput(ref, input);
      drafts.push(...mapped.drafts);
      skippedCount += mapped.skippedCount;
    }
    return {
      items: assembleCanonicalContent(drafts),
      skippedCount,
    };
  }
}

function mapInput(
  ref: CatalogSourceRef,
  input: CatalogNormalizeInput,
): { drafts: readonly CanonicalDraft[]; skippedCount: number } {
  switch (input.kind) {
    case 'm3u':
      return mapM3uEntries(ref, input.entries);
    case 'xtream':
      return mapXtreamCatalog(ref, input.catalog);
    case 'proprietary':
      return mapProprietaryCatalog(ref, input.catalog);
    default: {
      const unreachable: never = input;
      return unreachable;
    }
  }
}
