# Interface design

## Tokens and shared layout

`frontend/src/tokens.css` owns the palette, 4px spacing scale, type, radii,
shadows, motion and control sizes. Semantic properties such as `--surface`,
`--text`, `--primary`, `--selected`, `--row-alternate` and `--error`
describe how those values are used. Shared layout tokens set card and row
insets, section gaps, page and settings widths, overlay insets and navigation
clearance. The purple identity, Inter/system stack and member colours are
part of the existing interface.

`frontend/src/index.css` owns shared classes. Use:

- `page-head` and `section-head` for left-aligned titles and context.
  Put compact actions on the right in `page-actions`. Use a `card` for
  grouped content. Shared cards use 20px desktop and 12px mobile insets.
- Default, `primary-button`, `icon-button`, `link` and `danger` for
  secondary, primary, icon-only, low-emphasis and destructive buttons.
  Use `OverflowMenu` for secondary row and panel actions. Use
  `AnchoredPopover` for other short, anchored choices.
- `PeriodToolbar` is the only period picker: a bordered stepper (previous,
  live range, next), an optional `current` jump back, an optional `search`
  that fills the rest of the row, then presets and actions on the trailing
  edge. Pass `picker` to let the range open a native picker, as Expenses does
  for months. It sits on the canvas, never inside a card. Callers own the
  distinction between execution dates and accounting weeks.
- Page structure is the same everywhere: `page-head` title (with a back
  button on settings subpages), then one toolbar row on the canvas (period,
  search with its icon, filters, overflow), then cards. Card titles are
  `h2` with a leading Lucide icon; the icon takes the primary colour.
- `FilterLayout` with `FilterDrawer` for a nonmodal, in-flow right panel
  from 1024px and a modal drawer below that width. The same form keeps its
  draft when crossing the breakpoint. Apply commits the draft, clear resets
  the draft and dismiss leaves the applied filters in place. Keep active
  counts on the filter trigger and let content reflow when the panel opens.
- `TaskRow`, `ActivityRow`, `task-item` and `ranked-list` for compact
  results. Stripes restart with each list. Keep labels and metadata together
  and place points and actions at the trailing edge.
- `AvatarSelector` and `UserAvatar` for member choices and initials fallback.
  Use `field`, `field-pair` and `SettingsRow` with visible labels or
  accessible names for aligned fields and settings actions. Place destructive
  settings in a separately titled card with a scoped confirmation.
- Native disclosure for optional details and `Dialog` for modal forms.
  Keep the form body scrollable and put persistent actions in the dialog
  footer. Keep non-default date, week, note and beneficiary visible in
  completion flows. Creation forms open on full screen below 768px; edits,
  confirmations and short read-only panels remain bottom sheets.

Controls share one height: buttons, inputs, selects and the segmented
control all resolve to `--control-size` (44px), and borders use
`--border-width`. Do not set per-component heights or paddings that change
it.

The frontend test suite checks raw visual values in CSS declarations and
reserves shared selectors for the shared stylesheet. Keep component styles
on existing variants first. Structural values such as borders, percentages,
grid geometry and breakpoints and data-driven colours or chart positions can
be expressed where used. Keep the 768px app-shell and 1024px filter
thresholds aligned between CSS and their JavaScript media queries.

## Mobile interaction

Keep one primary quick action within thumb reach and move infrequent actions
into one overflow or the relevant sheet. The quick launcher is a floating
button on every page and width: a labelled pill from 768px and a round button
below. It carries every configured quick action; a page's contextual create
action stays in the page header. The home search
opens quick completion. Avoid repeating actions already available in the view
or its dashboard cards.
Give search room to expand next to one compact filter trigger. Use segments
for peer modes and a select or menu for grouping, sorting, export and other
secondary settings. Keep date navigation together and list rows to one
primary action plus a trailing action when needed.

Maintain 44px touch targets, named icon-only controls, visible keyboard focus,
readable text and usable long labels. Use Lucide for functional icons and MDI
for user-selected room and category icons. Keep clearance for toasts and safe
areas, including the floating button and its toasts. Let the viewport resize
without losing modal drafts or hiding form actions. Respect reduced motion.

Check synthetic Polish and English flows in a browser at narrow mobile,
tablet and desktop widths. Include 320px, 390px, 768px, 1024px and 1440px,
landscape and 200% reflow. Exercise the keyboard, focus return, filters,
charts, long content and populated, empty, loading and error states.

The icon picker uses the local Pictogrammers catalogue. Keep common
suggestions short, search by name, alias or tag, and page results. Load search
metadata when the picker opens and preserve the stored icon until it changes.
Package notices and licensing ship alongside the web assets.

## System appearance

