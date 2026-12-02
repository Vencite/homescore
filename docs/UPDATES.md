# Aktualizacje HomeScore

Instalacja produkcyjna używa prywatnego obrazu `ghcr.io/vencite/homescore@sha256:…` dla Linux amd64. Updater działa jako usługa systemd na hoście z lokalnym Docker Engine i Compose v2. Backend działa z UID/GID 65532. Dostęp do Dockera daje uprawnienia równoważne root, dlatego zaufany updater, jednostki i zamrożona konfiguracja Compose należą do root. Dwa podmontowania w aplikacji zawierają wyłącznie status do odczytu i kolejkę żądań. Ścieżki, repozytorium i argumenty Docker określa kod hosta.

## Jednorazowe przejście z `build: .`

Wymagania hosta to Linux amd64, rootful Docker pod `/var/run/docker.sock`, Compose v2, systemd i `jq`. Wskaż bieżący katalog Compose i **tę samą nazwę projektu**, którą pokazuje `docker compose ls`. Bieżący kontener musi działać i obsługiwać zweryfikowane kopie z #6. Zapisz dodatkową kopię ZIP i konfigurację na zaufanym nośniku przed pierwszą instalacją. Na hoście z niestandardowym Compose najpierw sprawdź port, strefę, env i identyfikatory zamontowanych wolumenów. Instalator przeznaczony jest dla jednej instancji z nazwanym wolumenem `/data` i osobnym nazwanym wolumenem lub katalogiem `/backups`.

1. Zaufany checkout przejrzyj i skompiluj na Linux amd64. Zainstaluj binarium jako root.

   ```bash
   (cd backend && CGO_ENABLED=0 go build -trimpath -o /tmp/homescore-updater ./cmd/homescore-updater)
   sudo install -o root -g root -m 0755 /tmp/homescore-updater /usr/local/sbin/homescore-updater
   sudo install -d -o root -g root -m 0700 /var/lib/homescore-updater
   ```

