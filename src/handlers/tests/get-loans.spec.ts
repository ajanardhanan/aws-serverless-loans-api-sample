// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0

import * as chai from 'chai';
import { mockClient } from 'aws-sdk-client-mock';
import { DynamoDBClient, QueryCommand } from '@aws-sdk/client-dynamodb';

const expect = chai.expect;

import { handler } from '../get-loans';

function buildEvent(pathUserId: string | undefined, sub: string | null = 'user-123') {
  return {
    pathParameters: pathUserId === undefined ? {} : { userId: pathUserId },
    requestContext: sub ? { authorizer: { claims: { sub } } } : {}
  };
}

describe('get-loans handler', () => {
  const ddbMock = mockClient(DynamoDBClient);

  beforeEach(() => ddbMock.reset());

  it('returns the caller\'s loans from the userId GSI', async () => {
    ddbMock.on(QueryCommand).resolves({
      Items: [
        {
          loanId: { S: 'loan-1' },
          bookId: { S: 'book-1' },
          userId: { S: 'user-123' },
          checkedOutAt: { S: '2026-01-01T00:00:00.000Z' }
        }
      ]
    });

    const response = await handler(buildEvent('user-123'));

    expect(response.statusCode).to.equal(200);
    expect(JSON.parse(response.body)).to.deep.equal([
      // status defaults to ACTIVE for a legacy row with no stored status
      { loanId: 'loan-1', bookId: 'book-1', userId: 'user-123', checkedOutAt: '2026-01-01T00:00:00.000Z', status: 'ACTIVE' }
    ]);
    const call = ddbMock.commandCalls(QueryCommand)[0];
    expect(call.args[0].input.IndexName).to.equal('userId-index');
  });

  it('returns an empty list when the borrower has no loans', async () => {
    ddbMock.on(QueryCommand).resolves({ Items: [] });
    const response = await handler(buildEvent('user-123'));
    expect(response.statusCode).to.equal(200);
    expect(JSON.parse(response.body)).to.deep.equal([]);
  });

  it('returns 401 when the caller identity is missing', async () => {
    const response = await handler(buildEvent('user-123', null));
    expect(response.statusCode).to.equal(401);
    expect(ddbMock.commandCalls(QueryCommand)).to.have.length(0);
  });

  it('returns 403 when requesting another user\'s loans', async () => {
    const response = await handler(buildEvent('someone-else', 'user-123'));
    expect(response.statusCode).to.equal(403);
    expect(ddbMock.commandCalls(QueryCommand)).to.have.length(0);
  });

  it('returns 400 when userId path parameter is missing', async () => {
    const response = await handler(buildEvent(undefined, 'user-123'));
    expect(response.statusCode).to.equal(400);
  });

  it('returns 500 when the query fails', async () => {
    ddbMock.on(QueryCommand).rejects(new Error('ddb down'));
    const response = await handler(buildEvent('user-123'));
    expect(response.statusCode).to.equal(500);
  });
});
