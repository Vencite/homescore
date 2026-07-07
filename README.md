# HomeScore

HomeScore to prywatna, self-hosted aplikacja webowa do domowych obowiązków, punktów i historii wykonania zadań. Ma zastąpić ręczny arkusz i docelowo pomagać wybrać, co najbardziej warto zrobić teraz.

Obecny etap zawiera szkielet projektu, dev runner, PocketBase w Dockerze oraz bazowy layout z placeholderami widoków. Nie ma jeszcze logowania, CRUD zadań, historii, punktacji ani rekomendacji.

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

### Pierwsze logowanie do PocketBase

PocketBase ma osobny panel administracyjny. To nie jest jeszcze logowanie do aplikacji HomeScore.

1. Uruchom środowisko:

```bash
./dev.sh
```

2. Otwórz panel:

```text
http://localhost:8090/_/
```

3. Jeśli to pierwsze uruchomienie, utwórz konto superusera w panelu instalacyjnym.
4. PocketBase wypisuje link instalacyjny w logach kontenera. Jeśli link zawiera `0.0.0.0:8080`, otwórz ten sam path pod `http://localhost:8090`.
5. Najprostszy i powtarzalny wariant to utworzenie albo nadpisanie superusera z terminala:

```bash
docker compose exec pocketbase /pb/pocketbase superuser upsert EMAIL HASLO
```

6. Zaloguj się w `http://localhost:8090/_/` tym adresem email i hasłem.

Na etapie 2 nie twórz jeszcze kolekcji ani kont użytkowników HomeScore. Kolekcje i auth aplikacji są zaplanowane na późniejsze etapy.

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

## Produkcyjne SPA fallback

Przyszły deployment produkcyjny musi serwować frontend jako SPA: wszystkie ścieżki aplikacji, np. `/pomieszczenia`, mają fallbackować do `index.html`. Bez tego odświeżenie deep linku zwróci 404.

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

## Trasy aplikacji

Etap 2 zawiera placeholdery:

* `/` - Dzisiaj
* `/zalegle` - Zaległe
* `/szybkie-punkty` - Szybkie punkty
* `/pomieszczenia` - Pomieszczenia
* `/tydzien` - Tydzień
* `/historia` - Historia
* `/ustawienia` - Ustawienia
