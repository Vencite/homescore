package main

import (
	"context"
	"fmt"
	"os"
	"os/signal"
	"syscall"

	"homescore/internal/updater"
)

var version = "dev"
var commit = "dev"

func main() {
	if len(os.Args) == 2 && os.Args[1] == "--version" {
		fmt.Println(version, commit)
		return
	}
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
