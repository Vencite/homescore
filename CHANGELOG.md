# Changelog

## v0.6.0

HomeScore 0.6.0 adds push notifications on phones and computers.

### Added

- Get a notification when someone sends you a reminder, and at 08:00 on its due date. Tap it to open the reminder.
- Turn notifications on or off for each device in Settings → Notifications. Turning them on sends a test notification.
- Choose what to hear about: finished reminders and reached goals (on by default), household progress, falling behind, completed tasks, daily task suggestions, a goal within reach and a weekly summary. These wait until morning between 22:00 and 08:00.

### Upgrade notes

- Notifications need HTTPS and outbound internet access from the server. On iPhone they need iOS 16.4 or later and the app added to the Home Screen.
- The update adds four tables and a reminder column. The updater creates a backup first.

[Full comparison](https://github.com/Vencite/homescore/compare/v0.5.3...v0.6.0)

## v0.5.3

HomeScore 0.5.3 makes sending reminders as quick as logging a completion.

### Added

- Remind another household member about a task from its menu in the catalogue.

### Changed

- The new reminder sheet works like the completion sheet: search the full catalogue and send from a task row. It stays open so you can send several reminders.

### Fixed

- Keep task search results visible above the phone keyboard in the new reminder sheet.
- Keep messages in full-screen sheets clear of the footer buttons and the phone keyboard.

[Full comparison](https://github.com/Vencite/homescore/compare/v0.5.2...v0.5.3)

## v0.5.2

HomeScore 0.5.2 makes the completion sheet compact and easier to use on phones. It also removes point calibration, which has been retired.

### Added

- Show when and by whom each catalogue task was last completed in the completion sheet.
- Change the completion day with previous and next buttons beside the date, or open the calendar from the same control.
- Use a complete catalogue list in the completion sheet, with suggestions first.

### Changed

- The completion sheet uses icon buttons for note and accounting week. The accounting week picker opens only on demand.
- Task rows keep the name on the first line and place points and the add button in one column.
- The on-demand flag actions read "Mark as needing doing" and "No longer needed" (Polish: "Oznacz do wykonania", "Nie trzeba już robić").
- The recipient picker in reminders sits on one line with its label.
- The close-without-saving prompt explains that the entered data will be lost and focuses "Keep editing" by default.
- Point calibration is removed from Settings → Workload. Compatibility: `POST /api/catalog/scoring/preview` and `POST /api/catalog/scoring/apply` no longer exist and return 404. Clients that call them must stop. Existing task points are unchanged.

### Fixed

- Remove the empty band above the completion sheet on phones.
- Show save messages at the bottom of full-screen sheets so they do not cover the close button.

[Full comparison](https://github.com/Vencite/homescore/compare/v0.5.1...v0.5.2)

## v0.5.1

HomeScore 0.5.1 fixes the phone navigation drawer, which showed only icons.

### Fixed

- Show module names in the phone navigation drawer, even when icon labels are turned off for the phone layout.

[Full comparison](https://github.com/Vencite/homescore/compare/v0.5.0...v0.5.1)

## v0.5.0

HomeScore 0.5.0 gives every page one consistent layout, a clearer settings home and a per-device theme. It also adds an opt-in local development sign-in.

### Added

- Choose light, dark or system appearance per device. The choice does not sync to the profile.
- Use a floating quick-add button on every page and width, with a pill label on larger screens and a round button on phones.
- Save and add another expense, keeping the sheet, payer, date and category.
- Local development can sign in the household owner automatically with `HOMESCORE_DEV_LOGIN=true`. It is off by default, is not set in the container image and only accepts direct `localhost` or `127.0.0.1` requests.
- Generate synthetic screenshots of every view at phone and desktop widths with `ops/screenshots.sh`.

### Changed

- Settings open with a profile card and group modules into account, household, integrations and administration, with a short description for each.
- Period selection uses one toolbar on Week, Statistics, Expenses and Workload. Search, filters and actions share the same row.
- Buttons, fields, selects and segmented controls share one 44px height. Card titles carry icons.
- Creation sheets focus their first field, and Enter moves from a name to the points field.
- The desktop sidebar collapse control sits in the footer beside the profile.
- The members list shows each person with a role badge and one menu of actions.

### Fixed

- Weekly score cards no longer show a coloured top strip and use the member colour on the progress bar.
- Long period labels wrap instead of overflowing on narrow screens.
- Dashboard links align with their content.

### Security

- Local development sign-in refuses requests whose `Host` header is not `localhost` or `127.0.0.1`, which blocks DNS rebinding.

[Full comparison](https://github.com/Vencite/homescore/compare/v0.4.2...v0.5.0)

## v0.4.2

This patch improves navigation and control layout on phones and desktops.

### Changed

- Show every module in the desktop sidebar and the mobile menu. Keep preferred modules first.
- Put quick actions in the page header so they stay clear of list rows. Use home search to log a completion.
- Simplify month selection, expense search actions and optional location details.

### Fixed

- Keep history search and filters together on narrow screens, and close the statistics menu after changing the comparison setting.
- Group editing and cancellation in one menu on sent reminders.
- Publish the GitHub release after the verified image build when publication reuses a successful rehearsal.

[Full comparison](https://github.com/Vencite/homescore/compare/v0.4.0...v0.4.2)

## v0.4.0

HomeScore adds a household expense journal and lets each member customize their workspace across devices.

### Added

- Record an expense by entering just an amount, or add a category, payer, split, notes and place. Review spending and move records between installations with CSV.
- Optionally attach a location to an expense. Consent is per account and device, and a manual place label works without GPS.
- Customize navigation, the home dashboard and quick actions. Settings synchronize per account, with separate layouts for phone and desktop.

### Changed

- HomeScore follows the system light or dark appearance and has refreshed installed app icons.
- Mobile sheets support swipe dismissal. Completion search and task catalogue controls are easier to use on small screens.

### Fixed

- Quick completion keeps the search input focused while a save is in progress or fails.
- Browser navigation respects unsaved and pending edits in open forms.

[Full comparison](https://github.com/Vencite/homescore/compare/v0.3.2...v0.4.0)
