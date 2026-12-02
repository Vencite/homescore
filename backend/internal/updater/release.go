package updater

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"time"
)

type Manifest struct {
	Candidate
	Format        int      `json:"format"`
	Image         string   `json:"image"`
	Platforms     []string `json:"platforms"`
	MinUpdater    int      `json:"minUpdater"`
	Migration     string   `json:"migration"`
	MinAppVersion string   `json:"minAppVersion"`
}

func compare(a, b string) int {
	parts := func(v string) []string {
		return strings.Split(strings.TrimPrefix(strings.SplitN(v, "-", 2)[0], "v"), ".")
	}
	x, y := parts(a), parts(b)
	for i := range x {
		if i >= len(y) {
			return 1
		}
		if len(x[i]) != len(y[i]) {
			return len(x[i]) - len(y[i])
		}
		if n := strings.Compare(x[i], y[i]); n != 0 {
			return n
		}
	}
	if len(x) != len(y) {
		return len(x) - len(y)
	}
	if strings.Contains(a, "-") != strings.Contains(b, "-") {
		if strings.Contains(a, "-") {
			return -1
		}
		return 1
	}
	return 0
}

type releases struct {
	base       string
	client     *http.Client
	token      string
	retryAfter time.Duration
}

func github(root string) (*releases, error) {
	token, err := secret(filepath.Join(root, "github-token"))
	if err != nil {
		return nil, errors.New("brak prywatnego tokenu GitHub Releases")
	}
	return &releases{base: "https://api.github.com", token: token, client: &http.Client{Timeout: 12 * time.Second, CheckRedirect: func(r *http.Request, via []*http.Request) error {
		if len(via) != 1 || r.URL.Scheme != "https" || r.URL.Host != "release-assets.githubusercontent.com" && r.URL.Host != "objects.githubusercontent.com" || via[0].Header.Get("Accept") != "application/octet-stream" {
			return http.ErrUseLastResponse
		}
		r.Header.Del("Authorization")
		return nil
	}}}, nil
}

func secret(path string) (string, error) {
	info, err := os.Lstat(path)
	if err != nil || !info.Mode().IsRegular() || info.Mode().Perm()&0077 != 0 || info.Size() > 4096 {
		return "", errors.New("nieprawidłowy plik poświadczenia")
	}
	data, err := os.ReadFile(path)
	value := strings.TrimSpace(string(data))
	if err != nil || value == "" || strings.ContainsAny(value, "\r\n") {
		return "", errors.New("nieprawidłowe poświadczenie")
	}
	return value, nil
}

func (g *releases) get(ctx context.Context, path, accept string, result any) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, g.base+"/repos/"+Repository+path, nil)
	if err != nil {
		return err
	}
	req.Header.Set("Accept", accept)
	req.Header.Set("Authorization", "Bearer "+g.token)
	res, err := g.client.Do(req)
	if err != nil {
		return errors.New("nie można połączyć się z GitHub Releases")
	}
	defer res.Body.Close()
	switch res.StatusCode {
	case 200:
		input := &io.LimitedReader{R: res.Body, N: 2 << 20}
		dec := json.NewDecoder(input)
		if dec.Decode(result) != nil || dec.Decode(new(any)) != io.EOF || input.N == 0 {
			return errors.New("nieprawidłowe dane z GitHub Releases")
		}
		return nil
	case 401, 403, 429:
		if res.StatusCode == 429 || res.Header.Get("X-RateLimit-Remaining") == "0" || res.Header.Get("Retry-After") != "" {
			g.retryAfter = 15 * time.Minute
			if seconds, e := strconv.Atoi(res.Header.Get("Retry-After")); e == nil && seconds > 0 && seconds <= 21600 {
				g.retryAfter = max(g.retryAfter, time.Duration(seconds)*time.Second)
			}
			if epoch, e := strconv.ParseInt(res.Header.Get("X-RateLimit-Reset"), 10, 64); e == nil {
				g.retryAfter = max(g.retryAfter, min(6*time.Hour, time.Until(time.Unix(epoch, 0))))
			}
			return errors.New("GitHub ograniczył liczbę zapytań")
		}
		return errors.New("GitHub odrzucił token. Sprawdź uprawnienia i ważność")
	case 404:
		return errors.New("wydanie lub prywatne repozytorium jest niedostępne")
	default:
		return fmt.Errorf("GitHub Releases odpowiedział HTTP %d", res.StatusCode)
	}
}

func (g *releases) latest(ctx context.Context, current, platform string) (*Candidate, error) {
	var all []releaseItem
	for page := 1; page <= 10; page++ {
		var list []releaseItem
		if err := g.get(ctx, fmt.Sprintf("/releases?per_page=30&page=%d", page), "application/vnd.github+json", &list); err != nil {
			return nil, err
		}
		all = append(all, list...)
		if len(list) < 30 {
			return g.selectRelease(ctx, current, platform, all)
		}
	}
	return nil, errors.New("lista wydań przekracza limit sprawdzenia")
}

type releaseItem = struct {
	Tag        string `json:"tag_name"`
	Draft      bool
	Prerelease bool
	Assets     []struct {
		Name string
		ID   int64
	}
}

func (g *releases) selectRelease(ctx context.Context, current, platform string, list []releaseItem) (*Candidate, error) {
	slices.SortFunc(list, func(a, b releaseItem) int { return compare(b.Tag, a.Tag) })
	for _, release := range list {
		if release.Draft || release.Prerelease || !versionPattern.MatchString(release.Tag) || compare(release.Tag, current) <= 0 {
			continue
		}
		var asset int64
		for _, file := range release.Assets {
			if file.Name == "homescore-release.json" && file.ID > 0 {
				if asset != 0 {
					return nil, errors.New("wydanie zawiera kilka manifestów")
				}
				asset = file.ID
			}
		}
		if asset == 0 {
			return nil, errors.New("wydanie nie zawiera manifestu HomeScore")
		}
		var m Manifest
		if err := g.get(ctx, fmt.Sprintf("/releases/assets/%d", asset), "application/octet-stream", &m); err != nil {
			return nil, err
		}
		if m.Format != 1 || !m.Candidate.valid() || m.Version != release.Tag || m.Image != Image ||
			m.MinUpdater < 1 || !versionPattern.MatchString(m.MinAppVersion) || m.Migration != "sqlite-backup" {
			return nil, errors.New("manifest wydania jest nieprawidłowy")
		}
		if m.MinUpdater > Protocol {
			return nil, errors.New("wydanie wymaga nowszego updatera hosta")
		}
		if !slices.Contains(m.Platforms, platform) {
			return nil, errors.New("wydanie nie obsługuje platformy hosta")
		}
		if compare(current, m.MinAppVersion) < 0 {
			return nil, fmt.Errorf("najpierw zainstaluj wersję %s", m.MinAppVersion)
		}
		var ref struct{ Object struct{ Type, Sha string } }
		if err := g.get(ctx, "/git/ref/tags/"+release.Tag, "application/vnd.github+json", &ref); err != nil {
			return nil, err
		}
		if ref.Object.Type != "commit" || ref.Object.Sha != m.Commit {
			return nil, errors.New("commit manifestu nie odpowiada tagowi wydania")
		}
		return &m.Candidate, nil
	}
	return nil, nil
}
