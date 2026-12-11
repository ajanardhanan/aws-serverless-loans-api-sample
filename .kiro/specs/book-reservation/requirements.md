# Requirements: Book Reservation (Consumer side of RFC-2026-021)

## Introduction

This is the **consumer** half of cross-repo RFC `RFC-2026-021` (Book Availability &
Reservation Locking). The Loans API lets an authenticated borrower reserve a book: creating
a loan atomically checks out the book in the Books API (provider) and records the loan.
Correctness under concurrency relies on the provider's atomic conditional status change —
not on the local availability check.

Baseline: new repo scaffolded to match books-api (SAM, esbuild TS handlers, mocha/chai +
`aws-sdk-client-mock`). The book identifier `bookId` is the book's `isbn` (see RFC §2).

## Requirements

### Requirement 1 — Borrower identity

**User story:** As the system, I want the borrower identified from their verified JWT, so
loans are attributed to the right user and users can't act as someone else.

#### Acceptance Criteria

1. The `POST /loans` and `GET /loans/{userId}` endpoints SHALL require the shared Cognito
   authorizer (same user pool as books-api).
2. The borrower SHALL be identified by the JWT `sub` claim from the request context.
3. WHEN the `sub` claim is absent THEN the system SHALL respond `401`.

### Requirement 2 — Create loan (reservation saga)

**User story:** As a borrower, I want to reserve an available book, so I can borrow it,
and I want a clear error if it is unavailable.

#### Acceptance Criteria

1. The request body SHALL be `{ bookId }`. A missing/empty/non-string `bookId` SHALL return
   `400`; an unparseable body SHALL return `400`.
2. The system SHALL call `GET /books/{bookId}` on the provider:
   - `404` from provider (or not found) → respond `404`.
   - book `status !== AVAILABLE` → respond `409`.
   - provider error → respond `502`.
3. WHEN the book is AVAILABLE THEN the system SHALL call
   `PATCH /books/{bookId}/status { status: CHECKED_OUT, expectedStatus: AVAILABLE }`:
   - provider `409` (lost the race) → respond `409`.
   - provider `404` → respond `404`.
   - provider error → respond `502`.
4. WHEN the reservation (PATCH) succeeds THEN the system SHALL persist a loan record
   `{ loanId, bookId, userId, checkedOutAt }` in `LoansTable` and respond `201` with it.
5. The availability check in 2.2 is a fast-fail convenience ONLY; the authoritative guard
   against double-booking SHALL be the provider's conditional PATCH in 2.3. The design MUST
   NOT treat the GET as a lock (TOCTOU is expected between GET and PATCH).

### Requirement 3 — Compensating action

**User story:** As a data owner, I want a failed loan write to not leave a book stuck as
checked out, so inventory stays consistent.

#### Acceptance Criteria

1. WHEN the `LoansTable` write fails AFTER the reservation PATCH succeeded THEN the system
   SHALL issue a compensating `PATCH /books/{bookId}/status { status: AVAILABLE,
   expectedStatus: CHECKED_OUT }` to release the reservation.
2. After attempting compensation THEN the system SHALL respond `502`.
3. The compensation SHALL be best-effort: if it also fails, the system SHALL log the
   inconsistency and still respond `502` (it SHALL NOT throw/500).

### Requirement 4 — List loans

**User story:** As a borrower, I want to list my loans, and only mine.

#### Acceptance Criteria

1. `GET /loans/{userId}` SHALL return the loans for `userId`, queried via the `bookId`/
   `userId` GSI design (a `userId` index).
2. WHEN the path `userId` does not equal the caller's `sub` THEN the system SHALL respond
   `403`.
3. WHEN the borrower has no loans THEN the system SHALL respond `200` with an empty array.
4. A query failure SHALL respond `500`.

### Requirement 5 — Conventions & infrastructure

#### Acceptance Criteria

1. The system SHALL use AWS SDK v3, honor `AWS_SAM_LOCAL`, and target Node.js 24.
2. Service-to-service calls to the provider SHALL propagate the borrower's Cognito JWT (no
   static credentials), per RFC §9.
3. `LoansTable` SHALL have PK `loanId` and GSIs on `bookId` and `userId`.
4. The provider base URL and shared Cognito pool ARN SHALL be SAM parameters
   (`BooksApiBaseUrl`, `CognitoUserPoolArn`).
5. Unit tests SHALL use `aws-sdk-client-mock` + mocha/chai and stub the provider HTTP
   client (no network in tests).
