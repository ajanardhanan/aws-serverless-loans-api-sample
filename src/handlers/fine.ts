// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0

import { APIGatewayProxyResult } from 'aws-lambda';
import {
  DynamoDBClient,
  DynamoDBClientConfig,
  GetItemCommand,
  UpdateItemCommand
} from '@aws-sdk/client-dynamodb';
import * as AWSXRay from 'aws-xray-sdk-core';

const ddbOptions: DynamoDBClientConfig = {};

// https://github.com/awslabs/aws-sam-cli/issues/217
if (process.env.AWS_SAM_LOCAL) {
  ddbOptions.endpoint = 'http://dynamodb:8000';
}

const ddbClient = process.env.AWS_SAM_LOCAL
  ? new DynamoDBClient(ddbOptions)
  : AWSXRay.captureAWSv3Client(new DynamoDBClient(ddbOptions));

const FINE_BEARING = new Set(['OVERDUE_DISPUTED', 'RETURNED_DAMAGED']);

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
    bookId: item['bookId']?.S,
    userId: item['userId']?.S,
    status: item['status']?.S ?? 'ACTIVE',
    finePaid: item['finePaid']?.BOOL ?? false
  };
}

/**
 * PATCH /fines/{loanId}
 *
 * Marks a loan's fine as paid, clearing it for the borrower-eligibility gate.
 * Own-loans-only. A loan not in a fine-bearing status has nothing to pay (409).
 *
 * Path is /fines/{loanId} (its own collection) to avoid the API Gateway
 * sibling-variable collision with GET /loans/{userId}.
 */
async function handler(event: any): Promise<APIGatewayProxyResult> {
  const callerSub: string | undefined = event?.requestContext?.authorizer?.claims?.sub;
  if (!callerSub) {
    return json(401, { message: 'Unauthorized: missing caller identity' });
  }

  const loanId: string | undefined = event?.pathParameters?.loanId;
  if (!loanId) {
    return json(400, { message: 'loanId path parameter is required' });
  }

  const tableName = process.env.TABLE || 'loans';

  const { Item } = await ddbClient.send(new GetItemCommand({
    TableName: tableName,
    Key: { loanId: { S: loanId } }
  }));
  if (!Item) {
    return json(404, { message: 'Loan not found' });
  }
  if (Item['userId']?.S !== callerSub) {
    return json(403, { message: 'You may only pay fines on your own loans' });
  }
  if (!FINE_BEARING.has(Item['status']?.S ?? '')) {
    return json(409, { message: 'This loan has no fine to pay' });
  }

  try {
    const { Attributes } = await ddbClient.send(new UpdateItemCommand({
      TableName: tableName,
      Key: { loanId: { S: loanId } },
      UpdateExpression: 'SET finePaid = :true',
      ConditionExpression: 'attribute_exists(loanId)',
      ExpressionAttributeValues: { ':true': { BOOL: true } },
      ReturnValues: 'ALL_NEW'
    }));
    return json(200, toDto(Attributes as Record<string, any>));
  } catch (e) {
    console.error('Failed to mark fine paid', e);
    return { statusCode: 500, headers: {}, body: '' };
  }
}

export { handler };
