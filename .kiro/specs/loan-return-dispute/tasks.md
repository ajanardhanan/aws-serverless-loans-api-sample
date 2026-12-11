# Implementation Plan: Loan Return & Dispute (Producer / RFC-2026-022)

Scoped to loans-api. Producer of the `BookQuarantineRequested` event.

- [x] 1. Add loan status on create + read-time default
  - `create-loan.ts`: add `status: {S:'ACTIVE'}` to the Item; update create tests.
  - `get-loans.ts`: include `status` (default ACTIVE), `dueDate`, `returnedAt` in DTO.
  - _Requirements: 1.1, 1.2, 1.3, 1.4_

- [x] 2. EventBridge client (`events-client.ts`)
  - Injectable wrapper over `@aws-sdk/client-eventbridge` PutEventsCommand; emits
    `BookQuarantineRequested` (source `loans.api`) with the RFC detail shape.
  - _Requirements: 3.1, 3.2, 4.1, 4.4_

- [x] 3. Return endpoint (`return-loan.ts`)
  - `PATCH /loans/{loanId}/return { condition }`; authz (401/403), validation (400),
    conditional transition ACTIVE → RETURNED | RETURNED_DAMAGED (409 if not ACTIVE, 404 if
    missing), set `returnedAt`; emit event on DAMAGED (after commit); 200 even if emit fails
    (logged).
  - _Requirements: 2.1–2.8, 3.3, 3.4_

- [x] 4. Wire into template.yml
  - `QuarantineEventBusName` + `QuarantineEventBusArn` parameters (bus owned by books-api).
  - `ReturnLoan` function → `PATCH /loans/{loanId}/return`; env `TABLE`, `EVENT_BUS_NAME`;
    `DynamoDBCrudPolicy` + scoped `events:PutEvents` on the bus ARN.
  - _Requirements: 4.2_

- [x] 5. Unit tests + build
  - return-loan: damaged/ok/409/404/403/400/401/emit-failure; create-loan status; get-loans
    DTO. `aws-sdk-client-mock` for DDB + EventBridge.
  - `npm run build` + `sam build` green.
  - _Requirements: 4.3_

- [ ] 6. (Optional, requires approval) Deploy + end-to-end with books-api consumer
  - Deploy after the books-api consumer (RFC consumer-first); damaged return → book becomes
    QUARANTINED; redelivery is a no-op.
  - _Requirements: RFC §7_
