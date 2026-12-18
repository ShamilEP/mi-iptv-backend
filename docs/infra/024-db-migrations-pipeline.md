# INF-024: Run DB migrations safely in the pipeline

- **Status:** Accepted (Sprint 0 — workflows + docs; live ECS cutover when env vars set)
- **Refs:** NFR-014; BE-007; INF-042; INF-020; INF-013
- **Task:** INF-024
- **Date:** 2026-12-18

## Goal

Apply **backward-compatible**, versioned migrations **before** the ECS service rolls to a new image, with documented rollback notes (no automatic migrate-down).

## Design

| Concern | Choice |
| --- | --- |
| When | Inside `deploy-ecs.yml`, **after** image resolve / OIDC, **before** `update-service` |
| Where | ECS Fargate **one-off** `RunTask` on the service network (private RDS; app SG only — INF-020) |
| Image | Same deploy `sha-*` image (ships `db/migrations` + `migrate-cli`) |
| Runner | `node dist/infrastructure/db/migrate-cli.js` via approved `pg` + `DATABASE_URL` |
| Ledger | `public.schema_migrations` checksum guard (BE-007) |
| Seeds | **Not** in deploy — DEV/QA seeds stay on PR validation only; never seed prod |
| Failure | Non-zero migrate exit → **refuse** service update |

### Promotion still from INF-042

```text
develop ──auto──► DEV (migrate → deploy)
release/mvp ──auto──► QA (migrate → deploy)
v2.0.x-mvp ──manual approval──► PROD (migrate → deploy)
```

PROD uses a single GitHub Environment `prod` approval covering migrate + deploy (no double gate).

### Backward compatibility (expand / contract)

1. Prefer additive SQL (`ADD COLUMN … NULL`, new tables/indexes).
2. Do not `DROP` / rename in the same release that still runs old app code (expand → migrate app → contract in a later release).
3. Old app must keep working against an **expanded** schema so app rollback remains safe after migrate.
4. Re-applying a recorded version is a no-op; checksum mismatch fails the run.

### App-only redeploy (`skip_migrate`)

`workflow_dispatch` on `deploy.yml` accepts `skip_migrate=true` for **application rollback** when the schema is already compatible (section A in the runbook). Default is `false` (migrate runs).

### Sprint 0 behavior

When Environment ECS/ECR vars are unset, `deploy-ecs.yml` skips live migrate and deploy with a clear notice (same as INF-042).

### Secrets

Task definition must inject `DATABASE_URL` from Secrets Manager name `mi-iptv/{env}/database_url` (INF-013). Workflows never embed connection strings. CI OIDC may `RunTask` / `PassRole` for ECS migrate (module `ci_oidc`).

## Rollback notes

Full procedure: [runbooks/deploy-rollback.md](./runbooks/deploy-rollback.md).

| Situation | Action |
| --- | --- |
| Migrate succeeded; new app unhealthy | App/image rollback only (`skip_migrate=true` or prior task def). Schema stays expanded. |
| Migrate failed; service not updated | Fix forward or restore DB (PITR); do not hand-edit `schema_migrations`. |
| Contract migration already applied | Do not roll app back to a revision that needs dropped columns — restore DB or hotfix forward. |

## Verification checklist (DoD)

- [x] Backward-compatible migrate policy documented (expand/contract)
- [x] Migrations applied **before** deploy in the pipeline (`deploy-ecs.yml`)
- [x] Rollback notes (runbook + this doc)

## Live cutover

1. Ensure task definitions inject `DATABASE_URL` (INF-013).
2. Apply Terraform so CI role has `ecs:RunTask` + `iam:PassRole` for ECS roles.
3. Confirm API image includes `db/migrations` and `dist/infrastructure/db/migrate-cli.js`.
4. Rehearse migrate + deploy in **qa**, then app-only rollback with `skip_migrate=true`.
