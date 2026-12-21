# HomeScore REST API

Use this guide to build integrations and check route access. See the [OpenAPI contract](openapi.yaml). Validate the schema, documented route tables and route registration with `cd backend && go test ./cmd/homescore -run TestAPIContract`.

Use the instance address, such as `https://homescore.example.test`, with the `/api` prefix. Use private HTTPS over LAN or Tailscale. See the [deployment guide](OPERATIONS.md#deployment) for setup. Existing paths and field names form part of the contract. Clients should tolerate new response fields. Breaking changes require a separate versioned contract.

## Authentication and permissions

- Integrations send `Authorization: Bearer <token>`. Create a named token under **Settings → API and integrations**. Copy it at creation and store it as a client secret. The database stores its SHA-256 hash. Account removal, password reset and restore revoke tokens. Tokens can expire.
- Browsers send the `homescore_session` cookie. After login, read your ID from `GET /api/session` and send it as `X-HomeScore-User` on protected writes, including logout. It is optional on protected reads. The server rejects a mismatch. Cross-site request protection also applies to Bearer clients.
- On Bearer-enabled routes an Authorization header selects token authentication. An invalid token returns 401 even with a valid cookie. `X-HomeScore-User` is optional with Bearer, and a mismatch returns 403. Session-only routes reject tokens.
- Every token receives `read`. Write scopes must be selected explicitly. The owner's role grants a token no additional scope. The tables list session permissions.

| Scope | Bearer permissions |
| --- | --- |
| `read` | Own identity and household, shared catalogue and references, history, scores, goals and suggestions |
| `completions:write` | Create, edit and delete your own completions |
| `catalog:write` | Write tasks, categories and rooms, and delete individual tasks, rooms and categories |
| `goals:write` | Set weekly goals |
| `reminders:read` | Read reminders where the token actor is a participant |
| `reminders:write` | Send and manage reminders as the token actor |
| `expenses:read` | Read shared expense records, including attached locations and categories, and export CSV |
| `expenses:write` | Edit shared expense records and categories, and preview or import CSV. Requires `expenses:read` |
| Session only | Push subscriptions, tokens, members, profiles and avatars, household preferences, login, setup and all administrative operations |

## Response format

Send JSON with `Content-Type: application/json`. Unknown fields are rejected. The ordinary JSON limit is 64 KiB. See the profile section for multipart and images. Success returns 200. A successful operation without content returns JSON `null`. Empty lists return `[]`. IDs are opaque strings. Calendar dates use `YYYY-MM-DD` and timestamps use RFC 3339. Points are numbers. HEAD on GET routes uses the same authorization and headers with an empty body. ZIP downloads require GET.

| HTTP | `code` | Meaning |
| --- | --- | --- |
| 400 | `invalid_request` | Invalid fields, dates or resource constraints |
| 401 | `unauthenticated` | Invalid or absent session or token, or failed login |
| 403 | `forbidden` | Insufficient permissions, mismatched Bearer identity or a cross-origin request |
| 404 | `not_found` | Missing route or unavailable resource, including another member's completion on edit or delete |
| 405 | `method_not_allowed` | Unsupported method. The `Allow` header lists available methods |
| 409 | `idempotency_conflict` | The same key was used with different content |
| 409 | `conflict` | Setup already completed, or unavailable task or reference |
| 412 | `session_changed` | `X-HomeScore-User` differs from the session or is missing on a write |
| 415 | `unsupported_media_type` | A JSON endpoint received another content type |
| 422 | `early_confirmation_required` | Catalogue completion requires minimum-interval confirmation |
| 429 | `rate_limited` | Login rate limit |
| 500 | `internal_error` | Server error without internal details |

```json
{"code":"forbidden","message":"Token nie ma dostępu do tej operacji."}
```

Examples omit some fields from longer responses. Common authentication and validation errors apply to protected routes.

## Sessions, profiles and access

Account fields `name`, `email` and `password` are required strings. Names have up to 120 characters, email up to 254, and passwords at least 12 characters and at most 72 bytes. Roles are `owner` and `member`. Removing a member revokes access and preserves history. Resetting a password ends the account's sessions and revokes its tokens.

| Request | Access and input | Response and effect |
| --- | --- | --- |
| `GET /api/session` | Public, with optional cookie or Bearer `read`. No body | `{"needsSetup":true}` for a fresh instance, `{"needsSetup":false}` for a guest, or `{"user":{"id":"u","name":"Ada","role":"owner"},"household":{"id":"home","name":"Home"}}`. Cookie sessions can include email, avatar version and language preferences. Local development with `HOMESCORE_DEV_LOGIN` signs a passwordless loopback guest in as the owner and sets a cookie; it is unavailable in production and after an explicit logout |
| `POST /api/setup` | One-time public request without Bearer. `{"name":"Ada","email":"a@example.test","password":"example-pass-123","household":"Home","locale":"en"}`. Household name up to 120 characters. Locale optional | User object with role `owner`. Creates the household and sets a cookie. Repeat setup returns 409 |
| `POST /api/login` | Public without Bearer. `{"email":"a@example.test","password":"example-pass-123","remember":true}`. `remember` defaults to false | `null` and a cookie. Sessions last 12 hours or 30 days when remembered. 401 or 429 on failure |
| `POST /api/logout` | Active sessions require a matching actor header. No body | `null`, clears the current session and cookie |
| `GET /api/members` | Active session. No body | `[{"id":"u","user":"u","role":"owner","household":"home","active":true,"expand":{"user":{"id":"u","email":"a@example.test","name":"Ada","role":"owner","avatar":null}}}]`. Owner first |
| `POST /api/members` | Owner. `{"name":"Ola","email":"o@example.test","password":"example-pass-123"}` | User object with ID and role `member`. Creates the account without signing in |
| `PUT /api/members/{id}/password` | Owner. `{"password":"example-pass-456"}` | `null`, resets the password and revokes sessions and tokens. 404 for an unavailable account |
| `DELETE /api/members/{id}` | Owner, member ID. No body | `null`, preserves prior completions. 400 for removing the owner, 404 for an unavailable account |
| `PUT /api/profile/locale` | Own session. `{"locale":"en"}`, using `pl`, `en` or `""` to inherit | `null`, updates the signed-in user's preference |
| `PATCH /api/profile` | Own session. Multipart `name=Ada` and optional `avatar=@photo.png` | `null`, updates the name and optionally the avatar version |
| `PATCH /api/members/{id}/profile` | Own session for your ID, or owner for an active member. Same multipart fields | `null`, updates that account's profile |
| `GET /api/avatars/{id}/{version}` | Active session. User ID and avatar version | Image with its MIME type, or 404 for a version mismatch |
| `PUT /api/household/preferences` | Owner. `{"category":"cooking","locale":"en"}`. Include either or both fields. Select an active category ID or an empty string | `null`. The current category is in `/api/scores`. An empty category disables the secondary score. Read the locale from the cookie session |

Multipart requires the name. The optional image must be PNG, JPEG or WebP and at most 5 MiB. Omitting it retains the current avatar.

## Email and password recovery

| Request | Access and input | Response and effect |
| --- | --- | --- |
| `GET /api/settings/mail` | Owner session | SMTP configuration, `configured`, `hasPassword`, `lastTest` and `testResult` |
| `PUT /api/settings/mail` | Owner session and matching actor. SMTP configuration as JSON | `null`. Omit `password` or send an empty string to retain it, or send `removePassword: true` to remove it. A retained password belongs to one server identity: changing `host`, `port`, `tls` or `username` without a new password or removal returns 400 with reason `mail_password_binding`. Saving changed settings clears the stored test result |
| `POST /api/settings/mail/test` | Owner session and matching actor. Optional `email` defaults to the owner | `{ "result": "accepted", "lastTest": "2026-12-01T10:00:00Z" }`. Accepted means the SMTP server accepted the message. Failure results use fixed codes |
| `POST /api/password-reset/request` | Public. `{"email":"ada@example.test"}` | `null` for all valid addresses when mail is available. SMTP runs asynchronously |
| `POST /api/password-reset/confirm` | Public. JSON with `token` and `password` | `null`, clears the browser session cookie, changes the account password and revokes that account's sessions, integration tokens and reset links atomically |

SMTP uses `enabled`, `host`, `port`, `tls` (`starttls` or `implicit`), optional `username`, `from`, `name` (defaults to HomeScore) and `baseUrl`. The mail routes reject Bearer even for the owner. Reset routes reject Authorization and disregard cookies for identity. All POST and PUT operations use the existing cross-origin protection.

Unavailable mail returns 503 `mail_unavailable`. An unusable encryption key on save returns 503 `mail_key_unavailable`. Reusing a stored password with a changed server identity returns 400 `invalid_request` with reason `mail_password_binding`. Saving changed settings clears the stored test result, and a test that was already in flight does not mark the newly saved settings as tested. Test requests allow one send per 30 seconds. Reset requests allow one per minute per connecting IP and normalized address, with a global gate of one per second and at most four concurrent jobs. Throttled or saturated requests return the same response as accepted requests. Confirmation attempts are limited globally and per IP. Test and confirmation throttles return 429 `rate_limited` with `Retry-After`. An expired, replaced, consumed or invalid token returns 400 `invalid_reset_token`. Restore revokes pending reset links. See [Operations](OPERATIONS.md) for mail setup and local owner recovery.

## Tokens

| Request | Access and input | Response and effect |
| --- | --- | --- |
| `GET /api/tokens` | Own session. No body | `[{"id":"tok","name":"Hermes","scopes":["read","completions:write"],"issued":"2026-12-01T10:00:00Z","expires":null}]`. Newest first, with no secrets |
| `POST /api/tokens` | Own session. `{"name":"Hermes","scopes":["completions:write"],"expires":"2027-01-01T12:00:00Z"}`. Name 1–80 characters, optional scopes and optional future expiry | The list object plus a one-time `token` field of 64 hex digits. Creating a token leaves other tokens active |
| `DELETE /api/tokens/{id}` | Own session and own token ID. No body | `null`, revokes the token. 404 for an unknown or another account's ID |

## Catalogue

Any active household session can read and write the catalogue. Bearer reads require `read` and writes require `catalog:write`.

- Task creation requires `name` (1–160), `category` (ID) and `points` (a number greater than 0 and at most 100). Optional fields are `room` (ID or `""`, defaults to none), `description` (up to 2000 characters), `aliases` (up to 300), `task_type` (`quick`, `normal` by default, `big`, `seasonal`), `cadence_type` (`interval` by default, or `on_demand`), `interval_days` (1–36500 for recurring tasks, default 7, or 0 for on-demand tasks), `min_gap_days` (0–36500), `estimated_minutes` (0–1440, with 0 for unknown), `priority` (0–1000000), `counts_toward_weekly_goal` (default true), `is_active` (default true), `needs_done` (default false for on-demand tasks). Optional strings start empty and optional integers start at zero except for the interval. PATCH preserves omitted fields and recalculates the interval if the cadence changes.
- Rooms and categories require a `name` of 1–120 characters. Categories require `kind` of `cleaning`, `cooking`, `pets` or `other`. Optional fields are `icon` (up to 64 bytes, empty by default), `sort_order` (an integer, default 0) and `is_active` (boolean, default true). PATCH accepts optional fields. Built-in categories retain their kind. The `other` category stays active and remains the default. `system_name` marks an untouched built-in label created by setup. Updating the name removes that flag. Stored names, IDs and historical snapshots retain their existing contract.

Room and category icon strings accept `mdi:<kebab-case-name>` (for example
`mdi:bird`) within the existing 64-byte limit. Legacy values and snapshots
remain valid. CSV files identify references by name. Use the staged reference
icon field to set an icon during reconciliation. The UI displays a neutral fallback for unrecognized values.

| Example request | Parameters and effect | Example response |
| --- | --- | --- |
| `GET /api/tasks?all=true&q=okno` | `all=true` includes archived tasks. `q` finds a substring of names, aliases or descriptions, ignoring case and normalizing whitespace. Active first, then name and ID | `[{"id":"t","name":"Umyć okno","points":2,"is_active":true,"statusInfo":{"status":"no_history"}}]` |
| `GET /api/tasks/{id}?all=true` | ID, optional `all=true` for archived tasks | Task object as in the list, or 404 if unavailable |
| `POST /api/tasks` | `{"name":"Okno","category":"cleaning","points":2}` | New task object `{"id":"t","name":"Okno","points":2}` |
| `PATCH /api/tasks/{id}` | `{"is_active":false}` archives, true restores, and `needs_done` flags a task as needing attention | Updated object `{"id":"t","is_active":false}` |
| `DELETE /api/tasks/{id}` | Removes the task from the catalogue. Keeps history, cancels pending reminders and clears live needs and coverage | `null` |
| `GET /api/tasks/csv?all=true` | CSV export independent of catalogue filters. Use `all=true` to include archived tasks or `template=true` for the synthetic template. Bearer scope `read` | UTF-8 CSV attachment |
| `POST /api/tasks/csv/preview` | Member session or Bearer `catalog:write`. Multipart CSV with optional mappings and reconciliation | Create-only preview or reconciliation review |
| `POST /api/tasks/csv/import` | Member session or Bearer `catalog:write`. Same multipart data and confirmation | Commit counts for the selected mode |
| `GET /api/categories?all=true` | Optional `all=true` includes disabled categories. Active first, then sort order, name and ID | `[{"id":"cleaning","name":"Sprzątanie","kind":"cleaning","icon":"","sort_order":1,"is_active":true,"builtin":true}]` |
| `GET /api/categories/{id}` | ID, optional `all=true` includes disabled categories | Category object as in the list, or 404 after deletion |
| `POST /api/categories` | `{"name":"Ogród","kind":"other","icon":"leaf"}` | `{"id":"c","name":"Ogród","kind":"other","icon":"leaf","sort_order":0,"is_active":true,"builtin":false}` |
| `PATCH /api/categories/{id}` | `{"name":"Rośliny"}` | Updated object `{"id":"c","name":"Rośliny"}` |
| `DELETE /api/categories/{id}` | Moves tasks to `other`, clears the preference and preserves snapshots. The fallback `other` returns 404 with `catalogue_protected` | `null` |
| `GET /api/rooms?all=true` | Optional `all=true` includes disabled rooms. Active first, then sort order, name and ID | `[{"id":"r","name":"Salon","icon":"sofa","sort_order":0,"is_active":true}]` |
| `GET /api/rooms/{id}` | ID, optional `all=true` includes disabled rooms | Room object as in the list, or 404 |
| `POST /api/rooms` | `{"name":"Salon","icon":"sofa"}` | `{"id":"r","name":"Salon","icon":"sofa","sort_order":0,"is_active":true}` |
| `PATCH /api/rooms/{id}` | `{"is_active":false}` disables the room, true restores it | Updated object `{"id":"r","is_active":false}` |
| `DELETE /api/rooms/{id}` | Removes the room from the catalogue and clears its assignment on remaining tasks | `null` |

Tasks return `expand.room`, `expand.category`, `archived_at`, `created_by` and computed `statusInfo` among other fields. The latest completion is shared across the household. Statuses are `no_history`, `ok`, `due`, `needed` and `on_demand`. Catalogue edits preserve saved completions.

### Catalogue deletion

Single deletes accept any active household session and Bearer `catalog:write`.
Successful deletes return JSON `null`. Missing or already deleted IDs return
`not_found` (404), including detail requests with `all=true`. Archive and disable
remain reversible. Deleted IDs cannot be restored, assigned to tasks, or used
to log new completions or reminders. Existing completions keep their task,
room and category IDs and snapshots, including for historical filters. Planned
entries can still be corrected or removed by their author under existing rules.
Historical coverage stays linked to the completion. Cancelling a pending
reminder because its task was deleted sets `cancellationReason` to
`catalog_task_deleted`. Undoing a completion after its task was deleted cancels
the linked reminder with the same reason.

Built-in categories can be renamed, restyled, reordered, and, except `other`,
disabled or deleted. Changing a built-in kind or disabling `other` returns
`catalogue_protected` (409). A CSV reconcile can explicitly stage a replacement
for a removed reference, including a former built-in label, with a new ID.
Deleted records never match an import.

### Bulk catalogue deletion

Both POST operations require an owner cookie session and matching
`X-HomeScore-User`. All Bearer tokens are denied.

| Operation | Access | Body and result |
| --- | --- | --- |
| `POST /api/catalog/deletion/preview` | Owner session | Send `{"scope":"tasks"}` and receive affected counts and a preview token |
| `POST /api/catalog/deletion/apply` | Owner session | Send the same scope and its `token` after confirming. Returns the exact counts committed |

The four scopes are `tasks`, `rooms`, `categories` and `all`. Counts include
active and archived or disabled entries, affected tasks, cancelled reminders,
removed live coverage links and any cleared category exclusion. The total for
each type includes its archived or disabled count. Only tasks that remain
in the catalogue count toward detached or recategorized tasks.
The active fallback category `other` is excluded from removal. Accounts,
goals, completion records and unrelated settings remain intact.

The token binds the actor, scope and affected state. The server verifies it
inside the write transaction. A changed scope, changed affected state,
invalid token or server restart returns `catalogue_preview_stale` (409)
without deleting anything. Fetch a preview and confirm again. Repeating an
applied nonempty request returns the same conflict. An unchanged empty scope
can be applied as a no-op.

### Catalogue CSV v1

Stable, case-sensitive headers in any order. Required columns are `name`,
`category` and `points`. Other columns may be omitted. Surrounding whitespace
in headers is ignored. Reject unknown or duplicate headers, inconsistent column
counts, malformed quoting and invalid UTF-8. Blank physical lines are ignored.
Use UTF-8 with optional BOM, LF or CRLF and standard double quotes around
embedded separators, quotes and newlines. Double a literal quote inside a
quoted field. CRLF inside a field is read as LF.

```csv
homescore_csv_v1,name,category,room,points,description,aliases,task_type,cadence_type,interval_days,min_gap_days,estimated_minutes,priority,counts_toward_weekly_goal,is_active,needs_done,category_builtin_kind
1,Water plants,Other,,2.5,"Water, then wipe the tray",,normal,interval,7,0,5,0,true,true,false,other
```

- Exports use comma, decimal dot and a UTF-8 BOM. In spreadsheet applications
  that default to a regional separator, select comma when opening the file.
  Imports detect comma or semicolon from the required headers. Set multipart
  `delimiter` to `comma` or `semicolon` to override. Semicolon files may use a
  decimal comma. Separators identify decimals only. Grouped digits and
  scientific notation are unsupported. Points must be greater than 0 and at most 100.
- Names are trimmed and limited to 160 characters. Room is optional. Blank
  description and aliases are empty text (limits 2,000 and 300 characters).
  References are names with a 120-character limit for created references.
  Compare names case-insensitively and collapse whitespace.
- Blank `task_type` defaults to `normal` (also `quick`, `big`, `seasonal`).
  Blank `cadence_type` defaults to `interval` (also `on_demand`).
  Interval defaults to 7 and accepts 1–36,500 for interval tasks. On-demand
  tasks store interval 0. Integer defaults are 0 for `min_gap_days` (max
  36,500), `estimated_minutes` (max 1,440) and `priority` (max 1,000,000).
  Booleans accept `true` / `false` (case-insensitive) or `1` / `0`.
  Blank `counts_toward_weekly_goal` and `is_active` default to true,
  `needs_done` defaults to false and applies only to on-demand tasks.
  A new inactive task is archived at import time.
- `category_builtin_kind` is optional. An untouched built-in accepts its
  Polish or English name and one of `cleaning`, `cooking`, `pets`, `other`.
  `named` matches only custom or renamed categories by name. A blank column
  matches any category by name, including localized aliases of untouched
  built-ins, and reports ambiguity. A spreadsheet edit changing a built-in
  category should update or clear this column.
- Versioned rows contain `1` under `homescore_csv_v1`. Export prefixes an
  apostrophe to formula-like text (including leading whitespace before formula
  markers), initial tab/line break, and literal leading apostrophes in name,
  room, category, description and aliases. Versioned imports remove one
  matching escape prefix. Preserve the marker column and apostrophes when
  editing an export. Files without the marker treat apostrophes literally.
  Imported text remains data. The CSV contains no status, history or user data.
- Limits are 2 MiB per CSV, 3 MiB per multipart request, 5,000 data records
  per import and 8,000 UTF-8 bytes per field. Split larger exports before
  importing. Row numbers are physical lines at the start of each record.

Send the file as multipart field `file`. Optional `mapping` is a JSON object
encoded as one text field, for example
`{"room":{"Winter room":"target-room-id"},"category":{"Pet jobs":"target-category-id"}}`.
Mapping keys are the decoded source names as written in the file. Values are
target IDs obtained from the catalogue REST routes. Mapping applies to every
occurrence of that exact source name in its column. Blank room means no room.
Only active references can be assigned. Create missing references explicitly
through the room/category endpoints (category kind is required), then preview
with the selected mapping. Cancelling the import does not undo a reference
that the user explicitly created in a separate form.

Preview does not write. It returns `new`, `skipped`, `invalid`, a `sample` of up
to eight new rows, and `issues` with physical `row`, machine `field`, stable
`reason` and the source `value` for unresolved references. Equivalent rows
with the same normalized name and resolved category and room are skipped,
including repeated rows in the same file. Differences in other fields or
multiple existing matches block the import. These checks do not change manual
task creation.

Copy `confirmation` from a valid preview into the import multipart request,
using identical file bytes, delimiter and mapping. Commit acquires the SQLite
writer lock, revalidates the file and resolved references and checks duplicate
state before inserting all new rows in one transaction. Repeating an unchanged
successful request skips the created rows, provided the catalogue still matches.
No existing task or history is changed. Stable failures include `csv_request`
(400 or 415), `csv_size` (413), and `csv_invalid` or `csv_changed` (409).
Re-preview after a 409 to inspect row issues or confirm the updated plan.


### Catalogue reconciliation

Opt in by sending a multipart text field named `reconcile` containing a JSON
object with `"version":1`. Omit it for the existing create-only contract.
Reconciliation uses the same member session and actor header, or
`catalog:write` Bearer access. Staging rooms and categories uses the same
permissions as their existing POST endpoints.

| Optional key | Value |
|---|---|
| `map` | Object keyed by preview group key, with active target reference IDs as values. Takes precedence over the legacy raw-name `mapping`. |
| `stage` | Object keyed by group key, with `{}` or `{"icon":"door-open"}` for rooms and `{"kind":"cooking","icon":"chef-hat"}` for categories. Category kind is required and the icon defaults to empty. Cannot be combined with `map` for the same key. |
| `exclude` | Array of physical data row numbers intentionally omitted from the import. Excluded rows count as skipped. |
| `choices` | Object keyed by physical data row number. Each value contains `action` (`update` or `skip`) and the row's opaque `approval` from the preview. |

The review returns `new`, `updated`, `skipped` and `invalid`, which
partition the parsed data rows, plus the number of planned `references`.
`file_issue` reports a file-level error separately. Each group contains its
stable `key`, `field`, source `name`, original `variants`, affected
`rows`, optional category context `kind`, `reason`, `can_create` and
the `mapped` or `staged` outcome. Each row has its source `row`, `name`,
`status` and any validation `issues`. A conflicting existing task includes
its `target`, stored `task_name`, reference labels, typed `changes` with
`field`, `current` and `desired`, allowed `actions`, and an `approval`. `bulk` indicates
that the changes exclude archival, need and weekly-goal flags. Clients should
show those changes and require individual approval. Send decisions with
their exact approval values and review the returned plan. An approval stops
matching if the target or its relevant state changes.

The task identity is normalized name plus the resolved category and room.
Spelling differences never rename the task. A blank room explicitly
identifies a roomless task. With the room column omitted, only roomless
tasks can match. If no such match exists but a task with that name and
category has a room, supply the room column to identify it explicitly.
Import does not move tasks. Nonempty columns `name`, `category` and
`points` are required. For matched tasks, omitted columns and blank
optional numbers, booleans and enums preserve current values. Present
blank description or aliases clears that text. On-demand cadence sets
the interval to zero. Switching to interval cadence defaults to seven
days if no interval is supplied and clears the on-demand need.
Creation uses ordinary task defaults. Identical duplicate rows skip.
Conflicting file rows and ambiguous catalogue matches require correction
or exclusion. Changing a task retains its ID, creator and completion history.

A preview with at least one task write and zero invalid rows includes a
`confirmation`. Send that value and the identical file, mappings and
reconciliation options to import. The server rechecks the credential and
plan under the SQLite writer lock. Changed references, targets, decisions,
or effective values invalidate the confirmation. The transaction creates
used staged references and creates or updates tasks together. The result is
`{"created":71,"updated":2,"skipped":0,"references":3}`. A stale token or
changed plan returns 409 `csv_changed`, and malformed files return 409
`csv_invalid` on import. Re-preview after a conflict, restart or lost
response. Already-applied changes become skips, and a plan with zero writes
needs no import request.


### CSV v2 scheduling metadata

Default exports use v1 for the original catalogue shape and automatically use
v2 when an included task has personal scope, active months, or covered tasks.
Use `format=v2` to force v2, including with `template=true`. V2 uses
`homescore_csv_v2` with row value `2` and adds four columns:

| Column | Meaning |
|---|---|
| `scope` | `shared` (default when empty) or `personal`. |
| `active_months` | Month numbers separated by a pipe, such as `1\|2\|11\|12`. Empty means all year. |
| `task_ref` | A file-local numeric identifier, used only inside this CSV. |
| `covers` | Covered tasks' `task_ref` values separated by a pipe. Their rows must be included. |

V2 uses the structured preview for reference mapping, staging and exclusions.
V2 applies create-only semantics to tasks, even when the client sends the
reconciliation field. Equivalent matches skip and differing matches require a
file correction or row exclusion. Relationship validation happens before
confirmation and again inside the write transaction. CSV carries catalogue
configuration. Personal need marks belong to individual users and are omitted.

### Workload

| Request | Access and input | Response and effect |
|---|---|---|
| `GET /api/catalog/workload?week=YYYY-MM-DD` | Member session or Bearer `read`. Monday defaults to the current local week. | Household and per-person estimates, recurring breakdown, unscheduled chores and weekly target comparison. |

For a recurring task, the estimate is active calendar days in the week
divided by interval days, times one for shared tasks or the number of active
members for personal tasks. Unscheduled time represents one execution per
task. Recurring task counts and missing estimates cover only tasks with a
positive recurrence factor for the selected week. `goal_tasks` and
`goal_unknown` describe the goal-eligible subset. On-demand estimates are
reported separately and do not enter daily capacity. Recurring totals
treat tasks as standalone and form an upper bound when tasks cover one
another. Only `counts_toward_weekly_goal` controls goal eligibility. The
target uses the existing shared weekly goal and defaults to 20 per person.

### Schedules and covered tasks

Task create and patch accept `scope`, `active_months` and `covers`. Newly
created tasks default to shared, all year, with no links. An empty month
list means all year. PATCH preserves omitted properties. A scope change
requires `confirm_scope_change:true` and resets need marks. Dates recalculate
from actual executions in the new scope plus coverage snapshots made under
that scope. A personal task's `subject` is the authenticated actor, and
`needs_done` applies only to that subject. Task type remains independent
from seasonal availability.

`covers` is an array of up to 100 child task IDs on write and an array of
ID/name objects on read. Clear it with `[]`. Both ends must be active with
identical scope and months, and each child must be an interval task. The
graph has one level. Remove incompatible links before editing or archiving
linked tasks. A catalogue completion can send optional `covered_tasks` as a
subset of the parent's child IDs. Omit it to cover all current children or
send `[]` to cover none. Links are snapshotted for scheduling under the
source completion. No extra completion or points are awarded. A separate
child execution on an already covered day returns a 422 warning
(`already_covered`) before intentional confirmation.

The `outside_season` status suppresses recommendations while allowing
manual logging. Re-entry clips overdue accumulation to the new season
start. If the nominal due date is outside the season, it moves to the next
active day. Recommendations keep eligibility and relative overdue ordering, then
use priority capped at 2 before points.

## Completions, scores and goals

The completion date defaults to the instance timezone, typically `Europe/Warsaw`. `week_start` is the Monday of the scoring week and can differ from the week of completion. Future entries count from the completion date. Weekly scores use the assigned week and monthly history uses the completion date.

| Request | Access and input | Response and effect |
| --- | --- | --- |
| `GET /api/completions?category=cleaning` | Session or `read`. Optional `category`, `room`, `task` and `user` filters are IDs. `dateFrom` and `dateTo` are inclusive. `week_start` is Monday. Category filtering uses the historical ID. Optional `limit` accepts 1–100. Send `before` with that limit and the last completion ID from the preceding page. If the cursor entry was removed, restart pagination | `[{"id":"e","task":"t","completed_at":"2026-12-01","week_start":"2026-11-30","points_snapshot":2,"task_name_snapshot":"Okno","source":"catalog","planned":false}]`. Descending by completion date and creation time. Shared entries, with email omitted for Bearer |
| `GET /api/completions/filters` | Member session, no Bearer. Independent of journal pages, date range and member filters | `{ "rooms": [{ "id":"r","name":"Kitchen","icon":"mdi:stove" }], "categories": [{ "id":"c","name":"Cleaning","kind":"cleaning" }] }`. Includes deleted references used by completion snapshots, including one-offs and planned entries. Uses the latest snapshot per ID by execution date, creation time and insertion order. |
| `GET /api/completions/{id}` | Session or `read`, including another member's entry | Object as in the list with `is_mine`, `is_today`, `counts_toward_goal`, `user`, `created_by`, `note`, `created` and `expand`, or 404 |
| `POST /api/completions` | Session or `completions:write`. Catalogue example `{"task":"t","idempotency_key":"key1"}`. One-off example `{"name":"Pomalowałem drzwi","points":3,"idempotency_key":"key2"}`. Optional `completed_at`, `week_start`, `note` up to 2000 characters, and `confirm_early` defaulting to false. Sessions can also send `recipient` for catalogue entries without a reminder. One-offs also accept optional `category` (default `other`) and `room` (default none) | New completion object. Catalogue tasks supply their own points and category. One-offs require a name of up to 160 characters and positive points of at most 100. 422 within the minimum interval |
| `PATCH /api/completions/{id}` | Session or `completions:write`, own entry. `{"completed_at":"2026-12-01","week_start":"2026-11-30","note":"Sprawdzono"}`. The date is required. Omitting the week derives it from the date. Omitting the note clears it. Only one-offs also accept `name`, `points` (up to 100), `category` and `room` | Updated completion or 404 for another member's entry. Catalogue snapshot fields are preserved |
| `DELETE /api/completions/{id}` | Session or `completions:write` for the beneficiary. A session can also delete a specific delegated entry created by that session’s actor. No body | `null`, 404 for an inaccessible or deleted entry. The key stays reserved |
| `GET /api/scores?week=2026-11-30` | Session or `read`. Defaults to the current week | `{"today":"2026-12-01","weekStart":"2026-11-30","weekEnd":"2026-12-06","target":20,"members":{},"additionalPoints":{},"excludedCategory":"cooking","excludedCategoryName":"Gotowanie"}`. Also returns `month`, `monthEnd`, `week`, `monthly`, `categories`, `daily` and `topTasks`. Totals contain `points`, `goalPoints`, `withoutCooking` and `tasksCount`. Secondary totals are keyed by member ID |
| `GET /api/statistics` | Member session. Requires inclusive `dateFrom` and `dateTo` dates, up to 366 days. Optional `user`, `category`, `room` and `excludeCategory` IDs | An array of aggregates with `kind`, `id`, `label`, `day`, `count` and `points`. Uses completion dates through household today. Member rows have a day. Category rows use snapshot IDs. Returns up to 100 tasks ordered by `rank=count` (default) or `rank=points`, with one-offs grouped by normalized snapshot name |
| `GET /api/weekly-goals/{week}` | Session or `read`, Monday | `null` without an explicit goal, otherwise the goal object returned by PUT. Scoring defaults to 20 points |
| `PUT /api/weekly-goals/{week}` | Household session or `goals:write`. `{"target_points":32}`, a required number from 0 to 10000 | `{"id":"2026-11-30","week_start":"2026-11-30","target_points":32,"created":"2026-12-01T10:00:00Z","updated":"2026-12-01T10:00:00Z"}`. Sets the shared target per person |
| `GET /api/recommendations?minutes=15` | Session or `read`. Optional `minutes` of 5, 15 or 30. Omit for no limit | `[{"task":{"id":"t","name":"Okno"},"reasons":["brak historii"]}]`. Ranked by the server. A limit excludes tasks without estimates |

For a delegated catalogue entry, send the active household member ID as `recipient`.
Keep `X-HomeScore-User` set to the signed-in actor. Omit `recipient` for self logging.
The completion's `user` receives the points and determines personal-task
interval and coverage checks. `created_by` identifies the authenticated actor.
Only the beneficiary can correct the entry. A recipient outside the active
household returns 404 (`completion_recipient_unavailable`). Bearer requests
with `recipient` return 403 (`completion_recipient_session`). One-off and
reminder requests with `recipient` return 400 (`completion_recipient_catalogue`).

The required idempotency key is a string up to 128 characters. After losing a response, retry with the same key and payload. Use a new key for each intentional entry. Keys are scoped to the actor. Reusing the key with a different payload, including a different recipient, returns 409. Repeating the original after deletion returns 404. After a user confirms a 422 warning, retry with the same key and `confirm_early:true`. This idempotency contract applies only to completion POSTs. Only eligible points count towards the goal. The secondary score excludes the selected historical category ID.

## Household reminders

Only the sender and recipient can see a reminder. A cookie session uses the normal actor guard. A token must explicitly opt in to each applicable scope. Existing tokens gain no reminder access.

| Request | Access and input | Response and effect |
| --- | --- | --- |
| `GET /api/reminders` | Session or `reminders:read`. Optional `direction=received\|sent`, `status=pending\|history\|done\|dismissed\|cancelled` and zero-based `offset` | `{items, pending, more}` with at most 50 items, active first by deadline and newest first on ties. Pending counts the actor's entire active inbox. Advance offset by the page length |
| `GET /api/reminders/{id}` | Participant session or `reminders:read` | Reminder with participant display-name snapshots, content, status, timestamps and optional linked completion. No email addresses |
| `POST /api/reminders` | Session or `reminders:write`. Requires active `recipient`, `kind` and `idempotency_key`. Use `text` of up to 500 characters for `text` kind, or active `task` and optional `note` of up to 500 characters for `catalogue`. Both accept optional ISO date-only `due` | Created reminder. An identical retry with the same key returns the existing reminder. A different payload for that key returns 409. At most 30 new reminders per actor per minute |
| `PATCH /api/reminders/{id}` | Sender session or sender token with `reminders:write`. Supply replacement content and deadline | Updated pending reminder. Recipient is immutable |
| `POST /api/reminders/{id}/resolve` | Recipient session or recipient token with `reminders:write`. Body `{"outcome":"done"}` or `{"outcome":"dismissed"}` | Terminal reminder without a scoring entry |
| `POST /api/reminders/{id}/cancel` | Sender session or sender token with `reminders:write`. No body | Terminal cancelled reminder |

Inaccessible resources return 404. A transition on a terminal reminder returns 409. To resolve a catalogue reminder with points, submit its ID as optional `reminder` in the matching `POST /api/completions` request as the recipient. Tokens need both `reminders:write` and `completions:write`. The two writes commit together. Future dates return `reminder_actual_required` without changes. Correction retains the link and rejects future dates on linked completions with the same error. Deleting the linked completion reopens only that reminder, or cancels it if the recipient is inactive.

## Push notifications

A browser session can subscribe its own device. Members receive a notification for each new reminder and at 08:00 instance time on its due date. Bearer tokens cannot manage subscriptions, but reminders they send are announced. Delivery is best effort and does not change the reminder response.

| Request | Access and input | Response and effect |
| --- | --- | --- |
| `GET /api/push` | Own session. No body | `{"publicKey":"…"}`, the instance VAPID key in unpadded base64url |
| `GET /api/push/preferences` | Own session. No body | Booleans `reminderDone` and `goalReached` (default true), `progress`, `behind`, `activity`, `suggestions`, `goalClose` and `weeklySummary` (default false), and `suggestionsHour` (default 17) |
| `PATCH /api/push/preferences` | Own session. Any of the fields above. `suggestionsHour` is 8 to 21 in instance time | All preferences. Omitted fields keep their value. They apply to every device of the member |
| `PUT /api/push/subscription` | Own session. `endpoint`, `p256dh` and `auth` from the browser `PushSubscription`. Optional `confirm`, default false | `null`. Links the device to the session, up to 20 devices per member. Only Apple, Google, Mozilla and Microsoft push services are accepted, otherwise 400 (`push_subscription_invalid`). With `confirm`, sends a test notification. If it is not accepted, removes the subscription and returns 409 (`push_delivery_failed`) |
| `POST /api/push/unsubscribe` | Own session. `{"endpoint":"…"}` | `null`. Removes the device if it belongs to the signed-in member |

Subscriptions end with their session, including logout, expiry, password reset, account removal and restore. The endpoint and keys are never returned.

## curl examples

Set `BASE_URL` and `TOKEN` in private configuration. The examples require `jq` for IDs and `openssl` for key generation. For writes, use a token with `catalog:write` and `completions:write`.

```bash
hs() { curl --fail-with-body -sS -H "Authorization: Bearer $TOKEN" "$@"; }
hs "$BASE_URL/api/categories"
hs "$BASE_URL/api/rooms"
hs "$BASE_URL/api/tasks"
hs --get --data-urlencode 'q=okno' "$BASE_URL/api/tasks"

category=$(hs --json '{"name":"Ogród","kind":"other"}' "$BASE_URL/api/categories" | jq -er .id)
hs -X PATCH --json '{"icon":"leaf"}' "$BASE_URL/api/categories/$category"
room=$(hs --json '{"name":"Taras"}' "$BASE_URL/api/rooms" | jq -er .id)
hs -X PATCH --json '{"icon":"flower"}' "$BASE_URL/api/rooms/$room"
task=$(hs --json "{\"name\":\"Podlać rośliny\",\"category\":\"$category\",\"room\":\"$room\",\"points\":2}" "$BASE_URL/api/tasks" | jq -er .id)
hs -X PATCH --json '{"estimated_minutes":5}' "$BASE_URL/api/tasks/$task"
key=$(openssl rand -hex 16)
entry=$(hs --json "{\"task\":\"$task\",\"idempotency_key\":\"$key\"}" "$BASE_URL/api/completions" | jq -er .id)
key=$(openssl rand -hex 16)
hs --json "{\"name\":\"Pomalowałem drzwi\",\"points\":3,\"idempotency_key\":\"$key\"}" "$BASE_URL/api/completions"
today=$(hs "$BASE_URL/api/scores" | jq -er .today)
week=$(hs "$BASE_URL/api/scores" | jq -er .weekStart)
hs -X PATCH --json "{\"completed_at\":\"$today\",\"week_start\":\"$week\",\"note\":\"Zrobione rano\"}" "$BASE_URL/api/completions/$entry"
hs "$BASE_URL/api/completions?category=$category"
hs "$BASE_URL/api/scores?week=$week"
hs "$BASE_URL/api/weekly-goals/$week"
hs "$BASE_URL/api/recommendations?minutes=15"
hs -X DELETE "$BASE_URL/api/completions/$entry"

# 403 forbidden. Token management requires a session.
hs "$BASE_URL/api/tokens"
```

## Backups and diagnostics

`/api/admin` routes require an active `owner` session. Guests, members and all Bearer tokens are denied, including tokens issued by the owner with every scope. The usual cross-origin rules apply. Write requests require a matching `X-HomeScore-User`; on reads it is optional. All responses use `Cache-Control: no-store`.

| Method and route | Input | 200 response and effect |
| --- | --- | --- |
| `GET /api/admin/backups` | No parameters | Status, settings and backup list. The read creates no snapshot |
| `POST /api/admin/backups` | No body | New manual backup metadata. Creates and verifies a SQLite snapshot, then applies retention |
| `PUT /api/admin/backup-settings` | `application/json` with the full `config` fields below | Saves settings and returns the accepted `config`. The scheduler reads it by the next minute-long check |
| `GET /api/admin/backups/{id}/zip` | Backup `id`, 24 lowercase hex digits | `application/zip` with `Content-Disposition: attachment; filename="homescore-backup-YYYYMMDD-HHMMSS.zip"`. Verifies the source SHA-256 and streams `homescore.sqlite`, `manifest.json` and `README.txt`. Retention protects the backup during transfer |
| `GET /api/admin/diagnostics` | No parameters | Up to 100 redacted events from 30 days, newest first |
| `GET /api/admin/diagnostics/download` | No parameters | Same events in write order as `application/json` with `Content-Disposition: attachment; filename="homescore-diagnostyka.json"` |

### Backup status fields

- `config` contains `enabled` (boolean), `time` (`HH:mm` in the instance timezone), `daily`, `manual`, `preUpdate` (integers from 1 to 365), `budgetMiB` and `reserveMiB` (integers from 1 to 1048576). Defaults are `true`, `03:00`, `14`, `5`, `3`, `1024` and `64`. Unknown JSON fields are rejected.
- `backups` lists oldest first, `bytes` is the combined SQLite size, and `timezone` is the instance timezone. `problem` appears when protected backups exceed the budget.
- `lastSuccess` and `next` contain RFC 3339 times or `null`. `last` is `null` or the last attempt object `{time, kind, outcome, message}`. `outcome` is `ok` or `error`.

Each backup has `format` (currently `1`), `id`, `created` (UTC), `kind` (`daily`, `manual`, `pre-update`), `appVersion`, `schema`, `bytes`, `sha256`, `verification` (`ok`) and boolean `pinned`. The ZIP manifest has the same fields except `pinned`. Diagnostics events contain `time` (UTC), `level` (`info` or `error`), `module`, `id` and `message`. The ZIP is unencrypted and contains private data.

### Errors and retries

Error responses contain JSON `{code, message}`.

- `400 invalid_request` for malformed JSON or settings and `415 unsupported_media_type` for settings writes without `application/json`.
- `401 unauthenticated` without an active session, `403 forbidden` for insufficient permissions or cross-origin writes, and `412 session_changed` for an `X-HomeScore-User` mismatch.
- `404 not_found` for an unknown or invalid backup ID.
- `409 maintenance_busy` while a maintenance operation or download holds the lock. Retry after the operation finishes. Following an ambiguous network error on POST, refresh the list before retrying to avoid duplicate backups.
- `409 backup_budget_exceeded` when the budget conflicts with protected copies, `507 insufficient_storage` for insufficient free space, and `500 internal_error` for another failure. If ZIP transfer fails after headers, the connection closes.

Manual restore and export to a chosen path are CLI operations. See [backup and restore](OPERATIONS.md#backups-and-restore).

## Updates

Operations require an active owner session. Bearer tokens are denied. Writes require `X-HomeScore-User`. HTTP exposes neither credentials, host paths and commands, nor manual rollback.

| Method and route | Input | 200 response and effect |
| --- | --- | --- |
| `GET /api/admin/updates` | No parameters | `currentVersion` and `currentCommit` from the running build. `online` requires a fresh host signal. `auto`, `checked`, `next`, `available` and `operation` describe durable state. The candidate is `{version,commit,digest}`. Timestamps use RFC 3339 or null |
| `POST /api/admin/updates/check` | No body | `{id,phase:"queued"}`. Requests a read-only GitHub Releases check |
| `POST /api/admin/updates/install` | The selected `{version,commit,digest}` candidate from the read | `{id,phase:"queued"}`. The host revalidates the release and compares every candidate field |
| `PUT /api/admin/updates/settings` | `{"enabled":false}` | `{id,phase:"queued"}`. Controls scheduled installation. Checks and manual installation remain available when false |

HTTP 200 on a write means queued. Read `operation.id` and `phase` for the outcome. An identical pending request returns its existing ID. A conflicting request returns `409 update_busy` and a changed candidate returns `409 update_changed`. After acceptance, `operation.message` describes a revalidation error. After an ambiguous transport failure, compare the operation state and the confirmed target before retrying. A stale host heartbeat yields `503 updater_unavailable` on writes. While switching images, the API can return `503 service_updating` or be temporarily unreachable. Existing paths and access rules still apply. See [host operations](OPERATIONS.md#host-updates-and-releases).

## Language preferences

`POST /api/setup` accepts an optional `locale` (`pl` or `en`). It is stored as the household default in the same transaction as the first account. Existing clients can omit it and retain Polish. An authenticated cookie session reads `household.locale` and an optional `user.locale` from `GET /api/session`. Anonymous and Bearer responses keep their previous shape.

`PUT /api/household/preferences` accepts `category`, `locale`, or both. The owner session can update either independently. A combined update is atomic. `PUT /api/profile/locale` takes a supported locale or an empty string to clear the signed-in user's override. Both writes require the matching `X-HomeScore-User` header and the usual origin protections. Bearer tokens cannot write either setting. Unsupported languages return `invalid_request` with `reason: invalid_locale`.

Before setup and sign-in, the browser uses its locally chosen language, then the first supported browser preference, then Polish. After sign-in the account override takes precedence over the household default, with Polish as the fallback. Signing out restores the anonymous selection. Server messages remain available to existing API clients, and clients can use machine-readable codes and reasons.

Password-reset email uses the recipient’s effective account language. The SMTP test uses the initiating administrator’s effective language. Use the same locale for subject, plain text and HTML. The reset endpoint must keep a uniform public response and never disclose the recipient's locale.

## Household expenses

Active members can read and modify shared expenses and their categories. Expense
Bearer scopes are explicit. Reads require `expenses:read`, and writes require
both `expenses:read` and `expenses:write`. Currency changes require an owner
session. An existing general `read` token cannot access expenses. Setup accepts
an optional `expense_currency` and a fresh setup session includes
`expense_currencies` with the supported exponents. Existing households and
clients default to PLN. After the first expense the currency stays locked,
even if the journal is emptied.

| Request | Session access and input | Result |
| --- | --- | --- |
| `GET /api/expenses` | Member. Filters: `dateFrom`, `dateTo`, `payer`, `participant`, `category` (use `-` for uncategorized) and `q` (title substring). Optional `limit` (1–100, default 50) and `before` cursor | `{items,next}` sorted by actual date, creation time and ID descending. Empty `next` marks the final page |
| `POST /api/expenses` | Member. Minimum input `{"amount_minor":2450,"idempotency_key":"example"}` | Expense with amount, currency, date, payer, allocations, provenance and revision |
| `GET /api/expenses/{id}` | Member | Expense or 404 |
| `PATCH /api/expenses/{id}` | Member. Send current `revision` and changed fields | Corrected expense with incremented revision. Omitted values remain; blank title/category clears it |
| `DELETE /api/expenses/{id}` | Member. JSON with current `revision` | `null`. Deleted identities cannot be recreated through a retry |
| `GET /api/expenses/summary` | Member. Same filters as the journal without pagination | Whole filtered total, separate paid and allocated totals per member, category totals and previous total for a complete calendar month filter |
| `GET /api/expenses/currency` | Member | Currency, exponent, lock, supported ISO codes, local date and member IDs, display names and active states |
| `PUT /api/expenses/currency` | Owner session. `{"currency":"EUR"}` | Updated currency settings or 409 `expense_currency_locked` |
| `GET /api/expense-categories` | Member | Active and archived expense categories |
| `POST /api/expense-categories` | Member. `{"name":"Groceries"}` | Expense category |
| `PATCH /api/expense-categories/{id}` | Member. New `name` | Renamed category |
| `DELETE /api/expense-categories/{id}` | Member | `null`. Archives the category and retains historical references |
| `GET /api/expenses/csv/export` | Member. Same filters as the journal without pagination. Optional `includeLocation=true` | UTF-8 allocation CSV. Location columns excluded by default |
| `GET /api/expenses/csv/template` | Member | UTF-8 sample for the active currency and actor |
| `POST /api/expenses/csv/preview` | Member. Multipart `file` and optional JSON-string `mapping` field | Ready/duplicate counts, issues, total and a confirmation when valid |
| `POST /api/expenses/csv/import` | Member. Same file and mapping plus reviewed `confirmation` | `{created,duplicates}`. Atomic on failure. Confirmation belongs to the actor and exact resolved review |

Amounts are positive integers in minor units up to 1,000,000,000,000. The
household total stays within the JavaScript exact integer range. Omitted
expense date defaults to today in the instance timezone. Future expenses
are rejected. Omitted payer defaults to the actor. Omitted allocation
defaults to the payer on creation. On update a payer-only allocation follows
the payer and amount, while custom splits are preserved and must still sum
to the new total. Send either `allocations` entries with `member_id` and
`amount_minor`, or `equal_members` as member IDs. Equal allocation distributes
remainder minor units in ascending member ID order. Zero shares are omitted
by equal allocation. Payer and beneficiary are independent. Inactive
references can be retained on edit and cannot be newly assigned. A
participant filter selects expenses with that member's allocation and keeps
each selected expense's full amount in the total.

POST keys are scoped to actor and household. The same normalized input
replays the creation response. Different content returns 409
`idempotency_conflict`, and a deleted expense returns 404. Stale edit/delete
returns 409 `expense_stale`. Unresolved or changed CSV reviews return 409
`expense_csv_changed`; preview again before confirming. Other validation
errors expose stable `expense_*` reasons.

Expense CSV v1 uses the header
`expense_ref,date,title,currency,amount,payer_ref,payer_name,category,note,allocation_member_ref,allocation_member_name,allocation_amount`.
Each allocation gets a row. Repeat the expense fields consistently and
preserve blank titles and categories. Exports use the currency's canonical
decimal precision. Imports accept a UTF-8 BOM, semicolon or comma delimiters,
and decimal comma when correctly delimited or quoted. The file limit is
2 MiB and 5000 allocation rows. Map ambiguous or missing references
explicitly via `{"members":{"foreign-id":"member-id"},"categories":{"Label":{"id":"category-id"}}}`.
Use `{"name":"New label"}` to explicitly create a category. Imports never
create members. Text starting with a spreadsheet formula marker or an
apostrophe is exported with a protective apostrophe, and import reverses
that convention. Expense references persist across retries and deletion.
Identical live entries are skipped; conflicting or deleted references are
rejected. For intentional duplicates assign a new reference.


### Optional expense location

The same expense scopes cover location. It is included in expense detail
and list responses but excluded from summary, the generic session, and
default CSV export. A `location` object accepts `place_label` (up to 160
characters) and optional paired finite `latitude` and `longitude` within
±90 and ±180. Coordinates require `captured_at` (RFC 3339) and can include
approximate `accuracy_m` (0–10,000,000 meters). The server rounds coordinates
to four decimal places and accuracy to whole meters. This is a device
observation, not proof of purchase. A place name alone is valid. Omission
preserves the attachment and explicit `null` clears it. Editing or removing
location also removes the old location from the creation retry response.

Opt-in CSV export appends `place_label,latitude,longitude,accuracy_m,captured_at`
to the v1 header. Either header can be imported. When present, repeat
these fields on each allocation row. Imports without these columns skip
identical existing expenses without changing their attachments. Review
and commit coordinates only when intentionally sharing the CSV.

## Personal appearance

| Request | Access and input | Result |
| --- | --- | --- |
| `GET /api/profile/ui-preferences` | Own session. Bearer denied | Current normalized preferences, or defaults at revision 0 |
| `PUT /api/profile/ui-preferences` | Own session with matching actor header. Send the full document and its current revision | Saved document at the next revision, or 409 `ui_preferences_stale` |

Version 1 has `mobile` and `desktop` layouts with ordered `navigation` and
`quickActions` arrays, `showLabels`, and `startRoute`. The shared
`dashboard.widgets` array lists enabled cards in display order. Navigation
and start routes accept `home`, `tasks`, `week`, `expenses`, `statistics`,
`history`, and `reminders`. Mobile navigation needs three to five unique
destinations. An unpinned destination can still be the start route.
Quick actions accept `completion`, `expense`, and `reminder`. Widgets accept
`weekly`, `reminders`, `suggestions`, `activity`, and `expenses`.
Desktop navigation, quick actions and widgets can be empty. Invalid values,
duplicates and arbitrary URLs return 400 `invalid_ui_preferences`. To
reset, PUT the default layout with the latest revision. The session API
and existing Bearer scopes are unchanged.
