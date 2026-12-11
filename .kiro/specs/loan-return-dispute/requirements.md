# Requirements: Loan Return & Dispute (Producer side of RFC-2026-022)

## Introduction

Producer half of cross-repo RFC `RFC-2026-022` (Book Quarantine on Loan Dispute). The Loans
API gains a loan lifecycle and a return endpoint. When a loan is returned **damaged** (or,
in a future phase, flagged **overdue past grace**), the Loans API marks the loan
`RETURNED_DAMAGED` / `OVERDUE_DISPUTED` and **emits a `BookQuarantineRequested` domain
event** to the shared EventBridge bus. Books-api consumes it asynchronously.

Baseline: loans currently have `{ loanId, bookId, userId, checkedOutAt }` and no status.
`bookId` is the book's `isbn`.

## Requirements

### Requirement 1 — Loan lifecycle state

**User story:** As the system, I need a loan to carry a status so returns and disputes are
represented.

#### Acceptance Criteria

1. A loan SHALL support `status` ∈ `ACTIVE | RETURNED | RETURNED_DAMAGED | OVERDUE_DISPUTED`,
   plus optional `dueDate` and `returnedAt` (ISO-8601) attributes.
2. WHEN a loan is created (`POST /loans`) THEN the system SHALL set `status = ACTIVE`.
3. WHEN a loan stored before this change (no `status`) is read THEN the system SHALL treat
   its status as `ACTIVE` (read-time default); NO backfill SHALL be required.
4. The existing `POST /loans` and `GET /loans/{userId}` response fields SHALL be preserved
   (additively extended with the new fields).

### Requirement 2 — Return a loan

**User story:** As a borrower (or operator), I want to return a loaned book and report its
condition, so the inventory reflects reality.

#### Acceptance Criteria

1. The system SHALL expose `PATCH /loans/{loanId}/return` requiring the shared Cognito
   authorizer. The caller SHALL be identified by the JWT `sub`.
2. The body SHALL be `{ condition }` where `condition` ∈ `OK | DAMAGED`. A missing/invalid
   body SHALL return `400`.
3. WHEN the loan does not exist THEN the system SHALL return `404`.
4. The caller SHALL only act on their own loan (loan `userId` == caller `sub`), else `403`.
5. WHEN the loan is not currently `ACTIVE` (already returned/disputed) THEN the system SHALL
   return `409` (no state change, no event).
6. WHEN `condition = OK` THEN the system SHALL set the loan `status = RETURNED`, set
   `returnedAt`, and SHALL NOT emit a quarantine event.
7. WHEN `condition = DAMAGED` THEN the system SHALL set the loan `status = RETURNED_DAMAGED`,
   set `returnedAt`, and SHALL emit a `BookQuarantineRequested` event (Requirement 3).
8. The loan state transition SHALL be guarded by a conditional update
   (`status = ACTIVE`) so concurrent returns cannot both succeed (the loser gets `409`).

### Requirement 3 — Emit the quarantine event

**User story:** As the reservations domain, I want a durable event when a book needs
quarantine, so books-api can react asynchronously and downstream consumers can fan out.

#### Acceptance Criteria

1. The event SHALL be published to the shared EventBridge bus with `source = "loans.api"`,
   `detail-type = "BookQuarantineRequested"`, and `detail` per RFC §2:
   `{ eventId, bookId, loanId, reason, disputedBy, occurredAt }`.
2. `eventId` SHALL be a newly generated UUID (the consumer's dedup key); `reason` SHALL be
   `RETURNED_DAMAGED` for a damaged return; `disputedBy` SHALL be the caller `sub`.
3. The event SHALL be emitted only AFTER the loan state transition (Requirement 2.7)
   succeeds, so an event never implies a loan state that wasn't recorded.
4. WHEN `events:PutEvents` fails THEN the system SHALL still return the loan transition
   result but SHALL log the failure (the loan is RETURNED_DAMAGED; quarantine can be
   re-driven). The endpoint SHALL return `200` with the updated loan, and the design SHALL
   note this eventual-consistency trade-off. (Alternative stricter behavior may be chosen in
   design; if so it must be stated.)

### Requirement 4 — Conventions & infrastructure

#### Acceptance Criteria

1. The system SHALL use AWS SDK v3 (`@aws-sdk/client-eventbridge`,
   `@aws-sdk/client-dynamodb`), honor `AWS_SAM_LOCAL`, and target Node.js 24.
2. The EventBridge bus name/ARN SHALL be a SAM parameter/resource; the function SHALL have
   least-privilege `events:PutEvents` only to that bus.
3. Unit tests SHALL use `aws-sdk-client-mock` for both DynamoDB and EventBridge, matching
   repo style; no network in tests.
4. The EventBridge client SHALL be injectable into the handler for testability (consistent
   with the injectable `BooksClient` pattern).

### Requirement 5 — Scope

#### Acceptance Criteria

1. The time-based **overdue sweep** (scheduler scanning past-due loans) is OUT OF SCOPE for
   this spec (RFC phase 3); the event `reason = OVERDUE_DISPUTED` value is reserved but not
   produced here.
2. No change to the existing reservation saga beyond adding `status = ACTIVE` on create.