The light and dark palettes share semantic roles in `tokens.css`. Appearance
settings on the device choose System, Light or Dark. The choice is kept in
`homescore:theme`, applied as `data-theme` on the root element before first
paint, and stored per device rather than in the profile. System follows the
browser preference and re-reads it when the app becomes visible, so a stale
value in an installed iOS app does not lock the palette. Use foreground
accents for readable text, separate fills for primary and destructive actions,
and the shared focus and toast tokens. Chart series use the same member slots
and line patterns in either palette.

The in-app SVGs follow the app theme through `currentColor` and
`--brand-accent`, never an image-level media query. The launcher uses separate
opaque normal, maskable and Apple icons generated from `brand/launcher-v2.svg`.
Keep the maskable mark inside the central 60% square. Browser chrome uses a
single theme color updated from the palette, with a light manifest fallback.
The operating system controls splash screens, installed icon tinting and
refresh. An older
installation may retain its icon until the browser refreshes it or the user
reinstalls it. Reinstallation may affect local browser data and sign-in state.

## Sheet gestures and motion

Use `Dialog` for modal forms. Pass dirty and pending state so dismissal and
browser navigation protect the active draft. Inline forms use the same
navigation guard via `data-inline-draft`. Below 768px creation forms use
`fullScreen` so search results are not hidden behind the keyboard, while edits
and short confirmations keep the bottom sheet. A bottom sheet has a draggable
header, and a downward gesture from the top of a scroll body can also
dismiss it when the browser yields the gesture. The header works
independently of body scrolling. Form controls, nested scrolling, browser
edges and horizontal gestures keep their usual behavior. The mobile navigation
drawer also opens with a left-edge drag. Use `swipe={false}` where a
confirmation calls for an explicit action. Desktop dialogs remain centered
and filter panels are in flow from 1024px. Mobile sheets reserve room for
toasts so notifications cannot cover the form controls.

Use the shared motion durations and curves for press feedback, state changes,
overlays and top-level route transitions. Prefer opacity and translation to
layout animation. Keep dismissal in the native top layer until exit finishes
and restore focus after close. Parent teardown is immediate. Respect reduced
motion and keep mutation, undo and focus timing independent of animation.

Use the shared segmented control for peer modes and preserve their drafts
when switching. Keep quick execution prominent and place catalogue creation
in the existing overflow, with a direct action in the empty state. Use an
in-place acknowledgement after successful saves and the shared toast for
status and undo.

Creation sheets focus their first field so the keyboard opens once, and
repeated entry never closes it: "Save and add another" keeps the sheet,
clears per-entry fields and returns focus without blurring (the button
prevents the focus change on press). Enter in a name field moves to the next
field instead of submitting. The reminder composer follows the completion
sheet: each task row sends directly and the sheet stays open. Opened from a
task menu, it covers that one task and closes after sending.

## Expense entry

Open the amount field first and keep one save action in the shared sheet
footer. Keep the date, payer, category, note and split in optional details,
with a compact summary outside the disclosure. For entries without a title,
display the amount once as the row title and include the actual date in its
accessible name. Keep paid and allocated amounts labelled separately.


Keep location inside optional expense details and never wait for it when
saving. The app can attempt a one-shot location on a new current-day,
self-paid expense when account/device capture is enabled and the browser
reports permission granted. Apple WebKit uses manual capture because the
reported permission state can diverge from native prompting behavior.
Expose consent under Expense settings, allow removal from a draft or
existing expense, and open external maps only on explicit action.

## Personal layout

Register destinations, quick actions and dashboard cards in the appearance
module registry. Keep stable preference IDs and mirror the backend manifest.
Show all destinations directly in the desktop sidebar and in the mobile
drawer. Show configured destinations first in their saved order. Mobile keeps
three to five preferred destinations. Hidden labels keep accessible names and
active indicators. Zero quick actions removes the launcher, one opens its
form directly, and several use the shared anchored menu.

Dashboard cards own their queries and mount only when enabled. Keep the
greeting and search independent of the card layout. Preview settings locally
until Save and require review when another device saves first. The sidebar rail
follows the desktop label setting and the toggle in the sidebar footer, next to
the profile, switches it. The mobile header shows the wordmark alone. Old
unscoped sidebar storage is ignored.

## Settings structure

Settings start with a profile card (avatar, name, email, role and household,
edit profile and sign out), followed by groups in this order: Your account
(appearance, language), Household (members, scoring, workload, rooms,
categories), Integrations (API, email) and, for owners, Administration
(backups, updates, diagnostics, catalogue management). Each row shows an
icon tile, its name and a one-line description. Members list as rows with a
role badge and one overflow menu for every action, including editing your
own profile.
