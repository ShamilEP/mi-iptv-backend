import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { bootCoreApi, type IntegrationApi } from './support/boot-core-api.js';

const databaseUrl = process.env.DATABASE_URL?.trim() ?? '';
const redisUrl = process.env.REDIS_URL?.trim() ?? '';
const containersReady = databaseUrl.length > 0 && redisUrl.length > 0;

const PASSWORD = 'Playlist-9!';
const SOURCE_SECRET = 'secret-pass-9!';

test(
  'BE-121 auth, sources, sync, and devices persist in Postgres and Redis',
  {
    skip: containersReady
      ? false
      : 'Set DATABASE_URL and REDIS_URL (CI service containers)',
  },
  async () => {
    const api = await bootCoreApi({ databaseUrl, redisUrl });
    try {
      await exerciseCoreEndpoints(api);
    } finally {
      await api.close();
    }
  },
);

async function exerciseCoreEndpoints(api: IntegrationApi): Promise<void> {
  const clientIp = `198.51.100.${1 + Math.floor(Math.random() * 250)}`;
  const email = `be121-${randomUUID()}@example.com`;
  const deviceId = randomUUID();
  const http = jsonClient(api.baseUrl, clientIp);

  const registered = await http('POST', '/api/v1/auth/register', {
    body: { email, password: PASSWORD, deviceId },
  });
  assertStatus(registered, 201);
  const accountId = readString(registered.json, 'accountId');
  assert.equal(readString(registered.json, 'accessToken').split('.').length, 3);
  assert.equal(typeof readString(registered.json, 'refreshToken'), 'string');
  assert.equal(
    JSON.stringify(registered.json).includes(PASSWORD),
    false,
    'register response must not echo the password',
  );

  const account = await api.db.query<{ email: string; password_hash: string }>(
    `SELECT email::text AS email, password_hash
       FROM app.accounts WHERE id = $1::uuid`,
    [accountId],
  );
  assert.equal(account.rows[0]?.email, email);
  assert.match(account.rows[0]?.password_hash ?? '', /^\$argon2id\$/);

  const profile = await api.db.query<{ id: string }>(
    `SELECT id FROM app.profiles
      WHERE account_id = $1::uuid AND is_default`,
    [accountId],
  );
  const profileId = profile.rows[0]?.id;
  assert.equal(typeof profileId, 'string');

  const registerHits = await api.redis.get(`rl:register:ip:${clientIp}`);
  assert.equal(registerHits, '1');

  const loggedIn = await http('POST', '/api/v1/auth/login', {
    body: { email, password: PASSWORD, deviceId },
  });
  assertStatus(loggedIn, 200);

  const refreshed = await http('POST', '/api/v1/auth/refresh', {
    body: { refreshToken: readString(loggedIn.json, 'refreshToken') },
  });
  assertStatus(refreshed, 200);
  const sessionToken = readString(refreshed.json, 'accessToken');

  const tv = await http('POST', '/api/v1/devices/register', {
    token: sessionToken,
    body: {
      deviceType: 'tv',
      platform: 'android_tv',
      name: 'Living room',
    },
  });
  assertStatus(tv, 201);
  const tvId = readString(tv.json, 'id');
  assert.equal(readString(tv.json, 'deviceType'), 'tv');

  const listedDevices = await http('GET', '/api/v1/devices', {
    token: sessionToken,
  });
  assertStatus(listedDevices, 200);
  const deviceItems = readItems(listedDevices.json);
  assert.equal(
    deviceItems.some((item) => item['id'] === tvId),
    true,
  );
  const storedTv = await api.db.query<{
    device_type: string;
    platform: string;
  }>(
    `SELECT device_type, platform FROM app.devices
      WHERE account_id = $1::uuid AND id = $2::uuid`,
    [accountId, tvId],
  );
  assert.equal(storedTv.rows[0]?.device_type, 'tv');
  assert.equal(storedTv.rows[0]?.platform, 'android_tv');

  const createdSource = await http('POST', '/api/v1/sources', {
    token: sessionToken,
    body: {
      kind: 'm3u',
      name: 'Integration playlist',
      uriRef: 'https://example.com/playlist.m3u',
      credentials: { username: 'viewer', password: SOURCE_SECRET },
    },
  });
  assertStatus(createdSource, 201);
  const sourceBody = JSON.stringify(createdSource.json);
  assert.equal(sourceBody.includes(SOURCE_SECRET), false);
  assert.equal(readField(createdSource.json, 'password'), null);
  assert.equal(readField(createdSource.json, 'credentialsConfigured'), true);

  const listedSources = await http('GET', '/api/v1/sources', {
    token: sessionToken,
  });
  assertStatus(listedSources, 200);
  assert.equal(
    JSON.stringify(listedSources.json).includes(SOURCE_SECRET),
    false,
  );

  const storedSource = await api.db.query<{
    credentials_encrypted: Uint8Array | null;
    uri_enc: Uint8Array | null;
  }>(
    `SELECT credentials_encrypted, uri_enc
       FROM app.user_sources
      WHERE account_id = $1::uuid AND deleted_at IS NULL`,
    [accountId],
  );
  const ciphertext = storedSource.rows[0]?.credentials_encrypted;
  const uriEnc = storedSource.rows[0]?.uri_enc;
  assert.ok(ciphertext !== null && ciphertext !== undefined);
  assert.ok(ciphertext.byteLength > 16);
  assert.equal(
    Buffer.from(ciphertext).toString('utf8').includes(SOURCE_SECRET),
    false,
  );
  assert.ok(uriEnc !== null && uriEnc !== undefined && uriEnc.byteLength > 16);

  const contentId = randomUUID();
  await api.db.query(
    `INSERT INTO app.catalog_items (id, account_id, item_key, type, title)
     VALUES ($1::uuid, $2::uuid, $3, 'movie', 'Integration movie')`,
    [contentId, accountId, `be121:${contentId}`],
  );

  const playback = await http('POST', '/api/v1/sync/playback-state', {
    token: sessionToken,
    headers: {
      'x-profile-id': profileId ?? '',
      'x-device-id': tvId,
    },
    body: {
      clientEventId: randomUUID(),
      contentId,
      position: 125,
      completed: false,
      syncVersion: 0,
    },
  });
  assertStatus(playback, 200);
  assert.equal(readField(playback.json, 'accepted'), true);

  const history = await http('GET', '/api/v1/sync/playback-history', {
    token: sessionToken,
    headers: { 'x-profile-id': profileId ?? '' },
  });
  assertStatus(history, 200);
  const historyItems = readItems(history.json);
  assert.equal(
    historyItems.some(
      (item) => item['contentId'] === contentId && item['positionSec'] === 125,
    ),
    true,
  );

  const storedPlayback = await api.db.query<{ position_sec: number }>(
    `SELECT position_sec FROM app.playback_states
      WHERE account_id = $1::uuid AND content_id = $2::uuid`,
    [accountId, contentId],
  );
  assert.equal(storedPlayback.rows[0]?.position_sec, 125);

  const loggedOut = await http('POST', '/api/v1/auth/logout', {
    token: sessionToken,
    body: {},
  });
  assertStatus(loggedOut, 200);
  const jti = readJti(sessionToken);
  assert.equal(await api.redis.get(`jwt:deny:${jti}`), '1');

  const revoked = await api.db.query<{ revoked: string }>(
    `SELECT count(*)::text AS revoked
       FROM app.refresh_tokens
      WHERE account_id = $1::uuid AND revoked_at IS NOT NULL`,
    [accountId],
  );
  assert.ok(Number(revoked.rows[0]?.revoked ?? '0') >= 1);
}

