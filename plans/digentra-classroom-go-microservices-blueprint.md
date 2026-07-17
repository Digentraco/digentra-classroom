# Digentra Classroom — Greenfield Go Microservices Master Blueprint

**Status:** Proposed construction plan  
**Date:** 2026-07-11  
**Architecture decision:** Day-zero independent Go microservices; no temporary, modular, or distributed monolith  
**Product input:** The capability inventory supplied in the 2026-07-11 request  
**Legacy-code policy:** Existing Hono/Express runtime code and its module layout are not design inputs and no production line is to be ported

---

## 1. Executive decision

This is not a Hono-to-Go translation and not another attempt to split the existing Worker. It is a clean product build whose only carried inputs are:

1. the product capabilities in the request;
2. externally observable customer data or API behavior that must survive a real cutover;
3. legal, contractual, privacy, and security obligations;
4. independently verified infrastructure constraints.

The system begins as separately deployable Go services. A service is not a folder inside a large application. It has its own repository, Go module, container image, database ownership, credentials, migrations, API/event contracts, CI pipeline, SLO, rollback and release cadence.

No feature may be placed temporarily inside another service “until later.” If its owner service does not exist yet, the feature is not shipped yet.

### 1.1 Non-negotiable no-monolith rules

The following conditions automatically reject a design or pull request:

| Rejected condition | Why it is a monolith or creates one |
|---|---|
| One deployable containing multiple business domains | Forces unrelated releases and failures together |
| One writable business database or shared schema | Makes services code-level facades over a data monolith |
| Direct query, foreign key, trigger, view or transaction across service data | Removes data ownership and independent rollback |
| Importing another service’s domain/application package | Creates compile-time lockstep deployment |
| A shared “common”, “core”, “models” or “utils” business library | Hides coupling inside a package |
| A gateway/BFF containing authorization rules, workflow state or domain decisions | Moves the monolith to the edge |
| A central AI service owning prompts, artifacts, assessment, safety and analytics | Creates an AI god-service |
| One integration service containing every provider connector | Recreates the original problem in connector form |
| A synchronous request chain deeper than two downstream hops | Produces a distributed monolith and cascading failure |
| A synchronous cycle between services | Makes availability and releases mutually dependent |
| A cross-service ACID transaction or two-phase commit | Couples storage and deploys |
| Analytics querying source-service databases | Bypasses contracts and ownership |
| A global workflow engine owning business truth | Centralizes every domain in orchestration code |
| A breaking contract requiring simultaneous producer and consumer releases | Violates independent deployability |
| A service release rebuilding or redeploying another service | Violates release isolation |

### 1.2 What “shared” is allowed

Only these artifacts may be shared:

- generated clients and message types produced from versioned contracts;
- design tokens and presentation-only UI components;
- copied service-template code;
- third-party observability, cryptography and transport libraries;
- infrastructure interfaces that contain no business entity or business rule.

There will be no internal runtime package such as digentra-common. Generated contract packages are versioned exactly like third-party dependencies. A template update creates opt-in pull requests per service; it never forces a fleet-wide release.

### 1.3 Trade-off accepted explicitly

Microservices create more infrastructure, contract, observability and deployment work. That cost is accepted in exchange for:

- small ownership surfaces;
- isolated failures and rollbacks;
- independent scaling;
- independent deployment;
- the ability to add one product capability without editing a 100,000-line runtime;
- enforceable data and security boundaries.

---

## 2. Product north star and release cuts

The complete value loop is:

~~~text
teacher creates
  -> teacher edits and approves
  -> teacher turns content into a controlled experience
  -> student works in a bounded mode
  -> teacher observes and intervenes
  -> assessment/feedback/revision occurs
  -> class and district insights are produced
~~~

A launch containing only many generators is not a product-complete MVP.

### 2.1 Normalized product primitives

| Competitor terminology | Digentra primitive |
|---|---|
| Generator, teacher tool, assistant | Versioned ToolDefinition preset |
| Output, document, worksheet, slide deck | Versioned Artifact |
| Collection, bundle, shared folder, history | Library, Collection and Package |
| Student Room, Space, Boost, interactive lesson | ExperienceDefinition plus Delivery |
| Tutor, Sidekick, Research Assistant, writing coach | Constrained AgentProfile |
| Quiz, exit ticket, bellringer, poll, drawing, video checkpoint | ActivityType |
| Self-paced and teacher-paced | DeliveryMode |
| Mission Control, insights and dashboards | Event-derived projection |
| Reading-level, translation, scaffold and differentiation | Artifact/experience transformation |
| District knowledge, curriculum and policy context | Versioned ContextSnapshot |
| Extension, LMS embed and export | Client or connector surface |

This normalization prevents a separate route, schema, prompt engine and data model for every visible tool.

### 2.2 Capability coverage

