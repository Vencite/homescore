# HomeScore

HomeScore to prywatna, self-hosted aplikacja webowa do domowych obowiązków, punktów i historii wykonania zadań. Ma zastąpić ręczny arkusz i docelowo pomagać wybrać, co najbardziej warto zrobić teraz.

Etap 1 zawiera tylko szkielet projektu: frontend React/Vite/TypeScript, PocketBase w Dockerze, konfigurację dev i dokumentację. Nie ma jeszcze logowania, CRUD zadań, historii, punktacji ani rekomendacji.

## Szybki start

```bash
./dev.sh
```

Jeśli `5173` jest już zajęty, ustaw inny port:

```bash
FRONTEND_PORT=5174 ./dev.sh
```

Skrypt:

* sprawdza `docker`, `docker compose`, `node` i `npm`,
* uruchamia PocketBase przez Docker Compose,
* instaluje zależności frontendu, jeśli brakuje `node_modules`,
* uruchamia Vite dev server na wskazanym porcie bez automatycznego przełączania na inny port.

## Porty

* Frontend: `http://localhost:5173`
* PocketBase API health: `http://localhost:8090/api/health`
* PocketBase admin: `http://localhost:8090/_/`

Root `http://localhost:8090/` może zwracać `404 File not found`; to normalne dla PocketBase w tym trybie.

## PocketBase ręcznie

```bash
docker compose up -d pocketbase
```

Panel administracyjny jest dostępny pod `http://localhost:8090/_/`.

API health check jest dostępny pod `http://localhost:8090/api/health`.

Dane PocketBase są trzymane lokalnie w:

```text
pocketbase/pb_data/
```

Ten katalog jest ignorowany przez Git.

## Frontend ręcznie

```bash
cd frontend
npm install
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Frontend używa `VITE_POCKETBASE_URL` ze środowiska lub domyślnie `http://127.0.0.1:8090`.

Opcjonalnie skopiuj `.env.example` do `.env`. `./dev.sh` ładuje root `.env`, a Docker Compose używa go do portu PocketBase. Przy ręcznym uruchamianiu frontendu bez `./dev.sh` ustaw `VITE_POCKETBASE_URL` w shellu albo użyj wartości domyślnej.

## Zatrzymanie środowiska dev

* `Ctrl+C` zatrzymuje frontend uruchomiony przez `./dev.sh`.
* PocketBase zatrzymasz osobno:

```bash
docker compose down
```

## Komendy sprawdzające

```bash
cd frontend
npm run typecheck
npm run lint
npm run build
```

```bash
docker compose config
```

## Struktura

```text
frontend/      aplikacja React/Vite
pocketbase/    Dockerfile i lokalne dane PocketBase
docs/          specyfikacja produktu, roadmapa i notatki techniczne
dev.sh         główny skrypt dev dla WSL
```
