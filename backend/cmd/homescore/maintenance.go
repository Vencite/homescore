package main

import (
	"context"
	"errors"
	"fmt"

	"homescore/internal/database"
	"homescore/internal/maintenance"
)

var errUsage = errors.New("usage: homescore backup DESTINATION | restore SOURCE | version | maintenance {backup manual|pre-update | rollback ID | space | unpin ID | lock COMMAND [ARGS...] | update-event STAGE}")

func command(ctx context.Context, ops *maintenance.Service, args []string) error {
	switch {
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
