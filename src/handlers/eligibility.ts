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
