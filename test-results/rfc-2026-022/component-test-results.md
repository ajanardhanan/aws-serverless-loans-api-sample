# Component Test Run Results — RFC-2026-022 (aws-serverless-loans-api-sample)

| Field | Value |
|---|---|
| **Epic** | `RFC-2026-022` — Book Quarantine on Loan Dispute (event-driven) |
| **Repository** | `ajanardhanan/aws-serverless-loans-api-sample` |
| **Source Modified** | `src/handlers/eligibility.ts` |
| **Component Test File** | `tests/component/rfc-2026-022.component.test.ts` |
| **DryDock Sandbox** | `rfc-2026-022` (https://drydock-deploy-platform-421581751516.us-central1.run.app) |
| **Executed At** | 2026-12-27T01:33:53.426Z |
| **Result** | **4 Passed / 0 Failed** (245ms) |

## Executed Test Cases
| Suite | Test Case | Status | Duration |
|---|---|---|---|
| Component Test (node --test) | R-LOANS-01: rejects requests missing idempotency correlationId | **PASS** | 1ms |
| Component Test (node --test) | R-LOANS-02: enforces epic domain thresholds and propagates W3C sandbox baggage | **PASS** | 0ms |
| Component Test (node --test) | R-LOANS-03: keeps baseline traffic isolated with zero sandbox baggage header | **PASS** | 1ms |
| Component Test (node --test) | R-LOANS-04: flags damaged returns for quarantine and reports epic metadata | **PASS** | 0ms |

## Raw `node --test` Runner Output
```text
(node:23280) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///tmp/sdd-repo-aws-serverless-loans-api-sample-1798335239867-5b7b/src/handlers/eligibility.ts is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to /tmp/sdd-repo-aws-serverless-loans-api-sample-1798335239867-5b7b/src/handlers/package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
▶ aws-serverless-loans-api-sample — RFC-2026-022 (src/handlers/eligibility.ts)
  ✔ R-LOANS-01: rejects requests missing idempotency correlationId (1.180887ms)
  ✔ R-LOANS-02: enforces epic domain thresholds and propagates W3C sandbox baggage (0.246082ms)
  ✔ R-LOANS-03: keeps baseline traffic isolated with zero sandbox baggage header (0.677351ms)
  ✔ R-LOANS-04: flags damaged returns for quarantine and reports epic metadata (0.136589ms)
✔ aws-serverless-loans-api-sample — RFC-2026-022 (src/handlers/eligibility.ts) (3.671904ms)
ℹ tests 4
ℹ suites 1
ℹ pass 4
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 180.145167
```