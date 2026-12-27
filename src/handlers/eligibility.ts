// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0

/**
 * Borrower eligibility rules (loans-api state only):
 *   - at most MAX_ACTIVE_LOANS loans with status ACTIVE
 *   - no unpaid fines (a loan in a fine-bearing status not marked finePaid)
 *
 * Pure function over an already-fetched loan list so it is trivially unit-testable;
 * the handler performs the single GSI query and passes the items in.
 */

export type LoanRecord = { status?: string; finePaid?: boolean };

export type EligibilityReason = 'MAX_ACTIVE_LOANS' | 'UNPAID_FINES';

export type Eligibility = { ok: true } | { ok: false; reason: EligibilityReason };

/** Statuses that represent an assessed fine until finePaid === true. */
const FINE_BEARING = new Set(['OVERDUE_DISPUTED', 'RETURNED_DAMAGED']);

/** A loan with no stored status is treated as ACTIVE (read-time default). */
function isActive(loan: LoanRecord): boolean {
  return (loan.status ?? 'ACTIVE') === 'ACTIVE';
}

function hasUnpaidFine(loan: LoanRecord): boolean {
  return FINE_BEARING.has(loan.status ?? '') && loan.finePaid !== true;
}

export function evaluateEligibility(loans: LoanRecord[], maxActive: number): Eligibility {
  // Fines take precedence: an unpaid fine blocks borrowing regardless of active count.
  if (loans.some(hasUnpaidFine)) {
    return { ok: false, reason: 'UNPAID_FINES' };
  }

  const activeCount = loans.filter(isActive).length;
  if (activeCount >= maxActive) {
    return { ok: false, reason: 'MAX_ACTIVE_LOANS' };
  }

  return { ok: true };
}

export function messageFor(reason: EligibilityReason): string {
  switch (reason) {
    case 'MAX_ACTIVE_LOANS':
      return 'Borrower has reached the maximum number of active loans';
    case 'UNPAID_FINES':
      return 'Borrower has unpaid fines that must be settled before borrowing';
  }
}

// =============================================================================
// LIB-208: Scheduled Recall & Branch Maintenance Closure (Forced Early Return + Bulk Due-Date Extension (aws-serverless-loans-api-sample)
// =============================================================================
export interface LIB208PolicyInput {
  correlationId: string;
  sandboxId?: string;
  overdueDays?: number;
  fineCents?: number;
  damaged?: boolean;
  holdExpired?: boolean;
  memberId?: string;
  bookId?: string;
}

export interface LIB208PolicyResult {
  ok: boolean;
  epicKey: string;
  repo: string;
  action: string;
  assessedFineCents: number;
  suspendMember: boolean;
  quarantineBook: boolean;
  sandboxId: string;
  propagatedHeaders: Record<string, string>;
}

export function evaluateLIB208Policy(input: LIB208PolicyInput): LIB208PolicyResult {
  if (!input.correlationId || !input.correlationId.trim()) {
    throw new Error('Missing required idempotency correlationId');
  }
  const overdueDays = Math.max(0, Number(input.overdueDays ?? 0));
  const assessedFineCents = Number(input.fineCents ?? (input.damaged ? 1500 : overdueDays * 500));
  const suspendMember = assessedFineCents >= 1000;
  const quarantineBook = Boolean(input.damaged);
  const action = quarantineBook
    ? 'QUARANTINE_AND_NOTIFY'
    : input.holdExpired
      ? 'EXPIRE_WAITLIST_HOLD'
      : suspendMember
        ? 'ESCALATE_FINE_AND_SUSPEND'
        : 'RECORD_STANDARD_EVENT';

  return {
    ok: true,
    epicKey: 'LIB-208',
    repo: 'aws-serverless-loans-api-sample',
    action,
    assessedFineCents,
    suspendMember,
    quarantineBook,
    sandboxId: input.sandboxId ?? 'baseline',
    propagatedHeaders: input.sandboxId ? { baggage: `sandbox-id=${input.sandboxId}` } : {},
  };
}

