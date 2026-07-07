# HomeScore

HomeScore to prywatna, self-hosted aplikacja webowa do domowych obowiązków, punktów i historii wykonania zadań. Ma zastąpić ręczny arkusz i docelowo pomagać wybrać, co najbardziej warto zrobić teraz.

Etap 1 zawiera tylko szkielet projektu: frontend React/Vite/TypeScript, PocketBase w Dockerze, konfigurację dev i dokumentację. Nie ma jeszcze logowania, CRUD zadań, historii, punktacji ani rekomendacji.

## Szybki start

```bash
./dev.sh
```

Skrypt:

* sprawdza `docker`, `docker compose`, `node` i `npm`,
* uruchamia PocketBase przez Docker Compose,
* instaluje zależności frontendu, jeśli brakuje `node_modules`,
* uruchamia Vite dev server.

## Porty

* Frontend: `http://localhost:5173`
* PocketBase API/admin: `http://localhost:8090`

## PocketBase ręcznie

```bash
docker compose up -d pocketbase
```

Panel administracyjny i API są dostępne pod `http://localhost:8090`.

Dane PocketBase są trzymane lokalnie w:

```text
pocketbase/pb_data/
```

Ten katalog jest ignorowany przez Git.

## Frontend ręcznie

```bash
cd frontend
npm install
npm run dev -- --host 127.0.0.1 --port 5173
```

Frontend używa `VITE_POCKETBASE_URL` z `.env` lub domyślnie `http://127.0.0.1:8090`.

Opcjonalnie skopiuj `.env.example` do `.env`. `./dev.sh` ładuje root `.env`, a Docker Compose używa go do portu PocketBase.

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
