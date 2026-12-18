# INF-011 — QA/Staging runtime readiness (production-like Multi-AZ data plane already in main.tf).
# INF-030 ALB is wired in main.tf; ECS service attach follows when QA adopts ecs_fargate_api.

resource "aws_cloudwatch_log_group" "api" {
  name              = "/mi-iptv/qa/api"
  retention_in_days = 30

  tags = merge(module.naming_tags.tags, {
    Name    = "${module.naming_tags.name_prefix}-api-logs"
    Purpose = "staging_contract_validation"
  })
}

resource "aws_cloudwatch_log_group" "qa_mocks" {
  name              = "/mi-iptv/qa/mocks"
  retention_in_days = 14

  tags = merge(module.naming_tags.tags, {
    Name    = "${module.naming_tags.name_prefix}-mocks-logs"
    Purpose = "staging_mock_sources"
  })
}

resource "aws_ecs_cluster" "qa" {
  name = "${module.naming_tags.name_prefix}-cluster"

  setting {
    name  = "containerInsights"
    value = "enabled"
  }

  tags = merge(module.naming_tags.tags, {
    Name    = "${module.naming_tags.name_prefix}-cluster"
    Purpose = "staging_contract_validation"
  })
}

resource "aws_ecs_cluster_capacity_providers" "qa" {
  cluster_name = aws_ecs_cluster.qa.name

  capacity_providers = ["FARGATE", "FARGATE_SPOT"]

  default_capacity_provider_strategy {
    capacity_provider = "FARGATE"
    weight            = 1
    base              = 1
  }
}
