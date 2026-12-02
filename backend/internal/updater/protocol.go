package updater

import (
	"encoding/json"
	"errors"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"syscall"
	"time"
)

const (
	Mount      = "/updates"
	Repository = "Vencite/homescore"
	Image      = "ghcr.io/vencite/homescore"
	Protocol   = 1
	Interval   = 6 * time.Hour
)

var (
	versionPattern = regexp.MustCompile("^v(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)$")
	digestPattern  = regexp.MustCompile("^sha256:[a-f0-9]{64}$")
	idPattern      = regexp.MustCompile("^[a-f0-9]{24}$")
	commitPattern  = regexp.MustCompile("^[a-f0-9]{40}$")
)

type Candidate struct {
	Version string `json:"version"`
	Commit  string `json:"commit"`
	Digest  string `json:"digest"`
}

type Request struct {
	ID        string     `json:"id"`
	Action    string     `json:"action"`
	Candidate *Candidate `json:"candidate,omitempty"`
	Enabled   *bool      `json:"enabled,omitempty"`
}

func (r Request) valid() bool {
	if !idPattern.MatchString(r.ID) {
		return false
	}
	switch r.Action {
	case "check":
		return r.Candidate == nil && r.Enabled == nil
	case "install":
		return r.Candidate != nil && r.Candidate.valid() && r.Enabled == nil
	case "configure":
		return r.Candidate == nil && r.Enabled != nil
	default:
		return false
	}
}

func (c Candidate) valid() bool {
	return versionPattern.MatchString(c.Version) && commitPattern.MatchString(c.Commit) && digestPattern.MatchString(c.Digest)
}

type Operation struct {
	ID      string `json:"id"`
	Phase   string `json:"phase"`
	Message string `json:"message,omitempty"`
}

type Status struct {
	Protocol       int        `json:"protocol"`
	CurrentVersion string     `json:"currentVersion"`
	CurrentCommit  string     `json:"currentCommit"`
	Auto           bool       `json:"auto"`
	Checked        *time.Time `json:"checked"`
	Next           *time.Time `json:"next"`
	Available      *Candidate `json:"available"`
	Operation      *Operation `json:"operation"`
	CheckError     string     `json:"checkError,omitempty"`
	Online         bool       `json:"online"`
}

func (s Status) busy() bool {
	if s.Operation == nil {
		return false
	}
	switch s.Operation.Phase {
	case "succeeded", "failed", "rolled-back":
		return false
	}
	return true
}

func gated(dir string) bool {
	_, err := os.Lstat(filepath.Join(dir, "public", "maintenance"))
	return !errors.Is(err, os.ErrNotExist)
}

func Gated() bool { return gated(Mount) }

func read(path string, value any) error {
	file, err := os.OpenFile(path, os.O_RDONLY|syscall.O_NOFOLLOW|syscall.O_NONBLOCK, 0)
	if err != nil {
		return err
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil || !info.Mode().IsRegular() || info.Size() > 64<<10 {
		return errors.New("nieprawidłowy plik protokołu aktualizacji")
	}
	input := &io.LimitedReader{R: file, N: (64 << 10) + 1}
	dec := json.NewDecoder(input)
	dec.DisallowUnknownFields()
	if err := dec.Decode(value); err != nil {
		return err
	}
	if dec.Decode(new(any)) != io.EOF || input.N == 0 {
		return errors.New("nieprawidłowy JSON aktualizacji")
	}
	return nil
}

func syncDir(path string) error {
	dir, err := os.Open(path)
	if err != nil {
		return err
	}
	defer dir.Close()
	return dir.Sync()
}

func write(path string, mode os.FileMode, exclusive bool, value any) error {
	dir := filepath.Dir(path)
	f, err := os.CreateTemp(dir, ".update-")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	if err := errors.Join(json.NewEncoder(f).Encode(value), f.Chmod(mode), f.Sync(), f.Close()); err != nil {
		return err
	}
	if exclusive {
		err = os.Link(f.Name(), path)
	} else {
		err = os.Rename(f.Name(), path)
	}
	if err != nil {
		return err
	}
	return syncDir(dir)
}

func remove(path string) error {
	if err := os.Remove(path); err != nil && !errors.Is(err, os.ErrNotExist) {
		return err
	}
	return syncDir(filepath.Dir(path))
}
