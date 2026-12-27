# Component Test Run Results — LIB-208 (aws-serverless-loans-api-sample)

| Field | Value |
|---|---|
| **Epic** | `LIB-208` — Recall & Extension Orchestration |
| **Repository** | `ajanardhanan/aws-serverless-loans-api-sample` |
| **Source Modified** | `src/handlers/eligibility.ts` |
| **Component Test File** | `tests/component/lib-208.component.test.ts` |
| **DryDock Sandbox** | `lib-208` (https://drydock-deploy-platform-421581751516.us-central1.run.app) |
| **Executed At** | 2026-12-27T01:39:54.697Z |
| **Result** | **0 Passed / 1 Failed** (324ms) |

## Executed Test Cases
| Suite | Test Case | Status | Duration |
|---|---|---|---|
| Component Test (node --test) | aws-serverless-loans-api-sample: tests/component/lib-208.component.test.ts | **FAIL** | 324ms |

## Raw `node --test` Runner Output
```text
(node:44380) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///tmp/sdd-repo-aws-serverless-loans-api-sample-1798335597690-ce20/src/handlers/eligibility.ts is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to /tmp/sdd-repo-aws-serverless-loans-api-sample-1798335597690-ce20/src/handlers/package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
file:///tmp/sdd-repo-aws-serverless-loans-api-sample-1798335597690-ce20/src/handlers/eligibility.ts:245
export function evaluateLIB208Policy(input                   )                     {
       ^

SyntaxError: Identifier 'evaluateLIB208Policy' has already been declared
    at compileSourceTextModule (node:internal/modules/esm/utils:319:16)
    at ModuleLoader.moduleStrategy (node:internal/modules/esm/translators:89:18)
    at ModuleLoader.<anonymous> (node:internal/modules/esm/translators:681:10)
    at #translate (node:internal/modules/esm/loader:438:20)
    at afterLoad (node:internal/modules/esm/loader:506:29)
    at ModuleLoader.loadAndTranslate (node:internal/modules/esm/loader:511:12)
    at #getOrCreateModuleJobAfterResolve (node:internal/modules/esm/loader:564:36)
    at afterResolve (node:internal/modules/esm/loader:611:52)
    at ModuleLoader.getOrCreateModuleJob (node:internal/modules/esm/loader:617:12)
    at ModuleJob.syncLink (node:internal/modules/esm/module_job:276:33)

Node.js v24.24.0
✖ /tmp/sdd-repo-aws-serverless-loans-api-sample-1798335597690-ce20/tests/component/lib-208.component.test.ts (222.342759ms)
ℹ tests 1
ℹ suites 0
ℹ pass 0
ℹ fail 1
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 240.205865

✖ failing tests:

test at tests/component/lib-208.component.test.ts:1:1
✖ /tmp/sdd-repo-aws-serverless-loans-api-sample-1798335597690-ce20/tests/component/lib-208.component.test.ts (222.342759ms)
  'test failed'
```