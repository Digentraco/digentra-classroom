# Digentra Classroom Enterprise Product and Operating Charter

Updated: 2026-07-11
Status: Enterprise platform under controlled completion
Owner: Digentra

This is the canonical product and operating charter for Digentra Classroom. It
replaces the original teacher-only MVP brief. The platform is no longer
designed as a local-first resource generator with enterprise capabilities left
for later; it is being delivered as a multi-tenant school and district system
whose product behavior, data model, identity, operations, and release process
must satisfy one enterprise contract end to end.

This document is not a claim that every production dependency is already live
or approved. It defines what the product is, what has been engineered, what
must remain true as it grows, and what evidence is required before a launch or
customer promise can be called complete.

## Product Mission

Digentra Classroom helps educators and institutions create, govern, deliver,
review, and improve classroom resources and learning workflows. AI generation
is one capability inside that system, not the product's authority layer.

The platform must let an individual teacher move quickly while allowing a
school or district to control identity, access, curriculum, approvals, data,
integrations, safety policy, retention, and operational accountability. A
feature is complete only when both experiences can coexist without weakening
tenant isolation or institutional control.

## Customer and Tenant Model

- **Individual educators** can use the product without being forced into a
  school organization. Their data and permissions remain isolated.
- **Schools and districts** receive managed tenants with organization units,
  memberships, roles, policy, reporting, and integration boundaries.
- **Teachers** create, adapt, approve, assign, and review resources within
  permissions granted by the tenant.
- **Students** access only the learning objects, assignments, submissions, and
  feedback explicitly made available to them.
- **School and district administrators** manage identity, roster, organization
  structure, policy, access reviews, integrations, and operational readiness.
- **Support, security, and compliance operators** use explicitly authorized,
  audited workflows. They do not gain ambient access to customer content.

A Clerk organization or external identity claim may help locate a tenant, but
it never becomes the final authorization decision. The server-side Digentra
session, tenant membership, object relationship, permission model, PostgreSQL
tenant context, and row-level policies remain authoritative.

## Education Operating System Model

Digentra Classroom is an AI-native education operating system, not a catalog of
generators. Its competitive reference points are the teacher creation breadth
of MagicSchool, governed student AI spaces and live teacher oversight of
SchoolAI, contextual work on existing content associated with Brisk, and live
classroom interaction associated with Curipod. Digentra's product difference is
to connect these capabilities through one curriculum context, one governed
learning loop, and one longitudinal learning model.

Hundreds of internal capabilities must not become hundreds of buttons. The
primary interface is task based and exposes seven stable entry points:

1. Prepare a lesson.
2. Start a live class.
3. Assign an activity.
4. Review and assess student work.
5. Analyze a class or learner.
6. Give a learner governed AI support.
7. Manage curriculum and institutional context.

The system decides which capabilities, templates, context sources, providers,
and workflows compose the requested outcome. Advanced controls remain
available when needed, but product complexity stays behind the task boundary.

### 1. Teacher Studio

Teacher Studio is the planning and production workspace. A teacher can request
one artifact or a complete instructional bundle from a single intent, for
example a 40-minute lesson with presentation, worksheet, quiz, and exit ticket.

Its capability set includes lesson and unit plans, presentations, quizzes,
exams, rubrics, worksheets, homework, laboratory activities, exit tickets,
guided notes, podcasts, reading passages, differentiated versions, IEP and
learning goals, parent communication, progress reports, recommendation letters,
substitute-teacher plans, and curriculum-aligned materials.

The output is a linked bundle rather than unrelated files: objectives,
standards, source material, vocabulary, instruction, activities, assessment,
rubric, answer key, accessibility choices, and timing must remain coherent when
one part is revised.

Every result opens in an editable Studio workspace with version history,
iterative revision, source and policy visibility, teacher library placement,
bundle organization, and controlled export. Generated text is a draft inside a
workflow, not a disposable chat response.

### 2. Student Spaces

Teachers can create bounded AI learning spaces such as a tutor, writing coach,
math coach, language-practice partner, Socratic guide, historical character,
exam-preparation assistant, research assistant, career guide, project guide,
reading companion, or homework-support space.

