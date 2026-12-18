import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');

function read(rel: string): string {
  return readFileSync(join(root, rel), 'utf8');
}

describe('INF-030 ALB edge (TLS, redirect, /health, WebSocket idle)', () => {
  const moduleMain = read('infra/terraform/modules/alb_edge/main.tf');
  const moduleVars = read('infra/terraform/modules/alb_edge/variables.tf');
  const moduleOut = read('infra/terraform/modules/alb_edge/outputs.tf');
  const design = read('docs/infra/030-load-balancer.md');
  const ecsMain = read('infra/terraform/modules/ecs_fargate_api/main.tf');

  it('terminates TLS on HTTPS with ACM certificate', () => {
    assert.match(moduleMain, /aws_lb_listener" "https"/);
    assert.match(moduleMain, /protocol\s*=\s*"HTTPS"/);
    assert.match(moduleMain, /certificate_arn\s*=\s*var\.certificate_arn/);
    assert.match(moduleVars, /ssl_policy/);
    assert.match(design, /TLS termination/i);
  });

  it('redirects HTTP to HTTPS', () => {
    assert.match(moduleMain, /aws_lb_listener" "http"/);
    assert.match(moduleMain, /type\s*=\s*"redirect"/);
    assert.match(moduleMain, /protocol\s*=\s*"HTTPS"/);
    assert.match(moduleMain, /status_code\s*=\s*"HTTP_301"/);
    assert.match(design, /HTTP → HTTPS redirect|HTTP → HTTPS/i);
  });

  it('health-checks targets on /health', () => {
    assert.match(moduleMain, /aws_lb_target_group" "api"/);
    assert.match(moduleMain, /path\s*=\s*local\.health_path/);
    assert.match(moduleVars, /default\s*=\s*"\/health"/);
    assert.match(moduleOut, /health_path/);
    assert.match(design, /\/health/);
  });

  it('supports WebSocket with elevated idle timeout', () => {
    assert.match(moduleMain, /idle_timeout\s*=\s*var\.idle_timeout_seconds/);
    assert.match(moduleVars, /default\s*=\s*3600/);
    assert.match(moduleOut, /websocket_support/);
    assert.match(moduleOut, /realtime_path\s*=\s*"\/realtime"/);
    assert.match(moduleOut, /client_scheme\s*=\s*"wss"/);
    assert.match(design, /idle timeout|3600/i);
  });

  it('creates host-based rules for api and realtime', () => {
    assert.match(moduleMain, /aws_lb_listener_rule" "api_host"/);
    assert.match(moduleMain, /aws_lb_listener_rule" "realtime_host"/);
    assert.match(moduleMain, /host_header/);
  });

  it('wires ALB into env roots and PROD ECS attach', () => {
    for (const env of ['dev', 'qa', 'prod']) {
      const main = read(`infra/terraform/environments/${env}/main.tf`);
      assert.match(main, /module\s+"alb_edge"/);
      assert.match(main, /source\s*=\s*"\.\.\/\.\.\/modules\/alb_edge"/);
      assert.match(main, /certificate_arn\s*=\s*module\.dns_acm\.certificate_arn/);
    }
    const prodCompute = read('infra/terraform/environments/prod/compute.tf');
    assert.match(prodCompute, /target_group_arn\s*=\s*module\.alb_edge\.target_group_arn/);
    assert.match(ecsMain, /dynamic\s+"load_balancer"/);
  });
});
