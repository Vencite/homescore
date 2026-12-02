# HomeScore

Po ukończeniu zadania zapisz w commicie wyłącznie zmiany objęte zadaniem, wypchnij commit bezpośrednio do `origin/main` i potwierdź jego obecność na zdalnym `main` przed odpowiedzią. Jeśli bieżące polecenie użytkownika wskazuje inny sposób publikacji lub pracę lokalną, zastosuj to polecenie.

Po ukończeniu prac nad zgłoszeniem GitHub podanym przez użytkownika dodaj do zgłoszenia komentarz z podsumowaniem zmian, wynikiem weryfikacji i linkiem do commita. Następnie zamknij zgłoszenie jako ukończone i potwierdź jego stan przed odpowiedzią.

## Lokalne testy i CI

- Codzienne poprawki sprawdzaj najpierw lokalnie. Uruchom testy i build odpowiednie dla zmiany. Zmiany widoczne w UI sprawdź w lokalnej przeglądarce, a zmiany wdrożeniowe na izolowanym Compose, jeśli działa lokalny Docker. Podaj faktyczny zakres weryfikacji i ewentualne braki.
- Po adekwatnej weryfikacji lokalnej wypchnij poprawkę i potwierdź commit na zdalnym `main`. Na wynik GitHub Actions czekaj, jeśli wymaga tego zadanie, reguła repozytorium lub istotny test zależny od GitHuba.
- Przy zmianach workflow utrzymuj szybkie kontrole PR obejmujące testy Go, kontrakt API, lint i typecheck. Pełny cykl Docker z buildem obrazu, aktualizacją, rollbackiem i próbą pobrania z GHCR uruchamiaj na żądanie przed publicznym wydaniem lub w ramach diagnozy. Przed właściwą publikacją potwierdź wynik pełnej próby dla dokładnego SHA wydawanego commita.

## API i kryteria ukończenia

- Przed zmianą oceń wpływ na API. Zdolności biznesowe domyślnie udostępniaj przez istniejące REST `/api` lub rozszerz jego kontrakt. UI i integracje używają tej samej logiki domenowej, walidacji i autoryzacji.
- Dla każdej operacji określ dostęp: publiczny z uzasadnieniem, sesja domownika lub właściciela, Bearer z jawnym zakresem albo wyłącznie CLI/host. Bearer domyślnie odrzucaj. Sprawdzaj uprawnienia do zasobu, role, zakresy, `X-HomeScore-User` i cross-origin. Sekrety przyjmuj jako write-only z wyjątkiem jednorazowego wydania poświadczenia. Stosuj limity i minimalizuj dane.
- Zmiana czysto wizualna, mechanizm wewnętrzny lub operacja hostowa nie wymaga endpointu. Inne wyjątki dla funkcji biznesowych uzasadnij w zgłoszeniu i dokumentacji. Zachowuj kompatybilność klientów, stabilne kody i semantykę. Breaking change wymaga zgody właściciela, wersjonowania i planu migracji. Sprawdzaj skutki uboczne, współbieżność, ponawianie i idempotencję tam, gdzie mają znaczenie.
- W tej samej zmianie aktualizuj [OpenAPI](docs/openapi.yaml), [opis API](docs/API.md), implementację i testy. Uruchom `cd backend && go test ./...` oraz walidację OpenAPI opisaną w dokumentacji API. W odbiorze wymień zmienione operacje, dostęp, kompatybilność, wyjątki i zakres testów.
