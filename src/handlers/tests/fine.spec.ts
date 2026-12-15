// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0

import * as chai from 'chai';
import { mockClient } from 'aws-sdk-client-mock';
import { DynamoDBClient, GetItemCommand, UpdateItemCommand } from '@aws-sdk/client-dynamodb';

const expect = chai.expect;

import { handler } from '../fine';

function event(loanId: string | undefined, sub: string | null = 'user-123') {
  return {
    pathParameters: loanId === undefined ? {} : { loanId },
    requestContext: sub ? { authorizer: { claims: { sub } } } : {}
  };
}

const loanItem = (over: Record<string, any> = {}) => ({
  loanId: { S: 'loan-1' },
  bookId: { S: 'book-1' },
  userId: { S: 'user-123' },
  status: { S: 'RETURNED_DAMAGED' },
  ...over
});

describe('pay-fine handler', () => {
  const ddbMock = mockClient(DynamoDBClient);

  beforeEach(() => ddbMock.reset());

  it('marks a fine-bearing loan paid and returns 200', async () => {
    ddbMock.on(GetItemCommand).resolves({ Item: loanItem() });
    ddbMock.on(UpdateItemCommand).resolves({
      Attributes: loanItem({ finePaid: { BOOL: true } })
    });

    const response = await handler(event('loan-1'));

    expect(response.statusCode).to.equal(200);
    expect(JSON.parse(response.body).finePaid).to.equal(true);
    const upd = ddbMock.commandCalls(UpdateItemCommand)[0];
    expect(upd.args[0].input.ExpressionAttributeValues![':true']).to.deep.equal({ BOOL: true });
  });

  it('returns 404 when the loan does not exist', async () => {
    ddbMock.on(GetItemCommand).resolves({});
    const response = await handler(event('missing'));
    expect(response.statusCode).to.equal(404);
  });

  it('returns 403 when the loan belongs to another user', async () => {
    ddbMock.on(GetItemCommand).resolves({ Item: loanItem({ userId: { S: 'someone-else' } }) });
    const response = await handler(event('loan-1'));
    expect(response.statusCode).to.equal(403);
  });

  it('returns 409 when the loan has no fine to pay', async () => {
    ddbMock.on(GetItemCommand).resolves({ Item: loanItem({ status: { S: 'ACTIVE' } }) });
    const response = await handler(event('loan-1'));
    expect(response.statusCode).to.equal(409);
    expect(ddbMock.commandCalls(UpdateItemCommand)).to.have.length(0);
  });

  it('returns 401 when the caller identity is missing', async () => {
    const response = await handler(event('loan-1', null));
    expect(response.statusCode).to.equal(401);
  });
});
