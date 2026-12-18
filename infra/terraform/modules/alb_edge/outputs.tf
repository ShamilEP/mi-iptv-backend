output "alb_arn" {
  value = aws_lb.edge.arn
}

output "alb_dns_name" {
  value       = aws_lb.edge.dns_name
  description = "ALB DNS name for Route 53 aliases / ops."
}

output "alb_zone_id" {
  value       = aws_lb.edge.zone_id
  description = "Canonical hosted zone ID of the ALB (for alias records)."
}

output "alb_arn_suffix" {
  value = aws_lb.edge.arn_suffix
}

output "target_group_arn" {
  value       = aws_lb_target_group.api.arn
  description = "Target group ARN for ECS service load_balancer attachment."
}

output "target_group_name" {
  value = aws_lb_target_group.api.name
}

output "https_listener_arn" {
  value = aws_lb_listener.https.arn
}

output "http_listener_arn" {
  value = aws_lb_listener.http.arn
}

output "health_path" {
  value = local.health_path
}

output "idle_timeout_seconds" {
  value = var.idle_timeout_seconds
}

output "deregistration_delay_seconds" {
  value = var.deregistration_delay_seconds
}

output "ssl_policy" {
  value = var.ssl_policy
}

output "websocket_support" {
  value = {
    protocol_upgrade     = "HTTP/1.1 Upgrade (ALB native)"
    client_scheme        = "wss"
    idle_timeout_seconds = var.idle_timeout_seconds
    realtime_path        = "/realtime"
    stickiness           = false
  }
  description = "Contract for WebSocket edge behavior (INF-030 / SEC-020: clients use wss only)."
}

output "tls_enforcement" {
  value = {
    ssl_policy           = var.ssl_policy
    http_to_https        = true
    hsts_app_layer       = true
    certificate_renewal  = "acm-managed"
    realtime_client_scheme = "wss"
  }
  description = "SEC-020 TLS enforcement contract (edge + app HSTS / WSS)."
}
