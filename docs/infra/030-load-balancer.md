# INF-030: Configure the load balancer

- **Status:** Accepted (Sprint 0 **mock** Terraform — no live apply)
- **Refs:** Infra §2.2; ADR-001; INF-004; INF-012
- **Task:** INF-030
- **Mock date:** 2026-12-18

## Goal

Provision an **Application Load Balancer** as the public edge for API + realtime with:

1. **TLS termination** (ACM certificate from INF-004)
2. **HTTP → HTTPS redirect**
3. **Health checks** on `GET /health`
4. **WebSocket support** with a suitable **idle timeout** (ALB default 60s is too short for quiet sockets)

## Design

| Concern | Choice |
| --- | --- |
| LB type | Application Load Balancer (internet-facing) |
| Subnets | Public subnets from `network` (INF-003) |
| Security group | `alb` SG (80/443 in; forward to app port) |
| TLS | HTTPS listener + ACM cert ARN (`dns_acm`) |
| TLS policy | `ELBSecurityPolicy-TLS13-1-2-2021-06` (TLS 1.3 / 1.2 min; SEC-020) |
| HSTS | App-layer (`ENFORCE_TLS`); ALB cannot set response headers — see `docs/security/020-tls-enforcement.md` |
| HTTP | Listener on :80 → 301 redirect to HTTPS :443 |
| Routing | Host-based rules for `api.*` and `realtime.*` → one IP target group |
| Health | Target group HTTP check `path=/health`, matcher `200` |
| WebSocket | ALB native HTTP/1.1 Upgrade; **idle timeout 3600s** |
| Drain | Target deregistration delay **120s** (aligns with ECS `stopTimeout`) |
| DNS aliases | Route 53 A aliases created in this module (avoids TF cycle with ACM) |

### Why idle timeout 3600s

ALB closes idle TCP connections after `idle_timeout`. Companion ↔ TV realtime sockets may be quiet between commands; the AWS default (**60s**) drops those sessions. **3600s** (1 hour, AWS max 4000) keeps long-lived WebSockets alive while app-level heartbeats / resume (BE-077) remain the client recovery path.

### Module

`infra/terraform/modules/alb_edge` — wired from `environments/{dev,qa,prod}`.

PROD also passes `target_group_arn` into `ecs_fargate_api` so the service registers tasks with the ALB.

DEV/QA create the ALB + target group for parity; ECS service attach lands when those envs adopt the shared `ecs_fargate_api` module.

### Contract (outputs)

| Item | Value |
| --- | --- |
| Health path | `/health` |
| Idle timeout | `3600` seconds |
| Deregistration delay | `120` seconds |
| Realtime path (app) | `/realtime` |
| Stickiness | off (Redis pub/sub fan-out) |

## Verification checklist (DoD) — mock complete

- [x] TLS termination on HTTPS listener (ACM)
- [x] HTTP → HTTPS redirect
- [x] `/health` target-group health checks
- [x] WebSocket-capable edge with elevated idle timeout

## Live cutover

1. Apply env root after ACM validation (`ISSUED`).
2. Confirm alias records resolve to the ALB; clients use `https://api…` / `wss://realtime…` (SEC-020).
3. Verify target group healthy after ECS tasks register; exercise `/realtime` upgrade through the ALB.
4. Confirm HSTS on HTTPS API responses and that cleartext `ws://` upgrades are rejected (SEC-020).
5. Optional: enable ALB access logs to a dedicated S3 bucket (follow-up observability task).
