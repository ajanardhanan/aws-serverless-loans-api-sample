# Repository Guidance

This project is the Loans API — a SAM application that consumes the Books API
(`aws-serverless-books-api-sample`). Keep changes scoped to the package or stack
being modified.

## Toolchain

- Use Node.js 24 and npm 11. The expected ranges are `node >=24 <25` and `npm >=11 <12`.
- Install dependencies from each package directory with `npm install` or `npm ci`;
  there is no root `package.json`.
- Package directories:
  - `src/handlers`

## AWS SDK

- Use explicit AWS SDK v3 clients and commands. Do not add `aws-sdk` v2 or `.promise()` calls.
- Unit tests for Lambda functions use `aws-sdk-client-mock`.
- Runtime code that talks to DynamoDB locally should continue to honor `AWS_SAM_LOCAL`.

## Cross-service calls

- Calls to the Books API use the native `fetch` client in `books-client.ts`.
- Service-to-service calls propagate the borrower's Cognito JWT (the same token that
  authorized the incoming request). Do not embed static credentials.
- The authoritative lock against double-booking is the conditional `PATCH /books/{id}/status`
  in books-api, not the `GET` availability check. Never remove the conditional PATCH.

## SAM and Deployment

- The SAM parameter is `Stage`, with `staging` and `production` as allowed values.
- `BooksApiBaseUrl` and `CognitoUserPoolArn` are required parameters: the Loans API must
  point at a deployed Books API and share its Cognito user pool.
- Lambda runtime should stay aligned with Node.js 24 unless AWS runtime support changes.

## Verification

Run relevant checks before handing off, from the package directory:

```sh
npm ci
npm test
npm run build
npm audit
```

Repo root:

```sh
sam validate
sam build
```
