# HomeScore architecture

Use this guide when changing storage, scoring, catalogue behavior, language
preferences or the boundary between the UI, API and host.

## Modules and data ownership

- [Server](../backend/cmd/homescore/) wires the HTTP routes and serves the
  compiled frontend alongside the REST API. [Auth](../backend/internal/auth/)
  owns accounts, sessions, tokens and household preferences.
- [Database](../backend/internal/database/) opens SQLite and owns the schema,
  backup verification and restoration. The [migrations](../backend/internal/database/migrations/)
  record exact schema changes and legacy compatibility behavior.
- [Tasks](../backend/internal/tasks/) owns catalogue and status logic.
  [Completions](../backend/internal/completions/) records who did the work
  and when. [Scoring](../backend/internal/scoring/) calculates totals and
  periods. [Recommendations](../backend/internal/recommendations/) ranks
  suggested tasks using catalogue and completion data.
- The [frontend](../frontend/src/) assembles screens in `views`, places
  feature workflows in `features` and calls the same REST API that
  integrations use.

## Household reminders

Reminders live in their own tables and retain participant names and catalogue
labels as snapshots. Only participants can access them. A recipient can resolve
a reminder without a scoring entry. A catalogue completion can resolve a
pending reminder for its own actor and task in the same transaction. Completion
correction retains the link. A deletion trigger reopens the linked reminder or
cancels it when its recipient is inactive or its task has been deleted.
Deleting a catalogue task cancels its pending reminders. Deactivating a member
cancels their pending incoming reminders in the same transaction. The database backup
includes reminder records, links and idempotency keys.

[Push](../backend/internal/push/) encrypts notifications for each device and
sends them to the browser vendor's push service. A subscription belongs to a
session and is deleted with it. The signing key is created on first use and
stored in SQLite. New reminders are announced after commit in the background.
A reminder is announced once per due date and marked before sending, so a
failure can lose a notification but not repeat it. The inbox is the source of
truth.

[Notifications](../backend/internal/notifications/) derives the other events
from stored data once a minute, so undone work is not announced later. It
pauses from 22:00 to 08:00 instance time and sends each member at most one
message per check. `notification_log` records announced events for 60 days.
Weekly thresholds are announced once per member and week, even after
corrections. Completions are grouped until a member pauses for 10 minutes, or
for at most 30 minutes. Members are never notified about their own work.

## Completions and scoring weeks

A completion has an execution date and a Monday-based accounting week.
The server uses the instance timezone for today's date. The accounting
week defaults to the week containing the execution date and can be
chosen independently. A future entry contributes to scores once its
execution date arrives.

Logging a catalogue chore saves a snapshot of its name, points, category
and goal eligibility. Changes to the catalogue leave earlier entries
intact. The default weekly goal is 20 points per person. Only eligible
points contribute to that goal. The secondary score excludes the category
selected in household scoring settings, using the category on the
completion.

The Statistics view shows actual activity by completion date and defaults
to the last 30 days through household today. It reads bounded member-session
aggregates with category snapshot IDs. The selected week links to the same
calendar dates. Weekly scores and goal accounting use the accounting week
independently. History sends member, date, room and category filters to the
completion API and loads older entries in pages.

