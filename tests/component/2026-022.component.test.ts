import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { emitBookQuarantineRequestedEvent } from '../../src/handlers/eligibility.ts';

describe('2026-022 Book Quarantine on Loan Dispute', () => {
  it('R-LOANS-01: Should create a BookQuarantineRequestedEvent with correct structure', () => {
    const event = emitBookQuarantineRequestedEvent('isbn123', 'loan123', 'RETURNED_DAMAGED', 'user123');
    assert.strictEqual(typeof event.eventId,'string');
    assert.strictEqual(event.bookId, 'isbn123');
    assert.strictEqual(event.loanId, 'loan123');
    assert.strictEqual(event.reason, 'RETURNED_DAMAGED');
    assert.strictEqual(event.disputedBy, 'user123');
    assert.strictEqual(typeof event.occurredAt,'string');
  });

  it('R-LOANS-02: Should create a BookQuarantineRequestedEvent with OVERDUE_DISPUTED reason', () => {
    const event = emitBookQuarantineRequestedEvent('isbn456', 'loan456', 'OVERDUE_DISPUTED','system');
    assert.strictEqual(event.reason, 'OVERDUE_DISPUTED');
    assert.strictEqual(event.disputedBy,'system');
  });

  it('R-LOANS-03: Should generate a unique eventId for each event', () => {
    const event1 = emitBookQuarantineRequestedEvent('isbn789', 'loan789', 'RETURNED_DAMAGED', 'user456');
    const event2 = emitBookQuarantineRequestedEvent('isbn789', 'loan789', 'RETURNED_DAMAGED', 'user456');
    assert.notStrictEqual(event1.eventId, event2.eventId);
  });

  it('R-LOANS-04: Should set occurredAt to the current ISO-8601 timestamp', () => {
    const event = emitBookQuarantineRequestedEvent('isbn012', 'loan012', 'OVERDUE_DISPUTED', 'user789');
    const now = new Date().toISOString();
    assert(event.occurredAt <= now, 'occurredAt should be less than or equal to the current time');
  });
});
