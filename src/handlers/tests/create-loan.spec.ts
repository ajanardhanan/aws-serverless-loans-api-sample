// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0

import * as chai from 'chai';
import { mockClient } from 'aws-sdk-client-mock';
import { DynamoDBClient, PutItemCommand, QueryCommand } from '@aws-sdk/client-dynamodb';
import { BooksClient, GetBookResult, PatchStatusResult } from '../books-client';

const expect = chai.expect;

import { handler } from '../create-loan';

/** A fake BooksClient that records calls and returns scripted results. */
class FakeBooksClient extends BooksClient {
  public getCalls: string[] = [];
  public patchCalls: Array<{ bookId: string; status: string; expectedStatus: string }> = [];

  constructor(
    private getResults: GetBookResult[],
    private patchResults: PatchStatusResult[]
  ) {
    super('http://unused/', 'Bearer test');
  }

  async getBook(bookId: string): Promise<GetBookResult> {
    this.getCalls.push(bookId);
    return this.getResults.shift() ?? { kind: 'error', statusCode: 500 };
  }

  async patchStatus(bookId: string, status: any, expectedStatus: any): Promise<PatchStatusResult> {
    this.patchCalls.push({ bookId, status, expectedStatus });
    return this.patchResults.shift() ?? { kind: 'error', statusCode: 500 };
  }
}

function buildEvent(bookId: unknown, sub: string | null = 'user-123') {
  return {
    body: JSON.stringify({ bookId }),
    headers: { Authorization: 'Bearer test' },
    requestContext: sub ? { authorizer: { claims: { sub } } } : {}
  };
}

const availableBook = (): GetBookResult => ({
  kind: 'found',
  book: { id: 'book-1', title: 't', author: 'a', status: 'AVAILABLE', version: 1 }
});

describe('create-loan handler', () => {
  const ddbMock = mockClient(DynamoDBClient);

  beforeEach(() => {
    ddbMock.reset();
    // Default: borrower is eligible (no existing loans). Individual tests override.
    ddbMock.on(QueryCommand).resolves({ Items: [] });
  });

  it('creates a loan when the book is AVAILABLE (happy path)', async () => {
    ddbMock.on(PutItemCommand).resolves({});
    const books = new FakeBooksClient([availableBook()], [{ kind: 'ok' }]);

    const response = await handler(buildEvent('book-1'), { booksClient: books });

    expect(response.statusCode).to.equal(201);
    const body = JSON.parse(response.body);
    expect(body).to.include({ bookId: 'book-1', userId: 'user-123' });
    expect(body.loanId).to.be.a('string');
    expect(body.checkedOutAt).to.be.a('string');
    // reserved with the correct conditional intent
    expect(books.patchCalls).to.deep.equal([
      { bookId: 'book-1', status: 'CHECKED_OUT', expectedStatus: 'AVAILABLE' }
    ]);
    expect(ddbMock.commandCalls(PutItemCommand)).to.have.length(1);
  });

  it('returns 401 when the JWT sub is missing', async () => {
    const books = new FakeBooksClient([], []);
    const response = await handler(buildEvent('book-1', null), { booksClient: books });
    expect(response.statusCode).to.equal(401);
    expect(books.getCalls).to.have.length(0);
  });

  it('returns 400 when bookId is missing', async () => {
    const books = new FakeBooksClient([], []);
    const response = await handler(buildEvent(undefined), { booksClient: books });
    expect(response.statusCode).to.equal(400);
    expect(books.getCalls).to.have.length(0);
  });

  it('returns 404 when the book does not exist', async () => {
    const books = new FakeBooksClient([{ kind: 'not-found' }], []);
    const response = await handler(buildEvent('missing'), { booksClient: books });
    expect(response.statusCode).to.equal(404);
    expect(books.patchCalls).to.have.length(0);
    expect(ddbMock.commandCalls(PutItemCommand)).to.have.length(0);
  });

  it('returns 409 when the book is already CHECKED_OUT (availability check)', async () => {
    const checkedOut: GetBookResult = {
      kind: 'found',
      book: { id: 'book-1', title: 't', author: 'a', status: 'CHECKED_OUT', version: 2 }
    };
    const books = new FakeBooksClient([checkedOut], []);
    const response = await handler(buildEvent('book-1'), { booksClient: books });
    expect(response.statusCode).to.equal(409);
    expect(books.patchCalls).to.have.length(0);
  });

  it('returns 409 when the PATCH loses the race (conflict at lock time)', async () => {
    // GET says AVAILABLE, but a concurrent request wins the PATCH.
    const books = new FakeBooksClient([availableBook()], [{ kind: 'conflict' }]);
    const response = await handler(buildEvent('book-1'), { booksClient: books });
    expect(response.statusCode).to.equal(409);
    expect(ddbMock.commandCalls(PutItemCommand)).to.have.length(0);
  });

  it('compensates and returns 502 when the loan write fails after reserving', async () => {
    ddbMock.on(PutItemCommand).rejects(new Error('ddb down'));
    const books = new FakeBooksClient(
      [availableBook()],
      [{ kind: 'ok' }, { kind: 'ok' }] // reserve succeeds, compensation succeeds
    );

    const response = await handler(buildEvent('book-1'), { booksClient: books });

    expect(response.statusCode).to.equal(502);
    // two PATCH calls: reserve (CHECKED_OUT) then compensation (AVAILABLE)
    expect(books.patchCalls).to.deep.equal([
      { bookId: 'book-1', status: 'CHECKED_OUT', expectedStatus: 'AVAILABLE' },
      { bookId: 'book-1', status: 'AVAILABLE', expectedStatus: 'CHECKED_OUT' }
    ]);
  });

  it('returns 502 when the books API errors during availability check', async () => {
    const books = new FakeBooksClient([{ kind: 'error', statusCode: 500 }], []);
    const response = await handler(buildEvent('book-1'), { booksClient: books });
    expect(response.statusCode).to.equal(502);
    expect(books.patchCalls).to.have.length(0);
  });

  it('returns 403 MAX_ACTIVE_LOANS and does not touch books-api when at the limit', async () => {
    ddbMock.on(QueryCommand).resolves({
      Items: [
        { status: { S: 'ACTIVE' } },
        { status: { S: 'ACTIVE' } },
        { status: { S: 'ACTIVE' } }
      ]
    });
    const books = new FakeBooksClient([], []);

    const response = await handler(buildEvent('book-1'), { booksClient: books });

    expect(response.statusCode).to.equal(403);
    expect(JSON.parse(response.body).reason).to.equal('MAX_ACTIVE_LOANS');
    expect(books.getCalls).to.have.length(0); // no books-api call
    expect(ddbMock.commandCalls(PutItemCommand)).to.have.length(0); // no loan written
  });

  it('returns 403 UNPAID_FINES when the borrower has an unpaid fine', async () => {
    ddbMock.on(QueryCommand).resolves({
      Items: [{ status: { S: 'RETURNED_DAMAGED' } }]
    });
    const books = new FakeBooksClient([], []);

    const response = await handler(buildEvent('book-1'), { booksClient: books });

    expect(response.statusCode).to.equal(403);
    expect(JSON.parse(response.body).reason).to.equal('UNPAID_FINES');
    expect(books.getCalls).to.have.length(0);
  });
});