Completion writes distinguish the beneficiary from the authenticated actor.
Delegated catalogue creation records actor provenance for session undo of
the specific entry. Points and schedule checks use the beneficiary.
A create is idempotent for a key and
payload scoped to the caller. See the [completion API](API.md#completions-scores-and-goals)
for retries, deletion and the compatibility contract.

## Catalogue and recommendations

Tasks either recur at an interval or can be done as needed. Room, estimated
duration and minimum gap are optional. Catalogue status uses the latest
actual household completion. Members can flag as-needed tasks. A completion
within the minimum gap requires confirmation. Archived tasks are excluded
from recommendations. Task type and priority remain available for older
records and clients. See the [catalogue API](API.md#catalogue) for filtering,
status and recommendations.

Deleted tasks, rooms and categories retain their IDs for historical references.
Live lookups and CSV matching omit them. Deletion clears current task needs and
coverage edges, detaches room assignments, or moves remaining tasks to the active
`other` fallback category. Completion snapshots, planned entries and historical
coverage keep their original references. Individual and bulk deletion share one
transactional service. Bulk apply validates the actor, scope and affected state
before changing catalogue rows.

## Locale and security boundaries

Before sign-in, the UI uses the locally selected language, browser preference
and Polish fallback in that order. After sign-in, the account override takes
precedence over the household default. Date formatting can change with the
language while accounting dates and weeks retain their instance semantics.
See [language preferences](API.md#language-preferences) and the
[localization guide](I18N.md).

The server enforces session roles, ownership and explicitly allowed
[Bearer scopes](API.md#authentication-and-permissions). Administrative
backup and update routes require an owner session. The application queues
update requests. The [privileged host updater](OPERATIONS.md#host-updates-and-releases) owns Docker and
revalidates each target before changing images.

## Host updater trust boundary

The privileged worker owns the frozen Compose configuration and Docker
socket. Application requests can select only operations in the existing
host protocol. The shared inbox grants no authority over the root binary,
activation files, unit or key. Application releases still use their
existing public OCI manifest and SHA-256 integrity checks.

Host binary replacement is an explicit root operation. An independently
provisioned Ed25519 trust anchor authenticates release metadata that binds
the executable digest, version, host protocol, state format, platform and activation helper digests.
A compromised GitHub account can withhold signed files and make them
unavailable. Possession of that account alone does not grant signing
authority for an installed host. Compromise of the signing key or the
host's root filesystem is outside that protection. Root operators verify
installer and helper sources separately and manage key revocation locally.
Root activation waits for a stopped worker and an idle application
transaction, retains the previous binary, and gates processing while a
replacement is pending. Activation leaves application state and units in
place. The current bootstrap requires an operator, including after a
host restart interrupts activation.


## Catalogue scheduling and workload

A single task has a scheduling scope and an optional calendar month mask.
Actual executions retain their actor and scoring week. A shared schedule
uses all actors' actual executions and a personal schedule uses only the
requesting actor's. Personal need marks are keyed by task and member. Scope
or cadence transitions clear marks and leave execution history intact.

Catalogue coverage is a one-level graph between active tasks with the same
scope and month mask. Completion coverage stores the selected children and
scope against the parent's completion ID. The scheduling read model unions
actual and covered executions, ignoring future dates. Correcting a parent
date or deleting its completion changes the derived child status without
rewriting any scoring snapshots. Graph edits affect future snapshots.

Workload reads a consistent catalogue and goal snapshot independently of
completion activity. Coverage is disclosed as possible overlap in standalone
estimates.

## Expenses

[Expenses](../backend/internal/expenses/) owns the journal, allocations,
categories, currency, and CSV identities. It stores exact integer minor
units. A single transaction updates each entry and its allocations, locks
the currency on first use and retains retry identities after deletion.
Revision checks prevent concurrent editors from overwriting one another.
Paid totals and allocated totals each sum to the household total, with
allocation independent of payer. Archived references remain in history.
Expenses stay outside task scoring and catalogue deletion and are included
in the SQLite backup. See the [expense API](API.md#household-expenses).


An optional expense attachment stores a user-entered place and a rounded
device observation with optional accuracy. It shares the expense revision,
authorization, backup and deletion lifecycle. A pending browser location
request is draft-only and does not participate in saving, follow-up updates,
or CSV review. Consent is a device preference keyed by household and
account. Coordinates are kept out of browser storage and request URLs.

## Personal UI preferences

Auth owns versioned per-account layout documents and atomically checks their
revisions on write. The frontend module registry binds stable IDs to routes,
cards and action entry points. The compiled backend and frontend share a
tested manifest of IDs and defaults. Missing rows read as defaults. Reading
normalizes retired IDs without writing. Each account invalidates its own
preferences on focus, save and a cross-tab notification. Dashboard item-count
choices remain device-local and account-scoped.