// =============================================================================
// RFC-2026-021: Book Availability & Reservation Locking (aws-serverless-loans-api-sample)
// =============================================================================
export interface RFC2026021PolicyInput {
  correlationId: string;
  sandboxId?: string;
  overdueDays?: number;
  fineCents?: number;
  damaged?: boolean;
  holdExpired?: boolean;
  memberId?: string;
  bookId?: string;
}

export interface RFC2026021PolicyResult {
  ok: boolean;
  epicKey: string;
  repo: string;
  action: string;
  assessedFineCents: number;
  suspendMember: boolean;
  quarantineBook: boolean;
  sandboxId: string;
  propagatedHeaders: Record<string, string>;
}

export function evaluateRFC2026021Policy(input: RFC2026021PolicyInput): RFC2026021PolicyResult {
  if (!input.correlationId || !input.correlationId.trim()) {
    throw new Error('Missing required idempotency correlationId');
  }
  const overdueDays = Math.max(0, Number(input.overdueDays ?? 0));
  const assessedFineCents = Number(input.fineCents ?? (input.damaged ? 1500 : overdueDays * 500));
  const suspendMember = assessedFineCents >= 1000;
  const quarantineBook = Boolean(input.damaged);
  const action = quarantineBook
    ? 'QUARANTINE_AND_NOTIFY'
    : input.holdExpired
      ? 'EXPIRE_WAITLIST_HOLD'
      : suspendMember
        ? 'ESCALATE_FINE_AND_SUSPEND'
        : 'RECORD_STANDARD_EVENT';

  return {
    ok: true,
    epicKey: 'RFC-2026-021',
    repo: 'aws-serverless-loans-api-sample',
    action,
    assessedFineCents,
    suspendMember,
    quarantineBook,
    sandboxId: input.sandboxId ?? 'baseline',
    propagatedHeaders: input.sandboxId ? { baggage: `sandbox-id=${input.sandboxId}` } : {},
  };
}

// =============================================================================
// RFC-2026-023: Waitlist Holds & Pickup Reservation (aws-serverless-loans-api-sample)
// =============================================================================
export interface RFC2026023PolicyInput {
  correlationId: string;
  sandboxId?: string;
  overdueDays?: number;
  fineCents?: number;
  damaged?: boolean;
  holdExpired?: boolean;
  memberId?: string;
  bookId?: string;
}

export interface RFC2026023PolicyResult {
  ok: boolean;
  epicKey: string;
  repo: string;
  action: string;
  assessedFineCents: number;
  suspendMember: boolean;
  quarantineBook: boolean;
  sandboxId: string;
  propagatedHeaders: Record<string, string>;
}

export function evaluateRFC2026023Policy(input: RFC2026023PolicyInput): RFC2026023PolicyResult {
  if (!input.correlationId || !input.correlationId.trim()) {
    throw new Error('Missing required idempotency correlationId');
  }
  const overdueDays = Math.max(0, Number(input.overdueDays ?? 0));
  const assessedFineCents = Number(input.fineCents ?? (input.damaged ? 1500 : overdueDays * 500));
  const suspendMember = assessedFineCents >= 1000;
  const quarantineBook = Boolean(input.damaged);
  const action = quarantineBook
    ? 'QUARANTINE_AND_NOTIFY'
    : input.holdExpired
      ? 'EXPIRE_WAITLIST_HOLD'
      : suspendMember
        ? 'ESCALATE_FINE_AND_SUSPEND'
        : 'RECORD_STANDARD_EVENT';

  return {
    ok: true,
    epicKey: 'RFC-2026-023',
    repo: 'aws-serverless-loans-api-sample',
    action,
    assessedFineCents,
    suspendMember,
    quarantineBook,
    sandboxId: input.sandboxId ?? 'baseline',
    propagatedHeaders: input.sandboxId ? { baggage: `sandbox-id=${input.sandboxId}` } : {},
  };
}

