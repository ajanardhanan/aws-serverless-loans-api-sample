// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0

import { EventBridgeClient, PutEventsCommand } from '@aws-sdk/client-eventbridge';

/**
 * Detail payload for the BookQuarantineRequested domain event (contract
 * book.quarantine.v1, RFC-2026-022 §2). `eventId` is the consumer's dedup key.
 */
export interface QuarantineRequest {
  eventId: string;
  bookId: string;
  loanId: string;
  reason: 'RETURNED_DAMAGED' | 'OVERDUE_DISPUTED';
  disputedBy: string;
  occurredAt: string;
}

/**
 * Thin, injectable wrapper over EventBridge PutEvents for emitting loans-api
 * domain events to the shared quarantine bus.
 */
export class EventsClient {
  private readonly busName: string;
  private readonly client: EventBridgeClient;

  constructor(busName: string, client?: EventBridgeClient) {
    this.busName = busName;
    this.client = client ?? new EventBridgeClient({});
  }

  async emitQuarantineRequested(req: QuarantineRequest): Promise<void> {
    const result = await this.client.send(new PutEventsCommand({
      Entries: [
        {
          EventBusName: this.busName,
          Source: 'loans.api',
          DetailType: 'BookQuarantineRequested',
          Detail: JSON.stringify(req)
        }
      ]
    }));

    // PutEvents returns 200 even when individual entries fail; surface that as an error
    // so the caller can log it (the loan transition has already committed).
    if ((result.FailedEntryCount ?? 0) > 0) {
      const reason = result.Entries?.[0]?.ErrorMessage ?? 'unknown';
      throw new Error(`PutEvents failed for BookQuarantineRequested: ${reason}`);
    }
  }
}
