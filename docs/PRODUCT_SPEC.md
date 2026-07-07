# HomeScore - specyfikacja produktu

## Cel

HomeScore ma pomóc jednemu gospodarstwu domowemu utrzymywać porządek przez zadania, punkty, historię wykonania i proste rekomendacje. Aplikacja zastępuje prywatny arkusz sprzątania używany przez dwie osoby.

## Użytkownicy

Główni użytkownicy to Bartek i Martyna. Ich imiona mogą pojawić się w danych demo, ale logika aplikacji nie może ich hardcodować.

Model produktu zakłada:

* jedno gospodarstwo domowe jako podstawowy kontekst,
* wielu użytkowników,
* wspólne zadania,
* historię wykonań przypisaną do konkretnego użytkownika,
* możliwość dodania kolejnych użytkowników lub drugiego gospodarstwa bez przepisywania modelu danych.

## Problem

Arkusz pozwala wpisywać daty i punkty, ale nie pomaga aktywnie zdecydować, co warto zrobić. HomeScore ma pokazywać zaległości, statusy i sugestie, żeby aplikacja była narzędziem do utrzymania porządku, a nie tylko tabelą.

## Różnica względem arkusza

* Historia wykonania jest zapisywana jako zdarzenia, nie jako nadpisywane komórki.
* Zadania mają interwały i statusy.
* Punkty mogą być liczone tygodniowo i per użytkownik.
* Aplikacja może pokazywać, co dawno nie było zrobione.
* Rekomendacje są regułowe i testowalne.

## Główne mechaniki

### Zadania

Zadanie opisuje obowiązek domowy, jego pomieszczenie, kategorię, typ, liczbę punktów, interwał oraz aktywność.

### Punkty

Punkty są przypisane do zadania i zapisywane przy wykonaniu. Dzięki temu późniejsza zmiana punktów zadania nie zmienia historii.

### Historia

Każde wykonanie zadania tworzy wpis historii z datą, użytkownikiem, zadaniem, punktami i opcjonalną notatką.

### Interwały

Interwał mówi, po ilu dniach zadanie zaczyna wracać do kolejki. Interwał zasila statusy i rekomendacje.

### Statusy

Status zadania jest liczony deterministycznie na podstawie ostatniego wykonania, interwału, typu i ewentualnego priorytetu.

### Rekomendacje

Rekomendacje wskazują, co najlepiej zrobić teraz. Algorytm nie używa LLM do wyboru zadań.

### Tygodniowy cel

Gospodarstwo może mieć cel tygodniowy. Punkty z tygodnia pomagają pokazać postęp całego domu i użytkowników.
