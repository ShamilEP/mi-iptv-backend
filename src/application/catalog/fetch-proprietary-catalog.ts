import type { ProprietaryCatalogSnapshot } from '../../domain/catalog/proprietary-catalog.js';
import type {
  ProprietaryCatalogClient,
  ProprietaryCatalogCredentials,
} from '../ports/proprietary-catalog-client.js';

/**
 * Application entry for the proprietary catalog provider (BE-046).
 */
export class FetchProprietaryCatalog {
  constructor(private readonly client: ProprietaryCatalogClient) {}

  execute(
    credentials: ProprietaryCatalogCredentials,
  ): Promise<ProprietaryCatalogSnapshot> {
    return this.client.fetchCatalog(credentials);
  }
}
