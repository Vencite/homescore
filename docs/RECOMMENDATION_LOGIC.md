# Logika rekomendacji

Rekomendacje HomeScore są deterministyczne, regułowe i testowalne. LLM nie wybiera zadań i nie jest wymagany do działania aplikacji.

Opcjonalne AI może kiedyś wyłącznie opisać gotową rekomendację naturalnym językiem.

## Statusy zadań

Planowane statusy:

* `brak historii`
* `ok`
* `zbliża się`
* `warto zrobić`
* `zaległe`
* `mocno zaległe`

Status jest liczony na podstawie:

* ostatniej daty wykonania,
* interwału zadania,
* typu zadania,
* ewentualnego priorytetu.

Przykład dla interwału 7 dni:

* 0-5 dni od wykonania: `ok`
* 6-7 dni: `zbliża się`
* 8-10 dni: `warto zrobić`
* 11-14 dni: `zaległe`
* 15+ dni: `mocno zaległe`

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
