# HomeScore documentation

Use this index to find the guide for your task and the page to update when behavior changes.

| I want to… | Read or update |
| --- | --- |
| Install HomeScore, configure storage or set up phone access | [Deployment](DEPLOYMENT.md) |
| Save, verify or restore household data, or retrieve diagnostics | [Backups and restore](BACKUPS.md) |
| Install the host updater, prepare a release or recover an update | [Updates](UPDATES.md) |
| Connect an integration or change API access and scopes | [API guide](API.md) and [OpenAPI contract](openapi.yaml) |
| Understand scoring, task status, data ownership or security boundaries | [Architecture](ARCHITECTURE.md) |
| Develop locally, change the UI or run verification | [Development](DEVELOPMENT.md) |
| Add UI text, format localized values or change language preferences | [Localization](I18N.md) |

The [project README](../README.md) is the product entry point. The
[`ux-rework/`](ux-rework/) mockups and [screenshots](ux-rework/screenshots/)
record the historical #5 redesign. Use the running app to verify current UI.

## Maintaining the docs

Edit the page that owns the subject and link to it from other pages. Keep
how-to instructions with the relevant operation. Use the API guide for
permissions, examples and route tables, and OpenAPI for the HTTP schema.
Keep plans and implementation reports in
[GitHub Issues](https://github.com/Vencite/homescore/issues) and pull
requests, and release changes in [GitHub Releases](https://github.com/Vencite/homescore/releases).
Use a short decision record only when a consequential choice has lasting
rationale that readers cannot recover from the code.

Use uppercase Markdown names for guides at this depth and descriptive lowercase
asset names. Put real product screenshots in `docs/assets/screenshots/`.
Use synthetic households and accounts, meaningful alt text and relative links.

Ordinary guides usually fit in 100–200 source lines. Review pages over 250
lines for duplication, stale sections or separable topics. Keep the detail
needed for API references, OpenAPI and recovery procedures. Keep the project
README to about 60–100 lines and [AGENTS.md](../AGENTS.md) within about 100
lines. Review either at 120 lines.