The teacher or institution controls what the space may discuss, what it must
refuse, whether it can provide a direct answer, when it must ask a guiding
question, which sources it must cite, the language and grade level it uses, the
rubric and success criteria it follows, and the approved documents it may use.

Student Spaces are not general-purpose chat rooms. Every session is tied to a
tenant, class, learner, teacher-owned purpose, policy version, allowed context,
retention rule, and visible intervention path.

Teachers can preview a Space, start from an institution-approved template,
assign it through the core product or an LMS, and share it by controlled link or
join code. Where tenant policy permits, a learner may join a bounded classroom
session without creating a persistent consumer account; the server still
creates the minimum auditable class/session identity needed for isolation and
teacher oversight.

### 3. Live Classroom

Live Classroom supports polls, word clouds, open responses, multiple choice,
drawing, whiteboards, drag and drop, matching, discussion, voting, rapid
quizzes, response projection, teacher-paced sessions, and learner-paced
sessions.

Teachers can build a live lesson from a topic, approved curriculum source,
existing slide deck, document, or video. Imported content is transformed into
an inspectable sequence of instruction, participation, feedback, reflection,
and revision rather than being silently replaced.

The system can summarize responses, identify shared misconceptions, suggest a
teacher intervention, and create a follow-up activity. It must show the evidence
behind an insight, communicate uncertainty, and let the teacher inspect the
underlying classroom responses rather than presenting an opaque conclusion.

Participation tools must remain useful when AI analysis is unavailable. A
provider failure cannot prevent the teacher from continuing the lesson or
accessing already submitted responses.

### 4. Assessment Intelligence

Assessment Intelligence combines rubric creation, rubric-guided review, batch
feedback, question and standard analysis, revision history, writing-process
signals, class-wide misconception analysis, learner strengths and needs,
follow-up lesson suggestions, and targeted practice generation.

Writing-process review can replay the chronology of edits, revisions, and
paste events when the source platform provides that evidence. It supports a
teacher's process review and feedback; it is not presented as a definitive
detector of how text was produced.

AI may recommend feedback, a score, or a next action; it does not silently issue
the final grade. The teacher sees the evidence and rubric mapping, approves or
changes the outcome, and leaves an attributable decision trail. Learners can
receive feedback, revise, resubmit, and use the defined review or appeal path.

Signals such as pasted text, unusual revision behavior, or repeated requests
for direct answers are prompts for teacher review, not automatic findings of
misconduct or character judgments.

### 5. Mission Control

Mission Control gives a teacher a live, explainable view of participation,
progress, repeated difficulty, rapid completion, misconception clusters,
source use, help-seeking behavior, policy-relevant content, and students who may
benefit from teacher attention.

It prioritizes actionable statements such as a learner remaining on the same
concept, a class-wide error pattern, or a response that needs review. Every
signal includes its source, time window, confidence, and recommended action.
Sensitive wellbeing or safety signals are handled through institution-approved
human procedures; the system does not diagnose a student or make an automated
disciplinary decision.

Institution views aggregate adoption, active classes, capability use, support
needs, policy events, and rollout health without turning raw learner
conversations into a broadly accessible administrative feed. Detail access is
purpose limited, permission checked, and audited.

### 6. Curriculum Brain

Curriculum Brain is the shared institutional context layer. Approved curricula,
textbooks, standards, rubrics, school policies, teacher guides, exam guidance,
sample questions, academic language, and institutional content are ingested as
versioned, attributable sources.

Retrieval and generation preserve tenant ownership, source permission, version,
locale, grade, subject, and effective date. A generated lesson can identify the
selected standards, cite the approved source context, explain gaps, and avoid
pretending that an unavailable or conflicting source was used.

Curriculum Brain serves every workspace. It must not become an unrestricted
document dump or a path for one tenant's material to influence another tenant.

### 7. Classroom Everywhere

Digentra should meet educators in the surfaces where work already exists:
Google Docs, Google Slides, Google Classroom, Google Drive, Microsoft Word,
PowerPoint, Teams, OneDrive, YouTube, PDF, web pages, Canvas, Moodle, Schoology,
and future approved systems.

