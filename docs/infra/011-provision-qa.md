# INF-011: Provision QA / Staging

- **Status:** Accepted (Sprint 0 **mock** Terraform + runnable local/CI mocks — no live apply)
- **Refs:** Infra §2.1; INF-001; INF-010; PRD-002
- **Task:** INF-011
- **Mock date:** 2026-12-18

## Goal

Provision the **QA / Staging** environment as a **production-like** stack with **mock IPTV sources**, **test M3U lists**, and a **mock proprietary catalog provider** for automated contract validation (Infra §2.1).

Distinct from DEV (CI + internal smoke) and PROD (user traffic + autoscaling 1–5).

## Design

| Concern | Choice |
| --- | --- |
| Account | `mi-iptv-qa` (mock `000000000002`) |
| IaC root | `infra/terraform/environments/qa` |
| Purpose | Staging / contract validation against mocks |
| App config | `APP_ENV=qa` (secrets via INF-013 names only) |
| CI identity | OIDC role `mi-iptv-ci-qa` (no long-lived access keys) |
| Data plane | Multi-AZ RDS + Multi-AZ Redis (rehearsal of PROD posture) |

### Stack composition (QA root)

| Capability | Module / resource | Owning task |
| --- | --- | --- |
| Naming / cost tags | `naming_tags` | INF-002 |
| VPC / SGs | `network` | INF-003 |
| PostgreSQL (Multi-AZ) | `rds_postgres` | INF-020 (+ backups INF-021) |
| Redis (Multi-AZ) | `elasticache_redis` | INF-022 |
| DNS + ACM TLS | `dns_acm` | INF-004 |
| CI OIDC deploy/test role | `ci_oidc` | **INF-011** |
| API + mocks log groups | CloudWatch `/mi-iptv/qa/{api,mocks}` | **INF-011** |
| ECS cluster (Fargate, insights on) | `qa` cluster, no service yet | **INF-011** |
| ECR API repository | `ecr` | INF-005 |
| Catalog artwork CDN | `cdn_artwork` | INF-031 |
| Transactional email | `ses_email_domain` | INF-033 |
| Cost budgets | `cost_budgets` | INF-061 |

Deferred (not duplicated here):

| Capability | Task |
| --- | --- |
| ALB HTTPS listener | **INF-030** (`alb_edge`; ECS service attach later) |
| PROD autoscaling 1–5 | INF-012 |
| Deploy-on-`release/mvp` pipeline | INF-040+ |

### Mock sources contract (DoD)

| Artifact | Location | Role |
| --- | --- | --- |
| Test M3U lists | `fixtures/qa/playlists/*.m3u` | Small + mixed-group playlists |
| Sources manifest | `fixtures/qa/sources/manifest.json` | Enumerates mock M3U + proprietary entrypoints |
| Proprietary fixture | `fixtures/qa/proprietary/catalog.json` | Channels / movies / series for PRD-002 contract |
| Combined mock server | `npm run mock:qa` → `:4090` | Serves M3U + `/v1/*` catalog |
| Standalone sources | `npm run mock:qa:sources` → `:4091` | M3U + `/sources` only |
| Standalone catalog | `npm run mock:qa:catalog` → `:4092` | BE-046 mock provider only |
| Container image | `Dockerfile.qa-mocks` | Optional host for CI / staging sidecars |

Fixture token env **name:** `QA_MOCK_CATALOG_ACCESS_TOKEN`. Default fixture value `qa-mock-catalog-token` is **not** a production secret — override only for isolated local runs; never commit real provider credentials.

### Staging contract (outputs)

| Item | Value (mock) |
| --- | --- |
| Purpose | `staging_contract_validation` |
| API FQDN | `api.qa.mi-iptv.example` |
| Realtime FQDN | `realtime.qa.mi-iptv.example` |
| Mock sources FQDN | `mock-sources.qa.mi-iptv.example` |
| Mock catalog FQDN | `mock-catalog.qa.mi-iptv.example` |
| Health check | `GET /health` |
| CI role | `arn:aws:iam::000000000002:role/mi-iptv-ci-qa` |
| Local mocks | `http://localhost:4090` |

### Sizing posture (QA)

Production-like defaults already in the env root: Multi-AZ RDS `db.t4g.small`, Multi-AZ Redis `cache.t4g.small`, Container Insights enabled on the ECS cluster. Desired runtime when live: **1–2** Fargate tasks (API + optional mocks sidecar); PROD 1–5 autoscaling stays with INF-012.

## Verification checklist (DoD) — mock complete

- [x] QA environment defined as production-like staging (doc + Multi-AZ data plane + contract outputs)
- [x] Test M3U lists + mock sources manifest checked in
- [x] Mock proprietary catalog HTTP server (frozen PRD-002 contract)
- [x] CI assumes OIDC role `mi-iptv-ci-qa` (no access keys in git)

## Live cutover

1. Apply bootstrap + `environments/qa` in account `mi-iptv-qa`.
2. Set real `github_org` / `github_repo` on the CI OIDC module.
3. Run `npm run mock:qa` (or `Dockerfile.qa-mocks`) beside the API until mocks are scheduled on ECS.
4. After INF-030: attach ALB, create ECS services, point DNS for API + mock hostnames.
5. Point release pipelines at `mi-iptv-ci-qa` and `api.qa…` health checks.
6. Wire GitHub Environment `qa` vars for **INF-042** (`docs/infra/042-deployment-pipelines.md`) so `release/mvp` auto-deploys.
