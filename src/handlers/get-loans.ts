// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0

import { APIGatewayProxyResult } from 'aws-lambda';
import { DynamoDBClient, DynamoDBClientConfig, QueryCommand } from '@aws-sdk/client-dynamodb';
import * as AWSXRay from 'aws-xray-sdk-core';

const ddbOptions: DynamoDBClientConfig = {};

// https://github.com/awslabs/aws-sam-cli/issues/217
if (process.env.AWS_SAM_LOCAL) {
  ddbOptions.endpoint = 'http://dynamodb:8000';
}

const client = process.env.AWS_SAM_LOCAL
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
 * GET /loans/{userId}
 *
 * Returns the loans for a borrower. A borrower may only read their own loans:
 * the path {userId} must match the 'sub' claim in the validated JWT.
 */
async function handler(event: any): Promise<APIGatewayProxyResult> {
  const callerSub: string | undefined = event?.requestContext?.authorizer?.claims?.sub;
  if (!callerSub) {
    return json(401, { message: 'Unauthorized: missing caller identity' });
  }

  const userId: string | undefined = event?.pathParameters?.userId;
  if (!userId) {
    return json(400, { message: 'userId path parameter is required' });
  }

  if (userId !== callerSub) {
    return json(403, { message: 'You may only view your own loans' });
  }

  try {
    const result = await client.send(new QueryCommand({
      TableName: process.env.TABLE || 'loans',
      IndexName: 'userId-index',
      KeyConditionExpression: 'userId = :userId',
      ExpressionAttributeValues: {
        ':userId': { S: userId }
      }
    }));

    const loans = result.Items?.map(item => ({
      loanId: item['loanId'].S,
      bookId: item['bookId'].S,
      userId: item['userId'].S,
      checkedOutAt: item['checkedOutAt'].S,
      status: item['status']?.S ?? 'ACTIVE',
      dueDate: item['dueDate']?.S,
      returnedAt: item['returnedAt']?.S
    })) ?? [];

    return json(200, loans);
  } catch (e) {
    console.error('Failed to query loans', e);
    return {
      statusCode: 500,
      headers: {},
      body: ''
    };
  }
}

export { handler };
