# BE-091: Aggregate QoE for dashboards

- **Status:** Implemented (awaiting review)
- **Refs:** NFR-008; Infra §4.2; BE-090
- **Task:** BE-091

## Goal

Turn anonymous QoE samples into dashboard numbers: nearest-rank P50/P95 by
app version, device, and network, plus stream error rate per source provider,
scraped by Grafana through Prometheus text.

## Scrape

| Method | Path | Auth | Status |
| --- | --- | --- | --- |
| `GET` | `/metrics/qoe` | public (same class as `/health`) | `200` text |

Query `windowHours` is optional (default `24`, max `168`). Invalid values
return `400` `QOE_WINDOW_INVALID`.

Ingest gained an optional batch field `network` (`wifi`, `ethernet`,
`cellular`, or another short label). Missing app version, device, or network
aggregates as `unknown`. The scrape never emits session ids or account ids.

## Gauges

| Metric | Labels |
| --- | --- |
| `mi_iptv_qoe_ttff_ms` | `quantile` (`0.5`, `0.95`), `app_version`, `device`, `network` |
| `mi_iptv_qoe_rebuffer_duration_ms` | same |
| `mi_iptv_qoe_ttff_hour_ms` | plus `hour` (UTC hour start) |
| `mi_iptv_qoe_rebuffer_duration_hour_ms` | plus `hour` |
| `mi_iptv_qoe_provider_error_rate` | `source_provider` (fraction of samples with `streamErrorsCount > 0`) |
| `mi_iptv_qoe_provider_stream_errors` | `source_provider` (sum of error counts) |

Percentiles use nearest-rank. TTFF P50 target from Infra §4.2 is 1500 ms
(red threshold on the dashboard).

## Grafana

- Dashboard: `infra/grafana/dashboards/qoe-playback.json` (`uid` `mi-iptv-qoe`)
- Provisioning stub: `infra/grafana/provisioning/dashboards/qoe.yaml`
- Datasource uid expected by the dashboard: `prometheus`
- Mount the dashboard directory at `/var/lib/grafana/dashboards/mi-iptv`
- Scrape `GET /metrics/qoe` on the backend. No Prometheus client package.

Example scrape config:

```yaml
scrape_configs:
  - job_name: mi-iptv-qoe
    metrics_path: /metrics/qoe
    params:
      windowHours: ['24']
    static_configs:
      - targets: ['backend:3000']
```

## Privacy

Aggregates drop `anonymousSessionId`. `network` is a label, not an address.
Restrict `/metrics/qoe` at the load balancer when the API is internet-facing;
the process serves it without JWT so Prometheus can scrape it.

## Out of scope

- Postgres `telemetry.qoe_events` (still in-memory from BE-090)
- API availability dashboard (Infra §4.2 SLA panel)
- `GET /diagnostics/network` (BE-092)
