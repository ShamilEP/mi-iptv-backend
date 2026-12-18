# INF-042: Deployment pipelines

- **Status:** Accepted (Sprint 0 — workflows + docs; live ECS cutover when env vars set)
- **Refs:** Infra §3.1; INF-005; INF-011; INF-012; INF-041
- **Task:** INF-042
- **Date:** 2026-12-18

## Goal

Automate backend **ECS Fargate** deploys with the Infra §3.1 promotion model:

| Trigger | Environment | Gate |
| --- | --- | --- |
| Push / merge to `develop` | **DEV** | Automatic |
| Push / merge to `release/mvp` | **QA** | Automatic |
| Version tag `v2.0.x-mvp` | **PROD** | **Manual approval** (GitHub Environment `prod` required reviewers) |

Documented rollback lives in [runbooks/deploy-rollback.md](./runbooks/deploy-rollback.md).

## Design

| Piece | Workflow | Notes |
| --- | --- | --- |
| Orchestrator | `deploy.yml` | Maps ref → env; builds image; calls deploy |
| Image build | `container-image.yml` (reusable) | No PROD approval gate (build first); Trivy; ECR repo default `mi-iptv-{env}-api`; optional per-env `AWS_ROLE_ARN_*` / `ECR_REGISTRY_*` |
| ECS deploy | `deploy-ecs.yml` (reusable) | GitHub Environment (PROD reviewers); OIDC → register task def → update service → wait → optional `/health` |

### Promotion flow

```text
develop ──auto──► DEV
release/mvp ──auto──► QA
v2.0.x-mvp ──manual approval──► PROD
```

`workflow_dispatch` may override target (`dev` | `qa` | `prod`) and optional `image_tag` (default `sha-<12>`).

### GitHub Environments (required for live deploys)

Create Environments **`dev`**, **`qa`**, **`prod`**. On **`prod`**, enable **Required reviewers** so the PROD job waits for human approval (DoD).

**Deploy Environments** (`dev` / `qa` / `prod` — used by `deploy-ecs.yml`):

| Variable | Purpose |
| --- | --- |
| `AWS_ROLE_ARN` | Env CI OIDC role (`mi-iptv-ci-{env}` from Terraform `environment_contract.ci_role_arn`) |
| `AWS_REGION` | Optional (default `us-east-1`) |
| `ECR_REGISTRY` | Registry host |
| `ECR_REPOSITORY` | Optional (default `mi-iptv-{env}-api`) |
| `ECS_CLUSTER_NAME` | From `environment_contract.ecs_cluster_name` |
| `ECS_SERVICE_NAME` | From contract / service name (`mi-iptv-{env}-api` when provisioned) |
| `ECS_CONTAINER_NAME` | Optional (default `api`) |
| `HEALTH_BASE_URL` | Optional smoke base (e.g. `https://api.dev.mi-iptv.example`) |

**Image push** (repository variables — not behind PROD approval):

| Variable | Purpose |
| --- | --- |
| `AWS_ROLE_ARN` / `AWS_ROLE_ARN_{DEV,QA,PROD}` | OIDC role for ECR push (per-env override optional) |
| `ECR_REGISTRY` / `ECR_REGISTRY_{DEV,QA,PROD}` | Registry host |
| `ECR_REPOSITORY` / `ECR_REPOSITORY_{DEV,QA,PROD}` | Optional (default `mi-iptv-{env}-api`) |

No long-lived AWS access keys. Never store source IPTV credentials or DB passwords in workflow files.

### Sprint 0 behavior

When Environment vars are unset, `deploy-ecs.yml` **skips** the live update with a clear notice (same pattern as INF-005 ECR push). Workflows and approval wiring remain reviewable offline.

### Image tags

| Tag | Meaning |
| --- | --- |
| `sha-<12>` | Immutable deploy pin (preferred rollback target) |
| `dev` / `qa` / `prod` | Floating env pointer from `container-image.yml` |

PROD tags that deploy: glob `v2.0.*-mvp` (e.g. `v2.0.0-mvp`, `v2.0.12-mvp`).

`deploy.yml` passes `deploy_environment` into `container-image.yml` so the floating tag and default ECR repository (`mi-iptv-{env}-api`) match the deploy target. Image push is not gated by Environment `prod` reviewers; only `deploy-ecs` waits for PROD approval.

## Rollback

Prefer redeploying the previous healthy `sha-*` image (or previous task-definition revision). Full procedure: [runbooks/deploy-rollback.md](./runbooks/deploy-rollback.md).

Quick CI path after a bad promote:

1. Identify last healthy `sha-*` from ECR / prior successful deploy.
2. `workflow_dispatch` on `deploy.yml` with `target_env` + that `image_tag`, **or** `aws ecs update-service` to the prior task-definition ARN.
3. Confirm `/health` and ALB target health; do not re-promote the bad tag.

Migrations remain forward-only (BE-007). **INF-024** runs migrate-before-deploy inside `deploy-ecs.yml` (ECS one-off task) before `update-service`; see [024-db-migrations-pipeline.md](./024-db-migrations-pipeline.md) and the migration-aware section in the runbook.

## Verification checklist (DoD)

- [x] `develop` → DEV automatic (`deploy.yml` + `environment: dev`)
- [x] `release/mvp` → QA automatic (`environment: qa`)
- [x] `v2.0.x-mvp` → PROD via Environment **`prod`** (manual approval when required reviewers configured)
- [x] Rollback documented (`docs/infra/runbooks/deploy-rollback.md` + this doc)

## Live cutover

1. Apply Terraform envs; copy `environment_contract` values into GitHub Environment vars.
2. Ensure DEV/QA ECS services exist (PROD already has `ecs_fargate_api` — INF-012); attach ALB (INF-030).
3. Configure **Required reviewers** on Environment `prod`.
4. Push to `develop` / `release/mvp` and cut a `v2.0.0-mvp` tag to validate each gate.
5. Rehearse rollback in **qa** using a prior `sha-*` before first PROD promote.
