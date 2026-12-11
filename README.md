# Book Loans / Reservations API <!-- omit in toc -->

A serverless Loans (Reservations) service built with AWS SAM, AWS Lambda and
Amazon DynamoDB. It is the **consumer** of the Books API
([aws-serverless-books-api-sample](https://github.com/ajanardhanan/aws-serverless-books-api-sample)):
creating a loan atomically reserves a book in the Books service.

## Architecture

```
Borrower (Cognito JWT)
        │  POST /loans { bookId }
        ▼
   Loans API ────► Books API   GET  /books/{id}        (availability check)
        │          Books API   PATCH /books/{id}/status (atomic reserve, 409 on conflict)
        ▼
   LoansTable (DynamoDB)
```

Both services authenticate borrowers against the **same Cognito user pool**, so the
JWT `sub` claim identifies the same borrower across services.

## Endpoints

- `POST /loans` — reserve a book for the authenticated borrower. Body: `{ "bookId": "..." }`.
  - `201` loan created; `400` bad input; `401` no identity; `404` book missing;
    `409` book already checked out; `502` books-api failure (reservation is
    compensated/rolled back).
- `GET /loans/{userId}` — list the caller's loans (only your own; `403` otherwise).

## Reservation saga (POST /loans)

1. Identify borrower from the validated JWT (`sub`).
2. `GET /books/{bookId}` — fast-fail if missing (`404`) or `CHECKED_OUT` (`409`).
3. `PATCH /books/{bookId}/status { CHECKED_OUT, expectedStatus: AVAILABLE }` — the
   **atomic lock**. A concurrent winner returns `409`.
4. Persist the loan in `LoansTable`.
5. **Compensation:** if step 4 fails after step 3 succeeded, `PATCH` the book back to
   `AVAILABLE` and return `502`.

> The only guard against double-booking is the conditional `PATCH` in step 3. The
> `GET` in step 2 is a convenience check and is subject to a TOCTOU race by design;
> correctness comes from the atomic conditional update in books-api.

## Infrastructure (`template.yml`)

- `LoansTable` — DynamoDB, PK `loanId`, GSIs on `bookId` and `userId`.
- Cognito authorizer referencing the shared user pool (`CognitoUserPoolArn` parameter).
- Two Lambda functions (`create-loan`, `get-loans`), Node.js 24, TypeScript via esbuild.

## Deploy

```sh
sam build
sam deploy --guided \
  --parameter-overrides \
    Stage=staging \
    BooksApiBaseUrl=https://<books-api-id>.execute-api.<region>.amazonaws.com/staging/ \
    CognitoUserPoolArn=arn:aws:cognito-idp:<region>:<account>:userpool/<pool-id>
```

## Testing

```sh
cd src/handlers && npm ci && npm test && npm run build && npm audit
```

## License

MIT-0. See the LICENSE file.
