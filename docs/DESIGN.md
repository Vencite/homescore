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
- `PeriodToolbar` for previous and next navigation, a range, an optional
  preset or current period and optional actions. Callers own the distinction
  between execution dates and accounting weeks.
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
  completion flows.

The frontend test suite checks raw visual values in CSS declarations and
reserves shared selectors for the shared stylesheet. Keep component styles
on existing variants first. Structural values such as borders, percentages,
grid geometry and breakpoints and data-driven colours or chart positions can
be expressed where used. Keep the 768px app-shell and 1024px filter
thresholds aligned between CSS and their JavaScript media queries.

## Mobile interaction

Keep one primary action per context. Use the quick-completion FAB where
available and put infrequent actions in one overflow or the relevant sheet.
Give search room to expand next to one compact filter trigger. Use segments
for peer modes and a select or menu for grouping, sorting, export and other
secondary settings. Keep date navigation together and list rows to one
primary action plus a trailing action when needed.

Maintain 44px touch targets, named icon-only controls, visible keyboard focus,
readable text and usable long labels. Use Lucide for functional icons and MDI
for user-selected room and category icons. Keep clearance for navigation,
the FAB, toasts and safe areas. Let the viewport resize without losing modal
drafts or hiding form actions. Respect reduced motion.

Check synthetic Polish and English flows in a browser at narrow mobile,
tablet and desktop widths. Include 320px, 390px, 768px, 1024px and 1440px,
landscape and 200% reflow. Exercise the keyboard, focus return, filters,
charts, long content and populated, empty, loading and error states.

The icon picker uses the local Pictogrammers catalogue. Keep common
suggestions short, search by name, alias or tag, and page results. Load search
metadata when the picker opens and preserve the stored icon until it changes.
Package notices and licensing ship alongside the web assets.

## System appearance

The light and dark palettes share semantic roles in `tokens.css`. Browser
appearance selects the palette at first paint and updates it while the app
runs. Use foreground accents for readable text, separate fills for primary
and destructive actions, and the shared focus and toast tokens. Chart series
use the same member slots and line patterns in either palette.

The in-app SVGs follow browser appearance. The launcher uses separate opaque
normal, maskable and Apple icons generated from `brand/launcher-v2.svg`.
Keep the maskable mark inside the central 60% square. Browser chrome uses
media-qualified theme colors, with a light manifest fallback. The operating
system controls splash screens, installed icon tinting and refresh. An older
installation may retain its icon until the browser refreshes it or the user
reinstalls it. Reinstallation may affect local browser data and sign-in state.
