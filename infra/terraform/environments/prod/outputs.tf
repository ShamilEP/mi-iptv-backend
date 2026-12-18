output "name_prefix" {
  value = module.naming_tags.name_prefix
}

output "tags" {
  value = module.naming_tags.tags
}

output "vpc_id" {
  value = module.network.vpc_id
}

output "public_subnet_ids" {
  value = module.network.public_subnet_ids
}

output "private_app_subnet_ids" {
  value = module.network.private_app_subnet_ids
}

output "private_data_subnet_ids" {
  value = module.network.private_data_subnet_ids
}

output "alb_security_group_id" {
  value = module.network.alb_security_group_id
}

output "app_security_group_id" {
  value = module.network.app_security_group_id
}

output "db_security_group_id" {
  value = module.network.db_security_group_id
}

output "redis_security_group_id" {
  value = module.network.redis_security_group_id
}

output "db_endpoint" {
  value = module.rds_postgres.db_endpoint
}

output "db_port" {
  value = module.rds_postgres.db_port
}

output "db_name" {
  value = module.rds_postgres.db_name
}

output "db_multi_az" {
  value = module.rds_postgres.multi_az
}

output "db_parameter_group_name" {
  value = module.rds_postgres.parameter_group_name
}

output "db_required_extensions" {
  value = module.rds_postgres.required_extensions
}

output "db_backup_retention_days" {
  value = module.rds_postgres.backup_retention_days
}

output "db_backup_window" {
  value = module.rds_postgres.backup_window
}

output "db_point_in_time_recovery_enabled" {
  value = module.rds_postgres.point_in_time_recovery_enabled
}

output "redis_cache_endpoint" {
  value = module.elasticache_redis.cache_primary_endpoint
}

output "redis_session_endpoint" {
  value = module.elasticache_redis.session_primary_endpoint
}

output "redis_port" {
  value = module.elasticache_redis.port
}

output "redis_multi_az" {
  value = module.elasticache_redis.multi_az
}

output "redis_eviction_policies" {
  value = module.elasticache_redis.eviction_policies
}

output "redis_keyspace_prefixes" {
  value = module.elasticache_redis.keyspace_prefixes
}

output "dns_zone_id" {
  value = module.dns_acm.zone_id
}

output "dns_zone_name" {
  value = module.dns_acm.zone_name
}

output "dns_name_servers" {
  value = module.dns_acm.name_servers
}

output "api_hostname" {
  value = module.dns_acm.api_hostname
}

output "realtime_hostname" {
  value = module.dns_acm.realtime_hostname
}

output "acm_certificate_arn" {
  value = module.dns_acm.certificate_arn
}

output "acm_auto_renewal" {
  value = module.dns_acm.auto_renewal
}

output "alb_arn" {
  value = module.alb_edge.alb_arn
}

output "alb_dns_name" {
  value = module.alb_edge.alb_dns_name
}

output "alb_zone_id" {
  value = module.alb_edge.alb_zone_id
}

output "alb_target_group_arn" {
  value = module.alb_edge.target_group_arn
}

output "alb_https_listener_arn" {
  value = module.alb_edge.https_listener_arn
}

output "alb_health_path" {
  value = module.alb_edge.health_path
}

output "alb_idle_timeout_seconds" {
  value = module.alb_edge.idle_timeout_seconds
}

output "alb_deregistration_delay_seconds" {
  value = module.alb_edge.deregistration_delay_seconds
}

output "alb_websocket_support" {
  value = module.alb_edge.websocket_support
}

output "ecr_repository_url" {
  value = module.ecr.repository_url
}

output "ecr_repository_name" {
  value = module.ecr.repository_name
}

output "ecr_scan_on_push" {
  value = module.ecr.scan_on_push
}

output "cdn_artwork_bucket_name" {
  value = module.cdn_artwork.bucket_name
}

output "cdn_artwork_domain_name" {
  value = module.cdn_artwork.distribution_domain_name
}

output "cdn_artwork_distribution_id" {
  value = module.cdn_artwork.distribution_id
}