Contextual actions include turning a video into guided notes and checks for
understanding, differentiating a PDF into reading levels, or reviewing a
student submission against a teacher-selected rubric. Browser, desktop, and
platform integrations use the same server-side identity, tenant, permission,
content-use, audit, and retention controls as the core application.

An integration receives the minimum scope needed for the requested task. It
cannot silently import an entire drive, retain unrelated content, or publish a
result without the user and tenant policy allowing that action.

### 8. Revision Engine

Revision Engine makes learning improvement, not content volume, the primary
outcome. It connects an initial response, AI or teacher feedback, learner
explanation, revised response, comparison, teacher review, and the next
activity.

The system measures growth between attempts while retaining context about the
task, rubric, support provided, and teacher decision. It avoids comparing
learners through a single decontextualized score and does not convert uncertain
AI signals into a permanent learner label.

### Shared Learning Graph

The eight workspaces share a tenant-scoped learning graph that connects
curriculum standards, concepts, resources, activities, classes, attempts,
feedback, revisions, evidence, and teacher-approved outcomes over time.

This graph is a product advantage only if it remains explainable, purpose
limited, correctable, exportable, retention aware, and protected by object-level
authorization. It is not an advertising profile, an unrestricted surveillance
record, or a source of automated high-impact decisions.

Capabilities that appear in code or a local test are not automatically enabled
for every customer. Availability is governed by tenant policy, release state,
product entitlement, dependency readiness, age and role restrictions, and
evidence-backed promotion.

## Product Experience Principles

- Sell the connected outcome, not the number of AI tools.
- Preserve one task vocabulary across mobile, web, extension, and integrations.
- Let a short instruction produce a coherent bundle while making sources,
  assumptions, policy, and teacher controls inspectable.
- Use progressive disclosure for expert controls; do not make institutional
  safety or data choices invisible defaults.
- Keep teacher authority explicit at publication, assessment, intervention,
  and learner-impact boundaries.
- Make the useful non-AI path continue when a model or provider is unavailable.
- Measure learner revision, conceptual growth, teacher time saved, and
  successful classroom outcomes, not only generations or messages.

The intended positioning is:

> Plan, teach, engage, assess, and personalize on one education intelligence
> system.

The durable advantage is the combination of institution-aware curriculum,
teacher-controlled learner assistants, live classroom interaction, assessment
and revision history, a longitudinal learning graph, and one governed context
layer used consistently across the product.

The point-in-time capability evidence behind this synthesis is maintained in
`docs/product/competitive-capability-benchmark-2026-07-11.md`. Competitor facts
must be refreshed before they are used in external messaging, sales material,
or a roadmap investment decision.

## Product Delivery Phases

Product phases control exposure and learning; they do not postpone the
enterprise foundation. Identity, tenant isolation, data lifecycle, audit,
release safety, and evidence apply from the first production phase.

### Phase 1 - Teacher Production Center

Deliver lesson plans, presentations, quizzes, worksheets, rubrics,
differentiation, PDF and URL context, approved Google export, curriculum
context, and the teacher library. This creates immediate value with a smaller
student-data surface and proves coherent bundle generation.

### Phase 2 - Live Classroom

Add join codes, polls, word clouds, quizzes, open responses, drawing,
whiteboards, immediate feedback, and live class summaries. Before rollout,
prove session isolation, participation consent and visibility, moderation,
reconnection, classroom continuity without AI, and peak-session capacity.

### Phase 3 - Student Spaces and Mission Control

Add controlled tutors and coaches, learner sessions, teacher-defined behavior,
approved context, Mission Control, moderation, and intervention workflows.
Before rollout, close child-safety, age and role, retention, parent/school
policy, escalation, and human-review requirements for the target market.

### Phase 4 - Assessment and Revision Intelligence

Add batch review, rubric analysis, revision tracking, misconception analysis,
personal practice suggestions, and class and learner reports. Before rollout,
prove teacher approval, evidence visibility, correction and appeal, consistency
measurement, accessibility, and monitoring for materially uneven outcomes.

### Phase 5 - School OS

