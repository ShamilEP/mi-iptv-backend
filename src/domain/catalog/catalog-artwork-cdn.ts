/**
 * Artwork CDN URL contract (INF-031 / BE-053).
 * Path: `/artwork/{contentId}/{variant}.{ext}` under the CloudFront base URL.
 */

export type CatalogArtworkVariant = 'thumb' | 'poster' | 'banner';

export type CatalogArtworkCdnConfig = {
  /** CloudFront (or mock) origin hostname with scheme; null disables rewrite. */
  readonly baseUrl: string | null;
  /** Preferred extension when emitting CDN paths (INF-031 prefers webp). */
  readonly extension: 'webp' | 'jpg';
};

export const DEFAULT_ARTWORK_CDN_EXTENSION = 'webp' as const;

/**
 * When `baseUrl` is set, rewrite poster/banner to pre-generated CDN variants.
 * When unset (Sprint 0 local), pass through source URLs unchanged.
 */
export function resolveCatalogArtworkUrl(input: {
  readonly contentId: string;
  readonly variant: CatalogArtworkVariant;
  readonly sourceUrl: string | null;
  readonly cdn: CatalogArtworkCdnConfig;
}): string | null {
  const base = input.cdn.baseUrl?.trim() ?? '';
  if (base.length === 0) {
    return input.sourceUrl;
  }
  if (input.sourceUrl === null || input.sourceUrl.trim() === '') {
    return null;
  }
  const contentId = input.contentId.trim();
  if (contentId.length === 0) {
    return input.sourceUrl;
  }
  const root = base.replace(/\/+$/, '');
  const ext = input.cdn.extension;
  return `${root}/artwork/${encodeURIComponent(contentId)}/${input.variant}.${ext}`;
}

export function rewriteCatalogArtwork(input: {
  readonly contentId: string;
  readonly artwork: {
    readonly poster: string | null;
    readonly banner: string | null;
  };
  readonly cdn: CatalogArtworkCdnConfig;
}): { readonly poster: string | null; readonly banner: string | null } {
  return {
    poster: resolveCatalogArtworkUrl({
      contentId: input.contentId,
      variant: 'poster',
      sourceUrl: input.artwork.poster,
      cdn: input.cdn,
    }),
    banner: resolveCatalogArtworkUrl({
      contentId: input.contentId,
      variant: 'banner',
      sourceUrl: input.artwork.banner,
      cdn: input.cdn,
    }),
  };
}
