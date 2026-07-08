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

Planowany scoring może brać pod uwagę:

* ile dni zadanie jest po terminie,
* ile punktów daje zadanie,
* czy zadanie jest szybkie,
* czy zadanie jest duże,
* czy pomieszczenie ma dużo zaległości,
* czy zadanie nie było nigdy robione,
* ile punktów brakuje do celu tygodniowego.

## Tryby rekomendacji

Planowane tryby:

* `mam 5 minut`
* `mam 15 minut`
* `mam 30 minut`
* `chcę nabić punkty`
* `chcę ogarnąć najbardziej zaniedbane`
* `chcę jedno większe zadanie`
* `weekend`

## Przykładowe reguły

* Tryb `mam 5 minut` premiuje zadania typu `quick`.
* Tryb `chcę nabić punkty` premiuje wysoki stosunek punktów do czasu.
* Tryb `chcę ogarnąć najbardziej zaniedbane` premiuje pomieszczenia z dużą liczbą zaległości.
* Zadania bez historii dostają premię, żeby nie znikały z kolejki.
* Zadania mocno zaległe mają wyższy priorytet niż zadania dopiero zbliżające się do terminu.

Szczegółowe progi i wagi powinny trafić do testowalnych funkcji w etapie rekomendacji.
