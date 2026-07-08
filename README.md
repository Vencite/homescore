# HomeScore

HomeScore to prywatna, self-hosted aplikacja webowa do domowych obowiązków, punktów i historii wykonania zadań. Ma zastąpić ręczny arkusz i docelowo pomagać wybrać, co najbardziej warto zrobić teraz.

Obecny etap zawiera dev runner, PocketBase w Dockerze, logowanie użytkowników HomeScore z opcją zapamiętania sesji, model gospodarstwa domowego, kolekcje PocketBase pod zadania, historię i cele tygodniowe, katalog zadań, widok Dzisiaj z zapisem wykonań, widok Historia z filtrami, widok Tydzień z punktacją i celem tygodniowym oraz deterministyczne statusy zadań (etap 8). Nadal nie ma rekomendacji `Co zrobić teraz?` ani wykresów.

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
* gasi wcześniejszy lokalny PocketBase z Compose i startuje go od nowa,
* aplikuje `pocketbase/pb_migrations/` przez `migrate up`,
* instaluje zależności frontendu, jeśli brakuje `node_modules`,
* uruchamia Vite dev server na wskazanym porcie bez automatycznego przełączania na inny port,
* przy wyjściu z `./dev.sh` zatrzymuje też PocketBase.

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

PocketBase ma osobny panel administracyjny. To jest konto techniczne superusera, inne niż konto użytkownika HomeScore.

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

Start przez `./dev.sh` aplikuje migracje z `pocketbase/pb_migrations/`. Przy ręcznym `docker compose up -d pocketbase` uruchom jeszcze `docker compose exec pocketbase /pb/pocketbase migrate up`. Po etapie 4 panel powinien zawierać kolekcje `users`, `households`, `household_members`, `rooms`, `task_categories`, `tasks`, `task_logs` i `weekly_goals`.

### Odtworzenie migracji od zera

Jeśli chcesz odtworzyć schemat od pustego stanu lokalnie:

1. Zatrzymaj PocketBase:

```bash
docker compose down
```

2. Usuń albo przenieś lokalne dane dev:

```bash
rm -rf pocketbase/pb_data
mkdir -p pocketbase/pb_data
```

3. Uruchom usługę ponownie:

```bash
docker compose up -d pocketbase
```

4. Wymuś migracje ręcznie i sprawdź kolekcje.

`./dev.sh` robi ten krok automatycznie. Samo `docker compose up -d pocketbase` nie aplikuje migracji:

```bash
docker compose exec pocketbase /pb/pocketbase migrate up
```

Po tym kroku admin UI pod `http://localhost:8090/_/` powinien zawierać kolekcje `users`, `households`, `household_members`, `rooms`, `task_categories`, `tasks`, `task_logs` i `weekly_goals`.

### Użytkownicy HomeScore

Konta użytkowników aplikacji tworzy się ręcznie w panelu PocketBase:

1. Zaloguj się jako superuser pod `http://localhost:8090/_/`.
2. Wejdź w kolekcję `users`.
3. Utwórz rekord użytkownika z emailem, hasłem i opcjonalnym polem `name`.
4. Zaloguj się tym emailem i hasłem w frontendzie HomeScore.

Jeśli użytkownik nie ma jeszcze gospodarstwa, frontend pokaże ekran utworzenia pierwszego gospodarstwa. Osoba, która je utworzy, dostaje rolę `owner` w `household_members`.

Checkbox `Zapamiętaj logowanie` zostawia sesję w przeglądarce po zamknięciu karty. Bez zaznaczenia sesja działa tylko w bieżącej karcie.

Dodanie kolejnej osoby w etapie 3 jest ręczne: superuser tworzy konto w `users`, a następnie rekord w `household_members` dla istniejącego gospodarstwa. Formularze zaproszeń i publiczna rejestracja nie są częścią tego etapu.

Etap 4 przygotowuje model danych i reguły dostępu, ale nie dodaje jeszcze ekranów CRUD dla `rooms`, `task_categories`, `tasks`, `task_logs` ani `weekly_goals`.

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

* `Ctrl+C` w `./dev.sh` zatrzymuje frontend i PocketBase.
* Jeśli PocketBase był uruchomiony ręcznie poza `./dev.sh`, zatrzymasz go osobno:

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
docker compose exec pocketbase /pb/pocketbase migrate up
```

## Struktura

```text
frontend/      aplikacja React/Vite
pocketbase/    Dockerfile i lokalne dane PocketBase
docs/          specyfikacja produktu, roadmapa i notatki techniczne
dev.sh         główny skrypt dev dla WSL
```

## Trasy aplikacji

Etap 3 wprowadza chronione trasy. Etap 5 zastąpił placeholder katalogu zadań pełnym CRUD, a etap 6 zamienił `/` i `/historia` na realne widoki:

* `/` - Dzisiaj (lista aktywnych zadań + statusy + przycisk `Zrobione`)
* `/zalegle` - Zaległe (statusy `brak historii`, `warto zrobić`, `zaległe`, `mocno zaległe`, sekcja `Zbliżające się`, opcjonalnie `ok`)
* `/szybkie-punkty` - Szybkie punkty (aktywne zadania typu `Szybkie` ze statusem)
* `/pomieszczenia` - Pomieszczenia (placeholder, pełny widok w etapie 10; statusy zadań są już dostępne w Dzisiaj, Zaległe i katalogu)
* `/tydzien` - Tydzień (wynik, cel tygodniowy, punkty per użytkownik, podział kategorii, historia tygodnia)
* `/historia` - Historia (lista wykonań + filtry + usuwanie własnego wpisu)
* `/ustawienia` - Ustawienia
* `/ustawienia/zadania` - Katalog zadań (dodawanie, edycja, archiwizacja)
* `/ustawienia/pomieszczenia` - Zarządzanie słownikiem pomieszczeń
* `/ustawienia/kategorie` - Zarządzanie kategoriami zadań