| Capability family | Included scope |
|---|---|
| Teacher planning | Lesson plans, unit plans, objectives, standards alignment, syllabus, substitute plans, instructional coaching and background knowledge |
| Resource generation | Academic content, worksheets, guided notes, inquiry/lab resources, DOK questions, exemplars, math review/problems, test practice and “create anything” presets |
| Assessment authoring | MCQ/open response, quizzes, exit tickets, bellringers, rubrics, answer keys, formative checks and state/test-prep formats |
| Presentation and media | Topic/text/document/web/video-to-slides, slide import/curification, themes, images, PDF, audio/podcast, transcript and read-aloud |
| Studio | Block editing, rich formatting, images, version history, iterative AI transforms, collections, packages/bundles and export |
| Feedback and grading support | Rubric proposals, batch writing feedback, strengths/growth areas, class summary, teacher edit/approval, send, revision and progress reports |
| Differentiation and support | Grade/reading-level changes, scaffold, UDL, ELL/multilingual, accessibility, IEP/504/MTSS draft support and intervention suggestions |
| Communications | Family/student/staff messages, announcements, newsletters, recommendations, progress and behavior-support drafts |
| Student experiences | Safe tutor, research, writing coach, quiz, reflection, role-play, Socratic dialogue, language practice, simulations, problem solving and project guidance |
| Live classroom | Teacher pacing, poll, word cloud, open response, drawing, discussion, peer sharing, video checkpoint, pause/resume/close and accountless join when policy permits |
| Mission Control | Live presence, progress, transcript/response visibility, misconception, mastery, engagement, needs-help and intervention flags |
| Institutional knowledge | Curriculum, rubric, policy, handbook and custom knowledge upload; ACL-filtered retrieval, citations, version pinning and custom institutional agents |
| Curriculum intelligence | Standards mapping, next-step recommendations, follow-up material and teacher-controlled recommendations |
| In-context work | Browser extension, Google/Microsoft document surfaces, page/document relevel/translation, batch feedback and notetaker with explicit consent |
| Integrations | Google, Microsoft, Canvas, Schoology, Clever, ClassLink, OneRoster, LTI, LMS embeds, Kahoot, Nearpod, YouTube and file exports |
| District administration | Organization tree, delegated administration, roster, entitlement, tool/policy distribution, usage reporting, moderation cases and connector health |
| Trust | FERPA/COPPA/GDPR/CCPA-aligned controls, SOC 2 evidence program, accessibility, model-training prohibition, human review and district guardrails |

### 2.3 Release cuts

| Cut | Product outcome | Not allowed to claim yet |
|---|---|---|
| R0 Platform proof | Independent deployment, data ownership, contracts, events, identity, policy, audit and one synthetic flow | MVP or district readiness |
| R1 Closed-loop pilot | Teacher creates/edits, opens a self-paced room, student responds, teacher reviews feedback, class summary appears | Enterprise GA |
| R2 Classroom pilot | Teacher-paced sessions, richer activities, assessment, feedback, differentiation and basic institutional knowledge | Broad compliance certification |
| R3 School pilot | SSO/roster/LMS, school admin, retention, alert workflow, accessibility validation and production SLO evidence | District GA |
| R4 Enterprise GA | District hierarchy, delegated policy, mature integrations, evidence/DR, privacy operations, scale and support readiness | Features not explicitly released |
| R5 Expansion | Extension, discovery, curriculum intelligence, writing replay, podcast/audio, advanced connectors and specialized support packages | AI detector or automated high-impact decisions |

---

## 3. Actors and end-to-end journeys

### 3.1 Actors

- District owner and district IT administrator
- School administrator
- Curriculum/instructional leader
- Teacher and co-teacher
- Student with a managed account
- Student with a short-lived pseudonymous join token
- Parent/guardian recipient
- Safety reviewer
- Customer-success/support operator
- Connector/service principal
- Privacy and compliance operator

### 3.2 Teacher golden journey

1. Select organization, class, grade, subject and standards.
2. Select a tool preset and optionally pin institutional context.
3. Generate content through the appropriate capability service.
4. Edit, regenerate a selected block, transform reading level or language, and publish an artifact version.
5. Build an experience graph from typed activities.
6. Preview as a student.
7. Publish an immutable experience version.
8. Open a self-paced room or start a teacher-paced session.
9. Observe presence, progress, responses, safety flags and misconceptions.
10. Review AI scoring/feedback proposals.
11. Edit and send feedback, request revision or intervene.
12. Review class insight and choose or generate the next instructional step.

### 3.3 Student golden journey

1. Authenticate through a managed identity or exchange a room code for a short-lived scoped token.
2. See only assigned experiences, approved tools and approved sources.
3. Participate in quiz, writing, research, tutor, drawing, discussion, reflection or revision activities.
4. Receive age-appropriate bounded help, never an unrestricted general chatbot.
5. Receive permitted feedback and revise.
6. Complete the teacher-defined completion rule.

### 3.4 District golden journey

1. Configure identity, roster, terms, schools and delegated admins.
2. Publish standards, knowledge, tool presets and AI guardrails.
3. Configure retention, data region, model/provider allowlist and alert routing.
4. Observe adoption and safety/compliance signals without reading data outside granted scope.
5. Export evidence, service health, connector health and privacy-operation status.

---

## 4. Repository and ownership topology

Runtime business code is polyrepo. The current TypeScript repository is not the home of the new services.

### 4.1 Control repositories