function jsonClient(baseUrl: string, clientIp: string) {
  return async function request(
    method: string,
    path: string,
    options?: {
      readonly token?: string;
      readonly body?: unknown;
      readonly headers?: Readonly<Record<string, string>>;
    },
  ): Promise<{ readonly status: number; readonly json: unknown }> {
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      'x-forwarded-for': clientIp,
      ...(options?.headers ?? {}),
    };
    if (options?.token !== undefined) {
      headers.authorization = `Bearer ${options.token}`;
    }
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      ...(options?.body === undefined
        ? {}
        : { body: JSON.stringify(options.body) }),
    });
    const text = await response.text();
    return {
      status: response.status,
      json: text.length === 0 ? null : (JSON.parse(text) as unknown),
    };
  };
}

function assertStatus(
  response: { readonly status: number; readonly json: unknown },
  expected: number,
): void {
  assert.equal(
    response.status,
    expected,
    `HTTP ${response.status}: ${JSON.stringify(response.json)}`,
  );
}

function readString(body: unknown, key: string): string {
  const value = readField(body, key);
  assert.equal(typeof value, 'string', `${key} missing`);
  return value as string;
}

function readField(body: unknown, key: string): unknown {
  assert.equal(typeof body, 'object');
  assert.ok(body !== null);
  return (body as Record<string, unknown>)[key];
}

function readItems(body: unknown): readonly Record<string, unknown>[] {
  const items = readField(body, 'items');
  assert.ok(Array.isArray(items));
  return items as Record<string, unknown>[];
}

function readJti(accessToken: string): string {
  const payload = accessToken.split('.')[1];
  assert.ok(payload !== undefined);
  const parsed = JSON.parse(
    Buffer.from(payload, 'base64url').toString('utf8'),
  ) as { jti?: string };
  assert.equal(typeof parsed.jti, 'string');
  return parsed.jti ?? '';
}
