# Enterprise Documentation Architecture

Updated: 2026-07-11

This document defines how Digentra Classroom records durable engineering and
operations context without creating new documentation monoliths. The goal is a
fast cold start for maintainers, a reviewable history for the team, and stable
paths for automated contracts.

## Document Classes

1. **Canonical control documents** describe current rules and launch gates.
   Examples: `enterprise-security-baseline.md`, `enterprise-deployment.md`, and
   `enterprise-hardening-ledger.md`. Their paths remain stable because runtime
   and verification contracts depend on them.
2. **The product and operating charter** at `../Digentra Classroom.md`
   defines the current product scope, target enterprise architecture, readiness
   boundary, and launch meaning. It supersedes the original MVP build brief,
   contains one H1 and no dated work history, and stays within the enforced
   700-line context budget.
3. **Active execution plans** describe current sequencing, invariants, and the
   next bounded work. They retain current measurements and future work, not an
   ever-growing copy of completed daily history.
4. **Daily change logs** live under
   `docs/enterprise-change-log/YYYY/MM/YYYY-MM-DD.md`. They own append-only
   descriptions of what changed on that date.
5. **Generated evidence** lives under `work/`. Reports are reproducible command
   output, not narrative history, and must retain the project's digest and
   redaction rules.
6. **Point-in-time audits** keep the date in their filename. They are immutable
   snapshots and do not become the current source of truth. Dated competitor
   research under `product/` follows this rule and must be refreshed before
   external claims or material roadmap decisions.

## Daily Entry Contract

Every material code, schema, test, gate, deployment-policy, or operations
change is recorded in exactly one daily file. Each entry must state:

- the runtime and documentation commit references;
- the owned scope and files or boundaries that changed;
- the behavior and security invariants intentionally preserved;
- the tests, verifier checks, and local or live evidence actually executed;
- whether credentials, managed services, remote state, or production changed;
- the remaining external dependency or next bounded action when applicable.

Daily files contain no raw credentials, cookies, request/response bodies,
provider payloads, production logs, or unredacted evidence. Commit references
and bounded summaries are sufficient; detailed machine evidence remains under
`work/`.

The daily index is newest first and records the exact entry count and unique
commit-reference count for every daily file. Run
`npm run docs:sync-enterprise-change-log` after editing a daily file; the
fail-closed verifier rejects stale metadata or index rows. A material entry
must not be copied into multiple dates.

Daily history is append-only in content and order. The migration source in Git
permanently binds the original 1,124 entries in their within-date order. On
later changes, the verifier compares each daily file with the relevant Git
baseline and permits only entries appended after the complete prior sequence;
deletion, mutation, reordering, or removal of a committed daily file fails.
Enterprise CI checks out full Git history for this proof. A shallow repository
fails closed. Dirty local work compares with `HEAD`; a clean commit compares
with its parent, and a merge preserves ordered history from every parent.

## Team Resume Path

A maintainer joining or resuming the work reads in this order:

1. `AGENTS.md` for non-negotiable enterprise constraints.
2. `../Digentra Classroom.md` for product scope, architecture, and launch
   meaning.
3. `enterprise-hardening-ledger.md` for current blockers and status semantics.
4. `enterprise-change-log/README.md` and only the latest relevant daily file.
5. The active domain plan, such as
   `enterprise-worker-monolith-split-plan.md`, for current sequencing.
6. `git status --short`, `git log --oneline -8`, and the current verifier
   reports before trusting narrative status.

Older daily files are opened only when a commit, control, or decision needs
historical tracing. This keeps normal context bounded while preserving the full
append-only record.

## Migration Boundary

The 2026-07-11 migration moves dated entries out of the 25,000-line hardening
ledger without changing their wording or order. The canonical ledger retains
operating rules, current blockers, status semantics, and current operational
tracking. `enterprise-change-log/migration-manifest.json` binds the pre-move
commit, source-file digest, 1,124 exact dated-entry digests, and aggregate entry
digest. The verifier reopens the pre-move source through Git and proves every
migrated entry remains present while allowing future daily entries to append.

`enterprise-security-baseline.md` remains at its stable path because many
existing verification contracts consume its current control statements. Its
historical completion section is compatibility evidence and must not receive
new long-form daily narratives. Future work may split that historical section
only after every consumer reads a structured documentation manifest.

Active plans are not divided by date. Completed detail goes to the daily log;
the plan keeps only current measurements, invariant protocols, ordered next
work, and concise completion pointers. This prevents the daily archive from
becoming an alternative plan and prevents the active plan from becoming a
second ledger.