| Repository | Contains | Must not contain |
|---|---|---|
| dc-contracts | OpenAPI, Protobuf, AsyncAPI, JSON Schema, compatibility policy and generated client releases | Business implementation or database code |
| dc-infra | Terraform/OpenTofu, GitOps manifests, chosen cloud, optional edge provider, network, secrets references and policy-as-code | Product business logic |
| dc-service-template | Copyable Go service skeleton and CI examples | Runtime dependency consumed by services |
| dc-dev | devctl CLI, service catalog, local selected-service composition and contract mocks | Combined production server |
| dc-e2e | Black-box browser/API journeys, synthetic fixtures and environment probes | Imports from service internals |
| dc-ai-evals | Privacy-safe eval cases, rubrics, thresholds and evaluation runner | Production prompts with live student data |
| dc-web-teacher | Teacher web client | Student/admin business surfaces |
| dc-web-student | Student web client | Teacher/admin business surfaces |
| dc-web-admin | School/district admin client | Teacher/student business surfaces |
| dc-mobile | Mobile client if retained | Server-side business ownership |
| dc-browser-extension | Managed browser extension | Direct service-database access |

### 4.2 Standard service repository

Every dc-svc-* repository has this shape:

~~~text
cmd/api/                 composition only
cmd/worker/              that service's queue/workflow workers only
internal/domain/         aggregates, policies, value objects
internal/application/    commands, queries, ports
internal/adapters/       HTTP, event, persistence and provider adapters
api/                     checked-in contract source or pinned generated contract
migrations/              this service's append-only migrations
tests/contract/
tests/integration/
tests/security/
deploy/
docs/adr/
~~~

Hard limits enforced by CI:

- composition entrypoints at most 300 non-comment lines;
- a production Go file at most 400 non-comment lines;
- a package at most 3,000 production lines;
- a service at 15,000 production Go lines triggers a mandatory split ADR and blocks feature additions until reviewed;
- no limit may be raised in the same pull request that breaches it;
- no service may own more than one bounded context regardless of line count.

Line limits are guardrails, not proof of good architecture. Ownership and dependency rules remain decisive.

---

## 5. Day-zero service map

“Day-zero” means a capability is independent from the first commit in which it exists. It does not mean empty placeholder services must all be deployed before R0.

### 5.1 Edge composition services

These have no business database and no business rules.

| Service | Responsibility | Prohibited |
|---|---|---|
| dc-bff-teacher | Teacher-specific response composition and coarse transport adaptation | Persistent state, grading, policy ownership |
| dc-bff-student | Student-specific response composition and streaming bootstrap | General chat policy, session truth |
| dc-bff-admin | Admin read composition | Analytics calculation, identity mutation logic |
| dc-webhook-ingress | Signature, replay and routing boundary for external webhooks | Provider-specific domain writes |

### 5.2 Foundation services

| Service | Sole data ownership | Publishes |
|---|---|---|
| dc-svc-identity | Principals, external subjects, credentials references, sessions and device grants | PrincipalProvisioned, SessionRevoked |
| dc-svc-organization | Tenants, district/school/org-unit tree, memberships and delegated roles | OrganizationChanged, MembershipChanged |
| dc-svc-academic-directory | Terms, courses, classes/sections, enrollments and roster external references | ClassChanged, EnrollmentChanged |
| dc-svc-entitlements | Plans, feature grants, quotas and usage reservations | EntitlementChanged, QuotaExceeded |
| dc-svc-policy | District AI guidelines, policy bundles, activation windows and signed versions | PolicyActivated, PolicyRetired |
| dc-svc-audit-evidence | Append-only security/audit records, evidence manifests and integrity attestations | EvidenceSealed |
| dc-svc-privacy | Retention policies, consent records, legal holds, export/deletion workflows and service attestations | PrivacyCommandIssued, PrivacyWorkflowCompleted |
| dc-svc-student-join | Hashed join codes, short-lived participant grants and revocation | ParticipantGrantIssued, ParticipantGrantRevoked |

Identity authenticates. Each owning service authorizes its own object operations using verified identity claims, local ownership data and a pinned signed policy projection. A central authorization call is not placed on every request.

### 5.3 Curriculum, AI and authoring services

| Service | Sole data ownership | Boundary |
|---|---|---|
| dc-svc-curriculum | Standards frameworks/versions, mappings and unpacked objectives | Does not own uploaded district documents |
| dc-svc-tool-catalog | ToolDefinition, AgentProfile, collections, input/output schemas and tenant custom presets | Does not call models or store artifacts |
| dc-svc-ai-inference | Provider routing, model policy enforcement, reservations, attempts, provenance and redacted usage | Does not own prompts, artifacts or scores |
| dc-svc-safety | Moderation evaluations, safety flags, alert cases and escalation state | Does not own source conversation/response |
| dc-svc-planning | Lesson/unit/syllabus/objective/sub-plan recipes and generation jobs | Produces artifact drafts through contract |
| dc-svc-resource-authoring | Worksheet, academic content, guided notes, inquiry/lab, exemplar and practice-resource jobs | No presentation or communication ownership |
| dc-svc-assessment-authoring | Quiz, question, exit-ticket, bellringer, rubric and answer-key authoring jobs | Does not score student submissions |
| dc-svc-presentation-authoring | Slide/deck generation, slide import plans and presentation-specific jobs | Rendering is delegated |
| dc-svc-communication-drafts | Family/student/staff message, newsletter, recommendation and progress-report drafts | Does not deliver messages |
| dc-svc-adaptation | Reading level, translation, ELL, UDL, scaffold and accessible transformation jobs | High-impact support records remain separate |
| dc-svc-content-studio | Artifact block documents, immutable versions, edit history, collections and packages | Does not call providers directly |
| dc-svc-media-rendering | PDF/DOCX/slides/audio/image renditions, safe import/export and rendition artifacts | Does not own editable source artifacts |

