import type { SecretStore } from '../../application/ports/secret-store.js';

/**
 * Sprint 0 mock: maps logical secret names to process env vars that would be
 * injected from AWS Secrets Manager in a real deploy. Does not open `.env*` files.
 */
const SECRET_TO_ENV: Readonly<Record<string, string>> = {
  database_url: 'DATABASE_URL',
  redis_url: 'REDIS_URL',
  redis_cache_url: 'REDIS_CACHE_URL',
  jwt_private_key: 'JWT_PRIVATE_KEY',
  jwt_public_key: 'JWT_PUBLIC_KEY',
  source_credentials_data_key: 'SOURCE_CREDENTIALS_DATA_KEY',
};

export class EnvSecretStore implements SecretStore {
  constructor(private readonly env: NodeJS.ProcessEnv = process.env) {}

  async getSecret(secretName: string): Promise<string | undefined> {
    const logical = logicalSecretKey(secretName);
    const envName = SECRET_TO_ENV[logical];
    if (!envName) {
      return undefined;
    }
    const value = this.env[envName];
    return value === undefined || value === '' ? undefined : value;
  }
}

/** Accepts `mi-iptv/{env}/database_url` or bare `database_url`. */
function logicalSecretKey(secretName: string): string {
  const parts = secretName.split('/').filter(Boolean);
  return parts[parts.length - 1] ?? secretName;
}