Complete the institutional command surface: admin operations, Curriculum Brain,
SSO, directory and roster sync, LMS and content integrations, district policy,
audit, retention, regional and customer controls, licensing, onboarding,
support, and advanced reporting.

Each phase has explicit entry criteria, tenant cohort, entitlement, data
classes, operational owner, success metrics, cost envelope, support plan,
rollback conditions, and exit evidence. A later phase does not silently become
available because its interface exists.

## Product Portfolio and Risk Controls

The main product risk is not whether every capability can be built. It is
whether the system can remain coherent, affordable, trusted, and operable as
those capabilities accumulate. Portfolio decisions therefore use these rules:

- **Interface complexity**: a capability must belong to a primary task flow or
  remain an internal building block. New top-level navigation requires evidence
  that no existing workspace can own the job.
- **AI cost**: every workflow declares model class, context budget, media and
  storage cost, concurrency assumptions, per-tenant limits, entitlement, and a
  lower-cost path that does not lower the required safety level.
- **Teacher adoption**: defaults are useful for a real classroom job, advanced
  choices are progressively disclosed, and time-to-outcome is measured with
  teachers rather than inferred from generation counts.
- **Student and education data**: collection is minimized by age, role, purpose,
  and tenant policy; high-sensitivity features require a stricter release
  cohort and human escalation path.
- **Content reliability**: source-backed context, uncertainty, evaluation, and
  teacher review are visible. Unsupported output is not disguised as
  curriculum alignment or institutional fact.
- **Assessment consistency**: recommended scores and feedback are evaluated
  across representative tasks and groups, remain explainable and correctable,
  and never remove teacher accountability.
- **Curriculum variation**: standards, locale, language, grade mapping, source
  version, and effective date are explicit data, not hidden prompt assumptions.
- **Integration sprawl**: connectors share one permission and data-use model,
  receive minimum scopes, have an owner and support tier, and can be revoked or
  retired without corrupting core classroom state.
- **Sales and implementation time**: each institutional capability declares
  prerequisites, onboarding steps, customer responsibilities, evidence, and
  support load before it becomes a contractual promise.
- **Product fragmentation**: shared identity, Curriculum Brain, Learning Graph,
  policy, design system, telemetry, and evidence contracts are platform
  services, not reimplemented inside each workspace.

Quarterly product review retires duplicate or low-value capabilities, examines
quality and cost by tenant and workflow, and checks whether roadmap work
improves the connected learning loop. More tools are not automatically more
product value.

## Enterprise Architecture

The target production architecture is intentionally layered:

- **Clients**: Expo/React Native applications for web, iOS, and Android with
  environment-specific identity and storage boundaries.
- **Workspace shell and capability registry**: the seven primary tasks compose
  approved capabilities without exposing internal provider or tool sprawl.
- **Shared education domain**: curriculum, concepts, resources, activities,
  classes, assignments, attempts, revisions, rubrics, and approvals use common
  identifiers and lifecycle rules.
- **Realtime classroom plane**: presence, participation, responses, teacher
  control, reconnect behavior, and bounded event processing remain separate
  from optional AI interpretation.
- **Learning Graph projections**: longitudinal insights are derived from
  authoritative events and teacher-approved outcomes; projections can be
  rebuilt, corrected, and permission checked.
- **External identity**: Clerk-first sign-in, with school SAML/OIDC and
  directory integrations connected through controlled enterprise flows.
- **Session authority**: verified external identity is exchanged for a
  PostgreSQL-backed Digentra session. Web uses a secure host-only HttpOnly
  cookie; native applications use variant-scoped secure storage.
- **Edge API**: Cloudflare Workers with Hono provide routing, validation,
  authorization, request identity, rate enforcement, and production-safe
  response behavior.
- **System of record**: Managed PostgreSQL is authoritative for tenant-scoped
  enterprise state. Hyperdrive or the approved connection path does not alter
  database authorization requirements.
- **Asynchronous work**: database-backed outbox and worker patterns preserve
  idempotency, retry ownership, signed delivery, and replay protection.
- **AI providers**: Google, OpenAI, fal.ai, and future approved providers are
  accessed only through governed server-side adapters and resilience policy.
