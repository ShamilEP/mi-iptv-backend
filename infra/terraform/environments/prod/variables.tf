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
  default = "10.30.0.0/16"
}

variable "app_port" {
  type    = number
  default = 3000
}

# INF-020 — RDS PostgreSQL (prod: Multi-AZ for ≥99% / NFR-014)
variable "db_instance_class" {
  type    = string
  default = "db.t4g.medium"
}

variable "db_allocated_storage_gb" {
  type    = number
  default = 100
}

variable "db_max_allocated_storage_gb" {
  type    = number
  default = 500
}

variable "db_multi_az" {
  type    = bool
  default = true
}

variable "db_backup_retention_days" {
  type    = number
  default = 7
}

variable "db_deletion_protection" {
  type    = bool
  default = true
}

variable "db_skip_final_snapshot" {
  type    = bool
  default = false
}

variable "db_delete_automated_backups" {
  type        = bool
  description = "INF-021: keep automated backups after instance delete on prod."
  default     = false
}

# INF-022 — ElastiCache Redis (prod: Multi-AZ)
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
  default = "mi-iptv.example"
}

variable "api_hostname" {
  type    = string
  default = "api.mi-iptv.example"
}

variable "realtime_hostname" {
  type    = string
  default = "realtime.mi-iptv.example"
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

# INF-031 — CloudFront price class for artwork CDN
variable "cdn_price_class" {
  type        = string
  description = "CloudFront price class (MVP NA/EU; raise for broader edge later)."
  default     = "PriceClass_100"
}

# INF-033 — transactional email domain (password-reset)
variable "mail_domain" {
  type        = string
  description = "SES sending domain (SPF/DKIM/DMARC)."
  default     = "mi-iptv.example"
}

variable "mail_dmarc_policy" {
  type        = string
  description = "DMARC policy for the mail domain."
  default     = "quarantine"
}

# INF-061 — cost budgets and anomaly alerts
variable "monthly_budget_usd" {
  type        = string
  description = "Monthly AWS COST budget for Environment=prod (USD)."
  default     = "500"
}

variable "budget_alert_emails" {
  type        = list(string)
  description = "Email subscribers for budget/anomaly SNS (confirm via AWS)."
  default     = []
}

variable "anomaly_threshold_usd" {
  type        = string
  description = "Cost Anomaly Detection absolute impact threshold (USD)."
  default     = "100"
}

variable "enable_cost_allocation_tags" {
  type        = bool
  description = "Activate Project/Environment/CostCenter cost allocation tags."
  default     = true
}

# INF-012 — GitHub OIDC CI role for tag-gated PROD deploys
variable "github_org" {
  type        = string
  description = "GitHub org/user trusted by mi-iptv-ci-prod."
  default     = "mi-iptv"
}

variable "github_repo" {
  type        = string
  description = "GitHub repo trusted by mi-iptv-ci-prod."
  default     = "mi-iptv-backend"
}

variable "create_github_oidc_provider" {
  type        = bool
  description = "Create account-level GitHub OIDC provider (once per account)."
  default     = true
}

# INF-012 — ECS Fargate autoscaling (Infra §2.2 / NFR-014)
variable "api_container_image" {
  type        = string
  description = "Optional override for API image URI; default ECR :latest."
  default     = null
  nullable    = true
}

variable "ecs_cpu" {
  type    = number
  default = 512
}

variable "ecs_memory" {
  type    = number
  default = 1024
}

variable "ecs_desired_count" {
  type    = number
  default = 1
}

variable "ecs_min_capacity" {
  type        = number
  description = "Autoscaling floor (Infra §2.2)."
  default     = 1
}

variable "ecs_max_capacity" {
  type        = number
  description = "Autoscaling ceiling (Infra §2.2)."
  default     = 5
}

variable "ecs_cpu_target_utilization" {
  type        = number
  description = "Scale when average CPU exceeds this percent."
  default     = 70
}

variable "ecs_websocket_target_connections" {
  type        = number
  description = "Scale when average ActiveWebSocketConnections per task exceeds this."
  default     = 200
}

variable "ecs_stop_timeout_seconds" {
  type        = number
  description = "Container stopTimeout for SIGTERM WebSocket drain on deploy."
  default     = 120
}

variable "api_log_retention_days" {
  type    = number
  default = 30
}
