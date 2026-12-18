module "naming_tags" {
  source = "../../modules/naming_tags"

  project     = var.project
  environment = "dev"
  cost_center = var.cost_center
}

module "network" {
  source = "../../modules/network"

  name_prefix = module.naming_tags.name_prefix
  tags        = module.naming_tags.tags
  vpc_cidr    = var.vpc_cidr
  app_port    = var.app_port
}

module "rds_postgres" {
  source = "../../modules/rds_postgres"

  name_prefix             = module.naming_tags.name_prefix
  tags                    = module.naming_tags.tags
  private_data_subnet_ids = module.network.private_data_subnet_ids
  db_security_group_id    = module.network.db_security_group_id

  instance_class           = var.db_instance_class
  allocated_storage_gb     = var.db_allocated_storage_gb
  max_allocated_storage_gb = var.db_max_allocated_storage_gb
  multi_az                 = var.db_multi_az
  backup_retention_days     = var.db_backup_retention_days
  deletion_protection       = var.db_deletion_protection
  skip_final_snapshot       = var.db_skip_final_snapshot
  delete_automated_backups  = var.db_delete_automated_backups
}

module "elasticache_redis" {
  source = "../../modules/elasticache_redis"

  name_prefix              = module.naming_tags.name_prefix
  tags                     = module.naming_tags.tags
  private_data_subnet_ids  = module.network.private_data_subnet_ids
  redis_security_group_id  = module.network.redis_security_group_id
  node_type                = var.redis_node_type
  multi_az                 = var.redis_multi_az
  auth_token               = var.redis_auth_token
}

module "dns_acm" {
  source = "../../modules/dns_acm"

  name_prefix       = module.naming_tags.name_prefix
  tags              = module.naming_tags.tags
  zone_name         = var.dns_zone_name
  api_hostname      = var.api_hostname
  realtime_hostname = var.realtime_hostname
  # Aliases owned by alb_edge (INF-030) to avoid ACM ↔ ALB Terraform cycle.
}

# INF-030 — ALB edge: TLS termination, HTTP→HTTPS, /health, WebSocket idle timeout.
module "alb_edge" {
  source = "../../modules/alb_edge"

  name_prefix                      = module.naming_tags.name_prefix
  tags                             = module.naming_tags.tags
  vpc_id                           = module.network.vpc_id
  public_subnet_ids                = module.network.public_subnet_ids
  alb_security_group_id            = module.network.alb_security_group_id
  certificate_arn                  = module.dns_acm.certificate_arn
  api_hostname                     = module.dns_acm.api_hostname
  realtime_hostname                = module.dns_acm.realtime_hostname
  zone_id                          = module.dns_acm.zone_id
  app_port                         = var.app_port
  health_path                      = var.alb_health_path
  idle_timeout_seconds             = var.alb_idle_timeout_seconds
  deregistration_delay_seconds     = var.alb_deregistration_delay_seconds
}

# INF-010 — CI identity for DEV (CI + internal tests); QA/PROD attach in later env tasks.
module "ci_oidc" {
  source = "../../modules/ci_oidc"

  name_prefix          = module.naming_tags.name_prefix
  tags                 = module.naming_tags.tags
  environment          = "dev"
  github_org           = var.github_org
  github_repo          = var.github_repo
  create_oidc_provider = var.create_github_oidc_provider
}

# INF-005 — ECR for multi-stage non-root API images (scan-on-push enabled).
module "ecr" {
  source = "../../modules/ecr"

  name_prefix = module.naming_tags.name_prefix
  tags        = module.naming_tags.tags
}

# INF-031 — CloudFront + S3 CDN for catalog artwork / static assets.
module "cdn_artwork" {
  source = "../../modules/cdn_artwork"

  name_prefix = module.naming_tags.name_prefix
  tags        = module.naming_tags.tags
  price_class = var.cdn_price_class
}

# INF-033 — SES domain + SPF/DKIM/DMARC for password-reset mail.
module "ses_email_domain" {
  source = "../../modules/ses_email_domain"

  name_prefix  = module.naming_tags.name_prefix
  tags         = module.naming_tags.tags
  zone_id      = module.dns_acm.zone_id
  mail_domain  = var.mail_domain
  dmarc_policy = var.mail_dmarc_policy
}

# INF-061 — per-env cost budget, allocation tags, anomaly alerts.
module "cost_budgets" {
  source = "../../modules/cost_budgets"

  name_prefix                   = module.naming_tags.name_prefix
  tags                          = module.naming_tags.tags
  environment                   = "dev"
  monthly_budget_usd            = var.monthly_budget_usd
  budget_alert_emails           = var.budget_alert_emails
  anomaly_threshold_usd         = var.anomaly_threshold_usd
  enable_cost_allocation_tags   = var.enable_cost_allocation_tags
}
