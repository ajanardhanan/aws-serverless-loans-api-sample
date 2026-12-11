# Design: Book Reservation (Consumer side of RFC-2026-021)

## Overview

The Loans API orchestrates a reservation **saga** across itself and the Books API
(provider). It does not own the atomic lock — that lives in the provider's conditional
`PATCH /books/{id}/status`. The Loans API composes: identity → availability check →
reserve → persist → compensate-on-failure.

## Architecture

```
POST /loans {bookId}  (Cognito)
   │  sub -> userId
   ├─► GET   /books/{bookId}                 (provider)   404->404 | CHECKED_OUT->409 | err->502
   ├─► PATCH /books/{bookId}/status          (provider)   409->409 | 404->404 | err->502
   │        { CHECKED_OUT, expectedStatus: AVAILABLE }      (atomic lock)
   ├─► PutItem LoansTable                                  ok->201
   └─► on PutItem failure: PATCH {AVAILABLE, expected CHECKED_OUT} (compensate) -> 502

GET /loans/{userId} (Cognito)  ->  Query userId-index  (403 if userId != caller sub)
```

## Components and Interfaces

### `src/handlers/books-client.ts`
`fetch`-based client for the provider. Propagates the incoming `Authorization` header.
Normalizes HTTP results into discriminated unions so the handler maps them to status codes:
- `getBook(id)` → `found{book}` | `not-found` | `error{statusCode}`
- `patchStatus(id, status, expectedStatus)` → `ok` | `not-found` | `conflict` | `error`

The client is **injectable** into the handler (`deps.booksClient`) so unit tests stub it.

### `src/handlers/create-loan.ts` — POST /loans
Saga exactly as RFC §4/Requirements 2–3:
1. `userId = requestContext.authorizer.claims.sub` (401 if absent).
2. Parse body; validate `bookId` (400 otherwise).
3. `getBook` → map not-found/CHECKED_OUT/error to 404/409/502.
4. `patchStatus(CHECKED_OUT, expected AVAILABLE)` → map conflict/not-found/error to
   409/404/502. **This is the lock.**
5. `PutItem` loan `{loanId=uuid, bookId, userId, checkedOutAt=ISO}` with
   `attribute_not_exists(loanId)`.
6. On PutItem failure: best-effort compensating `patchStatus(AVAILABLE, expected
   CHECKED_OUT)`; log if that also fails; return 502.

### `src/handlers/get-loans.ts` — GET /loans/{userId}
`Query` on `userId-index`; 403 if `{userId}` != caller `sub`; 200 `[]` if none; 500 on error.

## Data Models

`LoansTable` (DynamoDB, PAY_PER_REQUEST, SSE on):
| Attribute | Type | Role |
|-----------|------|------|
| loanId | S | PK (uuid v4) |
| bookId | S | GSI `bookId-index` hash (lookup loans by book) |
| userId | S | GSI `userId-index` hash (lookup loans by borrower) |
| checkedOutAt | S | ISO-8601 timestamp |

## Error Handling

| Condition | HTTP |
|-----------|------|
| no JWT sub | 401 |
| bad body / bookId | 400 |
| book missing | 404 |
| book not AVAILABLE (GET) or lost race (PATCH 409) | 409 |
| loan persisted | 201 |
| provider error, or loan write failed (after compensation) | 502 |
| GET another user's loans | 403 |
| query failure | 500 |

## Concurrency / correctness

The GET→PATCH window is a TOCTOU race **by design**. If a competing request checks the book
out between our GET and our PATCH, our conditional PATCH returns 409 and we surface 409 —
no double-booking. Never "optimize away" the conditional PATCH on the basis that the GET
already observed AVAILABLE.

## Testing Strategy

`aws-sdk-client-mock` for DynamoDB; a `FakeBooksClient` scripts provider responses.
Cases: happy 201; 401 no sub; 400 missing bookId; 404 missing book; 409 already checked
out (GET); 409 lost race (PATCH); 502 provider error; **compensation path** (PutItem
rejects → two PATCH calls: reserve then release → 502). get-loans: 200 list, 200 empty,
401, 403, 400, 500. (Implemented: 14 tests.)

## Decisions & trade-offs

- **Injectable client** keeps the saga unit-testable without network.
- **Compensation is best-effort** (log, don't throw) so a double-fault still returns a clean
  502 rather than a 500; the logged inconsistency is the signal for an operator/retry.
- **uuid loanId + `attribute_not_exists`** avoids collisions; the conditional is belt-and-braces.