- **Object and media storage**: customer assets, generated media, exports, and
  evidence use tenant-aware metadata, lifecycle controls, and approved key
  custody or data-key wrapping.
- **Key custody**: production secrets remain in the deployment secret store;
  high-value encryption and signing uses the approved KMS key ring with
  separate purpose, access, rotation, and recovery boundaries.
- **Operations and evidence**: structured telemetry, append-only records,
  reproducible verifier reports, signed artifacts, and protected promotion
  workflows establish what was actually tested and released.

The legacy Express path is not a second production authority. Production
behavior converges on the Cloudflare Worker and PostgreSQL enterprise path.

## Non-Negotiable Platform Contracts

Every new feature and refactor must preserve all of the following:

### Tenant and Object Isolation

- Every enterprise database operation runs with server-established tenant
  context and PostgreSQL row-level security.
- Client-provided tenant or user identifiers are never trusted as authority.
- Access to a tenant is not sufficient by itself; protected objects require
  the relevant membership, permission, relationship, state, and ownership
  checks.
- Production routes never fall back to demo tenants, seed users, local files,
  or in-memory state when an authoritative dependency is unavailable.

### Identity and Session

- Clerk tokens are verified for signature, issuer, audience, and required
  claims before session exchange.
- Server-side session state decides the active tenant and permissions.
- Web and native session custody remain separate; persistent web credentials
  are never exposed to application JavaScript or reused as native headers.
- Revocation, expiry, tenant change, role change, and membership removal must
  take effect through authoritative session and database checks.

### Request and Mutation Safety

- System boundaries use typed schemas and reject malformed or unsupported
  input.
- Mutations with external or repeated side effects use tenant- and
  request-bound idempotency keys.
- Signed webhook requests are verified before replay records and business
  effects; repeated events return the defined prior result or safe response.
- Authorization occurs before protected object disclosure or mutation.
- Errors preserve stable machine-readable codes and request identifiers while
  withholding secrets, database internals, and customer data.

### Data Integrity and Audit

- Schema migrations are append-only and use staged compatibility when a
  contract changes.
- Database roles separate application, migration, backup, restore, and owner
  responsibilities.
- Security and operational audit records are append-only, integrity checked,
  tenant attributable, and access controlled.
- Evidence contains bounded metadata and cryptographic digests, never raw
  credentials, cookies, provider payloads, customer exports, or unrestricted
  production logs.

### Network and Service Boundaries

- Production origins, callbacks, integrations, and outbound destinations use
  explicit allowlists.
- Security headers, restricted CORS, distributed rate limits, request-size
  limits, timeouts, and readiness checks fail closed in production.
- Administrative and metrics endpoints require their own authorization and
  return redacted operational state.
- Provider and integration credentials are server-side, purpose-specific,
  independently rotatable, and never bundled into clients.

## AI Governance and Resilience

Every generation follows the same controlled lifecycle:

1. Authenticate the actor and resolve the server-side tenant context.
2. Validate the requested operation, object relationships, policy, and
   entitlement.
3. Run generation-policy preflight before any provider call.
4. Invoke the provider through timeout, bounded retry, concurrency, circuit,
   and approved failover controls.
5. Record provider, model, policy version, input fingerprint, provenance,
   evaluation status, risk level, flags, and whether teacher review is needed.
6. Complete safety evaluation before returning or publishing the result.
7. Route asynchronous side effects through the outbox and signed integration
   boundary.

Generated content is never silently treated as institution-approved. Tenant
policy decides review and publishing requirements. Provider failure must not
cause ungoverned fallback, cross-tenant reuse, hidden model substitution, or
loss of the evidence trail.

## Data Lifecycle and Customer Control

The platform must support the complete life of customer data, not only its
creation:

- collection and purpose are explicit and minimized;
- tenant ownership and region/provider placement are known;
- data is encrypted in transit and at rest through approved custody;
- retention and deletion rules apply to primary data, derived data, exports,
  queues, logs, backups, and provider-held artifacts;
- customer exports are authorized, integrity protected, time bounded, and
  auditable;
- source documents, generated artifacts, shared templates, and institution
  knowledge retain ownership, license, attribution, and permitted-use metadata;
