// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0

import { APIGatewayProxyResult } from 'aws-lambda';
import { DynamoDBClient, DynamoDBClientConfig, PutItemCommand, QueryCommand } from '@aws-sdk/client-dynamodb';
import * as AWSXRay from 'aws-xray-sdk-core';
import { v4 as uuidv4 } from 'uuid';
import { BooksClient } from './books-client';
import { evaluateEligibility, messageFor } from './eligibility';

const ddbOptions: DynamoDBClientConfig = {};

// https://github.com/awslabs/aws-sam-cli/issues/217
if (process.env.AWS_SAM_LOCAL) {
  ddbOptions.endpoint = 'http://dynamodb:8000';
}

const ddbClient = process.env.AWS_SAM_LOCAL
  ? new DynamoDBClient(ddbOptions)
  : AWSXRay.captureAWSv3Client(new DynamoDBClient(ddbOptions));

function json(statusCode: number, body: unknown): APIGatewayProxyResult {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  };
}

/**
 * POST /loans  { bookId }
 *
 * Saga:
 *   1. Authn: the Cognito authorizer has already validated the JWT; the borrower
 *      is identified by the 'sub' claim in requestContext.
 *   2. Availability check: GET /books/{bookId}. 404 -> 404; CHECKED_OUT -> 409.
 *      (This check is a fast-fail convenience only — the real lock is the
 *      conditional PATCH below, which is atomic and the sole guard against
 *      double-booking under concurrency.)
 *   3. Reserve: PATCH /books/{bookId}/status { CHECKED_OUT, expectedStatus: AVAILABLE }.
 *      A concurrent winner causes 409 here -> we return 409.
 *   4. Persist the loan in LoansTable.
 *   5. Compensation: if step 4 fails after step 3 succeeded, PATCH the book back
 *      to AVAILABLE and return 502.
 */
async function handler(event: any, deps?: { booksClient?: BooksClient }): Promise<APIGatewayProxyResult> {
  // --- borrower identity from the validated JWT ---
  const userId: string | undefined = event?.requestContext?.authorizer?.claims?.sub;
  if (!userId) {
    return json(401, { message: 'Unauthorized: missing borrower identity' });
  }

  // --- input ---
  let body: any;
  try {
    body = JSON.parse(event.body);
  } catch {
    return json(400, { message: 'Request body is not valid JSON' });
  }
  const bookId = body?.bookId;
  if (typeof bookId !== 'string' || bookId.trim().length === 0) {
    return json(400, { message: 'A non-empty "bookId" field is required' });
  }

  const tableName = process.env.TABLE || 'loans';

  // --- eligibility gate (before any books-api call) ---
  // One GSI query serves both rules: active-loan count and unpaid fines.
  // NOTE: the count is a best-effort read-based gate, not an atomic lock — see the spec's
  // "Concurrency / TOCTOU" section. Two simultaneous creates from the same borrower could
  // each pass and briefly exceed the limit; accepted trade-off for this service.
  const maxActive = parseInt(process.env.MAX_ACTIVE_LOANS || '3', 10);
  try {
    const { Items } = await ddbClient.send(new QueryCommand({
      TableName: tableName,
      IndexName: 'userId-index',
      KeyConditionExpression: 'userId = :u',
      ExpressionAttributeValues: { ':u': { S: userId } }
    }));
    const loans = (Items ?? []).map(i => ({ status: i['status']?.S, finePaid: i['finePaid']?.BOOL }));
    const elig = evaluateEligibility(loans, maxActive);
    if (!elig.ok) {
      return json(403, { message: messageFor(elig.reason), reason: elig.reason });
    }
  } catch (e) {
    console.error('Failed to evaluate borrower eligibility', e);
    return { statusCode: 500, headers: {}, body: '' };
  }

  const authorization: string = event?.headers?.Authorization || event?.headers?.authorization || '';
  const booksClient = deps?.booksClient ?? new BooksClient(process.env.BOOKS_API_BASE_URL || '', authorization);

  // --- step 2: availability check ---
  const getResult = await booksClient.getBook(bookId);
  if (getResult.kind === 'not-found') {
    return json(404, { message: 'Book not found' });
  }
  if (getResult.kind === 'error') {
    return json(502, { message: 'Books API unavailable while checking availability' });
  }
  if (getResult.book.status !== 'AVAILABLE') {
    return json(409, { message: 'Book is already checked out' });
  }

  // --- step 3: reserve (atomic lock) ---
  const patchResult = await booksClient.patchStatus(bookId, 'CHECKED_OUT', 'AVAILABLE');
  if (patchResult.kind === 'not-found') {
    return json(404, { message: 'Book not found' });
  }
  if (patchResult.kind === 'conflict') {
    // Lost the race between the GET check and the PATCH — correct, atomic rejection.
    return json(409, { message: 'Book is already checked out' });
  }
  if (patchResult.kind === 'error') {
    return json(502, { message: 'Books API unavailable while reserving the book' });
  }

  // --- step 4: persist loan ---
  const loanId = uuidv4();
  const checkedOutAt = new Date().toISOString();
  try {
    await ddbClient.send(new PutItemCommand({
      TableName: tableName,
      Item: {
        loanId: { S: loanId },
        bookId: { S: bookId },
        userId: { S: userId },
        checkedOutAt: { S: checkedOutAt },
        status: { S: 'ACTIVE' }
      },
      ConditionExpression: 'attribute_not_exists(loanId)'
    }));
  } catch (e) {
    // --- step 5: compensation — release the reservation we just acquired ---
    try {
      await booksClient.patchStatus(bookId, 'AVAILABLE', 'CHECKED_OUT');
    } catch {
      // Best-effort compensation; log and continue to error response.
      console.error('Compensation failed: book', bookId, 'may remain CHECKED_OUT');
    }
    console.error('Failed to persist loan; attempted compensation', e);
    return json(502, { message: 'Failed to record loan; reservation rolled back' });
  }

  return json(201, { loanId, bookId, userId, checkedOutAt });
}

export { handler };
