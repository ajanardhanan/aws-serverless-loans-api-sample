# Requirements: Borrower Eligibility Gate (loans-api)

## Introduction

A borrower must be **eligible** before a new loan is created. Two rules, both evaluated
against loans-api state only (no books-api change, no cross-repo contract):

1. A borrower may hold at most **N active loans** (default N = 3).
2. A borrower must have **no unpaid overdue/damaged fines**.

The check runs in `POST /loans` **before** any books-api call, so an ineligible request
never reserves a book (no compensation needed). This is a single-repo feature.

Baseline: loans have `{ loanId, bookId, userId, checkedOutAt, status }` where `status ∈
ACTIVE | RETURNED | RETURNED_DAMAGED | OVERDUE_DISPUTED` (default `ACTIVE`). `userId-index`
GSI exists. There is no fine state yet.

## Requirements

### Requirement 1 — Maximum active loans

**User story:** As the library, I want to cap how many books a borrower holds at once, so
inventory is shared fairly.

#### Acceptance Criteria

1. The system SHALL treat a loan as "active" when its `status = ACTIVE`.
2. The maximum SHALL be configurable via env var `MAX_ACTIVE_LOANS` (default `3`).
3. WHEN a borrower already has `>= MAX_ACTIVE_LOANS` active loans AND requests a new loan
   THEN the system SHALL reject with `403` and SHALL NOT call books-api or write a loan.
4. The active-loan count SHALL be derived by querying the borrower's loans via the
   `userId-index` GSI and counting `status = ACTIVE`.
5. The count check is a best-effort gate; the design SHALL document the TOCTOU race under
   concurrent requests (two simultaneous creates may each pass the check), and SHALL state
   it as an accepted trade-off with a noted upgrade path.

### Requirement 2 — No unpaid fines

**User story:** As the library, I want borrowers with outstanding fines to settle them
before borrowing again.

#### Acceptance Criteria

1. The system SHALL treat a loan as carrying an **unpaid fine** when its `status` is
   `OVERDUE_DISPUTED` or `RETURNED_DAMAGED` AND it is not marked `finePaid = true`.
2. WHEN a borrower has one or more loans with an unpaid fine AND requests a new loan THEN
   the system SHALL reject with `403` and SHALL NOT call books-api or write a loan.
3. The fine check SHALL reuse the same `userId-index` query as Requirement 1 (single query
   serves both rules).

### Requirement 3 — Eligibility response semantics

**User story:** As an API consumer, I want a clear reason when I'm blocked.

#### Acceptance Criteria

1. An eligibility rejection SHALL return HTTP `403` with a JSON body
   `{ message, reason }` where `reason ∈ "MAX_ACTIVE_LOANS" | "UNPAID_FINES"`.
2. The eligibility check SHALL occur AFTER identity/body validation but BEFORE the books-api
   availability check and reservation.
3. WHEN both rules are violated THEN the system MAY report either reason; the design SHALL
   state the precedence (fines checked first is acceptable).
4. The existing success (`201`) and other error contracts (`400/401/404/409/502`) SHALL be
   preserved for eligible borrowers.

### Requirement 4 — Fine payment (support for Requirement 2)

**User story:** As an operator, I want to mark a loan's fine as paid so the borrower
becomes eligible again.

#### Acceptance Criteria

1. The system SHALL expose `PATCH /loans/{loanId}/fine` (Cognito-authorized) that sets
   `finePaid = true` on the loan.
2. The caller SHALL only modify their own loan (loan `userId` == caller `sub`), else `403`;
   a missing loan SHALL return `404`.
3. WHEN the loan has no fine (status not in the fine-bearing set) THEN the system SHALL
   return `409` (nothing to pay).
4. This endpoint keeps the unpaid-fines rule testable and provides a path to clear a fine;
   fine *assessment* (how a fine amount is created) is out of scope — a damaged/overdue
   loan is treated as a fine until `finePaid = true`.

### Requirement 5 — Conventions & scope

#### Acceptance Criteria

1. AWS SDK v3, honor `AWS_SAM_LOCAL`, Node.js 24; unit tests via `aws-sdk-client-mock` +
   mocha/chai.
2. Changes SHALL be limited to loans-api (`src/handlers`) and `template.yml`. No books-api
   or event-contract change.
3. The eligibility logic SHALL be a small, unit-testable module reused by `create-loan`.