- learner participation, guardian notice or consent, and school authority are
  resolved for the target age, feature, jurisdiction, and customer agreement;
- correction, deletion, and access requests preserve legal holds and required
  audit records without retaining unrelated content indefinitely;
- backup, point-in-time recovery, and restore drills prove recoverability;
- tenant offboarding includes export, revocation, retention expiry, and a
  recorded completion outcome.

Contracts, privacy notices, subprocessors, data-processing terms, regional
commitments, and customer-specific controls must match deployed behavior. Code
alone cannot close those obligations.

## Learning Efficacy and Product Measurement

Success is measured through teacher time saved, bundle quality, curriculum
alignment, participation, revision between attempts, concept improvement,
useful teacher intervention, accessibility, reliability, and sustainable cost.
Generation count, session count, or time in product is not treated as learning
evidence by itself.

Product analytics are tenant scoped, purpose limited, minimized, and separated
from grading authority. Research or experiments involving learners require the
appropriate institutional approval, notice or consent, cohort safeguards, and
an exit path. Digentra does not make causal learning, fairness, or safety claims
without a documented method and evidence appropriate to that claim.

## Reliability and Operational Model

- Every request has a traceable request identifier and structured,
  privacy-safe telemetry.
- Service objectives cover availability, latency, error rate, queue delay,
  provider health, database health, and recovery expectations.
- Alerts must be actionable, owned, severity classified, and connected to
  runbooks and escalation paths.
- Capacity limits, provider quotas, database connections, queue depth, storage
  growth, and tenant concentration are tested before they become incidents.
- Backup restoration, credential rotation, provider recovery, tenant-impact
  containment, and rollback are rehearsed and recorded.
- Release artifacts are reproducible and attributable to source, checks,
  approvals, configuration, and the previous deployable version.
- Production changes are promoted through protected manual release controls;
  local success never performs or implies a production publish.

## Accessibility, Localization, and Education Quality

Enterprise readiness includes product quality beyond infrastructure:

- user journeys must be keyboard and assistive-technology operable;
- color, contrast, focus, motion, labels, error recovery, and generated
  documents must meet the adopted accessibility baseline;
- locale, language, time zone, date, number, curriculum, and grade conventions
  are tenant-aware and must not alter authorization or data ownership;
- generated educational material must preserve source attribution, age and
  grade suitability, teacher control, and defined quality evaluation;
- student-facing workflows minimize data exposure and do not introduce
  unapproved profiling or automated high-impact decisions.

## Delivery and Release Governance

The canonical release order lives in
`scripts/verify/enterprise-production-readiness.mjs` and the protected GitHub
workflow, not in a copied checklist here. A production promotion requires all
applicable static, unit, integration, contract, database, runtime, evidence,
artifact, and operational gates to pass in their required order.

In addition, production promotion requires:

- an explicit change ticket and accountable approver;
- the exact candidate commit and artifact identity;
- production configuration and secret references, without secret values;
- database compatibility and rollback or roll-forward decision;
- the previous Worker version for recovery;
- tenant-impact and communication assessment;
- post-deploy checks and an observation window;
- recorded outcome, including any deviation or rollback.

No failing gate is made optional, reordered, weakened, or replaced with a text
claim to accelerate a release.

## Current Readiness Boundary

The repository contains substantial enterprise architecture, controls, tests,
verifiers, database migrations, release gates, and operating documentation.
The Cloudflare Worker monolith is being reduced through bounded, test-owned
slices while preserving behavior and strengthening machine-verifiable module
ownership. Current point-in-time measurements belong in generated reports and
the active plan, not in this long-lived charter.

The following distinction is mandatory:

- **Locally verified** means source checks, tests, type checking, linting,
  dry-runs, or local database/runtime exercises passed for the inspected
  commit.
- **Live evidence pending** means the control exists but still depends on the
  real managed PostgreSQL roles and RLS, Clerk and school IdP configuration,
  Cloudflare runtime and stores, KMS custody, provider accounts, production
  observability, customer policy, or controlled multi-tenant runtime evidence.
- **Launch closed** means every required code, configuration, live behavior,
  operational, approval, and evidence condition has passed for the exact
  release candidate.

