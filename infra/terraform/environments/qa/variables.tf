variable "aws_region" {
  type    = string
  default = "us-east-1"
}

variable "project" {
  type    = string
  default = "mi-iptv"
}

variable "cost_center" {
  type    = string
  default = "mi-iptv-mvp"
}

variable "vpc_cidr" {
  type    = string
  default = "10.20.0.0/16"
}

variable "app_port" {
  type    = number
  default = 3000
}

# INF-020 — RDS PostgreSQL (qa: Multi-AZ rehearsal)
variable "db_instance_class" {
  type    = string
  default = "db.t4g.small"
}

variable "db_allocated_storage_gb" {
  type    = number
  default = 50
}

variable "db_max_allocated_storage_gb" {
  type    = number
  default = 100
}

variable "db_multi_az" {
  type    = bool
  default = true
}

variable "db_backup_retention_days" {
  type    = number
  default = 3
}

variable "db_deletion_protection" {
  type    = bool
  default = false
}

variable "db_skip_final_snapshot" {
  type    = bool
  default = true
}

variable "db_delete_automated_backups" {
  type        = bool
  description = "INF-021: delete automated backups with the instance (qa)."
  default     = true
}

# INF-022 — ElastiCache Redis (qa: Multi-AZ)
variable "redis_node_type" {
  type    = string
  default = "cache.t4g.small"
}

variable "redis_multi_az" {
  type    = bool
  default = true
}

variable "redis_auth_token" {
  type        = string
  description = "Redis AUTH token for live apply (TF_VAR_redis_auth_token); never commit."
  sensitive   = true
  default     = null
  nullable    = true
}

# INF-004 — DNS + ACM (mock .example zone until real domain)
variable "dns_zone_name" {
  type    = string
  default = "qa.mi-iptv.example"
}

variable "api_hostname" {
  type    = string
  default = "api.qa.mi-iptv.example"
}

variable "realtime_hostname" {
  type    = string
  default = "realtime.qa.mi-iptv.example"
}

# INF-030 — ALB edge tuning
variable "alb_health_path" {
  type        = string
  description = "ALB target-group health check path (Infra §2.2)."
  default     = "/health"
}

variable "alb_idle_timeout_seconds" {
  type        = number
  description = "ALB idle timeout for quiet WebSocket connections (seconds)."
  default     = 3600
}

variable "alb_deregistration_delay_seconds" {
  type        = number
  description = "ALB target deregistration delay aligned with ECS drain."
  default     = 120
}

# INF-011 — QA CI OIDC trust
variable "github_org" {
  type    = string
  default = "mi-iptv"
}

variable "github_repo" {
  type    = string
  default = "mi-iptv-backend"
}

variable "create_github_oidc_provider" {
  type    = bool
  default = true
}

# INF-011 — mock IPTV sources / proprietary catalog hostnames (mock DNS until live).
variable "mock_sources_hostname" {
  type        = string
  description = "FQDN for QA mock IPTV source / M3U server."
  default     = "mock-sources.qa.mi-iptv.example"
}

variable "mock_catalog_hostname" {
  type        = string
  description = "FQDN for QA mock proprietary catalog provider."
  default     = "mock-catalog.qa.mi-iptv.example"
}

# INF-031 — CloudFront price class for artwork CDN
variable "cdn_price_class" {
  type        = string
  description = "CloudFront price class (MVP NA/EU)."
  default     = "PriceClass_100"
}

# INF-033 — transactional email domain (password-reset)
variable "mail_domain" {
  type        = string
  description = "SES sending domain (SPF/DKIM/DMARC)."
  default     = "qa.mi-iptv.example"
}

variable "mail_dmarc_policy" {
  type        = string
  description = "DMARC policy for the mail domain."
  default     = "quarantine"
}

# INF-061 — cost budgets and anomaly alerts
variable "monthly_budget_usd" {
  type        = string
  description = "Monthly AWS COST budget for Environment=qa (USD)."
  default     = "100"
}

variable "budget_alert_emails" {
  type        = list(string)
  description = "Email subscribers for budget/anomaly SNS (confirm via AWS)."
  default     = []
}

variable "anomaly_threshold_usd" {
  type        = string
  description = "Cost Anomaly Detection absolute impact threshold (USD)."
  default     = "40"
}

variable "enable_cost_allocation_tags" {
  type        = bool
  description = "Activate Project/Environment/CostCenter cost allocation tags."
  default     = true
}
