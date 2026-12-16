# Requirements: Loan Hold Claim (Consumer side of RFC-2026-023)

## Introduction

Consumer half of RFC-2026-023. Two changes to loans-api:
1. On an OK (undamaged) return, loans-api calls books-api `POST /books/{id}/release` instead
   of setting the book `AVAILABLE` directly — so books-api decides whether the book goes to
   the next person in line (`HOLD_PENDING_PICKUP`) or becomes `AVAILABLE`.
2. In `POST /loans`, when a book is `HOLD_PENDING_PICKUP`, only the reserved user
   (`heldFor`) may claim it; everyone else is rejected. The held user must still pass the
   borrower-eligibility gate.

Baseline: `return-loan.ts` currently does the OK-return and, for DAMAGED, emits a quarantine
event; `create-loan.ts` runs the eligibility gate then reserves an AVAILABLE book.

## Requirements

### Requirement 1 — Release on OK return

**User story:** As the library, when a borrower returns a book that others are waiting for,
I want it reserved for the next in line rather than made public.

#### Acceptance Criteria

1. WHEN a loan is returned with `condition = OK` THEN, after the loan is marked `RETURNED`,
   loans-api SHALL call books-api `POST /books/{bookId}/release` (propagating the JWT).
2. The return endpoint SHALL return `200` with the updated loan regardless of the release
   call's hold outcome (the borrower's return succeeded).
3. WHEN the release call fails THEN loans-api SHALL still return `200` for the return and
   SHALL log the failure (eventual consistency; release can be re-driven). The loan is
   `RETURNED` either way.
4. The DAMAGED return path SHALL be unchanged (it still emits the quarantine event and does
   NOT call release — a damaged book must not be handed to the next person).

### Requirement 2 — Claim a held book in POST /loans

**User story:** As the reserved user, I want to check out the book during my pickup window;
as any other user, I must be blocked while it's reserved.

#### Acceptance Criteria

1. The `POST /loans` flow SHALL read the book (`GET /books/{bookId}`), which returns
   `status` and, when `HOLD_PENDING_PICKUP`, `heldFor`.
2. WHEN `status = AVAILABLE` THEN the existing reserve flow SHALL run unchanged.
3. WHEN `status = HOLD_PENDING_PICKUP` AND `heldFor == caller` THEN loans-api SHALL claim the
   book by calling the books-api checkout transition with
   `expectedStatus = HOLD_PENDING_PICKUP` and `claimant = caller`; on success persist the
   loan and respond `201`.
4. WHEN `status = HOLD_PENDING_PICKUP` AND `heldFor != caller` THEN loans-api SHALL respond
   `409` (reserved for another borrower).
5. WHEN `status = CHECKED_OUT` or `QUARANTINED` THEN the existing `409` behavior SHALL apply.
6. The borrower-eligibility gate (≤ MAX_ACTIVE_LOANS active, no unpaid fines) SHALL still be
   evaluated for the caller BEFORE any claim; a held user who is ineligible SHALL get `403`.
7. A claim that loses atomically at books-api (conditional check fails — e.g. the hold
   expired or was claimed) SHALL map to `409`.

### Requirement 3 — Books client extension

#### Acceptance Criteria

1. The `BooksClient` SHALL gain `releaseBook(bookId)` (POST /release) and a `claimHold(bookId,
   claimant)` call (PATCH status with expectedStatus HOLD_PENDING_PICKUP + claimant), plus
   `heldFor` in the parsed book DTO.
2. The client SHALL remain injectable for unit testing (no network in tests).

### Requirement 4 — Conventions & scope

#### Acceptance Criteria

1. AWS SDK v3 + native `fetch` client (existing pattern); Node.js 24; tests via
   `aws-sdk-client-mock` + a fake BooksClient.
2. Changes limited to `src/handlers` (`create-loan.ts`, `return-loan.ts`, `books-client.ts`)
   + tests. No new infrastructure (books-api owns holds).
3. Joining a waitlist (`POST /books/{id}/holds`) is a books-api endpoint; loans-api does NOT
   proxy it (out of scope here).
