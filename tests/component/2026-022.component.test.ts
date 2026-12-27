import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { emitBookQuarantineRequestedEvent } from '../../src/handlers/eligibility.ts';

describe('BookQuarantineRequestedEvent Emission', () => {
  it('R-LOANS-01: Should emit a BookQuarantineRequested event with correct details for RETURNED_DAMAGED', () => {
    const event = emitBookQuarantineRequestedEvent('loan123', 'book456', 'RETURNED_DAMAGED', 'user789');
    assert.strictEqual(event.loanId, 'loan123');
    assert.strictEqual(event.bookId, 'book456');
    assert.strictEqual(event.reason, 'RETURNED_DAMAGED');
    assert.strictEqual(event.disputedBy, 'user789');
    assert(event.occurredAt.match(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}.\d{3}Z/));
  });

  it('R-LOANS-02: Should emit a BookQuarantineRequested event with correct details for OVERDUE_DISPUTED', () => {
    const event = emitBookQuarantineRequestedEvent('loan123', 'book456', 'OVERDUE_DISPUTED','system');
    assert.strictEqual(event.loanId, 'loan123');
    assert.strictEqual(event.bookId, 'book456');
    assert.strictEqual(event.reason, 'OVERDUE_DISPUTED');
    assert.strictEqual(event.disputedBy,'system');
    assert(event.occurredAt.match(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}.\d{3}Z/));
  });

  it('R-LOANS-03: Should generate a unique eventId for each emission', () => {
    const event1 = emitBookQuarantineRequestedEvent('loan123', 'book456', 'RETURNED_DAMAGED', 'user789');
    const event2 = emitBookQuarantineRequestedEvent('loan123', 'book456', 'RETURNED_DAMAGED', 'user789');
    assert.notStrictEqual(event1.eventId, event2.eventId);
  });

  it('R-LOANS-04: Should format occurredAt as an ISO-8601 timestamp', () => {
    const event = emitBookQuarantineRequestedEvent('loan123', 'book456', 'RETURNED_DAMAGED', 'user789');
    assert(event.occurredAt.match(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}.\d{3}Z/));
  });
});
