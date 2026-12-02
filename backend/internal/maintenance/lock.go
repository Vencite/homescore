package maintenance

import (
	"context"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
)

var ErrBusy = errors.New("inna operacja konserwacyjna jest w toku")

const lockFD = "HOMESCORE_MAINTENANCE_FD"

func (s *Service) lock(shared, inherited bool) (*os.File, error) {
	path := filepath.Join(filepath.Dir(s.Database), ".homescore-maintenance.lock")
	if inherited && os.Getenv(lockFD) == "3" {
		file := os.NewFile(3, path)
		info, err := file.Stat()
		target, targetErr := os.Stat(path)
		if err != nil || targetErr != nil || !os.SameFile(info, target) {
			file.Close()
			return nil, errors.New("invalid inherited maintenance lock")
		}
		// Inherited descriptors refer to the same open file description as the parent.
		if err := syscall.Flock(3, syscall.LOCK_EX|syscall.LOCK_NB); err != nil {
			file.Close()
			return nil, lockError(err)
		}
		return file, nil
	}
	return flock(path, shared, true)
}

func flock(path string, shared, nonblocking bool) (*os.File, error) {
	file, err := os.OpenFile(path, os.O_CREATE|os.O_RDWR, 0600)
	if err != nil {
		return nil, err
	}
	mode := syscall.LOCK_EX
	if shared {
		mode = syscall.LOCK_SH
	}
	if nonblocking {
		mode |= syscall.LOCK_NB
	}
	if err := syscall.Flock(int(file.Fd()), mode); err != nil {
		file.Close()
		return nil, lockError(err)
	}
	return file, nil
}

func lockError(err error) error {
	if errors.Is(err, syscall.EWOULDBLOCK) {
		return ErrBusy
	}
	return err
}

func (s *Service) WithLock(inherited bool, action func() error) error {
	if err := os.MkdirAll(filepath.Dir(s.Database), 0700); err != nil {
		return err
	}
	lock, err := s.lock(false, inherited)
	if err != nil {
		return err
	}
	defer lock.Close()
	return action()
}

func (s *Service) RunLocked(ctx context.Context, args []string) error {
	if os.Getenv(lockFD) == "3" {
		return errors.New("maintenance lock cannot be nested")
	}
	if err := os.MkdirAll(filepath.Dir(s.Database), 0700); err != nil {
		return err
	}
	file, err := s.lock(false, false)
	if err != nil {
		return err
	}
	defer file.Close()

	cmd := exec.CommandContext(ctx, args[0], args[1:]...)
	cmd.Env = append(os.Environ(), lockFD+"=3")
	cmd.Stdin, cmd.Stdout, cmd.Stderr = os.Stdin, os.Stdout, os.Stderr
	cmd.ExtraFiles = []*os.File{file}
	if err := cmd.Run(); err != nil {
		return fmt.Errorf("maintenance command: %w", err)
	}
	return nil
}