Prompt/recipe versions belong to the capability service that understands the product behavior. The AI inference service executes provider calls and governance but cannot become a prompt or product god-service.

### 5.4 Knowledge services

| Service | Sole data ownership | Boundary |
|---|---|---|
| dc-svc-knowledge-catalog | Knowledge spaces, source metadata, ACLs, versions and lifecycle | Does not parse or embed |
| dc-svc-knowledge-ingestion | Scan/parse/OCR/chunk/embed jobs and source processing attestations | Does not answer retrieval queries |
| dc-svc-retrieval | Tenant-isolated vector/text indexes, citation candidates and pinned ContextSnapshots | Does not own source ACL truth; consumes signed ACL projection |

Every retrieval result carries source ID, source version, chunk ID, ACL decision version and citation. Retrieval is denied when policy or ACL freshness cannot be established.

### 5.5 Classroom and learning services

| Service | Sole data ownership | Boundary |
|---|---|---|
| dc-svc-experience | ExperienceDefinition, activity graph, objectives, completion rules, delivery config and immutable published versions | No live session or response state |
| dc-svc-delivery | Assignments, rooms, scheduled/live sessions, pacing state and participant-session state | No assessment result or dashboard calculation |
| dc-svc-realtime | WebSocket/SSE connections, ephemeral presence and ordered fan-out cursors | Not a system of record |
| dc-svc-participation | Conversation turns, activity responses, drawings, revisions and response lineage | No official score or feedback decision |
| dc-svc-assessment | Rubric versions, score proposals, evidence links and teacher-approved assessment records | Consumes responses; never reads participation DB |
| dc-svc-feedback | Feedback proposals, teacher edits/approval, send state and revision requests | No messaging delivery or source response ownership |
| dc-svc-student-support | Restricted IEP/504/MTSS draft goals, interventions and approval records | Never diagnoses or auto-finalizes |
| dc-svc-insights | Live/class/school/district projections, mastery/misconception/engagement summaries and intervention flags | Event consumer only; no source DB reads |
| dc-svc-recommendations | Teacher-facing next-step/resource suggestions and acceptance/dismissal feedback | Cannot alter instruction automatically |
| dc-svc-publishing | Tenant/public listings, review/moderation, clone provenance and licensing | Published definitions are cloned into tenant ownership |

### 5.6 Operations and connector services

| Service | Sole data ownership | Boundary |
|---|---|---|
| dc-svc-communications | Approved outbound messages, recipients, templates, delivery attempts and suppression | Draft content comes from an approved artifact |
| dc-svc-integration-control | Connection metadata, credential references, external-ID maps, sync jobs and connector health | Does not contain provider adapters |
| dc-connector-clever | Clever protocol, webhook and sync checkpoints | Calls public domain contracts only |
| dc-connector-classlink | ClassLink protocol and sync checkpoints | Calls public domain contracts only |
| dc-connector-oneroster | OneRoster import/export protocol and checkpoints | Calls public domain contracts only |
| dc-connector-lti | LTI 1.3/Advantage launches, deep linking and grade-passback transport | Assessment remains source of truth |
| dc-connector-google-classroom | Google Classroom course/assignment/export protocol | No domain table access |
| dc-connector-google-workspace | Docs/Slides/Forms/Drive export and batch-feedback transport | No content ownership |
| dc-connector-microsoft | Entra/Graph Education/Word/PowerPoint transport | No identity or content ownership |
| dc-connector-canvas | Canvas transport | No domain business rule |
| dc-connector-schoology | Schoology transport | No domain business rule |
| dc-connector-kahoot | Kahoot export transport | No assessment ownership |
| dc-connector-nearpod | Nearpod export transport | No assessment ownership |
| dc-svc-video-import | Allowed video metadata/transcript import and checkpoint extraction | No unauthorized media copying |
| dc-svc-extension-context | Consent-scoped browser/notetaker context sessions | No direct access to domain stores |

Provider connectors are separate images, repositories, credentials and pipelines. A new connector cannot enlarge an integration god-service.

---

## 6. State machines and immutable snapshots

Published/version-pinned records are never mutated in place.

| Aggregate | State machine |
|---|---|
| ToolDefinition | Draft -> Published -> Retired |
| Artifact | Draft -> ReviewReady -> Published -> Archived |
| ExperienceDefinition | Draft -> Previewable -> Published -> Retired |
| Delivery | Scheduled -> Open/Live -> Paused -> Closed -> Archived |
| Participant | Invited/Joined -> Active -> Completed/Removed |
| Response | Draft -> Submitted -> Returned -> Revised -> Final |
| Feedback | AIProposed -> TeacherReviewed -> Sent -> Superseded |
| Knowledge source | Uploaded -> Scanning -> Indexed -> Active -> Retired/Failed |
| Moderation case | Detected -> Triaged -> Escalated/Resolved/FalsePositive |
| Privacy workflow | Requested -> Verified -> Fanout -> Attested -> Completed/Failed |

When a delivery opens, it pins:

- experience version and digest;
- tool/agent versions;
- policy version and digest;
- curriculum/standard versions;
- rubric versions;
- knowledge ContextSnapshot versions;
- model allowlist version;
- teacher review and completion rules.

