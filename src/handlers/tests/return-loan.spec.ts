// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0

import * as chai from 'chai';
import { mockClient } from 'aws-sdk-client-mock';
import {
  ConditionalCheckFailedException,
  DynamoDBClient,
  GetItemCommand,
  UpdateItemCommand
} from '@aws-sdk/client-dynamodb';
import { EventsClient, QuarantineRequest } from '../events-client';
import { BooksClient, ReleaseResult } from '../books-client';

const expect = chai.expect;

import { handler } from '../return-loan';

/** Records emitted quarantine requests; optionally throws to simulate PutEvents failure. */
class FakeEventsClient extends EventsClient {
  public emitted: QuarantineRequest[] = [];
  constructor(private failOnEmit = false) {
    super('test-bus');
  }
  async emitQuarantineRequested(req: QuarantineRequest): Promise<void> {
    this.emitted.push(req);
    if (this.failOnEmit) throw new Error('PutEvents failed');
  }
}

/** Records releaseBook calls; optionally throws to simulate a release failure. */
class FakeBooksClient extends BooksClient {
  public releaseCalls: string[] = [];
  constructor(private failOnRelease = false) {
    super('http://unused/', 'Bearer test');
  }
  async releaseBook(bookId: string): Promise<ReleaseResult> {
    this.releaseCalls.push(bookId);
    if (this.failOnRelease) throw new Error('release failed');
    return { kind: 'ok' };
  }
}

function event(loanId: string | undefined, condition: unknown, sub: string | null = 'user-123') {
  return {
    pathParameters: loanId === undefined ? {} : { loanId },
    body: typeof condition === 'string' && condition.startsWith('{') ? condition : JSON.stringify({ condition }),
    requestContext: sub ? { authorizer: { claims: { sub } } } : {}
  };
}

const activeLoanItem = (userId = 'user-123') => ({
  loanId: { S: 'loan-1' },
  bookId: { S: 'book-1' },
  userId: { S: userId },
  checkedOutAt: { S: '2026-01-01T00:00:00.000Z' },
  status: { S: 'ACTIVE' }
});

describe('return-loan handler', () => {
  const ddbMock = mockClient(DynamoDBClient);

  beforeEach(() => ddbMock.reset());

  it('returns a damaged loan: RETURNED_DAMAGED + emits quarantine event, NO release', async () => {
    ddbMock.on(GetItemCommand).resolves({ Item: activeLoanItem() });
    ddbMock.on(UpdateItemCommand).resolves({
      Attributes: { ...activeLoanItem(), status: { S: 'RETURNED_DAMAGED' }, returnedAt: { S: 'now' } }
    });
    const events = new FakeEventsClient();
    const books = new FakeBooksClient();

    const response = await handler(event('loan-1', 'DAMAGED'), { eventsClient: events, booksClient: books });

    expect(response.statusCode).to.equal(200);
    expect(JSON.parse(response.body).status).to.equal('RETURNED_DAMAGED');
    expect(events.emitted).to.have.length(1);
    const req = events.emitted[0];
    expect(req).to.include({ bookId: 'book-1', loanId: 'loan-1', reason: 'RETURNED_DAMAGED', disputedBy: 'user-123' });
    expect(req.eventId).to.be.a('string');
    // a damaged book must NOT be released to the next in line
    expect(books.releaseCalls).to.have.length(0);
  });

  it('returns an OK loan: RETURNED, no event, and calls releaseBook', async () => {
    ddbMock.on(GetItemCommand).resolves({ Item: activeLoanItem() });
    ddbMock.on(UpdateItemCommand).resolves({
      Attributes: { ...activeLoanItem(), status: { S: 'RETURNED' }, returnedAt: { S: 'now' } }
    });
    const events = new FakeEventsClient();
    const books = new FakeBooksClient();

    const response = await handler(event('loan-1', 'OK'), { eventsClient: events, booksClient: books });

    expect(response.statusCode).to.equal(200);
    expect(JSON.parse(response.body).status).to.equal('RETURNED');
    expect(events.emitted).to.have.length(0);
    // OK return hands the book to books-api to reconcile (next-in-line or AVAILABLE)
    expect(books.releaseCalls).to.deep.equal(['book-1']);
  });

  it('still returns 200 on an OK return when releaseBook fails (eventual consistency)', async () => {
    ddbMock.on(GetItemCommand).resolves({ Item: activeLoanItem() });
    ddbMock.on(UpdateItemCommand).resolves({
      Attributes: { ...activeLoanItem(), status: { S: 'RETURNED' }, returnedAt: { S: 'now' } }
    });
    const books = new FakeBooksClient(true); // release throws

    const response = await handler(event('loan-1', 'OK'), { eventsClient: new FakeEventsClient(), booksClient: books });

    expect(response.statusCode).to.equal(200);
    expect(books.releaseCalls).to.deep.equal(['book-1']); // attempted
  });

  it('still returns 200 when the quarantine emit fails (eventual consistency)', async () => {
    ddbMock.on(GetItemCommand).resolves({ Item: activeLoanItem() });
    ddbMock.on(UpdateItemCommand).resolves({
      Attributes: { ...activeLoanItem(), status: { S: 'RETURNED_DAMAGED' }, returnedAt: { S: 'now' } }
    });
    const events = new FakeEventsClient(true); // emit throws

    const response = await handler(event('loan-1', 'DAMAGED'), { eventsClient: events });

    expect(response.statusCode).to.equal(200);
    expect(events.emitted).to.have.length(1); // attempted
  });

  it('returns 409 when the loan is not ACTIVE', async () => {
    ddbMock.on(GetItemCommand).resolves({ Item: activeLoanItem() });
    ddbMock.on(UpdateItemCommand).rejects(
      new ConditionalCheckFailedException({ message: 'conditional failed', $metadata: {} })
    );
    const events = new FakeEventsClient();

    const response = await handler(event('loan-1', 'DAMAGED'), { eventsClient: events });

    expect(response.statusCode).to.equal(409);
    expect(events.emitted).to.have.length(0);
  });

  it('returns 404 when the loan does not exist', async () => {
    ddbMock.on(GetItemCommand).resolves({});
    const response = await handler(event('missing', 'OK'), { eventsClient: new FakeEventsClient() });
    expect(response.statusCode).to.equal(404);
  });

  it('returns 403 when the loan belongs to another user', async () => {
    ddbMock.on(GetItemCommand).resolves({ Item: activeLoanItem('someone-else') });
    const response = await handler(event('loan-1', 'OK'), { eventsClient: new FakeEventsClient() });
    expect(response.statusCode).to.equal(403);
  });

  it('returns 400 for an invalid condition', async () => {
    const response = await handler(event('loan-1', 'SOGGY'), { eventsClient: new FakeEventsClient() });
    expect(response.statusCode).to.equal(400);
    expect(ddbMock.commandCalls(GetItemCommand)).to.have.length(0);
  });

  it('returns 401 when the caller identity is missing', async () => {
    const response = await handler(event('loan-1', 'OK', null), { eventsClient: new FakeEventsClient() });
    expect(response.statusCode).to.equal(401);
  });

  it('returns 400 when loanId path parameter is missing', async () => {
    const response = await handler(event(undefined, 'OK'), { eventsClient: new FakeEventsClient() });
    expect(response.statusCode).to.equal(400);
  });
});
