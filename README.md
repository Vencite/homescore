# HomeScore

Prywatna aplikacja do dzielenia obowiązków domowych, zastępująca tygodniowy Google Sheets. Polski interfejs, wspólny katalog zadań, osobne wyniki domowników, historia i sugestie.

## Stan projektu

Przed reaktywacją: React 19, TypeScript, Vite, Tailwind, TanStack Query i PocketBase. Istnieją widoki zadań, historii, tygodnia, pomieszczeń, statystyk oraz rekomendacji. Aktualny kod to prototyp, nie gotowe wydanie 0.1.0.

## Kierunek 0.1.0

- Jeden samodzielny serwis w Dockerze: backend Go, SQLite w trwałym wolumenie i istniejący frontend React serwowany z tej samej aplikacji. Docelowo bez PocketBase i osobnego panelu bazy.
- Pierwsze uruchomienie i dodawanie domowników z interfejsu aplikacji; żadnych ręcznych operacji w bazie.
- Tydzień poniedziałek–niedziela, cel 20 pkt na osobę (konfigurowalny), osobno wynik ogólny i bez gotowania. Data wykonania niezależna od tygodnia rozliczeniowego.
- Wspólny katalog zadań cyklicznych i na żądanie; wielokrotne wykonania dozwolone, gdy są potrzebne. Szybki zapis jednorazowych obowiązków z własną nazwą i punktacją, bez zaśmiecania katalogu.
- Historia nie zmienia się po edycji katalogu. Sugestie deterministyczne według ostatniego wykonania, częstotliwości i potrzeb domu; bez LLM w logice biznesowej.
- Import dotychczasowych danych z arkusza oraz proste, uwierzytelnione API dla Hermesa; aplikacja jest jedynym źródłem prawdy.
- Minimalna liczba zależności, prosta struktura, mobile-first. Bez rozbudowanych frameworków, dodatkowych serwisów i zbędnych etapów planistycznych.

Zakres prac i kryteria odbioru: [GitHub Issues](https://github.com/Vencite/homescore/issues). Nie utrzymujemy osobnej roadmapy ani kopii specyfikacji w repozytorium.

## Obecne uruchomienie developerskie (przed zmianą backendu)

Wymagania: Docker Compose v2, Node.js, npm.

```bash
./dev.sh
```

Frontend: http://localhost:5173. PocketBase: http://localhost:8090; panel administracyjny: http://localhost:8090/_/. Obecny prototyp wymaga ręcznego utworzenia superusera i kont domowników w PocketBase; to ograniczenie ma zostać usunięte przed 0.1.0. Dane deweloperskie pozostają w nieśledzonym `pocketbase/pb_data/`. Nie usuwać ich bez kopii.

```bash
cd frontend
npm ci
npm run typecheck
npm run lint
npm run build
cd ..
docker compose config
```

## Struktura (obecnie)

- `frontend/` — interfejs, logika widoków i klient PocketBase.
- `pocketbase/` — Dockerfile i wersjonowane migracje prototypu.
- `dev.sh`, `docker-compose.yml` — lokalne uruchomienie.

Weryfikujemy build, podstawowe przepływy użytkownika i krytyczne reguły punktowania, autoryzacji oraz importu. Nie tworzymy rozbudowanej infrastruktury testowej bez potrzeby. Workflow wydawniczy pozostaje bez zmian do czasu przygotowania 0.1.0.

Pliki instrukcji i planów agentów (`AGENTS.md`, `DESIGN-clay.md`, `.superpowers/`, `docs/plans/`, `docs/superpowers/`) są lokalne i ignorowane przez Git.
