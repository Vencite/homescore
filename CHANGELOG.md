# Changelog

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