2. Zapisz wartości w trzech plikach tekstowych należących do root, z trybem `0600`. Możesz przygotować pliki przez `sudo install -m 0600 /dev/null /var/lib/homescore-updater/NAZWA` przy pierwszej instalacji, a następnie użyć `sudoedit`. Przechowuj po jednej wartości. Host wysyła poświadczenie wyłącznie do właściwej usługi wychodzącej po HTTPS. GHCR otrzymuje ograniczony token pobierania przez chronioną konfigurację Dockera w `/run`.

   | Nazwa | Wartość |
   | --- | --- |
   | `github-token` | Fine-grained PAT dla wyłącznie `Vencite/homescore`, z dostępem **Contents: Read-only** i domyślnym **Metadata: Read-only**. Służy do odczytu wydań, zasobów i referencji tagów. |
   | `ghcr-user` | Login konta mającego dostęp **Read** do prywatnego pakietu. |
   | `ghcr-token` | PAT **classic** z `read:packages`. Konto ma dostęp tylko do niezbędnych pakietów, najlepiej jest osobnym kontem z dostępem Read. Zakres classic obejmuje pakiety, do których konto ma dostęp, więc nie przypina tokenu do pojedynczego pakietu. |

   Ustaw daty wygaśnięcia i zaplanuj rotację. Przy rotacji zatrzymaj usługę po zakończeniu bieżącej operacji, wymień zawartość plików z zachowaniem `0600`, uruchom usługę i użyj **Sprawdź teraz**. Odwołaj poprzednie tokeny w GitHub. [Prywatność pakietu i dostęp](https://docs.github.com/en/packages/learn-github-packages/configuring-a-packages-access-control-and-visibility) · [Zakresy tokenów rejestru](https://docs.github.com/en/packages/learn-github-packages/about-permissions-for-github-packages)

3. Podłącz updater. Pierwsze uruchomienie instalatora odtwarza kontener z **tym samym** obrazem i dwoma katalogami updatera. Zaplanowane sprawdzanie rozpoczyna się od razu. Automatyczna instalacja jest początkowo włączona. Panel pojawi się w wydaniach zawierających tę wersję kodu.

   ```bash
   docker compose ls
   sudo ./ops/install-updater.sh /srv/homescore homescore
   systemctl status homescore-updater.service homescore-updater.timer
   sudo journalctl -u homescore-updater.service -n 40 --no-pager
   ```

Ustawienia pierwotnego Compose są zapisane w `/var/lib/homescore-updater/compose.json`; `image.json` zawiera aktywne przypięcie. Po migracji zarządzaj instancją z tymi dwoma plikami, np. `sudo docker compose --project-directory /var/lib/homescore-updater -p homescore -f /var/lib/homescore-updater/compose.json -f /var/lib/homescore-updater/image.json ps`. Aktualizacja konfiguracji (np. portu) wymaga wstrzymania updatera po zakończeniu operacji, sprawdzenia nowego prywatnego pliku i odtworzenia serwisu z dotychczasowym pinem. Pierwotne `docker compose up --build` pozostaje ścieżką developerską.

## Eksploatacja i odzyskiwanie

- **Ustawienia → Aktualizacje** pokazują wersję działającego buildu oraz stan hosta. **Sprawdź teraz** służy wyłącznie do odczytu GitHub Releases. **Zaktualizuj teraz** potwierdza jedną konkretną wersję i działa również przy wyłączonej automatycznej instalacji. Host sprawdza kolejkę co trzy sekundy, a planowany odczyt wykonuje co sześć godzin. Ręczne sprawdzenie odświeża termin kolejnego odczytu.
- Po potwierdzeniu źródła obrazu, digestu, platformy i rezerwy miejsca updater synchronizuje się z blokadą konserwacji, zamyka wejście HTTP i łagodnie zatrzymuje aplikację. Tworzy przypiętą kopię poleceniem HomeScore pod blokadą z #6. Następnie nowy obraz startuje na tym samym wolumenie. Wewnętrzny HTTP sprawdza rzeczywistą wersję, commit, SQLite i frontend. Dopiero po trwałym zatwierdzeniu host przywraca ruch. W trakcie zmiany obrazu wstrzymaj własne operacje administracyjne na wolumenie i ręczne polecenia Compose.
- Niepowodzenie instalacji zatrzymuje nowy obraz, odtwarza zweryfikowany snapshot z niezmienionym schematem, sesjami i tokenami, a następnie sprawdza poprzedni obraz. Trwały etap zapisany poza kontenerem rozróżnia odzyskiwanie przed zatwierdzeniem od dokończenia operacji po zatwierdzeniu. Nieudany digest wymaga ręcznego ponowienia albo nowego wydania. Kopia pozostaje dostępna według retencji. Podczas rollbacku migrowana baza i pliki boczne trafiają do prywatnego `/data/.homescore-failed-ID_KOPII`. Po diagnozie właściciel może zachować je poza hostem lub usunąć ten konkretny katalog.
- Jeżeli rollback zatrzyma się na `recovery-required`, sprawdź dziennik usługi, prywatny `transaction.json`, stan Compose, wolne miejsce, dostępność starego obrazu i przypiętej kopii. Zachowaj wszystkie te dane. Po usunięciu przyczyny wznów istniejącą transakcję, np. jako root poniższymi poleceniami. W fazie `reverted` host tylko uruchamia i sprawdza stary obraz, ponieważ ruch mógł już zostać przyjęty. W fazie `committed` kończy zatwierdzone wdrożenie bez odtwarzania danych.

  ```bash
  systemctl stop homescore-updater.timer homescore-updater.service
  cd /var/lib/homescore-updater
  jq '{ID,Phase,Backup,Previous,Target,Failure}' transaction.json
  tmp=$(mktemp public/.resume-XXXXXX)
  jq '.operation.phase = "rollback" | .operation.message = "Wznowiono odzyskiwanie."' public/status.json > "$tmp"
  chmod 0644 "$tmp"
  mv -f "$tmp" public/status.json
  systemctl start homescore-updater.timer homescore-updater.service
  ```

Jeżeli wznowienie nie pomaga, zostaw usługę zatrzymaną, zachowaj dane i skorzystaj z procedury [ręcznego odtworzenia na świeżej instancji](../README.md#odtworzenie-na-świeżej-instancji). Polecenie `maintenance rollback ID` jest przeznaczone dla operatora z zatrzymanym serwerem i przypiętym snapshotem. Jego ręczne uruchomienie nadpisuje aktywną bazę. Zachowaj istniejące pliki przed ręczną operacją.

**Wyłączenie i usunięcie.** Wyłączenie auto-update w UI zachowuje sprawdzanie i ręczne wdrożenie. Aby wstrzymać cały updater, po zakończeniu transakcji wykonaj `sudo systemctl disable --now homescore-updater.timer` i `sudo systemctl stop homescore-updater.service`. HomeScore dalej korzysta z ostatniego obrazu. Przy usuwaniu odwołaj tokeny, usuń ich trzy pliki oraz jednostki, plik `/etc/homescore-updater` i binarium, po czym wykonaj `sudo systemctl daemon-reload`. Zachowaj oba pliki Compose i katalogi montowane aż do przeniesienia ich konfiguracji lub odtworzenia serwisu bez bindów updatera.

## Wydawanie z GitHub Actions

W **Settings → Actions → General** włącz GitHub-hosted Actions dla prywatnego repo i pozostaw domyślne uprawnienia workflow tylko do odczytu. CI na push/PR testuje Go, kontrakt API, frontend, Docker i cykl zmiany obrazu na syntetycznych wolumenach. Przed pierwszym wydaniem sprawdź dostęp pakietu w **Packages → HomeScore → Package settings**. Wymagana jest widoczność **Private**, połączenie z `Vencite/homescore` i dostęp Actions z tego repo. GHCR domyślnie tworzy prywatny pakiet przy pierwszym pushu. Workflow sprawdza metadane prywatnego pakietu przed i po publikacji, odmowę anonimowego pobrania i pobranie po digescie tokenem Actions z tego repozytorium. Sprawdza też etykietę źródła obrazu. Pole `repository` w odpowiedzi GitHub Packages REST jest opcjonalne. Jeżeli API zwróci inne repozytorium, workflow przerwie publikację. Ustawienie **Repository source** potwierdź w panelu pakietu, a skuteczny dostęp repozytorium do pakietu potwierdza próba Release. [Schemat GitHub Packages REST](https://github.com/github/rest-api-description/blob/main/descriptions/api.github.com/api.github.com.json)

Jeśli pierwsza próba pozostawi pakiet bez połączenia, otwórz **Packages → HomeScore**, wybierz **Connect repository → Vencite/homescore**, a w **Package settings → Manage Actions access** dodaj repozytorium z uprawnieniem **Write**, jeśli pakiet nie dziedziczy dostępu. Zachowaj **Private** i uruchom próbę ponownie. [Konfiguracja widoczności i dostępu](https://docs.github.com/en/packages/learn-github-packages/configuring-a-packages-access-control-and-visibility)

Przygotuj i przejrzyj zmiany na main, zależności oraz workflow, wybierz nową wersję i określ minimalną wersję aplikacji w `ops/release-manifest.sh`. Podniesienie wymagań zatrzymuje starszego klienta z informacją o wersji pośredniej. Workflow wymaga aktualnego SHA main, braku istniejącej wersji i pozytywnego CI dla tego SHA.

```bash
# Próba CI i prywatnego GHCR z nieprodukcyjnym tagiem obrazu rehearsal-*
gh workflow run release.yml --ref main -f version=v0.2.0 -f publish=false
gh run list --workflow release.yml

# Wykonuje właściciel po osobnej decyzji o wydaniu
gh workflow run release.yml --ref main -f version=v0.2.0 -f publish=true
```

Próba nie tworzy taga Git ani GitHub Release. Na właściwym wydaniu workflow tworzy lokalnie manifest po wypchnięciu obrazu, zakłada tag wskazujący zweryfikowany commit, wypełnia wersję roboczą z changelogiem i publikuje ją po potwierdzeniu załącznika. Updater pomija drafty i prerelease. Kroki Actions korzystają z `GITHUB_TOKEN` i syntetycznych danych. Produkcja, SQLite, ZIP-y, logi, klucze i tokeny produkcyjne pozostają na hoście.

### Ręczne polecenia awaryjne dla wydawcy

Na zaufanej stacji użyj konta z uprawnieniami wydawcy, nowej wersji i dokładnego zweryfikowanego SHA. Zweryfikuj prywatność i powiązanie pakietu przed i po publikacji obrazu. Wykonaj test anonimowego pull w pustej konfiguracji Dockera oraz autoryzowany pull po digescie.

```bash
git fetch origin main
commit=$(git rev-parse origin/main)
test "$(git rev-parse HEAD)" = "$commit"
git status --porcelain
version=v0.2.0
image=ghcr.io/vencite/homescore
(cd backend && go test ./... && go build ./...)
(cd frontend && npm ci && npm run typecheck && npm run lint && npm test && npm run build)
docker compose config --quiet
bash ops/check-build-context.sh
bash ops/test-update-compose.sh
docker login ghcr.io
docker build --platform linux/amd64 --provenance=false --build-arg HOMESCORE_VERSION="$version" --build-arg HOMESCORE_COMMIT="$commit" \
  --label org.opencontainers.image.version="$version" --label org.opencontainers.image.revision="$commit" \
  --label org.opencontainers.image.source=https://github.com/Vencite/homescore -t "$image:$version" .
docker push "$image:$version"
# Wstaw digest zwrócony przez push i zweryfikowany przez pull poniżej.
digest=sha256:...
docker pull --platform linux/amd64 "$image@$digest"
docker run --rm "$image@$digest" version
bash ops/release-manifest.sh "$version" "$commit" "$digest" > /tmp/homescore-release.json
jq . /tmp/homescore-release.json
gh api repos/Vencite/homescore/git/refs -f ref="refs/tags/$version" -f sha="$commit"
gh release create "$version" /tmp/homescore-release.json --draft --verify-tag --generate-notes
gh release view "$version" --json isDraft,assets,tagName
gh release edit "$version" --draft=false --latest
```

Po awarii workflow sprawdź rzeczywiste zasoby. Jeśli obraz, tag Git i draft już istnieją i wskazują ten sam sprawdzony digest/commit, dokończ od brakującego kroku. Jeśli publikację trzeba rozpocząć ponownie, użyj kolejnej wolnej wersji. Przed usunięciem jakiegokolwiek nieudanego artefaktu potwierdź, że wydanie nadal jest draftem, porównaj SHA taga i identyfikator wersji pakietu z konkretnym przebiegiem i usuń tylko te własne, nieopublikowane artefakty w ustawieniach GitHub. Zachowaj działające wersje i wszystkie wdrożone digesty.

**Granica zaufania.** Digest zapewnia niezmienność konkretnego obrazu. Zaufanie do jego zawartości opiera się na przeglądzie kodu, Actions, zależności i wydania przez właściciela. Ogranicz dostęp do repozytorium i pakietu, stosuj 2FA. W razie przejęcia konta lub wydania zatrzymaj updater i odwołaj tokeny.
