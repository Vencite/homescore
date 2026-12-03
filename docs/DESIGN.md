# Interface design

Use the shared styles in `frontend/src/index.css`. Keep the Inter/system
type stack, purple `--primary` (#6550a5), lavender `--selected` (#eee9fa),
page background #f8f7fa and `--border` (#e5e0eb).

- Keep page and section headings left-aligned. Group actions on the right
  with secondary actions before the primary action. Let search use available
  space. Keep the action cluster together where it fits.
- Use `toolbar`, `page-actions`, `section-head` and `catalog-toolbar`.
  Management toolbars place View and filters first and Add last. Wrap
  when controls reach their intrinsic widths. On mobile, give search its
  own row when needed and reserve full-width primary actions for forms
  that benefit from them.
- On mobile, give a frequent cross-screen action one floating button above
  navigation when it replaces a header control. Leave scroll space below
  the content so the last row can clear the button.
- Use `field`, `field-pair`, `settings-tiles`, and the existing list rows
  for controls, grids and results. Align labels and actions. Use 4/8px
  spacing increments while following the spacing of the surrounding
  component. Compact rows show a name, relevant state and trailing actions.
  Show status when it changes what someone needs to know.
- Use Lucide for functional icons and MDI for user-selected room and
  category icons. Domain icons render at 18–20px. Give icon-only buttons
  an accessible name and keep touch targets at least 44px.
- Preserve visible focus, hover, disabled and pending states, reduced
  motion and textual validation. Let long content wrap within the
  viewport. Use the existing dialog and popover primitives for focus
  handling.
- Check populated, empty, loading and error states locally with synthetic
  data. Exercise Polish and English at 320, 390, 768, 1024 and 1440px.
  Verify keyboard navigation and focus return after closing an overlay.

The picker uses the local Pictogrammers catalogue. Keep common suggestions
short, search by name, alias or tag, and page results. Load search metadata
when the picker opens and preserve the stored icon until the user changes it.
Package notices and licensing ship alongside the web assets.
