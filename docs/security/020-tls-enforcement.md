# SEC-020: Enforce TLS everywhere

- **Status:** Implemented (Sprint 0 mock edge + app controls)
- **Refs:** Security §3.1; NFR-005; STRIDE A-08 / R-01; INF-004; INF-030
- **Task:** SEC-020
- **Date:** 2026-12-18

## Goal

Ensure all client↔backend traffic uses **HTTPS / TLS 1.3** (TLS 1.2 minimum), with **HSTS**, **HTTP→HTTPS redirect**, **WSS-only** realtime, and **automatic certificate renewal** (ACM).

## Control map

| DoD item | Where | Mechanism |
| --- | --- | --- |
| TLS 1.3 (1.2 min) | ALB HTTPS listener (`alb_edge`) | `ssl_policy = ELBSecurityPolicy-TLS13-1-2-2021-06` (validated) |
| HTTP→HTTPS redirect | ALB :80 listener | `301` redirect to HTTPS :443 |
| HSTS | App (`NodeHttpServer`) | `Strict-Transport-Security` when `ENFORCE_TLS` |
| WSS only | Edge + app | Realtime only on HTTPS host rule; gateway rejects upgrades unless `X-Forwarded-Proto: https` when enforcement is on |
| Auto cert renewal | ACM (`dns_acm`) | DNS-validated cert; tag `AutoRenew=acm-managed`; ACM renews while validation CNAMEs remain |

## Edge (INF-030 / INF-004)

Public clients never speak cleartext to the API or realtime hostnames:

1. `http://api…` / `http://realtime…` → ALB redirects to HTTPS.
2. TLS terminates on the ALB with an ACM certificate covering both hostnames.
3. Targets receive HTTP from the ALB with `X-Forwarded-Proto: https` for client HTTPS / WSS.

Clients must use:

- `https://api.<env-domain>/api/v1/…`
- `wss://realtime.<env-domain>/realtime`

## App enforcement (defense in depth)

| Setting | Default | Env |
| --- | --- | --- |
| `ENFORCE_TLS` | `true` for `qa`/`prod`; `false` for `dev` | Override `true`/`false` |
| `HSTS_MAX_AGE_SECONDS` | `31536000` (365d) | Positive int |
| `HSTS_INCLUDE_SUBDOMAINS` | `true` | `true`/`false` |

When `ENFORCE_TLS=true`:

- Every HTTP JSON response includes `Strict-Transport-Security: max-age=…; includeSubDomains`.
- `/realtime` WebSocket upgrades require `X-Forwarded-Proto: https` (else `403` / `TLS_REQUIRED`).

ALB target health checks (`GET /health`) remain plain HTTP on the private path and do not need the forwarded-proto header; they are not client-facing.

Local development keeps `APP_ENV=dev` (enforcement off) so unit/integration harnesses can use `http://` and clear upgrades without a proxy.

## Certificate renewal verification

ACM DNS-validated certificates renew **automatically** before expiry while Route 53 validation records exist (INF-004). Sprint 0 verification (mock Terraform):

- [x] `aws_acm_certificate.edge` uses `validation_method = "DNS"`
- [x] Validation CNAMEs written via `aws_route53_record.acm_validation`
- [x] `aws_acm_certificate_validation.edge` gates issuance
- [x] Resource tagged `AutoRenew = acm-managed`
- [x] No in-app Let's Encrypt / certbot job (renewal is ACM-managed)

### Live cutover checklist

1. After real domain NS delegation, confirm certificate status `ISSUED`.
2. Confirm ALB HTTPS listener presents the ACM ARN; `ssl_policy` remains TLS 1.3/1.2.
3. `curl -I http://api…` → `301` to HTTPS; `curl -I https://api…` includes HSTS from the app.
4. Confirm ACM console / EventBridge shows successful renewal (or wait for first auto-renew cycle); validation CNAMEs must not be deleted.
5. Realtime clients use `wss://` only; clear `ws://` must fail at the edge redirect and/or app `TLS_REQUIRED`.

## Related

- `docs/infra/004-dns-certificates.md` — ACM + domains
- `docs/infra/030-load-balancer.md` — ALB TLS / redirect / idle timeout
- `docs/backend/077-realtime-gateway.md` — authenticated WSS
- `docs/security/001-stride-threat-model.md` — A-08 / R-01

## Verification checklist (DoD)

- [x] TLS 1.3 preferred / 1.2 minimum on ALB HTTPS listener
- [x] HSTS emitted by the API when enforcement is on
- [x] HTTP→HTTPS redirect on the edge
- [x] WSS-only realtime (edge HTTPS + app forwarded-proto gate)
- [x] Automatic certificate renewal verified (ACM DNS validation + docs / contract tests)
