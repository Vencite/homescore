package main

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"time"
	_ "time/tzdata"

	"homescore/internal/auth"
	"homescore/internal/completions"
	"homescore/internal/database"
	"homescore/internal/recommendations"
	"homescore/internal/scoring"
	"homescore/internal/tasks"
	"homescore/internal/web"
)

func main() {
	if err := run(); err != nil {
		slog.Error("HomeScore", "error", err)
		os.Exit(1)
	}
}

func run() error {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	data := env("HOMESCORE_DATA_DIR", "/data")
	path := filepath.Join(data, "homescore.sqlite")
	if len(os.Args) > 1 {
		if len(os.Args) != 3 {
			return errors.New("usage: homescore [backup DESTINATION | restore SOURCE]")
		}
		switch os.Args[1] {
		case "backup":
			return database.BackupFile(ctx, path, os.Args[2])
		case "restore":
			return database.Restore(ctx, path, os.Args[2])
		default:
			return errors.New("usage: homescore [backup DESTINATION | restore SOURCE]")
		}
	}
	location, err := time.LoadLocation(env("TZ", "Europe/Warsaw"))
	if err != nil {
		return err
	}
	port, err := strconv.Atoi(env("HOMESCORE_PORT", "8080"))
	if err != nil || port < 1 || port > 65535 {
		return errors.New("invalid HOMESCORE_PORT")
	}
	secure, err := strconv.ParseBool(env("HOMESCORE_SECURE_COOKIES", "false"))
	if err != nil {
		return fmt.Errorf("HOMESCORE_SECURE_COOKIES: %w", err)
	}
	assets := os.Getenv("HOMESCORE_WEB_DIR")
	if assets != "" {
		if _, err := os.Stat(filepath.Join(assets, "index.html")); err != nil {
			return err
		}
	}
	if err := os.MkdirAll(data, 0700); err != nil {
		return err
	}
	db, err := database.Open(ctx, path)
	if err != nil {
		return err
	}
	defer db.Close()
	server := &http.Server{
		Addr:              env("HOMESCORE_HOST", "0.0.0.0") + ":" + strconv.Itoa(port),
		Handler:           handler(db, location, secure, assets),
		ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 15 * time.Second, WriteTimeout: 30 * time.Second, IdleTimeout: 60 * time.Second,
	}
	shutdownDone := make(chan struct{})
	go func() {
		defer close(shutdownDone)
		<-ctx.Done()
		shutdown, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if err := server.Shutdown(shutdown); err != nil {
			slog.Error("graceful shutdown", "error", err)
			server.Close()
		}
	}()
	slog.Info("HomeScore listening", "address", server.Addr, "timezone", location.String())
	if err := server.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	<-shutdownDone
	return nil
}

func handler(db *sql.DB, location *time.Location, secure bool, assets string) http.Handler {
	mux := http.NewServeMux()
	session := &auth.Service{DB: db, SecureCookies: secure}
	session.Register(mux)
	catalog := tasks.Service{DB: db, Location: location}
	catalog.Register(mux, session.Require)
	completions.Service{DB: db, Location: location}.Register(mux, session.Require)
	scoring.Service{DB: db, Location: location}.Register(mux, session.Require)
	recommendations.Service{Location: location, Tasks: catalog}.Register(mux, session.Require)
	var frontend http.Handler = http.NotFoundHandler()
	if assets != "" {
		frontend = spa(assets)
	}
	protect := http.NewCrossOriginProtection()
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("Referrer-Policy", "same-origin")
		if r.URL.Path == "/api" || strings.HasPrefix(r.URL.Path, "/api/") {
			if protect.Check(r) != nil {
				web.WriteError(w, web.Error{Status: 403, Message: "Żądanie pochodzi z innej witryny."})
				return
			}
			web.ServeAPI(mux, w, r)
			return
		}
		frontend.ServeHTTP(w, r)
	})
}

func spa(directory string) http.Handler {
	files := http.Dir(directory)
	static := http.FileServer(files)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			w.Header().Set("Allow", "GET, HEAD")
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		if r.URL.Path != "/" {
			if file, err := files.Open(r.URL.Path); err == nil {
				info, err := file.Stat()
				file.Close()
				if err == nil && !info.IsDir() {
					static.ServeHTTP(w, r)
					return
				}
			}
			if filepath.Ext(r.URL.Path) != "" {
				http.NotFound(w, r)
				return
			}
		}
		w.Header().Set("Cache-Control", "no-cache")
		http.ServeFile(w, r, filepath.Join(directory, "index.html"))
	})
}

func env(key, defaultValue string) string {
	if value := os.Getenv(key); value != "" {
		return value
	}
	return defaultValue
}
