package main

import (
	"bufio"
	"context"
	"errors"
	"fmt"
	"golang.org/x/sys/unix"
	"homescore/internal/auth"
	"io"
	"os"
	"strings"

	"homescore/internal/database"
	"homescore/internal/maintenance"
)

var errUsage = errors.New("usage: homescore recover-owner | backup DESTINATION | restore SOURCE | version | maintenance {backup manual|pre-update | rollback ID | space | unpin ID | lock COMMAND [ARGS...] | update-event STAGE}")

func command(ctx context.Context, ops *maintenance.Service, args []string) error {
	switch {
	case len(args) == 1 && args[0] == "recover-owner":
		return ops.WithLock(true, func() error {
			if _, err := os.Stat(ops.Database); err != nil {
				return err
			}
			password, err := readOwnerPassword(ctx)
			if err != nil {
				return err
			}
			db, err := database.Open(ctx, ops.Database)
			if err != nil {
				return err
			}
			defer db.Close()
			return (&auth.Service{DB: db}).RecoverOwner(ctx, password)
		})
	case len(args) == 1 && args[0] == "version":
		fmt.Println(ops.Version)
		return nil
	case len(args) == 2 && args[0] == "backup":
		return ops.WithLock(true, func() error {
			return database.BackupFile(ctx, ops.Database, args[1])
		})
	case len(args) == 2 && args[0] == "restore":
		return ops.Restore(ctx, args[1])
	case len(args) == 2 && args[0] == "maintenance" && args[1] == "space":
		return ops.DeploymentSpace()
	case len(args) >= 3 && args[0] == "maintenance":
		if args[1] == "lock" {
			return ops.RunLocked(ctx, args[2:])
		}
		if len(args) != 3 {
			return errUsage
		}
		switch args[1] {
		case "backup":
			kind := maintenance.Kind(args[2])
			if kind != maintenance.Manual && kind != maintenance.PreUpdate {
				return errUsage
			}
			backup, err := ops.Create(ctx, kind, true)
			if backup.ID != "" {
				fmt.Println(backup.ID)
			}
			return err
		case "rollback":
			return ops.Rollback(ctx, args[2])
		case "unpin":
			return ops.Unpin(args[2])
		case "update-event":
			return ops.RecordUpdate(args[2])
		}
	}
	return errUsage
}

func readOwnerPassword(ctx context.Context) (string, error) {
	fd := int(os.Stdin.Fd())
	state, err := unix.IoctlGetTermios(fd, unix.TCGETS)
	if err != nil {
		return "", errors.New("owner recovery requires an interactive terminal")
	}
	hidden := *state
	hidden.Lflag &^= unix.ECHO
	if err := unix.IoctlSetTermios(fd, unix.TCSETS, &hidden); err != nil {
		return "", err
	}
	defer unix.IoctlSetTermios(fd, unix.TCSETS, state)
	fmt.Fprint(os.Stderr, "New owner password: ")
	type result struct {
		password string
		err      error
	}
	input := make(chan result, 1)
	go func() {
		password, err := bufio.NewReader(io.LimitReader(os.Stdin, 74)).ReadString('\n')
		input <- result{strings.TrimSuffix(password, "\n"), err}
	}()
	defer fmt.Fprintln(os.Stderr)
	select {
	case line := <-input:
		return line.password, line.err
	case <-ctx.Done():
		return "", ctx.Err()
	}
}
