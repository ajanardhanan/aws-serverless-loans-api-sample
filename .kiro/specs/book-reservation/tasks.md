# Implementation Plan: Book Reservation (Consumer / RFC-2026-021)

This spec documents the loans-api consumer, implemented in the initial repo scaffold.
All tasks are complete; the list records the mapping from requirements to code and tests.

- [x] 1. Scaffold repo to match books-api layout
  - SAM `template.yml`, `src/handlers` package (esbuild TS), mocha/chai + aws-sdk-client-mock.
  - _Requirements: 5.1, 5.5_

- [x] 2. LoansTable + Cognito + parameters in template.yml
  - `LoansTable` PK `loanId`, GSIs `bookId-index` and `userId-index`, SSE on.
  - Cognito authorizer on shared pool via `CognitoUserPoolArn`; `BooksApiBaseUrl` param.
  - _Requirements: 5.3, 5.4, 1.1_

- [x] 3. Books API client (`books-client.ts`)
  - `fetch`-based; propagates the borrower Authorization header; discriminated-union results.
  - _Requirements: 5.2, 2.2, 2.3_

- [x] 4. POST /loans saga (`create-loan.ts`)
  - Identity (401), input validation (400), availability check (404/409/502), conditional
    reserve (409/404/502), persist (201).
  - _Requirements: 1.2, 1.3, 2.1, 2.2, 2.3, 2.4, 2.5_

- [x] 5. Compensating action on loan-write failure
  - Best-effort release PATCH back to AVAILABLE; 502; log-and-continue if compensation fails.
  - _Requirements: 3.1, 3.2, 3.3_

- [x] 6. GET /loans/{userId} (`get-loans.ts`)
  - Query `userId-index`; own-loans-only (403); empty list (200); 500 on failure.
  - _Requirements: 4.1, 4.2, 4.3, 4.4_

- [x] 7. Unit tests + build
  - 14 tests (saga incl. compensation + race, get-loans authz); `npm run build` + `sam build` green.
  - _Requirements: 5.5_

- [ ] 8. (Optional, requires approval) Deploy + live end-to-end with the provider
  - Deploy loans-api pointed at the deployed books-api base URL + shared pool; run the
    concurrent-checkout test (two POST /loans → one 201, one 409).
  - _Requirements: 2.5, 3.1_
