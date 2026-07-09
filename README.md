# HomeScore

[![Status](https://img.shields.io/badge/status-active-22c55e?style=flat-square)](./docs/ROADMAP.md)
[![Stage](https://img.shields.io/badge/roadmap-stage%2011%20done-0a0a0a?style=flat-square)](./docs/ROADMAP.md)
[![Frontend](https://img.shields.io/badge/frontend-React%2019%20%2B%20Vite%207-61dafb?style=flat-square)](./frontend/package.json)
[![Backend](https://img.shields.io/badge/backend-PocketBase-0b7fff?style=flat-square)](./pocketbase)
[![Language](https://img.shields.io/badge/language-TypeScript%205-3178c6?style=flat-square)](./frontend/package.json)
[![Deployment](https://img.shields.io/badge/deployment-self--hosted-f59e0b?style=flat-square)](./docs/DEPLOYMENT.md)

HomeScore to prywatna, self-hosted aplikacja do ogarniania domowych obowiązków. Zamiast arkusza pokazuje, co warto zrobić teraz, zapisuje historię wykonań, liczy punkty tygodniowe i pilnuje stanu zadań oraz pomieszczeń.

## Co już działa

- Logowanie użytkowników przez PocketBase i model gospodarstwa domowego.
- Katalog zadań z CRUD-em, archiwizacją, typami zadań, punktami i interwałami.
- Deterministyczne statusy zadań: `brak historii`, `ok`, `zbliża się`, `warto zrobić`, `zaległe`, `mocno zaległe`.
- Pulpit `Start` z rekomendacjami `Co zrobić teraz?`, szybkim odhaczaniem i skrótami do najważniejszych widoków.
- Widoki `Dzisiaj`, `Zaległe`, `Szybkie punkty`, `Pomieszczenia`, `Tydzień`, `Historia`, `Ustawienia`.
- Statystyki tygodniowe i miesięczne, w tym wykresy oparte o Recharts.
- PocketBase uruchamiany lokalnie w Dockerze, frontend lokalnie przez Vite.

## Tech stack

- Frontend: React 19, TypeScript 5, Vite 7, TanStack Query, Tailwind CSS 4
- Backend / auth / data: PocketBase
- Dev runtime: Docker Compose + `./dev.sh`
- Wykresy: Recharts

## Szybki start

### Wymagania

- Docker
- Docker Compose
- Node.js
- npm

### Start lokalny

```bash
./dev.sh
```

Jeśli port `5173` jest zajęty:

```bash
FRONTEND_PORT=5174 ./dev.sh
```

`./dev.sh`:

- restartuje lokalny kontener PocketBase,
- odpala migracje z `pocketbase/pb_migrations/`,
- doinstalowuje zależności frontendu, jeśli ich brakuje,
- uruchamia frontend na sztywnym porcie,
- przy wyjściu zatrzymuje także PocketBase.

## Lokalne adresy

- Frontend: `http://localhost:5173`
- PocketBase API health: `http://localhost:8090/api/health`
- PocketBase admin: `http://localhost:8090/_/`

`http://localhost:8090/` może zwracać `404 File not found` i jest to normalne.

## Pierwsze uruchomienie PocketBase

1. Uruchom `./dev.sh`.
2. Otwórz `http://localhost:8090/_/`.
3. Przy pierwszym uruchomieniu utwórz konto superusera.
4. Jeśli potrzeba, ustaw lub nadpisz superusera z terminala:

```bash
docker compose exec pocketbase /pb/pocketbase superuser upsert EMAIL HASLO
```

5. Konta użytkowników aplikacji twórz ręcznie w kolekcji `users`.
6. Pierwsze gospodarstwo domowe tworzysz już z poziomu aplikacji po zalogowaniu.

## Komendy developerskie

```bash
cd frontend
npm run typecheck
npm run lint
npm run build
```

```bash
docker compose config
docker compose exec pocketbase /pb/pocketbase migrate up
```

## Struktura projektu

```text
frontend/      React + Vite + TypeScript
pocketbase/    Dockerfile, migracje i lokalne dane dev
docs/          specyfikacje produktu, UI, wdrożenia i roadmapa
dev.sh         główny skrypt dev
```

## Główne widoki

- `/` - pulpit startowy z rekomendacjami i widgetami
- `/dzisiaj` - lista aktywnych zadań do szybkiego odhaczania
- `/zalegle` - zadania wymagające uwagi
- `/szybkie-punkty` - aktywne zadania typu szybkie
- `/pomieszczenia` - lista pomieszczeń i ich stan
- `/tydzien` - wynik tygodnia, cel, statystyki i wykresy
- `/historia` - historia wykonań z filtrami
- `/ustawienia` - wejście do katalogu zadań, pomieszczeń i kategorii

## Dokumentacja

- [Roadmapa](./docs/ROADMAP.md)
- [Specyfikacja produktu](./docs/PRODUCT_SPEC.md)
- [Specyfikacja UI](./docs/UI_SPEC.md)
- [Model danych](./docs/DATA_MODEL.md)
- [Logika rekomendacji](./docs/RECOMMENDATION_LOGIC.md)
- [Deployment i dev](./docs/DEPLOYMENT.md)

## Releases

- Push do `main` po zielonym CI tworzy automatyczny edge pre-release o nazwie `edge-YYYY-MM-DD-<shortsha>`.
- Stable release jest tworzony ręcznie z GitHub Actions jako semver `vMAJOR.MINOR.PATCH`.
- Agenci i skrypty repo nie powinny tworzyć ręcznie tagów ani wywoływać `gh release create`; kontrakt release jest workflow-owned.

## Roadmap

Aktualny stan:

- Etapy 1-11 są zamknięte.
- Etap 12 (`Mobile polish i PWA`) jest następnym aktywnym etapem.

Szczegóły i parking dalszych prac są w [docs/ROADMAP.md](./docs/ROADMAP.md).
