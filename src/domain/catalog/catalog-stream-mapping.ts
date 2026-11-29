import type {
  CanonicalContentSource,
  CanonicalStreamProtocol,
} from './canonical-content.js';

/**
 * Stream binding stored on a catalog item (BE-048 / US-04).
 * Ordered by `priority` (account source preference) then `streamPriority`
 * (tie-break inside the same source). URIs stay off this type — resolved
 * at play time. `protocol` may be null for series containers / unknown
 * containers so source membership filters still work (BE-051).
 */
export type CatalogStreamBinding = {
  readonly sourceId: string;
  readonly protocol: CanonicalStreamProtocol | null;
  /** Account source priority — lower is preferred (OpenAPI `priority`). */
  readonly priority: number;
  /** Within-source order when one source exposes several bindings. */
  readonly streamPriority: number;
};

/** Playable failover ref — protocol is always set. */
export type CatalogStreamRef = CatalogStreamBinding & {
  readonly protocol: CanonicalStreamProtocol;
};

/**
 * Map canonical `sources[]` onto ordered stream bindings (including
 * non-playable series / unknown-protocol rows for source membership).
 */
export function streamBindingsFromCanonicalSources(
  sources: readonly CanonicalContentSource[],
): CatalogStreamBinding[] {
  const perSourceCounts = new Map<string, number>();
  const drafts: CatalogStreamBinding[] = [];
  for (const source of sources) {
    const streamPriority = perSourceCounts.get(source.sourceId) ?? 0;
    perSourceCounts.set(source.sourceId, streamPriority + 1);
    drafts.push({
      sourceId: source.sourceId,
      protocol: source.protocol,
      priority: source.priority,
      streamPriority,
    });
  }
  return mergeOrderedStreamBindings(drafts);
}

/** Playable-only ordered refs for failover / OpenAPI `CatalogStreamRef`. */
export function playableOrderedStreamRefs(
  bindings: readonly CatalogStreamBinding[],
): CatalogStreamRef[] {
  return mergeOrderedStreamBindings(bindings).filter(isPlayableStreamRef);
}

/**
 * Union stream bindings for one content id (account ∪ shared providers).
 * Dedupes on sourceId + protocol, keeping the better priority pair.
 */
export function mergeOrderedStreamBindings(
  ...groups: readonly (readonly CatalogStreamBinding[])[]
): CatalogStreamBinding[] {
  const best = new Map<string, CatalogStreamBinding>();
  for (const group of groups) {
    for (const stream of group) {
      const key = streamBindingKey(stream);
      const existing = best.get(key);
      if (
        existing === undefined ||
        compareStreamBindings(stream, existing) < 0
      ) {
        best.set(key, stream);
      }
    }
  }
  return [...best.values()].sort(compareStreamBindings);
}

/** @deprecated Use mergeOrderedStreamBindings — kept as a clear alias. */
export const mergeOrderedStreamRefs = mergeOrderedStreamBindings;

export function compareStreamBindings(
  left: CatalogStreamBinding,
  right: CatalogStreamBinding,
): number {
  return (
    left.priority - right.priority ||
    left.streamPriority - right.streamPriority ||
    left.sourceId.localeCompare(right.sourceId) ||
    (left.protocol ?? '').localeCompare(right.protocol ?? '')
  );
}

function isPlayableStreamRef(
  stream: CatalogStreamBinding,
): stream is CatalogStreamRef {
  return stream.protocol !== null;
}

function streamBindingKey(stream: CatalogStreamBinding): string {
  return `${stream.sourceId}\u0000${stream.protocol ?? ''}`;
}