A later edit cannot change what a student previously saw.

---

## 7. Data ownership and consistency

### 7.1 Database-per-service

Every service has:

- its own logical PostgreSQL database;
- its own role and credentials;
- its own append-only migrations;
- its own backup/restore policy;
- its own row-level tenant isolation;
- no network or credential path to another service database.

For cost, multiple logical databases may initially share a managed physical PostgreSQL cluster only if network policy, roles, automated denial tests and restore isolation prove there is no cross-service access. Identity, privacy, audit, student support and high-volume participation should use separate instances before enterprise GA.

Every tenant-scoped table carries tenant_id. Tenant context is set transaction-locally, RLS is forced, and composite ownership constraints prevent mismatched tenant references. Cross-service IDs are opaque UUIDv7 values plus version/digest where meaning must be pinned; they are never database foreign keys.

### 7.2 No distributed transactions

Cross-service work uses:

- transactional outbox in the owner service;
- durable event publication;
- consumer inbox/deduplication;
- idempotent commands;
- compensating actions;
- owner-scoped sagas;
- explicit pending/failed states visible to users.

Temporal or an equivalent workflow engine is infrastructure only. Workflow definitions and task queues live in the owning service repository. There is no global “orchestrator service” containing product rules.

### 7.3 Event model

Every event contains:

- event_id;
- event_type and schema_version;
- producer and producer_version;
- tenant_id;
- subject_id;
- occurred_at;
- trace_id, correlation_id and causation_id;
- payload digest;
- minimal additive payload.

PII and full student text are not copied into general events. Consumers request protected detail from the owner only when authorized, or consume purpose-built redacted projections.

Illustrative flow:

~~~text
ExperiencePublished
  -> Delivery pins the published snapshot

DeliveryOpened
  -> Realtime establishes the room channel
  -> Insights initializes a projection

ResponseSubmitted
  -> Safety evaluates
  -> Assessment may create a proposal
  -> Insights updates class projections

FeedbackApproved
  -> Communications sends if outbound delivery is required
  -> Participation exposes the approved feedback reference
~~~

### 7.4 Read models

Insights owns its operational projections and analytical warehouse. It consumes events/CDC feeds; it never queries service databases. BFFs read purpose-built projections rather than fanning out to many services.

---

## 8. API, event and compatibility contracts

### 8.1 Contract types

| Boundary | Contract |
|---|---|
| Browser/mobile/partner APIs | OpenAPI 3.1 REST/JSON |
| Internal synchronous calls | Protobuf with ConnectRPC or gRPC |
| Domain events | AsyncAPI plus versioned Protobuf/JSON Schema |
| External webhooks | Provider schema plus signed canonical envelope |
| Realtime | Versioned WebSocket/SSE message schema |

Contracts are authored in dc-contracts and released independently. Services pin generated client versions. No service imports another service repository.

### 8.2 Public API rules

- Resource-oriented plural nouns under /v1.
- RFC 9457 application/problem+json errors with stable machine codes.
- Cursor pagination for large or changing collections.
- Idempotency-Key for externally visible mutations and provider actions.
- ETag/If-Match for concurrent edits and state transitions.
- Location on creation.
- Explicit Retry-After for throttling or temporary unavailability.
- Traceparent and a server-generated request ID.
- Tenant identity comes from a verified server-side membership/session, never a trusted tenant header.
- Full schema and semantic validation occurs in Go even when Cloudflare validates at the edge.

### 8.3 Internal-call rules

- Async event is the default.
- A synchronous call needs an ADR proving the response is required immediately.
- Maximum two downstream synchronous hops from an ingress request.
- Every call has a deadline, cancellation, circuit breaker and bounded concurrency.
- Retries require idempotency and jitter; unsafe writes are not blindly retried.
- No synchronous dependency cycle is permitted in the contract graph.
- A critical student action fails closed when policy/safety truth is unavailable.
- Degraded read-only experiences must be explicit and observable.

### 8.4 Compatibility rules

- Additive fields first; consumers ignore unknown additive fields.
- Expand/contract migrations across at least two released versions.
- Breaking HTTP contracts create a new major API version.
- Breaking event contracts create a new event type/version; the old producer remains during the published support window.
- Buf breaking checks, OpenAPI diff checks and consumer-driven contract tests block incompatible releases.
- Producers cannot remove an event/field until every registered consumer attests migration.
- Rollback must not require rolling back another service.

### 8.5 Gateway/BFF restrictions

The edge gateway and BFFs may route, authenticate transport, rate-limit, cache safe public data and compose existing reads. They may not:

- own domain state;
- make final object-authorization decisions;
- implement grading, policy, moderation or workflow rules;
- write multiple services as one transaction;
- hide a call chain deeper than two hops;
- transform failures into false success.

---

## 9. Runtime topology and platform selection

Cloudflare is not a platform requirement. The core must run correctly without any Cloudflare product. An optional CDN/WAF provider can be added later without changing a business service.

### 9.1 Required topology

~~~text
Web / mobile / extension / LMS
    |
Managed global DNS + L7 load balancer + WAF + DDoS
    |
Config-only ingress
    |
Teacher BFF  Student BFF  Admin BFF  Webhook ingress
    |
Independent Go domain services
    |
