# Design: Loan Hold Claim (Consumer side of RFC-2026-023)

## Overview

Two handler changes plus a books-client extension. No new infrastructure (books-api owns
holds). On an OK return, call books-api `/release`; in `POST /loans`, enforce the claim rule
for `HOLD_PENDING_PICKUP` books.

## Components

### `books-client.ts` (extend)
- Extend `BookStatus.status` union with `'HOLD_PENDING_PICKUP'` and add optional
  `heldFor?: string`, `holdExpiresAt?: string` to the parsed DTO.
- `releaseBook(bookId): Promise<{ kind:'ok' } | { kind:'not-found' } | { kind:'error' }>`
  → `POST {base}books/{id}/release`.
- `claimHold(bookId, claimant): Promise<PatchStatusResult>` → `PATCH {base}books/{id}/status`
  with body `{ status:'CHECKED_OUT', expectedStatus:'HOLD_PENDING_PICKUP', claimant }`.
  Maps 200→ok, 404→not-found, 409→conflict, else error (same shape as `patchStatus`).

### `return-loan.ts` (modify, OK path only)
After the loan is transitioned to `RETURNED` (condition OK), call `booksClient.releaseBook(bookId)`:
```ts
if (condition === 'OK') {
  try { await booksClient.releaseBook(bookId); }
  catch (e) { console.error('release failed; book not advanced for', bookId, e); }
  // return 200 regardless (Req 1.2/1.3)
}
```
DAMAGED path unchanged (emits quarantine event, no release). The handler gains an injectable
`booksClient` dep (like create-loan), constructed from the propagated Authorization header.

### `create-loan.ts` (modify, claim rule)
Existing order preserved: identity → body validation → **eligibility gate** → read book →
reserve. Change the "read book / reserve" section:
```ts
const getResult = await booksClient.getBook(bookId);
if not-found -> 404 ; if error -> 502
const b = getResult.book;
if (b.status === 'AVAILABLE') {
   // existing reserve: claimReserve = patchStatus(CHECKED_OUT, AVAILABLE)
} else if (b.status === 'HOLD_PENDING_PICKUP') {
   if (b.heldFor !== userId) return 409 'reserved for another borrower';
   // claim: claimHold(bookId, userId)
   const r = await booksClient.claimHold(bookId, userId);
   if (r.kind === 'conflict') return 409 'hold no longer available';   // expired/claimed
   if (r.kind === 'not-found') return 404;
   if (r.kind === 'error') return 502;
   // ok -> fall through to persist loan
} else {
   return 409 'Book is already checked out';   // CHECKED_OUT / QUARANTINED
}
// persist loan (unchanged) + compensation on failure:
//   compensation differs by path — see below
```

**Compensation on loan-write failure:** today the handler PATCHes the book back to AVAILABLE.
Now the "undo" depends on how we acquired it:
- acquired via AVAILABLE→CHECKED_OUT reserve → compensate to AVAILABLE (as today).
- acquired via claim (HOLD_PENDING_PICKUP→CHECKED_OUT) → compensating back to AVAILABLE would
  drop the queue; instead compensate by calling `releaseBook(bookId)` so books-api re-runs
  "next in line vs available" (the just-claimed user is no longer held, so it advances
  correctly). Documented as the correct undo for a claimed book.

The eligibility gate remains strictly before this block (Req 2.6).

## Error mapping (POST /loans additions)

| Case | HTTP |
|------|------|
| HOLD_PENDING_PICKUP, heldFor == caller, claim ok | 201 |
| HOLD_PENDING_PICKUP, heldFor != caller | 409 |
| claim conflict (expired/claimed at books-api) | 409 |
| claim 404 / error | 404 / 502 |
| ineligible caller (even if held) | 403 |

## Testing Strategy

Extend the `FakeBooksClient` in tests with `releaseBook` and `claimHold` recording +
scripted results.
- return-loan: OK return calls `releaseBook` once (200 even if it throws); DAMAGED does NOT
  call releaseBook (still emits quarantine event).
- create-loan: AVAILABLE path unchanged (still 201 via reserve); HOLD_PENDING_PICKUP + heldFor
  == caller → claimHold called, 201; heldFor != caller → 409, no claim; claim conflict → 409;
  ineligible held caller → 403 (no getBook/claim); loan-write failure after claim →
  compensation via releaseBook, 502.

## Decisions & trade-offs

- **releaseBook as the claimed-book compensation:** re-running books-api's release restores
  correct queue state instead of wrongly making a contended book AVAILABLE.
- **Eligibility still first:** the hold grants exclusivity, not an eligibility exemption.
- **Thin consumer:** loans-api never inspects the queue; it only reads `heldFor` and calls
  the owner's endpoints — all hold logic stays in books-api.
