variable "name_prefix" {
  type        = string
  description = "Resource name prefix (e.g. mi-iptv-prod)."
}

variable "tags" {
  type        = map(string)
  description = "Tags applied to edge / ALB resources."
}

variable "vpc_id" {
  type        = string
  description = "VPC ID for the target group."
}

variable "public_subnet_ids" {
  type        = list(string)
  description = "Public subnet IDs for the internet-facing ALB."
}

variable "alb_security_group_id" {
  type        = string
  description = "ALB security group (from network module; 80/443 ingress)."
}

variable "certificate_arn" {
  type        = string
  description = "ACM certificate ARN for TLS termination (from dns_acm)."
}

variable "api_hostname" {
  type        = string
  description = "Host header for the REST API (host-based HTTPS rule)."
}

variable "realtime_hostname" {
  type        = string
  description = "Host header for WebSocket realtime (host-based HTTPS rule)."
}

variable "zone_id" {
  type        = string
  description = "Route 53 zone ID for api/realtime alias A records."
}

variable "app_port" {
  type        = number
  description = "Container / target port (matches ECS task)."
  default     = 3000
}

variable "health_path" {
  type        = string
  description = "ALB target-group health check path (Infra §2.2)."
  default     = "/health"
}

variable "idle_timeout_seconds" {
  type        = number
  description = "ALB idle timeout; must cover quiet WebSocket heartbeats (default 60s is too low)."
  default     = 3600

  validation {
    condition     = var.idle_timeout_seconds >= 60 && var.idle_timeout_seconds <= 4000
    error_message = "idle_timeout_seconds must be between 60 and 4000 (AWS ALB limits)."
  }
}

variable "deregistration_delay_seconds" {
  type        = number
  description = "Target deregistration delay so WebSocket drain can finish (align with ECS stopTimeout)."
  default     = 120
}

variable "enable_http2" {
  type        = bool
  description = "ALB HTTP/2 (HTTPS). WebSocket upgrades still use HTTP/1.1 on the connection."
  default     = true
}

variable "ssl_policy" {
  type        = string
  description = "TLS policy for the HTTPS listener (SEC-020: TLS 1.3 preferred, TLS 1.2 minimum)."
  default     = "ELBSecurityPolicy-TLS13-1-2-2021-06"

  validation {
    condition = can(regex("(?i)TLS13|TLS-1-2|FS-1-2", var.ssl_policy))
    error_message = "ssl_policy must be an AWS ELB policy that allows TLS 1.2+ (prefer TLS 1.3 policies such as ELBSecurityPolicy-TLS13-1-2-2021-06)."
  }
}
