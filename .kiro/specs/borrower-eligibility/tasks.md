# Implementation Plan: Borrower Eligibility Gate (loans-api)

Single-repo feature. Scoped to `src/handlers` + `template.yml`.

- [x] 1. Eligibility module (`src/handlers/eligibility.ts`)
  - Pure `evaluateEligibility(loans, maxActive)` → `{ok}` | `{ok:false, reason}`.
  - Fine-bearing set `{OVERDUE_DISPUTED, RETURNED_DAMAGED}`, unpaid when `finePaid !== true`;
    fines take precedence over count; missing status counts as ACTIVE.
  - _Requirements: 1.1, 1.4, 2.1, 2.3, 3.3_

- [x] 2. Unit-test the eligibility module
  - under/at/over limit; RETURNED excluded; unpaid fine; paid fine; precedence; legacy row.
  - _Requirements: 1.3, 2.1, 2.2, 3.3_

- [x] 3. Gate in `create-loan.ts`
  - After body validation, one `QueryCommand` on `userId-index`; map items to
    `{status, finePaid}`; `evaluateEligibility`; on ineligible return 403 `{message, reason}`
    BEFORE any books-api call or PutItem. `MAX_ACTIVE_LOANS` env (default 3).
  - _Requirements: 1.2, 1.3, 2.2, 3.1, 3.2, 3.4_

- [x] 4. Fine-payment endpoint (`src/handlers/fine.ts`)
  - `PATCH /fines/{loanId}`: authz (401/403), 404 missing, 409 if no fine, else
    `UpdateItem SET finePaid = true` → 200 DTO.
  - _Requirements: 4.1, 4.2, 4.3_

- [x] 5. Wire template.yml
  - `MAX_ACTIVE_LOANS` env on `CreateLoan`; new `PayFine` function → `PATCH /fines/{loanId}`
    with `DynamoDBCrudPolicy` on LoansTable.
  - _Requirements: 1.2, 5.2_

- [x] 6. Tests + build
  - create-loan: 403 MAX_ACTIVE_LOANS (no books call, no PutItem), 403 UNPAID_FINES, eligible
    still 201 (existing tests get a Query mock). fine handler: 200/404/403/409.
  - `npm run build` + `sam build` green.
  - _Requirements: 5.1, 5.3_

- [ ] 7. (Optional, requires approval) Deploy to staging + live check
  - 3 active loans → 4th POST /loans = 403; damaged return → next POST = 403 UNPAID_FINES;
    PATCH /fines clears it → POST succeeds.
  - _Requirements: 1.3, 2.2, 4.1_
