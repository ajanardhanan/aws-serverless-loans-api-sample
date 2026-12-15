# Design: Borrower Eligibility Gate (loans-api)

## Overview

Add an eligibility gate to `POST /loans` that rejects (403) a borrower who has `>=
MAX_ACTIVE_LOANS` active loans or any unpaid fine, evaluated with a single `userId-index`
query before any books-api interaction. Add `PATCH /loans/{loanId}/fine` to clear a fine.

## Architecture

```
POST /loans {bookId} (Cognito)
   │ sub -> userId ; validate body
   ├─ eligibility gate  ──► Query userId-index (one read)
   │     - active count >= MAX_ACTIVE_LOANS  -> 403 reason=MAX_ACTIVE_LOANS
   │     - any unpaid fine                   -> 403 reason=UNPAID_FINES
   ├─ (eligible) books availability check / reserve / persist / compensate  [unchanged]
   └─ 201

PATCH /loans/{loanId}/fine (Cognito) -> set finePaid=true (403 not owner, 404 missing, 409 no fine)
```

## Components and Interfaces

### `src/handlers/eligibility.ts` (new, pure + unit-testable)

```ts
export type LoanRecord = { status?: string; finePaid?: boolean };
export type Eligibility = { ok: true } | { ok: false; reason: 'MAX_ACTIVE_LOANS' | 'UNPAID_FINES' };

const FINE_BEARING = new Set(['OVERDUE_DISPUTED', 'RETURNED_DAMAGED']);

export function evaluateEligibility(loans: LoanRecord[], maxActive: number): Eligibility {
  // Fines checked first (precedence): an unpaid fine blocks regardless of count.
  const hasUnpaidFine = loans.some(l => FINE_BEARING.has(l.status ?? '') && l.finePaid !== true);
  if (hasUnpaidFine) return { ok: false, reason: 'UNPAID_FINES' };

  const active = loans.filter(l => (l.status ?? 'ACTIVE') === 'ACTIVE').length;
  if (active >= maxActive) return { ok: false, reason: 'MAX_ACTIVE_LOANS' };

  return { ok: true };
}
```

Pure function over the already-fetched loan list → trivially unit-testable; the handler
does the I/O (one Query) and passes items in.

### `create-loan.ts` (modify)
Insert the gate after body validation, before the books-api call:

```ts
const maxActive = parseInt(process.env.MAX_ACTIVE_LOANS || '3', 10);
const { Items } = await ddbClient.send(new QueryCommand({
  TableName, IndexName: 'userId-index',
  KeyConditionExpression: 'userId = :u',
  ExpressionAttributeValues: { ':u': { S: userId } }
}));
const loans = (Items ?? []).map(i => ({ status: i['status']?.S, finePaid: i['finePaid']?.BOOL }));
const elig = evaluateEligibility(loans, maxActive);
if (!elig.ok) return json(403, { message: messageFor(elig.reason), reason: elig.reason });
// ... existing availability check / reserve / persist / compensate unchanged ...
```

Env `MAX_ACTIVE_LOANS` added to the function's template env. The Query needs read access to
the GSI — `DynamoDBCrudPolicy` on LoansTable (already granted) covers it.

### `return-loan.ts` note
No change needed for eligibility, but returning a loan (OK) sets `status=RETURNED`, which
removes it from the active count — so returns naturally free up a borrower's slots. A
damaged return sets `RETURNED_DAMAGED`, which becomes an unpaid fine until cleared.

### `fine.ts` handler + route — `PATCH /loans/{loanId}/fine` (new)
1. `callerSub` (401), `loanId` (400).
2. `GetItem`; 404 if missing; 403 if `userId != callerSub`.
3. If `status` not in `{OVERDUE_DISPUTED, RETURNED_DAMAGED}` → 409 (no fine to pay).
4. `UpdateItem SET finePaid = :true` (conditional `attribute_exists(loanId)`); 200 with DTO.
Route `PATCH /loans/{loanId}/fine`: note `{loanId}` is already a variable under `/loans/` via
the... actually `GET /loans/{userId}` uses `{userId}` at that position. To avoid the same
API-Gateway sibling-variable collision we hit before, this route lives under
**`/fines/{loanId}`** (own collection), mirroring the `/returns/{loanId}` fix.

## Data Model (LoansTable additions)

| Attribute | Type | Notes |
|-----------|------|-------|
| finePaid | BOOL | absent/false = unpaid; set true by PATCH /fines/{loanId} |
| fineAmountCents | N | optional; reserved for future fine assessment (not set here) |

No key/GSI change.

## Error Handling

| Condition | HTTP |
|-----------|------|
| >= MAX_ACTIVE_LOANS | 403 `{reason: MAX_ACTIVE_LOANS}` |
| unpaid fine present | 403 `{reason: UNPAID_FINES}` |
| eligible + rest of saga | unchanged (201/404/409/502) |
| PATCH fine: not owner | 403 |
| PATCH fine: missing loan | 404 |
| PATCH fine: no fine to pay | 409 |

## Concurrency / TOCTOU (explicit)

The active-loan count is a **best-effort read-based gate**, not an atomic lock. Two
simultaneous `POST /loans` from the same borrower could each read 2 active loans and both
proceed, briefly yielding 4. Accepted trade-off for this sample (a borrower racing their own
requests is low-risk and self-limited by book availability). **Upgrade path if strictness is
required:** maintain a per-borrower summary item with an `activeLoanCount`, and do a
`TransactWriteItems` that conditionally increments (`activeLoanCount < max`) together with
the loan write, decrementing on return. Not implemented here to avoid the added summary item,
transaction, and decrement-on-every-return-path complexity.

## Testing Strategy

- `eligibility.ts` unit tests (pure): under limit → ok; at/over limit → MAX_ACTIVE_LOANS;
  RETURNED loans don't count as active; OVERDUE_DISPUTED/RETURNED_DAMAGED unpaid →
  UNPAID_FINES; same but finePaid=true → ok; fines take precedence over count; legacy loan
  with no status counts as ACTIVE.
- `create-loan` tests: add cases — 403 MAX_ACTIVE_LOANS (3 active) with NO books-api call
  and NO PutItem; 403 UNPAID_FINES; eligible borrower still 201 (existing tests get a Query
  mock returning < limit active and no fines).
- `fine` handler tests: 200 marks paid; 404 missing; 403 not owner; 409 no fine.
- `aws-sdk-client-mock` for DynamoDB; `sam build` green.

## Decisions & trade-offs

- **Fines derived from loan state + `finePaid`** (not a separate FinesTable): reuses
  existing data, no fine-assessment workflow needed; a damaged/overdue loan is the fine.
- **Single Query serves both rules:** one GSI read evaluates count and fines together.
- **Gate before books-api:** fail-fast avoids reserving then compensating.
- **Fines precedence over count:** a borrower with a fine is blocked regardless of count;
  reporting fines first is the more actionable message.
- **`/fines/{loanId}` path:** avoids the API Gateway sibling-variable collision with
  `/loans/{userId}` (same class of bug fixed for `/returns/{loanId}`).
