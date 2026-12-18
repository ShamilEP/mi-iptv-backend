output "cluster_name" {
  value = aws_ecs_cluster.this.name
}

output "cluster_arn" {
  value = aws_ecs_cluster.this.arn
}

output "service_name" {
  value = aws_ecs_service.api.name
}

output "service_arn" {
  value = aws_ecs_service.api.id
}

output "task_definition_arn" {
  value = aws_ecs_task_definition.api.arn
}

output "task_definition_family" {
  value = aws_ecs_task_definition.api.family
}

output "execution_role_arn" {
  value = aws_iam_role.execution.arn
}

output "task_role_arn" {
  value = aws_iam_role.task.arn
}

output "api_log_group_name" {
  value = aws_cloudwatch_log_group.api.name
}

output "autoscaling_min_capacity" {
  value = aws_appautoscaling_target.api.min_capacity
}

output "autoscaling_max_capacity" {
  value = aws_appautoscaling_target.api.max_capacity
}

output "cpu_target_utilization" {
  value = var.cpu_target_utilization
}

output "websocket_target_connections_per_task" {
  value = var.websocket_target_connections_per_task
}

output "websocket_metric_namespace" {
  value = local.websocket_metric_namespace
}

output "websocket_metric_name" {
  value = local.websocket_metric_name
}

output "stop_timeout_seconds" {
  value = var.stop_timeout_seconds
}

output "container_port" {
  value = var.container_port
}
