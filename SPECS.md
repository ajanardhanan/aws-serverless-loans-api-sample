# Specs

Feature specifications for this service. Each spec lives under
[`.kiro/specs/`](.kiro/specs/) and contains `requirements.md`, `design.md`, and
`tasks.md`.

> Note: `.kiro/` is a dot-folder, so it sorts near the top of the GitHub file list
> and does not appear in the rendered README. This page links to each spec directly.

| Spec | Summary |
|------|---------|
| [book-reservation](.kiro/specs/book-reservation/) | `POST /loans` reservation saga against the Books API with compensating rollback. Consumer side of RFC-2026-021. |
| [loan-return-dispute](.kiro/specs/loan-return-dispute/) | Loan lifecycle + `PATCH /returns/{loanId}`; a damaged return emits `BookQuarantineRequested`. Producer side of RFC-2026-022. |
| [borrower-eligibility](.kiro/specs/borrower-eligibility/) | Block `POST /loans` when the borrower has ≥ 3 active loans or any unpaid fine; `PATCH /fines/{loanId}` to clear a fine. |

Cross-repo RFCs that coordinate these with the Books API live in
[`spec-repo/governance/rfcs/`](https://github.com/ajanardhanan/spec-repo/tree/main/governance/rfcs).
