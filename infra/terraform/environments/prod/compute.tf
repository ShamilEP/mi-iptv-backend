# INF-012 — PROD ECS Fargate API with autoscaling 1–5 (CPU >70% + WebSocket load).
# INF-030 — registers tasks with ALB target group.

module "ecs_api" {
  source = "../../modules/ecs_fargate_api"

  name_prefix               = module.naming_tags.name_prefix
  tags                      = module.naming_tags.tags
  environment               = "prod"
  private_app_subnet_ids    = module.network.private_app_subnet_ids
  app_security_group_id     = module.network.app_security_group_id
  container_image           = coalesce(var.api_container_image, "${module.ecr.repository_url}:latest")
  container_port            = var.app_port
  cpu                       = var.ecs_cpu
  memory                    = var.ecs_memory
  desired_count             = var.ecs_desired_count
  min_capacity              = var.ecs_min_capacity
  max_capacity              = var.ecs_max_capacity
  cpu_target_utilization    = var.ecs_cpu_target_utilization
  websocket_target_connections_per_task = var.ecs_websocket_target_connections
  stop_timeout_seconds      = var.ecs_stop_timeout_seconds
  log_retention_days        = var.api_log_retention_days
  container_insights        = true
  assign_public_ip          = false
  enable_execute_command    = false
  target_group_arn          = module.alb_edge.target_group_arn
}