Per-service PostgreSQL + event stream + object ownership
    |
Service-owned workers and workflows
~~~

The selected platform must provide:

- one independently autoscaled workload and image per service;
- zero-downtime deployment, per-service canary and per-service rollback;
- private service networking and default-deny network policy;
- workload identity without long-lived cloud keys;
- managed TLS and certificate rotation;
- WebSocket/SSE support for realtime;
- long-running queue workers and scheduled work;
- multi-zone managed PostgreSQL with PITR;
- durable event streaming with consumer groups and replay;
- object storage with regional/residency controls;
- central OpenTelemetry ingestion without central business logic;
- infrastructure-as-code and policy-as-code;
- at least two isolated environments plus ephemeral preview environments;
- production access through short-lived identity and audited break-glass.

### 9.2 Compute shape

Each domain has independent workloads:

- api deployment;
- worker deployment only when that domain owns asynchronous work;
- migration job;
- optional scheduled job;
- service-specific autoscaling policy.

Realtime is its own deployment. Rendering, ingestion, model evaluation and connector workloads have dedicated pools so CPU, memory, provider latency or hostile files cannot exhaust classroom traffic.

### 9.3 Event and workflow infrastructure

The baseline is a managed durable event stream with:

- at-least-once delivery;
- replay;
- independent consumer groups;
- schema compatibility checks;
- dead-letter handling;
- backlog age and consumer-lag metrics;
- tenant-aware partitioning without putting raw PII in partition keys.

Every producer uses a transactional outbox. Every consumer uses an inbox/deduplication record. Handlers are idempotent and unordered delivery is assumed unless a stream partition explicitly guarantees per-aggregate order.

Long-running multi-step work uses a managed workflow engine, but each workflow is compiled and deployed with its owner service. Examples:

- document ingestion;
- content generation with provider fallback;
- presentation/media rendering;
- batch assessment and feedback;
- roster synchronization;
- exports;
- privacy export/deletion;
- backup/restore evidence.

### 9.4 Storage allocation

| Data class | Owner/storage |
|---|---|
| Transactional domain data | Service-owned PostgreSQL database |
| Large files and immutable renditions | Owner-scoped object storage bucket/prefix with separate credentials |
| Vector/text retrieval | Retrieval-owned index and database |
| Realtime ephemeral presence | Realtime-owned in-memory store/stream |
| Operational projections | Insights-owned PostgreSQL/cache |
| Long-horizon analytics | Insights-owned warehouse populated only from events |
| Audit/evidence | Append-only database plus immutable/WORM object evidence |
| Secrets | Managed secrets/KMS; references only in application data |

Object keys are immutable/versioned. Student files are private and delivered through short-lived capability URLs after an authorization decision; they are never public cached objects.

### 9.5 Environment model

| Environment | Purpose | Data rule |
|---|---|---|
| Local selected-service stack | One developer journey with contract mocks | Synthetic only |
| Ephemeral PR | Contract/integration/E2E for changed services | Synthetic only |
| Integration | All services and connectors against sandboxes | Synthetic only |
| Staging | Production-equivalent release rehearsal | De-identified/synthetic only |
| Pilot production | Selected tenants and explicit support | Real data, production controls |
| Production | General availability | Real data, audited access |

No production database is cloned to lower environments.

---

## 10. AI, tools and generation architecture

### 10.1 ToolDefinition instead of route explosion

A ToolDefinition is versioned data containing:

- stable tool ID and capability owner;
- intended actor and age/grade range;
- input JSON Schema;
- output JSON Schema;
- required context types;
- default model class, allowed providers and cost ceiling;
- teacher-review policy;
- moderation profile;
- provenance requirements;
- supported transforms and exports;
- example inputs and onboarding hints;
- lifecycle state and tenant visibility.

The catalog does not execute tools. It resolves a published definition to the owning capability service. Tool families are implemented by planning, resource, assessment-authoring, presentation, communication-draft and adaptation services; this prevents one giant generation runtime.

### 10.2 AI request lifecycle

~~~text
1. Capability service validates actor, tenant, entitlement and input.
2. It pins ToolDefinition, policy, prompt/recipe, standards and ContextSnapshot.
3. Safety performs deterministic preflight and prompt-injection checks.
4. Capability service reserves budget through Entitlements.
5. AI Inference selects an allowed provider/model and applies timeout, retry,
   circuit-breaker, bulkhead and failover policy.
6. Typed output is schema-validated.
7. Safety evaluates output and age appropriateness.
8. Grounded outputs are checked for citation/provenance completeness.
9. Capability service records its product result and requests an Artifact draft
   or response proposal from the owner service.
10. Audit receives a redacted evidence event.
11. Teacher-review rules decide whether output may be visible or sent.
~~~

Every run records:

- evaluation ID and status;
- risk level and flags;
- model/provider and attempt sequence;
- ToolDefinition and recipe versions;
- policy and standards versions;
- ContextSnapshot and source citations;
- input fingerprint, output digest and latency;
- teacher-review requirement and final disposition;
- token/cost reservation and settled usage.

Raw prompts, student answers and provider payloads are not copied into general logs or evidence manifests.

### 10.3 Provider portability

AI Inference exposes capability classes, not vendor model names:

- fast text;
- reasoning text;
- structured output;
- embedding;
- vision;
- image generation;
- speech-to-text;
- text-to-speech.

