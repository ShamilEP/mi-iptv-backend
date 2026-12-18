# INF-012: Provision PROD with autoscaling

- **Status:** Accepted (Sprint 0 **mock** Terraform + app drain — no live apply)
- **Refs:** Infra §2.2; NFR-014; ADR-001; INF-011
- **Task:** INF-012
- **Mock date:** 2026-12-18

## Goal

Provision the **PROD** environment for **user-facing** traffic with **ECS Fargate** autoscaling **1–5** instances on **CPU >70%** and **concurrent WebSocket load**, plus **graceful WebSocket draining** on deploy (Infra §2.2).

Distinct from DEV (CI / internal tests) and QA (contract mocks). ALB TLS / idle timeouts are **INF-030** (`alb_edge`, attached to this service).

## Design

| Concern | Choice |
| --- | --- |
| Account | `mi-iptv-prod` (mock `000000000003`) |
| IaC root | `infra/terraform/environments/prod` |
| Purpose | User-facing API + realtime with autoscaling |
| Compute | Amazon ECS on AWS Fargate (ADR-001; not Cloud Run) |
| App config | `APP_ENV=prod` (secrets via INF-013 names only) |
| CI identity | OIDC role `mi-iptv-ci-prod` (tag-gated deploys; no access keys) |
| Data plane | Multi-AZ RDS + Multi-AZ Redis (already in prod root) |

### Stack composition (PROD root)

| Capability | Module / resource | Owning task |
| --- | --- | --- |
| Naming / cost tags | `naming_tags` | INF-002 |
| VPC / SGs | `network` | INF-003 |
| PostgreSQL (Multi-AZ) | `rds_postgres` | INF-020 |
| Redis (Multi-AZ) | `elasticache_redis` | INF-022 |
| DNS + ACM TLS | `dns_acm` | INF-004 |
| CI OIDC deploy role | `ci_oidc` | **INF-012** |
| ECR API repository | `ecr` | INF-005 |
| ECS Fargate API + autoscaling | `ecs_fargate_api` | **INF-012** |
| ALB TLS / health / WS idle | `alb_edge` | **INF-030** |
| Catalog artwork CDN | `cdn_artwork` | INF-031 |
| Transactional email | `ses_email_domain` | INF-033 |
| Cost budgets | `cost_budgets` | INF-061 |

Deferred (not duplicated here):

| Capability | Task |
| --- | --- |
| Tag-gated PROD deploy pipeline | INF-040+ |

### Autoscaling contract (DoD)

| Signal | Mechanism | Default |
| --- | --- | --- |
| Capacity range | Application Auto Scaling on ECS service | **min 1 / max 5** |
| CPU | Target tracking `ECSServiceAverageCPUUtilization` | **70%** |
| WebSocket concurrency | Target tracking custom metric `MiIPTV/Realtime` / `ActiveWebSocketConnections` | **200** avg connections / task |
| Metric dimensions | `Environment`, `ClusterName`, `ServiceName` | Must match EMF publisher |

Each task emits **Embedded Metric Format** (CloudWatch Logs → metric) with its in-process active socket count. Target tracking averages across tasks and scales desired count toward the WebSocket target (and independently on CPU).

### Graceful drain on deploy (DoD)

| Layer | Behavior |
| --- | --- |
| ECS deploy | `deployment_minimum_healthy_percent=100`, `maximum_percent=200`, circuit breaker + rollback |
| Container | `stopTimeout=120` so SIGTERM has time before SIGKILL |
| App | On `SIGTERM`/`SIGINT`: reject new `/realtime` upgrades → send WS CLOSE → wait (≤90s) → close HTTP → exit |
| ALB deregistration delay | **INF-030** (`alb_edge` default 120s) |

Clients reconnect via resume token (BE-077) after the replacement task is healthy.

### PROD contract (outputs)

| Item | Value (mock) |
| --- | --- |
| Purpose | `user_facing_autoscaled` |
| API FQDN | `api.mi-iptv.example` |
| Realtime FQDN | `realtime.mi-iptv.example` |
| Health check | `GET /health` |
| CI role | `arn:aws:iam::000000000003:role/mi-iptv-ci-prod` |
| Cluster / service | `mi-iptv-prod-cluster` / `mi-iptv-prod-api` |
| Scale | 1–5; CPU 70%; WS target 200 |

### Module

- `infra/terraform/modules/ecs_fargate_api` — cluster, task definition, service, IAM, CPU + WebSocket autoscaling, drain-oriented `stopTimeout`
- Wired into `environments/prod` only for this task (DEV/QA keep leaner cluster stubs until they need the same service shape)

## Verification checklist (DoD) — mock complete

- [x] ECS Fargate PROD service defined (not Cloud Run)
- [x] Autoscaling **1–5** on **CPU >70%** and **concurrent WebSocket** custom metric
- [x] Graceful socket drain on deploy (`stopTimeout` + app SIGTERM drain)
- [x] CI assumes OIDC role `mi-iptv-ci-prod` (no access keys in git)

## Live cutover

1. Apply bootstrap + `environments/prod` in account `mi-iptv-prod`.
2. Push a non-root image (INF-005) and set `api_container_image` or promote `:latest`.
3. INF-030 wires ALB target group + DNS aliases + WS idle timeout; confirm healthy targets after apply.
4. Point version-tag deploy workflows at `mi-iptv-ci-prod` and verify scale-out on load + drain on rolling deploy.
5. Wire GitHub Environment `prod` (required reviewers) for **INF-042** (`docs/infra/042-deployment-pipelines.md`) so `v2.0.x-mvp` tags wait for manual approval.
