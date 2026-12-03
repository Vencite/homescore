# HomeScore

HomeScore is a self-hosted app for people who share household chores.
Keep a shared task list, log completed work and see how everyone
is doing against their weekly goals.

<!-- TODO(screenshots): dashboard, docs/assets/screenshots/dashboard.webp -->

## What you can do

- Keep recurring and as-needed chores in a shared catalogue. Organize them by
  room or category and record one-off jobs as they come up.
- Set weekly point goals for household members and use the completion history
  to see who did what and when.
- Pick your next chore from suggestions based on what needs doing and how much
  time you have.
- Give each household member their own account. Set a household default for
  Polish or English and let members choose their preferred language.
- Open HomeScore on a phone and add it to your home screen for quick access
  while connected to your server.
- Connect another tool through the REST API using a token with the permissions
  it needs.
- Schedule backups, save a copy outside the server and manage updates when
  the host updater is configured.

<a name="getting-started"></a>

## Quick start

Install Docker with Compose v2. HomeScore publishes a public
linux/amd64 image at `ghcr.io/vencite/homescore` — no account or
token is needed to pull it.

For Linux amd64 with systemd, use the [verified release installer](docs/OPERATIONS.md#install-from-an-official-release) to set up backups and the host updater.

For image-only installations, use Compose:

```bash
mkdir homescore && cd homescore
cat > compose.yaml <<'YAML'
services:
  homescore:
    image: ghcr.io/vencite/homescore:v0.2.2
    ports:
      - "127.0.0.1:8080:8080"
    volumes:
      - data:/data
      - backups:/backups
    restart: unless-stopped
volumes:
  data:
  backups:
YAML
docker compose up -d
```

Or build from a checkout of this repository:

```bash
docker compose up -d --build
```

Open [HomeScore on your machine](http://127.0.0.1:8080).
On the setup screen, choose a language, name your household and
create the owner account.

After setup, add accounts under **Settings → Members**. Each member
signs in with their own account.
The owner can enable [password recovery by email](docs/OPERATIONS.md#email-and-account-recovery).

By default HomeScore listens on localhost and saves the database in
a Docker volume. Keep that volume when recreating the container.
The host updater manages upgrades of these installations; the legacy
v0.1.0 PocketBase release needs a separate import. See
[Operations](docs/OPERATIONS.md#release-with-github-actions).

Finish setup locally before sharing the address. For access from
other devices, configure private HTTPS and enable secure cookies.
See [network access and phone setup](docs/OPERATIONS.md#give-household-members-access).

## Documentation and development

- [Documentation index](docs/README.md)
- [Operations](docs/OPERATIONS.md) for deployment, backups and updates
- <a name="backup-and-restore"></a><a name="restore-to-a-fresh-instance"></a>[Restore from a backup](docs/OPERATIONS.md#restore-to-a-fresh-instance)
- <a name="local-development"></a>[Local development](docs/DEVELOPMENT.md)
- [REST API](docs/API.md)

See [GitHub Issues](https://github.com/Vencite/homescore/issues) for help,
bug reports and planned work.

## License

HomeScore is released under the [MIT License](LICENSE).