Provider adapters implement conformance tests. A model is enabled only after safety, quality, latency, cost and data-processing review. Provider contracts must prohibit model training on tenant data unless a separately approved tenant policy explicitly says otherwise; the default is prohibited.

### 10.4 Institutional knowledge and RAG

Ingestion pipeline:

1. upload authorization and size/quota reservation;
2. content-type sniffing, extension mismatch rejection and malware scan;
3. archive expansion limits and zip-bomb protection;
4. OCR/parser sandbox;
5. structural extraction and document versioning;
6. chunking with source offsets;
7. embedding through an approved model;
8. index write under tenant and ACL scope;
9. retrieval quality test;
10. activation and evidence attestation.

Retrieval pipeline:

1. authorize actor against knowledge-space ACL;
2. pin policy and source-version horizon;
3. query only tenant/ACL-filtered partitions;
4. rerank;
5. reject stale or unauthorized chunks;
6. return citations and a signed ContextSnapshot;
7. record retrieval provenance without raw sensitive text in logs.

Required red-team cases include:

- cross-tenant retrieval;
- stale ACL projection;
- malicious instructions inside uploaded documents;
- poisoned curriculum/rubric content;
- indirect prompt injection from URLs;
- citation mismatch;
- deleted source remaining in vector index;
- model attempt to reveal another source or system prompt.

### 10.5 High-impact education boundaries

- AI may draft IEP/504/MTSS goals; an authorized human must review and approve.
- AI may propose rubric scoring; official grading requires the configured human decision path.
- AI cannot diagnose disability, determine discipline, make placement decisions or act as a crisis service.
- Crisis/safety classifiers are imperfect signals. They create a review case and route to configured trusted adults; they do not claim emergency response.
- Writing Replay presents revision/process evidence and never claims to be an AI detector.
- Curriculum recommendations remain suggestions until a teacher accepts them.

---

## 11. Classroom, realtime and feedback design

### 11.1 Experience model

An immutable published ExperienceDefinition contains:

- objective and standards;
- grade/age and language;
- ordered or branching activity graph;
- AgentProfile references;
- allowed tools and knowledge snapshots;
- teacher instructions;
- delivery mode;
- pacing policy;
- completion rules;
- feedback and assessment rules;
- accessibility alternatives;
- safety policy;
- moderation and sharing policy.

Core ActivityTypes:

- content/read-aloud;
- multiple choice;
- open response;
- drawing/whiteboard;
- poll;
- word cloud;
- discussion and peer share;
- bounded tutor/research turn;
- writing feedback and revision;
- reflection;
- video checkpoint;
- role-play/simulation;
- upload;
- teacher explanation/transition.

Adding an ActivityType requires a new versioned contract and an owner; it does not allow arbitrary code in ExperienceDefinition.

### 11.2 Delivery modes

**Self-paced room**

- teacher publishes and opens;
- student joins by managed account or scoped code;
- student proceeds within completion and tool limits;
- teacher can pause, remove or close;
- progress is visible.

**Teacher-paced live session**

- teacher alone advances shared state;
- all students remain on the current activity;
- responses can be collected, hidden, moderated and revealed;
- session state is persisted by Delivery and broadcast by Realtime;
- reconnect uses an ordered cursor and authoritative snapshot.

**Embedded LMS delivery**

- LTI or provider launch establishes identity/context;
- Experience version remains Digentra-owned;
- grade passback is explicit and idempotent;
- LMS outage does not corrupt assessment truth.

### 11.3 Realtime protocol

- short-lived scoped connection tokens;
- token rotation and revocation;
- per-room sequence number;
- server-authoritative state snapshot;
- reconnect/catch-up cursor;
- backpressure and bounded outbound buffers;
- tenant, room and actor authorization on every subscription;
- presence is ephemeral; responses are durable through Participation;
- no student message becomes visible to peers before moderation policy allows it.

### 11.4 Feedback loop

1. Participation publishes ResponseSubmitted.
2. Safety evaluates and can quarantine.
3. Assessment creates an evidence-linked score proposal when configured.
4. Feedback creates a proposal with rubric/version provenance.
5. Teacher reviews, edits, approves, rejects or requests regeneration.
6. Approved feedback is sent and versioned.
7. Student revises.
8. Revision lineage is preserved.
9. Insights updates mastery/misconception projections.

Batch feedback is a workflow over immutable response references. A partial failure is visible per student and resumable; no completed feedback is duplicated.

### 11.5 Writing Replay privacy

Replay is opt-in by tenant policy and disclosed to students. It stores document revision patches, paste events and timestamps produced by the Digentra editor; it does not inspect the operating-system clipboard or record unrelated browsing. Retention is short, access is audited, and the UI explicitly says it is process evidence, not proof of AI use.

---

## 12. Identity, tenancy, security and compliance

### 12.1 Authentication

- OIDC for modern identity providers.
- SAML 2.0 where required by districts.
- SCIM and roster connectors for lifecycle provisioning.
- Separate staff and student client policies.
- Web sessions in Secure, HttpOnly, SameSite cookies with CSRF protection.
- Native tokens in platform secure storage.
- Workload identity and mTLS/service identity for service-to-service calls.
- Short-lived signed student join grants with brute-force protection and revocation.
- No persistent bearer token in browser localStorage.

