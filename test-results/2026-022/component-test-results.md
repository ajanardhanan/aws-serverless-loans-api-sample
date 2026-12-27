# Component Test Run Results — 2026-022 (aws-serverless-loans-api-sample)

| Field | Value |
|---|---|
| **Epic** | `2026-022` — Book Quarantine on Loan Dispute (event-driven) |
| **Repository** | `ajanardhanan/aws-serverless-loans-api-sample` |
| **Source Modified** | `src/handlers/eligibility.ts` |
| **Component Test File** | `tests/component/2026-022.component.test.ts` |
| **DryDock Sandbox** | `2026-022` (https://drydock-deploy-platform-421581751516.us-central1.run.app) |
| **Executed At** | 2026-12-27T01:28:57.205Z |
| **Result** | **0 Passed / 1 Failed** (206ms) |

## Executed Test Cases
| Suite | Test Case | Status | Duration |
|---|---|---|---|
| Component Test (node --test) | aws-serverless-loans-api-sample: tests/component/2026-022.component.test.ts | **FAIL** | 206ms |

## Raw `node --test` Runner Output
```text
node:internal/modules/run_main:107
    triggerUncaughtException(
    ^

/tmp/sdd-repo-aws-serverless-loans-api-sample-1798334942774-5c5c/src/handlers/eligibility.ts:112
// =============================================================================
export interface 2026022PolicyInput {
       ^^^^^^^^^
  correlationId: string;

SyntaxError [ERR_INVALID_TYPESCRIPT_SYNTAX]: Expected '{', got 'interface'
    at parseTypeScript (node:internal/modules/typescript:72:36)
    at processTypeScriptCode (node:internal/modules/typescript:146:42)
    at stripTypeScriptModuleTypes (node:internal/modules/typescript:215:22)
    at Object.getFileProtocolModuleFormat [as file:] (node:internal/modules/esm/get_format:206:26)
    at defaultGetFormat (node:internal/modules/esm/get_format:283:36)
    at defaultLoadSync (node:internal/modules/esm/load:161:16)
    at #loadAndMaybeBlockOnLoaderThread (node:internal/modules/esm/loader:806:12)
    at #loadSync (node:internal/modules/esm/loader:838:53)
    at ModuleLoader.load (node:internal/modules/esm/loader:787:26)
    at ModuleLoader.loadAndTranslate (node:internal/modules/esm/loader:498:31) {
  code: 'ERR_INVALID_TYPESCRIPT_SYNTAX'
}

Node.js v24.24.0
✖ /tmp/sdd-repo-aws-serverless-loans-api-sample-1798334942774-5c5c/tests/component/2026-022.component.test.ts (135.161408ms)
ℹ tests 1
ℹ suites 0
ℹ pass 0
ℹ fail 1
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 146.238295

✖ failing tests:

test at tests/component/2026-022.component.test.ts:1:1
✖ /tmp/sdd-repo-aws-serverless-loans-api-sample-1798334942774-5c5c/tests/component/2026-022.component.test.ts (135.161408ms)
  'test failed'
```