output "cdn_artwork_cache_policy_id" {
  value = module.cdn_artwork.artwork_cache_policy_id
}

output "cdn_artwork_path_pattern" {
  value = module.cdn_artwork.artwork_path_pattern
}

output "cdn_thumbnail_variants" {
  value = module.cdn_artwork.thumbnail_variants
}

output "mail_domain" {
  value = module.ses_email_domain.mail_domain
}

output "mail_from_address" {
  value = module.ses_email_domain.from_address
}

output "mail_spf_record" {
  value = module.ses_email_domain.spf_record
}

output "mail_dmarc_record" {
  value = module.ses_email_domain.dmarc_record
}

output "mail_authentication" {
  value = module.ses_email_domain.authentication
}

output "cost_budget_name" {
  value = module.cost_budgets.budget_name
}

output "cost_budget_monthly_usd" {
  value = module.cost_budgets.monthly_budget_usd
}

output "cost_alerts_sns_topic_arn" {
  value = module.cost_budgets.sns_topic_arn
}

output "cost_anomaly_monitor_arn" {
  value = module.cost_budgets.anomaly_monitor_arn
}

output "cost_allocation_tag_keys" {
  value = module.cost_budgets.cost_allocation_tag_keys
}

output "ci_role_arn" {
  value = module.ci_oidc.role_arn
}

output "ci_role_name" {
  value = module.ci_oidc.role_name
}

output "ecs_cluster_name" {
  value = module.ecs_api.cluster_name
}

output "ecs_cluster_arn" {
  value = module.ecs_api.cluster_arn
}

output "ecs_service_name" {
  value = module.ecs_api.service_name
}

output "ecs_service_arn" {
  value = module.ecs_api.service_arn
}

output "ecs_task_definition_arn" {
  value = module.ecs_api.task_definition_arn
}

output "ecs_autoscaling_min_capacity" {
  value = module.ecs_api.autoscaling_min_capacity
}

output "ecs_autoscaling_max_capacity" {
  value = module.ecs_api.autoscaling_max_capacity
}

output "ecs_cpu_target_utilization" {
  value = module.ecs_api.cpu_target_utilization
}

output "ecs_websocket_target_connections" {
  value = module.ecs_api.websocket_target_connections_per_task
}

output "ecs_websocket_metric_namespace" {
  value = module.ecs_api.websocket_metric_namespace
}

output "ecs_websocket_metric_name" {
  value = module.ecs_api.websocket_metric_name
}

output "ecs_stop_timeout_seconds" {
  value = module.ecs_api.stop_timeout_seconds
}

output "api_log_group_name" {
  value = module.ecs_api.api_log_group_name
}

# Contract consumed by deploy / ops (INF-012 / INF-030).
output "environment_contract" {
  value = {
    environment        = "prod"
    purpose            = "user_facing_autoscaled"
    account            = "mi-iptv-prod"
    app_env            = "prod"
    api_hostname       = module.dns_acm.api_hostname
    realtime_hostname  = module.dns_acm.realtime_hostname
    health_path        = module.alb_edge.health_path
    alb_dns_name       = module.alb_edge.alb_dns_name
    alb_idle_timeout_s = module.alb_edge.idle_timeout_seconds
    alb_dereg_delay_s  = module.alb_edge.deregistration_delay_seconds
    ci_role_arn        = module.ci_oidc.role_arn
    ecs_cluster_name   = module.ecs_api.cluster_name
    ecs_service_name   = module.ecs_api.service_name
    ecs_min_capacity   = module.ecs_api.autoscaling_min_capacity
    ecs_max_capacity   = module.ecs_api.autoscaling_max_capacity
    cpu_target_pct     = module.ecs_api.cpu_target_utilization
    websocket_target   = module.ecs_api.websocket_target_connections_per_task
    stop_timeout_s     = module.ecs_api.stop_timeout_seconds
    api_log_group      = module.ecs_api.api_log_group_name
    ecr_repository_url = module.ecr.repository_url
    vpc_id             = module.network.vpc_id
  }
}