### 12.2 Authorization

Authentication claims establish principal and tenant membership, not object permission. The owning service checks:

- tenant membership;
- actor role/capability;
- object ownership or relationship;
- policy bundle version;
- class/enrollment projection when needed;
- purpose and consent for sensitive data;
- state transition permission.

Policy projections are signed and versioned. Writes fail closed when a required decision is missing or stale. Read-only degraded behavior must be expressly allowed by policy.

### 12.3 Tenant isolation

Defense layers:

1. tenant derived from a verified membership/session;
2. tenant carried in every internal command and event;
3. service verifies tenant/subject relationship;
4. database transaction sets tenant locally;
5. FORCE RLS;
6. composite tenant constraints;
7. cache and object keys tenant-prefixed;
8. queue/message authorization;
9. logs and metrics reject PII and spoofable tenant headers;
10. automated negative tests attempt cross-tenant access at every boundary.

### 12.4 Sensitive data classes

| Class | Examples | Additional control |
|---|---|---|
| Restricted education record | Student response, feedback, score | Purpose-based access, audit, retention |
| Highly restricted support record | IEP/504/MTSS, safety case | Separate service/database/key, narrower roles |
| Identity/roster | Names, IDs, classes, guardians | Lifecycle and minimum projection |
| Institutional confidential | Curriculum, policy, proprietary rubric | Tenant ACL and citation controls |
| Operational | Usage, latency, provider attempts | Redacted and pseudonymized |
| Public/tenant published | Approved tools/templates | Moderation, licensing and provenance |

### 12.5 File and content security

- allowlisted content types and maximum sizes;
- MIME sniffing and extension agreement;
- malware scanning;
- archive recursion, file-count and expansion limits;
- parser/OCR sandbox with no ambient network;
- SSRF-safe URL importer with DNS/IP revalidation;
- image/document sanitization;
- rich-text HTML sanitization and strict CSP;
- private object storage and short-lived capabilities;
- provider payload minimization;
- deletion propagation to renditions, indexes and caches.

### 12.6 Audit and evidence

Audit records are append-only and integrity chained. They contain:

- actor/service principal;
- tenant and purpose;
- action and target reference;
- allow/deny outcome;
- policy/version;
- request/trace ID;
- timestamp;
- redacted metadata and payload digest.

Evidence manifests contain hashes and references, never raw tokens, cookies, student text, model payloads or provider exports. Production evidence requires change-ticket and reviewer attribution.

### 12.7 Compliance program boundaries

The software will implement controls aligned to FERPA, COPPA, GDPR, CCPA, SOC 2 and applicable regional student-privacy requirements. It must not claim certification or legal compliance until the relevant legal review, contracts, operating procedures and independent audit are complete.

Required non-code work includes:

- data inventory and records of processing;
- DPA/subprocessor terms and model-training prohibition;
- age/consent model;
- district configuration and data-residency policy;
- privacy notice and student/parent disclosures;
- incident response and breach notification;
- access review and offboarding;
- vendor risk management;
- retention/deletion policy;
- support/operator procedures;
- independent SOC 2 audit program;
- accessibility conformance report/VPAT.

### 12.8 Accessibility

Target WCAG 2.2 AA from the first student slice:

- full keyboard navigation and visible focus;
- screen-reader semantics and announcements;
- no color-only meaning;
- contrast and zoom/reflow;
- captions/transcripts;
- reduced-motion support;
- accessible drawing alternative;
- read-aloud controls;
- language metadata;
- axe automation plus manual NVDA/JAWS/VoiceOver testing;
- old/low-powered device and constrained-network testing.

---

## 13. Integration architecture

### 13.1 Canonical standards

- OIDC and SAML for SSO.
- SCIM for staff lifecycle where supported.
- OneRoster 1.2 for roster exchange.
- LTI 1.3 and LTI Advantage for launches, deep linking and grade passback.
- OAuth 2.0 with PKCE/authorization code for delegated integrations.
- Provider-signed webhooks with replay defense.
- OpenAPI/AsyncAPI for Digentra partner contracts.

### 13.2 Connector operating model

Each provider connector:

- is its own repository, image, identity and secrets scope;
- stores only provider checkpoint/token references and mapping IDs;
- translates provider data to canonical commands/events;
- never writes a domain database;
- has per-tenant rate limits and backoff;
- has idempotent import/export;
- validates webhook signature before replay checks and business effects;
- exposes health, last-success, lag, quota and error category;
- supports dry-run/diff before destructive roster changes;
- isolates one tenant’s provider failure from others.

### 13.3 Initial connector order

1. OIDC/SAML staff and student SSO.
2. OneRoster.
3. Google Classroom and Google Workspace export.
4. LTI 1.3/Advantage.
5. Clever and ClassLink.
6. Microsoft Entra/Graph Education and Office export.
7. Canvas and Schoology.
8. Kahoot and Nearpod export.
9. Browser extension/notetaker.

Order can change only with a recorded ICP/customer decision; connector code is never put into another service as a shortcut.

### 13.4 Export semantics

Exports operate from immutable Artifact versions. Every job records:

- source artifact/version/digest;
- tenant, actor and target provider;
- transformation version;
- idempotency key;
- remote object ID and revision;
- partial failure details;
- audit reference.

Retrying cannot create duplicate assignments, documents, forms or grades.

