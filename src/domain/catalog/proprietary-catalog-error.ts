import { DomainError } from '../shared/domain-error.js';

export type ProprietaryCatalogErrorCode =
  | 'PROPRIETARY_AUTH_FAILED'
  | 'PROPRIETARY_RATE_LIMITED'
  | 'PROPRIETARY_VERSION_UNSUPPORTED'
  | 'PROPRIETARY_PAGINATION_LIMIT'
  | 'PROPRIETARY_INVALID_RESPONSE'
  | 'PROPRIETARY_HTTP_FAILED'
  | 'PROPRIETARY_INVALID_INPUT';

export class ProprietaryCatalogError extends DomainError {
  constructor(
    message: string,
    override readonly code: ProprietaryCatalogErrorCode,
    readonly retryAfterSeconds: number | null = null,
  ) {
    super(message, code);
    this.name = 'ProprietaryCatalogError';
  }
}
