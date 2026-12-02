package updater

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"syscall"
	"time"
)

var (
	projectPattern   = regexp.MustCompile("^[a-z0-9][a-z0-9_-]{0,62}$")
	containerPattern = regexp.MustCompile("^[a-f0-9]{12,64}$")
)

type docker struct {
	root, project string
	resolveRef    func(string) string
	readyTimeout  time.Duration
}

func (d docker) image(ref string) string {
	if d.resolveRef != nil {
		return d.resolveRef(ref)
	}
	return ref
}

func (d docker) run(ctx context.Context, limit time.Duration, input string, args ...string) (string, error) {
	ctx, cancel := context.WithTimeout(ctx, limit)
	defer cancel()
	p := exec.CommandContext(ctx, "/usr/bin/docker", append([]string{"--host", "unix:///var/run/docker.sock"}, args...)...)
	p.SysProcAttr = &syscall.SysProcAttr{Setpgid: true}
	p.Cancel = func() error {
		err := syscall.Kill(-p.Process.Pid, syscall.SIGKILL)
		if errors.Is(err, syscall.ESRCH) {
			return os.ErrProcessDone
		}
		return err
	}
	p.Env = []string{"PATH=/usr/bin:/bin", "HOME=" + d.root}
	p.Stdin = strings.NewReader(input)
	out, err := p.Output()
	if err != nil {
		// Docker failures can echo credentials, resolved environment or release URLs.
		return "", fmt.Errorf("Docker %s: %w", args[0], err)
	}
	return strings.TrimSpace(string(out)), nil
}

func (d docker) compose(ctx context.Context, limit time.Duration, ref string, args ...string) (string, error) {
	files := []string{"compose", "--project-directory", d.root, "--project-name", d.project, "--file", filepath.Join(d.root, "compose.json")}
	if ref != "" {
		// JSON string literals are also safe in the Compose override.
		path := filepath.Join(d.root, "image.json")
		override := map[string]any{"services": map[string]any{"homescore": map[string]string{"image": d.image(ref)}}}
		if err := write(path, 0600, false, override); err != nil {
			return "", err
		}
		files = append(files, "--file", path)
	}
	return d.run(ctx, limit, "", append(files, args...)...)
}

type instance struct {
	container  string
	imageID    string
	ref        string
	data       string
	backups    string
	dataSource string
}

func (d docker) inspect(ctx context.Context) (instance, error) {
	var value instance
	id, err := d.run(ctx, 5*time.Second, "", "ps", "-a", "-q", "--filter", "label=com.docker.compose.project="+d.project, "--filter", "label=com.docker.compose.service=homescore", "--filter", "label=com.docker.compose.oneoff=False")
	if err != nil || !containerPattern.MatchString(id) {
		return value, errors.New("nie znaleziono dokładnie jednego kontenera HomeScore w projekcie Compose")
	}
	out, err := d.run(ctx, 5*time.Second, "", "inspect", "--type", "container", id)
	if err != nil {
		return value, err
	}
	var rows []struct {
		Image  string
		Config struct {
			Image  string
			User   string
			Labels map[string]string
		}
		Mounts []struct{ Type, Name, Source, Destination string }
	}
	if json.Unmarshal([]byte(out), &rows) != nil || len(rows) != 1 {
		return value, errors.New("nieprawidłowa inspekcja HomeScore")
	}
	row := rows[0]
	if row.Config.User != "65532:65532" || row.Config.Labels["com.docker.compose.project"] != d.project || row.Config.Labels["com.docker.compose.service"] != "homescore" ||
		row.Config.Labels["com.docker.compose.oneoff"] != "False" || !digestPattern.MatchString(row.Image) {
		return value, errors.New("niezgodny kontener HomeScore")
	}
	value = instance{container: id, imageID: row.Image, ref: row.Config.Image}
	for _, m := range row.Mounts {
		switch m.Destination {
		case "/data":
			if m.Type == "volume" {
				value.data = m.Name
				value.dataSource = m.Source
			}
		case "/backups":
			value.backups = m.Source
		case "/var/run/docker.sock":
			return instance{}, errors.New("HomeScore ma niedozwolony dostęp do gniazda Docker")
		}
	}
	if value.data == "" || value.backups == "" {
		return instance{}, errors.New("brak trwałego wolumenu HomeScore")
	}
	return value, nil
}