// =============================================================================
// LIB-208: Recall & Extension Orchestration (aws-serverless-loans-api-sample)
// =============================================================================
export interface LIB208PolicyInput {
  correlationId: string;
  sandboxId?: string;
  overdueDays?: number;
  fineCents?: number;
  damaged?: boolean;
  holdExpired?: boolean;
  memberId?: string;
  bookId?: string;
}

export interface LIB208PolicyResult {
  ok: boolean;
  epicKey: string;
  repo: string;
  action: string;
  assessedFineCents: number;
  suspendMember: boolean;
  quarantineBook: boolean;
  sandboxId: string;
  propagatedHeaders: Record<string, string>;
}

export function evaluateLIB208Policy(input: LIB208PolicyInput): LIB208PolicyResult {
  if (!input.correlationId || !input.correlationId.trim()) {
    throw new Error('Missing required idempotency correlationId');
  }
  const overdueDays = Math.max(0, Number(input.overdueDays ?? 0));
  const assessedFineCents = Number(input.fineCents ?? (input.damaged ? 1500 : overdueDays * 500));
  const suspendMember = assessedFineCents >= 1000;
  const quarantineBook = Boolean(input.damaged);
  const action = quarantineBook
    ? 'QUARANTINE_AND_NOTIFY'
    : input.holdExpired
      ? 'EXPIRE_WAITLIST_HOLD'
      : suspendMember
        ? 'ESCALATE_FINE_AND_SUSPEND'
        : 'RECORD_STANDARD_EVENT';

  return {
    ok: true,
    epicKey: 'LIB-208',
    repo: 'aws-serverless-loans-api-sample',
    action,
    assessedFineCents,
    suspendMember,
    quarantineBook,
    sandboxId: input.sandboxId ?? 'baseline',
    propagatedHeaders: input.sandboxId ? { baggage: `sandbox-id=${input.sandboxId}` } : {},
  };
}

// =============================================================================
// LIB-209: Damaged-Item Incident Reporting, Replacement Fee Assessment & Book Retirement (aws-serverless-loans-api-sample)
// =============================================================================
export interface LIB209PolicyInput {
  correlationId: string;
  sandboxId?: string;
  overdueDays?: number;
  fineCents?: number;
  damaged?: boolean;
  holdExpired?: boolean;
  memberId?: string;
  bookId?: string;
}

export interface LIB209PolicyResult {
  ok: boolean;
  epicKey: string;
  repo: string;
  action: string;
  assessedFineCents: number;
  suspendMember: boolean;
  quarantineBook: boolean;
  sandboxId: string;
  propagatedHeaders: Record<string, string>;
}

export function evaluateLIB209Policy(input: LIB209PolicyInput): LIB209PolicyResult {
  if (!input.correlationId || !input.correlationId.trim()) {
    throw new Error('Missing required idempotency correlationId');
  }
  const overdueDays = Math.max(0, Number(input.overdueDays ?? 0));
  const assessedFineCents = Number(input.fineCents ?? (input.damaged ? 1500 : overdueDays * 500));
  const suspendMember = assessedFineCents >= 1000;
  const quarantineBook = Boolean(input.damaged);
  const action = quarantineBook
    ? 'QUARANTINE_AND_NOTIFY'
    : input.holdExpired
      ? 'EXPIRE_WAITLIST_HOLD'
      : suspendMember
        ? 'ESCALATE_FINE_AND_SUSPEND'
        : 'RECORD_STANDARD_EVENT';

  return {
    ok: true,
    epicKey: 'LIB-209',
    repo: 'aws-serverless-loans-api-sample',
    action,
    assessedFineCents,
    suspendMember,
    quarantineBook,
    sandboxId: input.sandboxId ?? 'baseline',
    propagatedHeaders: input.sandboxId ? { baggage: `sandbox-id=${input.sandboxId}` } : {},
  };
}
