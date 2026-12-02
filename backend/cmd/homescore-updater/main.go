package main

import (
	"context"
	"fmt"
	"os"
	"os/signal"
	"syscall"

	"homescore/internal/updater"
)

func main() {
	if len(os.Args) != 3 {
		fmt.Fprintln(os.Stderr, "usage: homescore-updater STATE_DIRECTORY COMPOSE_PROJECT")
		os.Exit(2)
	}
	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()
	if err := updater.Run(ctx, os.Args[1], os.Args[2]); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