func (d docker) current(ctx context.Context) (activeImage, error) {
	i, err := d.inspect(ctx)
	if err != nil {
		return activeImage{}, err
	}
	version, err := d.run(ctx, 5*time.Second, "", "exec", i.container, "homescore", "version")
	if err != nil || !validLocalVersion(version) {
		return activeImage{}, errors.New("nie można odczytać wersji uruchomionego HomeScore")
	}
	var commit string
	if info, err := d.probe(ctx, i.container, "/internal/ready"); err == nil {
		var report Candidate
		if json.Unmarshal([]byte(info), &report) == nil && report.Version == version && commitPattern.MatchString(report.Commit) {
			commit = report.Commit
		}
	}
	ref := i.ref
	if !strings.HasPrefix(ref, Image+"@") || !digestPattern.MatchString(strings.TrimPrefix(ref, Image+"@")) {
		ref = "homescore-rollback:" + d.project
	}
	return activeImage{ref, i.imageID, version, commit, i.data, i.backups, i.dataSource}, nil
}

func (d docker) pull(ctx context.Context, c Candidate) error {
	dir, err := os.MkdirTemp("/run/homescore-updater", "docker-auth-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(dir)
	// An explicit config prevents use of the host's default credentials.
	user, err := secret(filepath.Join(d.root, "ghcr-user"))
	if err != nil || !regexp.MustCompile("^[A-Za-z0-9-]{1,39}$").MatchString(user) {
		return errors.New("brak poprawnego loginu GHCR")
	}
	token, err := secret(filepath.Join(d.root, "ghcr-token"))
	if err != nil {
		return errors.New("brak prywatnego tokenu GHCR")
	}
	// Supply both basic-auth values through a protected Docker config, never argv.
	if err := registryAuth(dir, user, token); err != nil {
		return err
	}
	if _, err := d.run(ctx, 10*time.Minute, "", "--config", dir, "pull", "--platform", "linux/amd64", c.ref()); err != nil {
		return errors.New("nie udało się pobrać obrazu GHCR; sprawdź dostęp read:packages, miejsce i sieć")
	}
	out, err := d.run(ctx, 10*time.Second, "", "image", "inspect", "--format", `{{.Os}}/{{.Architecture}} {{index .Config.Labels "org.opencontainers.image.version"}} {{index .Config.Labels "org.opencontainers.image.revision"}} {{index .Config.Labels "org.opencontainers.image.source"}} {{json .RepoDigests}}`, c.ref())
	imageInfo := strings.SplitN(out, " ", 5)
	if err != nil || len(imageInfo) != 5 || imageInfo[0] != "linux/amd64" || imageInfo[1] != c.Version || imageInfo[2] != c.Commit || imageInfo[3] != "https://github.com/"+Repository {
		return errors.New("pobrany obraz ma niezgodną wersję, commit, źródło lub platformę")
	}
	var digests []string
	if json.Unmarshal([]byte(imageInfo[4]), &digests) != nil {
		return errors.New("nie można potwierdzić digestu obrazu")
	}
	for _, digest := range digests {
		if digest == c.ref() {
			return nil
		}
	}
	return errors.New("digest obrazu nie zgadza się z manifestem")
}

func registryAuth(dir, user, token string) error {
	return write(filepath.Join(dir, "config.json"), 0600, false, map[string]any{
		"auths": map[string]any{"ghcr.io": map[string]string{"auth": base64.StdEncoding.EncodeToString([]byte(user + ":" + token))}},
	})
}

func (d docker) space(ctx context.Context, c Candidate) error {
	if _, err := d.tool(ctx, c.ref(), "maintenance", "space"); err != nil {
		return errors.New("nie udało się potwierdzić wolnego miejsca na kopię, migrację i rollback")
	}
	return nil
}

func (d docker) pin(old activeImage) error {
	if strings.HasPrefix(old.Ref, Image+"@") {
		id, err := d.run(context.Background(), 10*time.Second, "", "image", "inspect", "--format", "{{.Id}}", old.Ref)
		if err != nil || id != old.ID {
			return errors.New("poprzedni digest obrazu nie jest dostępny lokalnie")
		}
		return nil
	}
	_, err := d.run(context.Background(), 10*time.Second, "", "image", "tag", old.ID, old.Ref)
	return err
}

func (d docker) quiesce(ctx context.Context, old activeImage, action func() error) error {
	if !filepath.IsAbs(old.DataSource) {
		return errors.New("brak lokalnego źródła wolumenu danych")
	}
	lock, err := os.OpenFile(filepath.Join(old.DataSource, ".homescore-maintenance.lock"), os.O_RDONLY|syscall.O_NOFOLLOW|syscall.O_NONBLOCK, 0)
	if err != nil {
		return errors.New("nie można otworzyć blokady konserwacji instalacji")
	}
	defer lock.Close()
	if info, err := lock.Stat(); err != nil || !info.Mode().IsRegular() {
		return errors.New("nieprawidłowy plik blokady konserwacji")
	}
	if err := syscall.Flock(int(lock.Fd()), syscall.LOCK_EX|syscall.LOCK_NB); err != nil {
		return errors.New("trwa inna operacja konserwacyjna; spróbuj ponownie")
	}
	if ctx.Err() != nil {
		return ctx.Err()
	}
	return action()
}

func (d docker) clearTool(ctx context.Context) error {
	name := "homescore-updater-tool-" + d.project
	id, err := d.run(ctx, 5*time.Second, "", "ps", "-aq", "--filter", "name=^/"+name+"$", "--filter", "label=io.homescore.updater="+d.project, "--filter", "label=com.docker.compose.project="+d.project, "--filter", "label=com.docker.compose.oneoff=True")
	if err != nil || id == "" {
		return err
	}
	if !containerPattern.MatchString(id) {
		return errors.New("nieprawidłowy kontener pomocniczy aktualizacji")
	}
	_, err = d.run(ctx, 15*time.Second, "", "rm", "-f", id)
	return err
}

func (d docker) stop(ctx context.Context) error {
	if err := d.clearTool(ctx); err != nil {
		return err
	}
	_, err := d.compose(ctx, 45*time.Second, "", "stop", "--timeout", "15", "homescore")
	return err
}

func (d docker) start(ctx context.Context, ref string) error {
	_, err := d.compose(ctx, 45*time.Second, ref, "up", "--detach", "--no-deps", "--pull", "never", "--no-build", "homescore")
	return err
}

func (d docker) tool(ctx context.Context, ref string, args ...string) (string, error) {
	if err := d.clearTool(ctx); err != nil {
		return "", err
	}
	// The separate override avoids changing the effective deployment pin.
	path := filepath.Join(d.root, "tool.json")
	if err := write(path, 0600, false, map[string]any{"services": map[string]any{"homescore": map[string]any{"image": d.image(ref), "restart": "no"}}}); err != nil {
		return "", err
	}
	argv := []string{"compose", "--project-directory", d.root, "--project-name", d.project, "--file", filepath.Join(d.root, "compose.json"), "--file", path, "run", "--rm", "--no-deps", "--pull", "never", "--name", "homescore-updater-tool-" + d.project, "--label", "io.homescore.updater=" + d.project, "-T", "homescore"}
	return d.run(ctx, 10*time.Minute, "", append(argv, args...)...)
}

func (d docker) probe(ctx context.Context, container, path string) (string, error) {
	return d.run(ctx, 5*time.Second, "", "exec", container, "wget", "-T", "3", "-qO-", "http://127.0.0.1:8080"+path)
}

func (d docker) ready(ctx context.Context, old activeImage, target Candidate) error {
	timeout := d.readyTimeout
	if timeout == 0 {
		timeout = 60 * time.Second
	}
	ctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()
	for ctx.Err() == nil {
		i, err := d.inspect(ctx)
		if err == nil && i.data == old.DataVolume && i.dataSource == old.DataSource && i.backups == old.BackupSource {
			if target.Version != "" && i.ref == d.image(target.ref()) || target.Version == "" && i.imageID == old.ID {
				if d.healthy(ctx, i.container, old, target) {
					return nil
				}
			}
		}
		select {
		case <-ctx.Done():
		case <-time.After(2 * time.Second):
		}
	}
	return errors.New("HomeScore nie przeszedł sprawdzenia wersji, SQLite i frontendu")
}

func (d docker) healthy(ctx context.Context, container string, old activeImage, target Candidate) bool {
	if target.Version != "" || old.Commit != "" {
		if target.Version == "" {
			target.Version, target.Commit = old.Version, old.Commit
		}
		body, err := d.probe(ctx, container, "/internal/ready")
		var result Candidate
		if err != nil || json.Unmarshal([]byte(body), &result) != nil || result.Version != target.Version || result.Commit != target.Commit {
			return false
		}
		html, err := d.probe(ctx, container, "/internal/frontend")
		return err == nil && strings.Contains(html, `id="root"`)
	}
	version, err := d.run(ctx, 5*time.Second, "", "exec", container, "homescore", "version")
	if err != nil || version != old.Version {
		return false
	}
	html, err := d.probe(ctx, container, "/")
	if err != nil || !strings.Contains(html, `id="root"`) {
		return false
	}
	body, err := d.probe(ctx, container, "/api/session")
	return err == nil && json.Valid([]byte(body))
}
