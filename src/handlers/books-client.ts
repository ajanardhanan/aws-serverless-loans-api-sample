// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0

/**
 * Thin HTTP client for the Books API (provider).
 *
 * Service-to-service calls propagate the borrower's Cognito JWT (the same token
 * that authorized POST /loans), so books-api authorizes the call against the
 * shared user pool. This keeps the sample lightweight — no separate M2M credential.
 *
 * Contract consumed (see cross-repo RFC `books.availability.v1`):
 *   GET   /books/{id}           -> 200 { id, title, author, status, version } | 404
 *   PATCH /books/{id}/status    -> 200 (ok) | 404 (missing) | 409 (version/status mismatch)
 */

export interface BookStatus {
  id: string;
  title: string;
  author: string;
  status: 'AVAILABLE' | 'CHECKED_OUT' | 'QUARANTINED' | 'HOLD_PENDING_PICKUP';
  version: number;
  heldFor?: string;
  holdExpiresAt?: string;
}

export type GetBookResult =
  | { kind: 'found'; book: BookStatus }
  | { kind: 'not-found' }
  | { kind: 'error'; statusCode: number };

export type PatchStatusResult =
  | { kind: 'ok' }
  | { kind: 'not-found' }
  | { kind: 'conflict' }
  | { kind: 'error'; statusCode: number };

export type ReleaseResult =
  | { kind: 'ok' }
  | { kind: 'not-found' }
  | { kind: 'error'; statusCode: number };

export class BooksClient {
  private readonly baseUrl: string;
  private readonly authorization: string;

  /**
   * @param baseUrl Books API base URL incl. stage and trailing slash.
   * @param authorization The incoming Authorization header value to propagate.
   */
  constructor(baseUrl: string, authorization: string) {
    // Normalize to exactly one trailing slash.
    this.baseUrl = baseUrl.replace(/\/+$/, '') + '/';
    this.authorization = authorization;
  }

  async getBook(bookId: string): Promise<GetBookResult> {
    const res = await fetch(`${this.baseUrl}books/${encodeURIComponent(bookId)}`, {
      method: 'GET',
      headers: { Authorization: this.authorization }
    });

    if (res.status === 200) {
      const book = (await res.json()) as BookStatus;
      return { kind: 'found', book };
    }
    if (res.status === 404) {
      return { kind: 'not-found' };
    }
    return { kind: 'error', statusCode: res.status };
  }

  /**
   * Conditional status change. books-api performs the atomic DynamoDB conditional
   * update; a mismatch (already CHECKED_OUT / wrong version) returns 409 here.
   */
  async patchStatus(
    bookId: string,
    status: 'AVAILABLE' | 'CHECKED_OUT',
    expectedStatus: 'AVAILABLE' | 'CHECKED_OUT'
  ): Promise<PatchStatusResult> {
    const res = await fetch(`${this.baseUrl}books/${encodeURIComponent(bookId)}/status`, {
      method: 'PATCH',
      headers: {
        Authorization: this.authorization,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ status, expectedStatus })
    });

    if (res.status === 200) return { kind: 'ok' };
    if (res.status === 404) return { kind: 'not-found' };
    if (res.status === 409) return { kind: 'conflict' };
    return { kind: 'error', statusCode: res.status };
  }

  /**
   * Return hook: ask books-api to reconcile the book after an OK return. books-api
   * decides HOLD_PENDING_PICKUP (next in line) vs AVAILABLE based on its waitlist.
   */
  async releaseBook(bookId: string): Promise<ReleaseResult> {
    const res = await fetch(`${this.baseUrl}books/${encodeURIComponent(bookId)}/release`, {
      method: 'POST',
      headers: { Authorization: this.authorization, 'Content-Type': 'application/json' },
      body: '{}'
    });
    if (res.status === 200) return { kind: 'ok' };
    if (res.status === 404) return { kind: 'not-found' };
    return { kind: 'error', statusCode: res.status };
  }

  /**
   * Claim a HOLD_PENDING_PICKUP book for the reserved user. books-api applies a
   * conditional update requiring heldFor === claimant, so a non-held user (or an
   * expired/already-claimed hold) yields 409.
   */
  async claimHold(bookId: string, claimant: string): Promise<PatchStatusResult> {
    const res = await fetch(`${this.baseUrl}books/${encodeURIComponent(bookId)}/status`, {
      method: 'PATCH',
      headers: { Authorization: this.authorization, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'CHECKED_OUT', expectedStatus: 'HOLD_PENDING_PICKUP', claimant })
    });
    if (res.status === 200) return { kind: 'ok' };
    if (res.status === 404) return { kind: 'not-found' };
    if (res.status === 409) return { kind: 'conflict' };
    return { kind: 'error', statusCode: res.status };
  }
}
