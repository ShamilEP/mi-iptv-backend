import type {
  CredentialEncryptionKeyCatalog,
  CredentialEncryptionKeyDescriptor,
} from '../../application/ports/credential-encryption-key-catalog.js';
import type { AppEnvironment } from '../../application/ports/kms-key-resolver.js';

const ROTATION_INTERVAL_DAYS = 365;

/**
 * Sprint 0 mock catalog: one credential-encryption CMK per environment,
 * with rotation metadata for INF-023.
 */
const MOCK_KEYS: Readonly<
  Record<AppEnvironment, CredentialEncryptionKeyDescriptor>
> = {
  dev: {
    environment: 'dev',
    alias: 'alias/mi-iptv-dev-source-credentials',
    keyId: 'arn:aws:kms:us-east-1:000000000001:key/mock-dev-source-creds',
    rotationIntervalDays: ROTATION_INTERVAL_DAYS,
    automaticCmkRotation: true,
  },
  qa: {
    environment: 'qa',
    alias: 'alias/mi-iptv-qa-source-credentials',
    keyId: 'arn:aws:kms:us-east-1:000000000002:key/mock-qa-source-creds',
    rotationIntervalDays: ROTATION_INTERVAL_DAYS,
    automaticCmkRotation: true,
  },
  prod: {
    environment: 'prod',
    alias: 'alias/mi-iptv-prod-source-credentials',
    keyId: 'arn:aws:kms:us-east-1:000000000003:key/mock-prod-source-creds',
    rotationIntervalDays: ROTATION_INTERVAL_DAYS,
    automaticCmkRotation: true,
  },
};

export class StaticCredentialEncryptionKeyCatalog
  implements CredentialEncryptionKeyCatalog
{
  constructor(private readonly env: NodeJS.ProcessEnv = process.env) {}

  get(environment: AppEnvironment): CredentialEncryptionKeyDescriptor {
    const base = MOCK_KEYS[environment];
    const override = this.env.SOURCE_CREDENTIALS_KMS_KEY_ID;
    if (override !== undefined && override !== '') {
      return { ...base, keyId: override };
    }
    return base;
  }

  list(): readonly CredentialEncryptionKeyDescriptor[] {
    return (['dev', 'qa', 'prod'] as const).map((environment) =>
      this.get(environment),
    );
  }
}
