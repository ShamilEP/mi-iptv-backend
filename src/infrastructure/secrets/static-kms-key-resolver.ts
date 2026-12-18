import type {
  AppEnvironment,
  KmsKeyResolver,
} from '../../application/ports/kms-key-resolver.js';

/**
 * Sprint 0 mock: separate KMS key id per environment (placeholders, not real AWS keys).
 * Override via `KMS_KEY_ID` when a single process should pin an explicit key reference.
 */
const MOCK_KEY_IDS: Readonly<Record<AppEnvironment, string>> = {
  dev: 'arn:aws:kms:us-east-1:000000000001:key/mock-dev',
  qa: 'arn:aws:kms:us-east-1:000000000002:key/mock-qa',
  prod: 'arn:aws:kms:us-east-1:000000000003:key/mock-prod',
};

export class StaticKmsKeyResolver implements KmsKeyResolver {
  constructor(private readonly env: NodeJS.ProcessEnv = process.env) {}

  resolveKeyId(environment: AppEnvironment): string {
    const override = this.env.KMS_KEY_ID;
    if (override !== undefined && override !== '') {
      return override;
    }
    return MOCK_KEY_IDS[environment];
  }
}
