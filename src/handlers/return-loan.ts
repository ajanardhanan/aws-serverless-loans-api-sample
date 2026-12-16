// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0

import { APIGatewayProxyResult } from 'aws-lambda';
import {
  ConditionalCheckFailedException,
  DynamoDBClient,
  DynamoDBClientConfig,
  GetItemCommand,
  UpdateItemCommand
} from '@aws-sdk/client-dynamodb';
import * as AWSXRay from 'aws-xray-sdk-core';
import { v4 as uuidv4 } from 'uuid';
import { EventsClient } from './events-client';
import { BooksClient } from './books-client';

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

function toDto(item: Record<string, any>) {
  return {
    loanId: item['loanId'].S,
    bookId: item['bookId'].S,
    userId: item['userId'].S,
    checkedOutAt: item['checkedOutAt']?.S,
    status: item['status']?.S ?? 'ACTIVE',
    returnedAt: item['returnedAt']?.S
  };
}

/**
 * PATCH /loans/{loanId}/return   body { condition: OK | DAMAGED }
 *
 * Transitions an ACTIVE loan to RETURNED (OK) or RETURNED_DAMAGED (DAMAGED) via a
 * conditional update (so concurrent returns can't both win). On a DAMAGED return,
 * emits a BookQuarantineRequested event AFTER the transition commits, so the event
 * never implies an unrecorded state. If the emit fails, the return still succeeds
 * (200) and the failure is logged — quarantine can be re-driven (eventual consistency,
 * RFC-2026-022 §5). The books-api consumer is idempotent.
 */
async function handler(event: any, deps?: { eventsClient?: EventsClient; booksClient?: BooksClient }): Promise<APIGatewayProxyResult> {
  const callerSub: string | undefined = event?.requestContext?.authorizer?.claims?.sub;
  if (!callerSub) {
    return json(401, { message: 'Unauthorized: missing caller identity' });
  }

  const loanId: string | undefined = event?.pathParameters?.loanId;
  if (!loanId) {
    return json(400, { message: 'loanId path parameter is required' });
  }

  let body: any;
  try {
    body = JSON.parse(event.body);
  } catch {
    return json(400, { message: 'Request body is not valid JSON' });
  }
  const condition = body?.condition;
  if (condition !== 'OK' && condition !== 'DAMAGED') {
    return json(400, { message: '"condition" must be OK or DAMAGED' });
  }

  const tableName = process.env.TABLE || 'loans';

  // Ownership check (and existence) up front.
  const { Item } = await ddbClient.send(new GetItemCommand({
    TableName: tableName,
    Key: { loanId: { S: loanId } }
  }));
  if (!Item) {
    return json(404, { message: 'Loan not found' });
  }
  if (Item['userId']?.S !== callerSub) {
    return json(403, { message: 'You may only return your own loans' });
  }

  const newStatus = condition === 'DAMAGED' ? 'RETURNED_DAMAGED' : 'RETURNED';
  const now = new Date().toISOString();

  let updated: Record<string, any>;
  try {
    const { Attributes } = await ddbClient.send(new UpdateItemCommand({
      TableName: tableName,
      Key: { loanId: { S: loanId } },
      UpdateExpression: 'SET #st = :newStatus, returnedAt = :now',
      ConditionExpression: 'attribute_exists(loanId) AND (#st = :active OR attribute_not_exists(#st))',
      ExpressionAttributeNames: { '#st': 'status' },
      ExpressionAttributeValues: {
        ':newStatus': { S: newStatus },
        ':active': { S: 'ACTIVE' },
        ':now': { S: now }
      },
      ReturnValues: 'ALL_NEW'
    }));
    updated = Attributes as Record<string, any>;
  } catch (e) {
    if (e instanceof ConditionalCheckFailedException) {
      // Loan exists (checked above) but is not ACTIVE → already returned/disputed.
      return json(409, { message: 'Loan is not active (already returned or disputed)' });
    }
    console.error('Failed to update loan on return', e);
    return { statusCode: 500, headers: {}, body: '' };
  }

  const bookId = updated['bookId'].S;
  const authorization: string = event?.headers?.Authorization || event?.headers?.authorization || '';

  if (condition === 'DAMAGED') {
    // A damaged book must NOT be handed to the next person — quarantine it instead.
    // Emit the quarantine event after the commit (eventual consistency; idempotent consumer).
    const eventsClient = deps?.eventsClient ?? new EventsClient(process.env.EVENT_BUS_NAME || 'default');
    try {
      await eventsClient.emitQuarantineRequested({
        eventId: uuidv4(),
        bookId,
        loanId,
        reason: 'RETURNED_DAMAGED',
        disputedBy: callerSub,
        occurredAt: now
      });
    } catch (e) {
      console.error('Failed to emit BookQuarantineRequested for loan', loanId, e);
    }
  } else {
    // OK return: let books-api reconcile the book — reserve the next in line
    // (HOLD_PENDING_PICKUP) if anyone is waiting, else make it AVAILABLE. The
    // borrower's return already succeeded; a release failure is logged and the
    // release can be re-driven (eventual consistency).
    const booksClient = deps?.booksClient ?? new BooksClient(process.env.BOOKS_API_BASE_URL || '', authorization);
    try {
      await booksClient.releaseBook(bookId);
    } catch (e) {
      console.error('Failed to release book on return; not advanced for', bookId, e);
    }
  }

  return json(200, toDto(updated));
}

export { handler };
