import type {
  ProprietaryAuthSnapshot,
  ProprietaryCatalogSnapshot,
  ProprietaryChannel,
  ProprietaryMovie,
  ProprietarySeries,
} from '../../domain/catalog/proprietary-catalog.js';

/**
 * Credentials for the proprietary catalog provider.
 * Never log `accessToken`.
 */
export type ProprietaryCatalogCredentials = {
  readonly baseUrl: string;
  readonly accessToken: string;
};

/**
 * Client for the frozen proprietary catalog API (BE-046 / PRD-002).
 * Implementations must send the bearer token only in the Authorization header
 * and must not follow redirects with that header attached.
 */
export interface ProprietaryCatalogClient {
  authenticate(
    credentials: ProprietaryCatalogCredentials,
  ): Promise<ProprietaryAuthSnapshot>;

  fetchChannels(
    credentials: ProprietaryCatalogCredentials,
  ): Promise<readonly ProprietaryChannel[]>;

  fetchMovies(
    credentials: ProprietaryCatalogCredentials,
  ): Promise<readonly ProprietaryMovie[]>;

  fetchSeries(
    credentials: ProprietaryCatalogCredentials,
  ): Promise<readonly ProprietarySeries[]>;

  /**
   * Authenticate, then walk channel, movie, and series pages in order.
   */
  fetchCatalog(
    credentials: ProprietaryCatalogCredentials,
  ): Promise<ProprietaryCatalogSnapshot>;
}
