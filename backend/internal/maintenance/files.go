package maintenance

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"os"
	"path/filepath"
	"strings"
	"syscall"
)

const mib = 1 << 20

func privateDirectory(path string) error {
	if err := os.MkdirAll(path, 0700); err != nil {
		return err
	}
	info, err := os.Lstat(path)
	if err != nil {
		return err
	}
	if !info.IsDir() || info.Mode().Perm() != 0700 {
		return errors.New("maintenance directory must be private (0700)")
	}
	return nil
}

func existsWithin(parent, child string) bool {
	relative, err := filepath.Rel(parent, child)
	return err == nil && relative != ".." && !strings.HasPrefix(relative, "../")
}

func (s *Service) prepare() error {
	database, err := filepath.EvalSymlinks(filepath.Dir(s.Database))
	if err != nil {
		return err
	}
	parent, err := filepath.EvalSymlinks(filepath.Dir(s.Directory))
	if err != nil {
		return err
	}
	directory := filepath.Join(parent, filepath.Base(s.Directory))
	if existsWithin(database, directory) || existsWithin(directory, database) {
		return errors.New("backup directory must be separate from the active data directory")
	}
	return privateDirectory(directory)
}

func readJSON(path string, value any) error {
	file, err := openRegular(path)
	if err != nil {
		return err
	}
	defer file.Close()
	return decodeJSON(file, value)
}

const maxJSON = 128 << 10

func decodeJSON(source io.Reader, value any) error {
	input := &io.LimitedReader{R: source, N: maxJSON + 1}
	decoder := json.NewDecoder(input)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(value); err != nil {
		return err
	}
	if decoder.Decode(new(any)) != io.EOF || input.N == 0 {
		return errors.New("invalid JSON file")
	}
	return nil
}

func writeJSON(path string, value any) error {
	dir := filepath.Dir(path)
	file, err := os.CreateTemp(dir, ".homescore-json-*")
	if err != nil {
		return err
	}
	defer os.Remove(file.Name())
	if err := errors.Join(json.NewEncoder(file).Encode(value), file.Sync(), file.Close()); err != nil {
		return err
	}
	if err := os.Rename(file.Name(), path); err != nil {
		return err
	}
	return syncDirectory(dir)
}

func syncDirectory(path string) error {
	dir, err := os.Open(path)
	if err != nil {
		return err
	}
	return errors.Join(dir.Sync(), dir.Close())
}

func openRegular(path string) (*os.File, error) {
	file, err := os.OpenFile(path, os.O_RDONLY|syscall.O_NOFOLLOW|syscall.O_NONBLOCK, 0)
	if err != nil {
		return nil, err
	}
	info, err := file.Stat()
	if err != nil || !info.Mode().IsRegular() {
		file.Close()
		return nil, errors.New("expected a regular file")
	}
	return file, nil
}

func checksum(file io.Reader) (string, error) {
	hash := sha256.New()
	_, err := io.Copy(hash, file)
	return hex.EncodeToString(hash.Sum(nil)), err
}

func freeSpace(path string) (uint64, error) {
	var stats syscall.Statfs_t
	if err := syscall.Statfs(path, &stats); err != nil {
		return 0, err
	}
	return stats.Bavail * uint64(stats.Bsize), nil
}
