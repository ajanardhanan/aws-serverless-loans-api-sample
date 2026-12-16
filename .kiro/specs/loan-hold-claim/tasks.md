# Implementation Plan: Loan Hold Claim (Consumer / RFC-2026-023)

Scoped to loans-api `src/handlers`. Consumer of the books-api holds contract. Deploy after
the books-api provider.

- [x] 1. Extend books-client
  - Add `'HOLD_PENDING_PICKUP'` to the status union; add optional `heldFor`/`holdExpiresAt`.
  - `releaseBook(bookId)` → POST /books/{id}/release.
  - `claimHold(bookId, claimant)` → PATCH /books/{id}/status
    { status:'CHECKED_OUT', expectedStatus:'HOLD_PENDING_PICKUP', claimant }.
  - _Requirements: 3.1, 3.2_

- [x] 2. Release on OK return (`return-loan.ts`)
  - Inject `booksClient`; after an OK transition, call `releaseBook(bookId)`; 200 even if it
    fails (logged). DAMAGED path unchanged (no release).
  - _Requirements: 1.1, 1.2, 1.3, 1.4_

- [x] 3. Claim rule in `create-loan.ts`
  - Keep eligibility gate first. After getBook: AVAILABLE → existing reserve; HOLD_PENDING_PICKUP
    + heldFor==caller → claimHold (409 on conflict/not-held-mismatch, 404/502 mapping);
    heldFor!=caller → 409; CHECKED_OUT/QUARANTINED → 409.
  - Compensation: reserve-path → AVAILABLE (as today); claim-path → releaseBook (re-advance).
  - _Requirements: 2.1–2.7_

- [x] 4. Tests
  - return-loan: OK calls releaseBook (200 even if throws); DAMAGED does not.
  - create-loan: AVAILABLE still 201; held-by-caller claim → 201; held-by-other → 409;
    claim conflict → 409; ineligible held caller → 403; loan-write failure after claim →
    releaseBook compensation + 502. Extend FakeBooksClient.
  - _Requirements: 1–3_

- [x] 5. Build
  - `npm run build` + `sam build` green.
  - _Requirements: 4.1_

- [ ] 6. (Optional, requires approval) Deploy after provider + E2E
  - U1 checkout; U2/U3 join holds (books-api); U1 OK-return → HOLD_PENDING_PICKUP for U2;
    U3 POST /loans → 409; U2 POST /loans → 201.
  - _Requirements: RFC §7_
