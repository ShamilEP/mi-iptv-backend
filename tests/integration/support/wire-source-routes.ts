import { NormalizeCanonicalCatalog } from '../../../src/application/catalog/normalize-canonical-catalog.js';
import { FetchXtreamCatalog } from '../../../src/application/catalog/fetch-xtream-catalog.js';
import { ParseM3uPlaylist } from '../../../src/application/catalog/parse-m3u-playlist.js';
import { RefreshSourceCatalog } from '../../../src/application/catalog/refresh-source-catalog.js';
import type { AccountSyncClock } from '../../../src/application/ports/account-sync-clock.js';
import type { HttpRoute } from '../../../src/application/ports/http-server.js';
import type { SourceCredentialCipher } from '../../../src/application/ports/source-credential-cipher.js';
import type { SourceRepository } from '../../../src/application/ports/source-repository.js';
import { CreateSource } from '../../../src/application/sources/create-source.js';
import { DeleteSource } from '../../../src/application/sources/delete-source.js';
import { FetchSourceUrlSafely } from '../../../src/application/sources/fetch-source-url-safely.js';
import { ListSources } from '../../../src/application/sources/list-sources.js';
import { TestSource } from '../../../src/application/sources/test-source.js';
import { UpdateSource } from '../../../src/application/sources/update-source.js';
import { ValidateSourceUrl } from '../../../src/application/sources/validate-source-url.js';
import type { NotifySyncStateChanged } from '../../../src/application/sync/notify-sync-state-changed.js';
import { loadM3uParserLimits } from '../../../src/config/m3u-parser.js';
import { loadSourceCircuitBreakerLimits } from '../../../src/config/source-circuit-breaker.js';
import { loadSourceHttpGuardConfig } from '../../../src/config/source-http-guard.js';
import { HttpXtreamCodesClient } from '../../../src/infrastructure/catalog/http-xtream-codes-client.js';
import { IsolatedM3uPlaylistParser } from '../../../src/infrastructure/catalog/isolated-m3u-playlist-parser.js';
import { CircuitBreakingSourceHttpClient } from '../../../src/infrastructure/http/circuit-breaking-source-http-client.js';
import { NodeSourceHttpClient } from '../../../src/infrastructure/http/node-source-http-client.js';
import { InMemoryCatalogChannelRepository } from '../../../src/infrastructure/persistence/in-memory-catalog-channel-repository.js';
import { InMemoryCatalogItemRepository } from '../../../src/infrastructure/persistence/in-memory-catalog-item-repository.js';
import { InMemorySourceCircuitBreaker } from '../../../src/infrastructure/resilience/in-memory-source-circuit-breaker.js';
import { createSourcesRoutes } from '../../../src/presentation/http/routes/sources-routes.js';
import { AllowingDns } from '../../helpers/allowing-dns.js';

/**
 * Real source routes. DNS is stubbed so CI does not depend on public resolvers.
 * Catalog refresh is constructed for the route table and is not scheduled.
 */
export function wireSourceRoutes(input: {
  readonly sources: SourceRepository;
  readonly cipher: SourceCredentialCipher;
  readonly syncClock: AccountSyncClock;
  readonly notifyStateChanged: NotifySyncStateChanged;
}): readonly HttpRoute[] {
  const guard = loadSourceHttpGuardConfig({});
  const m3uLimits = loadM3uParserLimits({});
  const circuit = new InMemorySourceCircuitBreaker(
    loadSourceCircuitBreakerLimits({}),
  );
  const validateSourceUrl = new ValidateSourceUrl(new AllowingDns());
  const http = new CircuitBreakingSourceHttpClient(
    new NodeSourceHttpClient(),
    circuit,
  );
  const fetchSourceUrlSafely = new FetchSourceUrlSafely(
    validateSourceUrl,
    http,
    guard,
  );
  const parseM3uPlaylist = new ParseM3uPlaylist(
    new IsolatedM3uPlaylistParser(m3uLimits),
    m3uLimits,
  );
  const xtream = new HttpXtreamCodesClient(fetchSourceUrlSafely);
  const channels = new InMemoryCatalogChannelRepository();
  const items = new InMemoryCatalogItemRepository();

  return createSourcesRoutes({
    listSources: new ListSources(input.sources),
    createSource: new CreateSource(
      input.sources,
      input.cipher,
      input.syncClock,
      validateSourceUrl,
      input.notifyStateChanged,
    ),
    updateSource: new UpdateSource(
      input.sources,
      input.cipher,
      input.syncClock,
      validateSourceUrl,
      input.notifyStateChanged,
    ),
    deleteSource: new DeleteSource(
      input.sources,
      input.syncClock,
      input.notifyStateChanged,
    ),
    testSource: new TestSource(
      input.sources,
      input.cipher,
      fetchSourceUrlSafely,
      parseM3uPlaylist,
      xtream,
      guard.timeoutMs,
    ),
    refreshSourceCatalog: new RefreshSourceCatalog(
      input.sources,
      input.cipher,
      fetchSourceUrlSafely,
      parseM3uPlaylist,
      new FetchXtreamCatalog(xtream),
      new NormalizeCanonicalCatalog(),
      channels,
      items,
      input.syncClock,
      guard.timeoutMs,
    ),
  });
}
