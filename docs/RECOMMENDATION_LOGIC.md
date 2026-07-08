# Logika rekomendacji

Rekomendacje HomeScore są deterministyczne, regułowe i testowalne. LLM nie wybiera zadań i nie jest wymagany do działania aplikacji.

Opcjonalne AI może kiedyś wyłącznie opisać gotową rekomendację naturalnym językiem.

## Statusy zadań

Statusy zadań są zaimplementowane w etapie 8 jako funkcje deterministyczne w `frontend/src/lib/taskStatus.ts`. To NIE są rekomendacje — to label liczony z daty i interwału, używany do sortowania i do widoku `/zalegle`.

Statusy:

* `brak historii` (no_history)
* `ok`
* `zbliża się` (soon)
* `warto zrobić` (should_do)
* `zaległe` (overdue)
* `mocno zaległe` (very_overdue)
* `na żądanie` (on_demand)

Status `na żądanie` dotyczy zadań z `cadence_type = on_demand`. Takie zadanie nie ma interwału, nigdy nie staje się zaległe i ma neutralny status — jest dostępne do wykonania, ale nie pojawia się w widoku `/zalegle`.

Status jest liczony na podstawie:

* ostatniej daty wykonania (`task_logs.completed_at`, najnowszy wpis),
* interwału zadania (`interval_days`),
* typu zadania i priorytetu wpływają wyłącznie na sortowanie pilności, NIE na sam label.

Algorytm:

* Brak logu wykonania -> `brak historii` (wymaga uwagi, ale NIE jest traktowane jako zaległe).
* Liczba dni kalendarzowych od ostatniego wykonania (`differenceInCalendarDays` z `date-fns`), ujemne wartości (przyszłe daty) są zwijane do 0.
* Niepoprawny interwał (< 1) -> bezpieczny fallback `zbliża się` (soon), bez crashu.
* Progi dla `interval_days = i`:
  * `ok` gdy dni <= floor(i * 0.75)
  * `zbliża się` gdy dni <= i
  * `warto zrobić` gdy dni <= floor(i * 1.5)
  * `zaległe` gdy dni <= i * 2
  * `mocno zaległe` gdy dni > i * 2

Przykład dla interwału 7 dni:

* 0-5 dni od wykonania: `ok`
* 6-7 dni: `zbliża się`
* 8-10 dni: `warto zrobić`
* 11-14 dni: `zaległe`
* 15+ dni: `mocno zaległe`

Sortowanie pilności (od najpilniejszego): `mocno zaległe` > `zaległe` > `warto zrobić` > `brak historii` > `zbliża się` > `ok`. W obrębie tego samego statusu decyduje priorytet, potem liczba dni od wykonania, potem typ zadania (szybkie wyżej w szybkich listach), na końcu nazwa.

`urgencyScore` to liczona wartość używana tylko do sortowania (`weight * 1000 + priority * 10 + days + typeBoost`). Status sam w sobie pozostaje deterministycznym labelem, a nie rankingiem.

## Scoring rekomendacji

Etap 9 implementuje scoring w `frontend/src/lib/recommendations.ts`. Silnik jest czystą funkcją: przyjmuje zadania, statusy, logi i kontekst, zwraca posortowaną listę rekomendacji. Nie ma LLM, losowości ani zapisu — wynik liczony jest na żywo przy każdym renderze pulpitu.

Wspólne wagi statusu (`STATUS_BASE_WEIGHT`):

* `mocno zaległe`: 1000
* `zaległe`: 600
* `warto zrobić`: 400
* `brak historii`: 300
* `zbliża się`: 200
* `ok`: 100
* `na żądanie`: 50

Składowe oceny zadania:

* waga statusu (powyższa tabela),
* premia za punkty — `min(points, 50) * 2`,
* premia za zaległości pomieszczenia — `veryOverdue * 40 + overdue * 20 + noHistory * 10`, ograniczona do 300; przy co najmniej 3 zadaniach wymagających uwagi dodatkowo reason,
* wagi trybu (patrz niżej),
* kara za wykonanie dzisiaj — `-1500`, żeby nie powtarzać tego samego zadania w sesji.

Ostateczny score jest sprowadzany do `max(0, score)`. Lista sortowana jest po: score malejąco, pilności (`urgencyScore`) malejąco, punktach malejąco, nazwie rosnąco (`pl`).

Kontekst rekomendacji (`RecommendationContext`) zbiera: początek tygodnia, cel tygodniowy, bieżący wynik tygodnia, zaległości per pomieszczenie (`buildRoomBacklog`) oraz zbiór zadań wykonanych dzisiaj.

## Tryby rekomendacji

Siedem zaimplementowanych trybów na pulpicie:

* `mam 5 minut` — wpuszcza tylko zadania typu `quick`; kara dla `on_demand`, inaczej neutralne.
* `mam 15 minut` — lekka premia dla `quick` i dla `big` zaległych/mocno zaległych.
* `mam 30 minut` — premia dla `normal`, większa dla zaległych `big`, niewielka dla `quick`.
* `chcę nabić punkty` — gdy brakuje punktów do celu, premiuje min(points, brakuje) * 5; inaczej points * 2.
* `chcę ogarnąć najbardziej zaniedbane` — duża premia dla `very_overdue`, mniejsza dla `overdue` i `no_history`, kara dla `ok`.
* `chcę jedno większe zadanie` — premia dla `big`, mniejsza dla `seasonal`, jeszcze mniejsza dla `on_demand` z dużą punktacją, kara dla `quick`.
* `weekend` — premia dla `big`, `seasonal` i zaległych, kara dla `quick`.

## Powody rekomendacji

Każda rekomendacja niesie listę `reasons` pokazywaną jako chipy na karcie. Słownik powodów (polski): `mocno zaległe`, `zaległe`, `warto zrobić`, `brak historii`, `zadanie na żądanie`, `dużo punktów` (>= 5), `pomieszczenie ma dużo zaległości`, `szybkie zadanie`, `duże zadanie`, `sezonowe`, `brakuje punktów do celu`, `wykonane dzisiaj`.

## Sekcja pomieszczeń

`getRoomRecommendationSummary` agreguje per pomieszczenie: liczbę zadań aktywnych, wymagających uwagi, mocno zaległych, bez historii, szybkich oraz najwyżej ocenioną rekomendację. Pomieszczenia sortowane są od najbardziej zaniedbanych.
