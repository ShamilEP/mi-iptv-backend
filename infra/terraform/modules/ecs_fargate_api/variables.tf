variable "name_prefix" {
  type        = string
  description = "Resource name prefix (e.g. mi-iptv-prod)."
}

variable "tags" {
  type        = map(string)
  description = "Tags applied to compute resources."
}

variable "environment" {
  type        = string
  description = "Environment slug (dev|qa|prod)."
}

variable "private_app_subnet_ids" {
  type        = list(string)
  description = "Private app subnet IDs for Fargate tasks."
}

variable "app_security_group_id" {
  type        = string
  description = "Security group for ECS tasks (from network module)."
}

variable "container_image" {
  type        = string
  description = "ECR image URI for the API task (tag or digest)."
}

variable "container_port" {
  type        = number
  description = "Container listen port (APP PORT / ALB target)."
  default     = 3000
}

variable "cpu" {
  type        = number
  description = "Fargate task CPU units."
  default     = 512
}

variable "memory" {
  type        = number
  description = "Fargate task memory (MiB)."
  default     = 1024
}

variable "desired_count" {
  type        = number
  description = "Initial desired task count (clamped by autoscaling min/max)."
  default     = 1
}

variable "min_capacity" {
  type        = number
  description = "Autoscaling floor (Infra §2.2: 1)."
  default     = 1

  validation {
    condition     = var.min_capacity >= 1 && var.min_capacity <= 5
    error_message = "min_capacity must be between 1 and 5 (Infra §2.2)."
  }
}

variable "max_capacity" {
  type        = number
  description = "Autoscaling ceiling (Infra §2.2: 5)."
  default     = 5

  validation {
    condition     = var.max_capacity >= 1 && var.max_capacity <= 5 && var.max_capacity >= var.min_capacity
    error_message = "max_capacity must be between 1 and 5 and >= min_capacity (Infra §2.2)."
  }
}

variable "cpu_target_utilization" {
  type        = number
  description = "Target average CPU percent for scale-out (Infra §2.2: >70%)."
  default     = 70

  validation {
    condition     = var.cpu_target_utilization >= 70 && var.cpu_target_utilization <= 100
    error_message = "cpu_target_utilization must be >= 70 (Infra §2.2)."
  }
}

variable "websocket_target_connections_per_task" {
  type        = number
  description = "Target average ActiveWebSocketConnections per task for scale-out."
  default     = 200
}

variable "stop_timeout_seconds" {
  type        = number
  description = "ECS stopTimeout so SIGTERM can drain WebSockets before kill (INF-012)."
  default     = 120
}

variable "log_retention_days" {
  type        = number
  description = "CloudWatch log retention for /mi-iptv/{env}/api."
  default     = 30
}

variable "container_insights" {
  type        = bool
  description = "Enable ECS Container Insights on the cluster."
  default     = true
}

variable "assign_public_ip" {
  type        = bool
  description = "Fargate public IP (false — private app + NAT)."
  default     = false
}

variable "enable_execute_command" {
  type        = bool
  description = "ECS Exec for break-glass (prefer false on prod MVP)."
  default     = false
}

variable "target_group_arn" {
  type        = string
  description = "Optional ALB target group ARN (INF-030). When set, registers the api container."
  default     = null
  nullable    = true
}
