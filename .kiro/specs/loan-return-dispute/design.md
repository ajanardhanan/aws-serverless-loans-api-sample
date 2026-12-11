# Design: Loan Return & Dispute (Producer side of RFC-2026-022)

## Overview

Add a loan lifecycle and `PATCH /returns/{loanId}`. A damaged return transitions the
loan to `RETURNED_DAMAGED` and emits a `BookQuarantineRequested` event to the shared
EventBridge bus. The book-quarantine reaction happens asynchronously in books-api.

## Architecture

```
PATCH /returns/{loanId} { condition } (Cognito)
   │ caller sub
   ├─ Get loan; 404 if missing; 403 if not caller's; 409 if status != ACTIVE
   ├─ Conditional UpdateItem (status=ACTIVE -> RETURNED | RETURNED_DAMAGED, set returnedAt)
   └─ if DAMAGED: PutEvents BookQuarantineRequested  ──► EventBridge bus ──► books-api (async)

POST /loans  (unchanged saga) now also writes status=ACTIVE
```

## Components and Interfaces

### `src/handlers/events-client.ts` (new)
Thin, injectable wrapper over `@aws-sdk/client-eventbridge` `PutEventsCommand`.

```ts
export interface QuarantineRequest {
  eventId: string; bookId: string; loanId: string;
  reason: 'RETURNED_DAMAGED' | 'OVERDUE_DISPUTED';
  disputedBy: string; occurredAt: string;
}
export class EventsClient {
  constructor(busName: string, client?: EventBridgeClient) { ... }
  async emitQuarantineRequested(req: QuarantineRequest): Promise<void>; // PutEvents
}
```

Injectable (like `BooksClient`) so unit tests stub it / use `aws-sdk-client-mock`.

### `src/handlers/return-loan.ts` (new) — PATCH /returns/{loanId}
1. `callerSub` from JWT (401 if absent); `loanId` from path (400 if absent).
2. Parse body; `condition ∈ {OK, DAMAGED}` else 400.
3. `GetItem` loan. 404 if missing. 403 if `userId != callerSub`.
4. Conditional `UpdateItem`:
   - `ConditionExpression: 'attribute_exists(loanId) AND (#st = :active OR attribute_not_exists(#st))'`
     (legacy loans without status treated as ACTIVE).
   - `SET #st = :newStatus, returnedAt = :now` where `:newStatus` is `RETURNED` (OK) or
     `RETURNED_DAMAGED` (DAMAGED).
   - On `ConditionalCheckFailedException`: re-get to disambiguate 404 vs 409 (loan exists
     but not ACTIVE → 409).
5. If `DAMAGED`: build `QuarantineRequest` (`eventId = uuid`, `reason = RETURNED_DAMAGED`,
   `disputedBy = callerSub`, `occurredAt = now`) and `emitQuarantineRequested`. On PutEvents
   failure: log; still return 200 with the updated loan (eventual consistency — the loan is
   RETURNED_DAMAGED and quarantine can be re-driven). *(RFC §5 / Req 3.4.)*
6. Return 200 with the updated loan DTO.

### `src/handlers/create-loan.ts` (modify)
Add `status: { S: 'ACTIVE' }` to the `PutItem` Item. No other change to the saga.

### `src/handlers/get-loans.ts` (modify)
Include `status`, `dueDate`, `returnedAt` in the mapped DTO, with `status` defaulting to
`ACTIVE` when absent (read-time default for legacy rows).

## Data Model (LoansTable additions)

| Attribute | Type | Notes |
|-----------|------|-------|
| status | S | ACTIVE \| RETURNED \| RETURNED_DAMAGED \| OVERDUE_DISPUTED; absent → ACTIVE |
| dueDate | S | optional ISO-8601 (reserved for overdue sweep; not set here) |
| returnedAt | S | ISO-8601, set on return |

No key/GSI change → no table resource change beyond nothing (schemaless attributes).

## Error Handling

| Condition | HTTP |
|-----------|------|
| no JWT sub | 401 |
| bad body / condition | 400 |
| loan missing | 404 |
| not caller's loan | 403 |
| loan not ACTIVE (already returned/disputed) | 409 |
| returned OK | 200 (no event) |
| returned DAMAGED | 200 (+ event emitted; 200 even if emit fails, logged) |
| unexpected DDB error | 500 |

## template.yml changes

- Add parameter `QuarantineEventBusName` (name of the shared bus) **or** create/own the bus
  here and export its name (see Decisions). Chosen: **parameter** `QuarantineEventBusArn`
  + `QuarantineEventBusName`, so the bus is owned/created by books-api (the consumer owns
  the rule) and both services reference it. The producer only needs PutEvents.
- Add `ReturnLoan` function → `PATCH /returns/{loanId}`, env `TABLE`,
  `EVENT_BUS_NAME`; policies: `DynamoDBCrudPolicy` on LoansTable + a scoped
  `events:PutEvents` statement on the bus ARN.

## Testing Strategy

`aws-sdk-client-mock` for DynamoDB and EventBridge; injectable `EventsClient`.
Cases (return-loan): damaged → 200, loan RETURNED_DAMAGED, PutEvents called once with the
correct detail (`reason`, `bookId`, `loanId`, `disputedBy`); clean OK → 200, RETURNED, no
PutEvents; not ACTIVE → 409 (no event); missing → 404; not caller's → 403; bad condition →
400; no sub → 401; PutEvents failure → still 200 (logged). create-loan: Item now includes
`status=ACTIVE` (existing tests updated). get-loans: DTO includes status default ACTIVE.

## Decisions & trade-offs

- **Bus ownership:** the consumer (books-api) owns the bus + rule; the producer references
  it by parameter. Rationale: RFC §4 consumer-first — the rule must exist before events
  flow; co-locating bus+rule in the consumer keeps that invariant in one place.
- **Emit-after-commit:** event emitted only after the loan transition commits (Req 3.3), so
  an event never claims a state that wasn't persisted. The reverse (loan committed, event
  lost) is the tolerated failure mode — recoverable by re-driving; books quarantine is
  idempotent.
- **200 on emit failure:** favors returning the real loan outcome to the caller; the lost
  event is a logged, recoverable inconsistency rather than a user-facing error. Stricter
  "return 502 on emit failure" was considered and rejected to avoid making a successful
  return look failed.
- **Route is `PATCH /returns/{loanId}`, not `/loans/{loanId}/return`:** API Gateway forbids
  two different path-variable names ({userId} for the existing `GET /loans/{userId}` and
  {loanId}) as siblings directly under `/loans/`. Placing the return action under its own
  `/returns/` collection avoids the sibling-variable conflict. (Caught at deploy — unit
  tests and `sam build` do not detect this API Gateway constraint.)
