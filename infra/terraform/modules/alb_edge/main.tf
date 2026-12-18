# INF-030 / SEC-020 — Application Load Balancer edge: TLS termination (TLS 1.3 /
# 1.2 min), HTTP→HTTPS redirect, /health checks, and WebSocket-friendly idle
# timeouts (Infra §2.2; Security §3.1). Clients use https:// and wss:// only.
# HSTS is emitted by the app (ALB cannot set response headers).
#
# Route 53 aliases live here (not in dns_acm) to avoid a Terraform cycle:
# dns_acm issues the ACM cert → this module terminates TLS → aliases point at the ALB.

locals {
  health_path = startswith(var.health_path, "/") ? var.health_path : "/${var.health_path}"
}

resource "aws_lb" "edge" {
  name               = "${var.name_prefix}-alb"
  load_balancer_type = "application"
  internal           = false
  security_groups    = [var.alb_security_group_id]
  subnets            = var.public_subnet_ids

  idle_timeout                     = var.idle_timeout_seconds
  enable_http2                     = var.enable_http2
  enable_deletion_protection       = false
  drop_invalid_header_fields       = true
  enable_cross_zone_load_balancing = true

  tags = merge(var.tags, {
    Name              = "${var.name_prefix}-alb"
    Purpose           = "edge_tls_websocket"
    IdleTimeoutSeconds = tostring(var.idle_timeout_seconds)
    HealthPath        = local.health_path
  })
}

resource "aws_lb_target_group" "api" {
  name        = "${var.name_prefix}-api"
  port        = var.app_port
  protocol    = "HTTP"
  vpc_id      = var.vpc_id
  target_type = "ip"

  deregistration_delay = var.deregistration_delay_seconds

  health_check {
    enabled             = true
    path                = local.health_path
    protocol            = "HTTP"
    matcher             = "200"
    interval            = 30
    timeout             = 5
    healthy_threshold   = 2
    unhealthy_threshold = 3
  }

  # ALB supports WebSocket Upgrade natively; keep stickiness off —
  # Redis pub/sub fan-out (BE-078) covers multi-task realtime.
  stickiness {
    type    = "lb_cookie"
    enabled = false
  }

  tags = merge(var.tags, {
    Name       = "${var.name_prefix}-api-tg"
    HealthPath = local.health_path
  })

  lifecycle {
    create_before_destroy = true
  }
}

# HTTP → HTTPS redirect (DoD).
resource "aws_lb_listener" "http" {
  load_balancer_arn = aws_lb.edge.arn
  port              = 80
  protocol          = "HTTP"

  default_action {
    type = "redirect"

    redirect {
      port        = "443"
      protocol    = "HTTPS"
      status_code = "HTTP_301"
    }
  }

  tags = merge(var.tags, {
    Name = "${var.name_prefix}-http-redirect"
  })
}

# HTTPS TLS termination (DoD). Default rejects unknown Host headers.
resource "aws_lb_listener" "https" {
  load_balancer_arn = aws_lb.edge.arn
  port              = 443
  protocol          = "HTTPS"
  ssl_policy        = var.ssl_policy
  certificate_arn   = var.certificate_arn

  default_action {
    type = "fixed-response"

    fixed_response {
      content_type = "text/plain"
      message_body = "Not Found"
      status_code  = "404"
    }
  }

  tags = merge(var.tags, {
    Name = "${var.name_prefix}-https"
  })
}

resource "aws_lb_listener_rule" "api_host" {
  listener_arn = aws_lb_listener.https.arn
  priority     = 10

  action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.api.arn
  }

  condition {
    host_header {
      values = [var.api_hostname]
    }
  }

  tags = merge(var.tags, {
    Name = "${var.name_prefix}-https-api"
  })
}

resource "aws_lb_listener_rule" "realtime_host" {
  listener_arn = aws_lb_listener.https.arn
  priority     = 20

  action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.api.arn
  }

  condition {
    host_header {
      values = [var.realtime_hostname]
    }
  }

  tags = merge(var.tags, {
    Name = "${var.name_prefix}-https-realtime"
  })
}

# Alias A records for api + realtime (completes INF-004 live wiring).
resource "aws_route53_record" "api_alias" {
  zone_id = var.zone_id
  name    = var.api_hostname
  type    = "A"

  alias {
    name                   = aws_lb.edge.dns_name
    zone_id                = aws_lb.edge.zone_id
    evaluate_target_health = true
  }
}

resource "aws_route53_record" "realtime_alias" {
  zone_id = var.zone_id
  name    = var.realtime_hostname
  type    = "A"

  alias {
    name                   = aws_lb.edge.dns_name
    zone_id                = aws_lb.edge.zone_id
    evaluate_target_health = true
  }
}
