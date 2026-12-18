import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { describe, it } from 'node:test';
import { PROPRIETARY_CATALOG_ACCEPT } from '../../src/domain/catalog/proprietary-catalog-contract.js';
import {
  loadQaPlaylist,
  loadQaProprietaryCatalogFixture,
  loadQaSourceManifest,
} from '../../scripts/qa/load-qa-fixtures.js';
import { createQaIptvSourcesListener } from '../../scripts/qa/mock-iptv-sources-server.js';
import { createQaProprietaryCatalogListener } from '../../scripts/qa/mock-proprietary-catalog-server.js';
import { createQaMocksListener } from '../../scripts/serve-qa-mocks.js';

async function withServer(
  listener: ReturnType<typeof createQaMocksListener>,
  run: (baseUrl: string) => Promise<void>,
): Promise<void> {
  const server = createServer(listener);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    await run(baseUrl);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
}

describe('INF-011 QA mocks', () => {
  it('loads test M3U fixtures and sources manifest', () => {
    const small = loadQaPlaylist('small.m3u');
    assert.match(small, /#EXTM3U/);
    assert.match(small, /QA News One/);

    const mixed = loadQaPlaylist('mixed-groups.m3u');
    assert.match(mixed, /group-title="Kids"/);

    const manifest = loadQaSourceManifest();
    assert.equal(manifest.environment, 'qa');
    assert.ok(manifest.sources.some((s) => s.type === 'm3u'));
    assert.ok(manifest.sources.some((s) => s.type === 'proprietary'));

    const catalog = loadQaProprietaryCatalogFixture();
    assert.equal(catalog.apiVersion, '1');
    assert.ok(catalog.channels.length >= 1);
    assert.ok(catalog.movies.length >= 1);
    assert.ok(catalog.series.length >= 1);
  });

  it('serves playlists and manifest from the IPTV sources mock', async () => {
    await withServer(createQaIptvSourcesListener(), async (baseUrl) => {
      const health = await fetch(`${baseUrl}/health`);
      assert.equal(health.status, 200);

      const manifest = await fetch(`${baseUrl}/sources`);
      assert.equal(manifest.status, 200);
      const body = (await manifest.json()) as { environment: string };
      assert.equal(body.environment, 'qa');

      const playlist = await fetch(`${baseUrl}/playlists/small.m3u`);
      assert.equal(playlist.status, 200);
      const text = await playlist.text();
      assert.match(text, /#EXTINF/);
    });
  });

  it('serves the proprietary catalog contract via the QA mock provider', async () => {
    const fixture = loadQaProprietaryCatalogFixture();
    await withServer(
      createQaProprietaryCatalogListener(fixture, fixture.defaultAccessToken),
      async (baseUrl) => {
        const unauthorized = await fetch(`${baseUrl}/v1/session`, {
          headers: { Accept: PROPRIETARY_CATALOG_ACCEPT },
        });
        assert.equal(unauthorized.status, 401);

        const headers = {
          Authorization: `Bearer ${fixture.defaultAccessToken}`,
          Accept: PROPRIETARY_CATALOG_ACCEPT,
        };
        const session = await fetch(`${baseUrl}/v1/session`, { headers });
        assert.equal(session.status, 200);
        const sessionBody = (await session.json()) as {
          apiVersion: string;
          authenticated: boolean;
        };
        assert.equal(sessionBody.apiVersion, '1');
        assert.equal(sessionBody.authenticated, true);

        const channels = await fetch(`${baseUrl}/v1/channels?page=1&pageSize=10`, {
          headers,
        });
        assert.equal(channels.status, 200);
        const channelBody = (await channels.json()) as {
          items: { id: string }[];
        };
        assert.ok(channelBody.items.some((item) => item.id === 'qa-ch-news'));
      },
    );
  });

  it('combines sources and catalog on one QA mocks listener', async () => {
    await withServer(createQaMocksListener(), async (baseUrl) => {
      const health = await fetch(`${baseUrl}/health`);
      assert.equal(health.status, 200);
      const healthBody = (await health.json()) as {
        service: string;
        components: string[];
      };
      assert.equal(healthBody.service, 'qa-mocks');
      assert.deepEqual(healthBody.components, [
        'iptv-sources',
        'proprietary-catalog',
      ]);

      const playlist = await fetch(`${baseUrl}/playlists/mixed-groups.m3u`);
      assert.equal(playlist.status, 200);

      const fixture = loadQaProprietaryCatalogFixture();
      const movies = await fetch(`${baseUrl}/v1/movies?page=1&pageSize=5`, {
        headers: {
          Authorization: `Bearer ${fixture.defaultAccessToken}`,
          Accept: PROPRIETARY_CATALOG_ACCEPT,
        },
      });
      assert.equal(movies.status, 200);
      const movieBody = (await movies.json()) as { items: { id: string }[] };
      assert.ok(movieBody.items.some((item) => item.id === 'qa-movie-1'));
    });
  });
});