Local or static success must never be reported as proof that a live dependency
or customer launch is complete. The current detailed blockers and closure
semantics live in `docs/enterprise-hardening-ledger.md`.

## Platform Completion Roadmap

Work proceeds in dependency order so later feature development does not create
avoidable rework:

1. Complete the Cloudflare Worker decomposition into bounded route,
   application, domain, persistence, integration, and platform modules with
   owned tests and verifier coverage.
2. Reduce remaining test and contract monoliths while retaining an intentionally
   small composition-level suite for routing and cross-module invariants.
3. Close managed database, identity, SSO, KMS, queue/outbox, storage,
   observability, and provider configuration with live, redacted evidence.
4. Exercise authenticated multi-role and multi-tenant journeys against the
   release candidate, proving permitted actions succeed and cross-boundary
   reads and mutations are denied without leakage.
5. Complete backup/recovery, credential rotation, capacity, incident,
   rollback, support, privacy, accessibility, and customer-onboarding drills.
6. Promote only the evidence-bound candidate through the protected production
   workflow and observe it before expanding rollout.
7. Continue product capabilities through the same contracts; no future feature
   receives a separate lower-assurance path.

## Engineering Rules for Future Features

- Start from the user journey, tenant boundary, data owner, permission,
  lifecycle, failure mode, and evidence requirement before implementation.
- Keep routes thin; place orchestration, domain policy, persistence, provider
  adapters, and platform concerns in explicit modules.
- Add or move focused tests with the owned module. Keep composition tests for
  routing, middleware order, serialization, and cross-cutting behavior.
- Update the OpenAPI contract when the API changes and reject undocumented
  drift.
- Add configuration through the typed Worker binding and configuration path,
  environment definitions, tests, and production verifier.
- Preserve backward-compatible envelopes or use an explicit migration plan.
- Never solve missing production authority with demo data, a local fallback,
  a client claim, or a disabled verification step.
- Keep runtime changes, review findings, evidence, and documentation traceable
  through small commits and the daily change log.

## Documentation and Team Continuity

Read and maintain the project in this order:

1. `AGENTS.md` for non-negotiable engineering and operating constraints.
2. This charter for product scope, architecture, and launch meaning.
3. `docs/enterprise-hardening-ledger.md` for current risks and blockers.
4. `docs/enterprise-change-log/README.md` for newest-first historical context.
5. The active domain plan, such as
   `docs/enterprise-worker-monolith-split-plan.md`.
6. Current Git state and generated `work/*-report.json` evidence.

Daily implementation history belongs in
`docs/enterprise-change-log/YYYY/MM/YYYY-MM-DD.md`. Stable current rules remain
in canonical documents. Generated evidence remains reproducible and redacted
under `work/`. This separation keeps team onboarding fast without losing the
audit trail.

## Definition of Enterprise Launch-Ready

Digentra Classroom is launch-ready for a specific production scope only when:

- the exact customer, tenant, region, roles, data classes, integrations, and
  enabled capabilities are declared;
- identity, session, tenant, object, database, and integration boundaries are
  proven in the deployed environment;
- migrations, backup, point-in-time recovery, restore, rollback, and previous
  version recovery are proven;
- AI policy, evaluation, teacher review, provider resilience, and evidence
  retention are active for every enabled generation path;
- observability, alerting, runbooks, ownership, support, privacy, accessibility,
  capacity, and incident response are operational;
- all release gates and required independent review are green for the exact
  artifact and configuration;
- residual risks and external dependencies are explicitly accepted by the
  accountable owner, not hidden by a broad "enterprise" label.

## Explicitly Rejected Shortcuts

The platform will not ship production behavior that depends on seed identities,
file-backed enterprise authority, in-memory distributed controls, wildcard
origins, client-held provider secrets, unsigned or replayable integrations,
unreviewed AI publication where policy requires review, mutable audit history,
raw customer data in evidence, silent dependency fallback, or an unrecorded
remote change.

Enterprise quality is a continuing operating discipline. Every new capability
must preserve the same trust boundaries and produce evidence appropriate to
its customer impact.
