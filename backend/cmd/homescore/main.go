package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net"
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
	"homescore/internal/catalog"
	"homescore/internal/completions"
	"homescore/internal/database"
	"homescore/internal/expenses"
	"homescore/internal/maintenance"
	"homescore/internal/notifications"
	"homescore/internal/push"
	"homescore/internal/recommendations"
	"homescore/internal/reminders"
	"homescore/internal/scoring"
	"homescore/internal/tasks"
	"homescore/internal/updater"
	"homescore/internal/web"
)

var version = "0.2.0-dev"
var buildCommit = "dev"

func main() {
	slog.SetDefault(slog.New(slog.NewJSONHandler(os.Stderr, nil)))
	if err := run(); err != nil {
		if len(os.Args) > 1 {
			fmt.Fprintln(os.Stderr, err)
		} else {
			slog.Error("HomeScore nie mógł kontynuować pracy", "module", "server", "operation_id", maintenance.NewID(), "error", err)
		}
		switch {
		case errors.Is(err, errUsage):
			os.Exit(2)
		case errors.Is(err, maintenance.ErrBusy):
			os.Exit(3)
		default:
			os.Exit(1)
		}
	}
}

func run() error {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	data, err := filepath.Abs(env("HOMESCORE_DATA_DIR", "/data"))
	if err != nil {
		return err
	}
	directory, err := filepath.Abs(env("HOMESCORE_BACKUP_DIR", data+"-backups"))
	if err != nil {
		return err
	}
	path := filepath.Join(data, "homescore.sqlite")
	ops := &maintenance.Service{Database: path, Directory: directory, Version: version}
	if len(os.Args) > 1 {
		return command(ctx, ops, os.Args[1:])
	}
	location, err := time.LoadLocation(env("TZ", "Europe/Warsaw"))
	if err != nil {
		return err
	}
	ops.Location = location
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
	devLogin, err := strconv.ParseBool(env("HOMESCORE_DEV_LOGIN", "false"))
	if err != nil {
		return fmt.Errorf("HOMESCORE_DEV_LOGIN: %w", err)
	}
	if devLogin && env("HOMESCORE_HOST", "0.0.0.0") != "127.0.0.1" && env("HOMESCORE_HOST", "0.0.0.0") != "localhost" {
		return errors.New("HOMESCORE_DEV_LOGIN requires HOMESCORE_HOST=127.0.0.1")
	}
	if err := ops.WithLock(false, func() error {
		var err error
		ops.DB, err = database.Open(ctx, path)
		return err
	}); err != nil {
		if !errors.Is(err, maintenance.ErrBusy) {
			ops.Record("error", "database", maintenance.NewID(), "Nie udało się otworzyć bazy lub wykonać migracji.")
		}
		return err
	}
	defer ops.DB.Close()
	scheduleCtx, stopSchedule := context.WithCancel(ctx)
	scheduleDone := make(chan struct{})
	go func() {
		defer close(scheduleDone)
		ops.RunScheduleWhile(scheduleCtx, func() bool { return !updater.Gated() })
	}()
	dueDone := make(chan struct{})
	go func() {
		defer close(dueDone)
		reminders.Service{DB: ops.DB, Location: location, Push: &push.Service{DB: ops.DB}}.
			RunDue(scheduleCtx, func() bool { return !updater.Gated() })
	}()
	eventsDone := make(chan struct{})
	go func() {
		defer close(eventsDone)
		householdEvents(ops.DB, location, &push.Service{DB: ops.DB}).Run(scheduleCtx, func() bool { return !updater.Gated() })
	}()
	defer func() {
		stopSchedule()
		<-scheduleDone
		<-dueDone
		<-eventsDone
	}()
	server := &http.Server{
		Addr:              env("HOMESCORE_HOST", "0.0.0.0") + ":" + strconv.Itoa(port),
		Handler:           handler(ops.DB, location, secure, assets, devLogin, ops),
		ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 15 * time.Second, WriteTimeout: 30 * time.Second, IdleTimeout: 60 * time.Second,
	}
	shutdownDone := make(chan struct{})
	go func() {
		defer close(shutdownDone)
		<-ctx.Done()
		shutdown, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if err := server.Shutdown(shutdown); err != nil {
			ops.Record("error", "server", maintenance.NewID(), "Zamykanie serwera przekroczyło limit czasu.")
			server.Close()
		}
	}()
	ops.Record("info", "server", maintenance.NewID(), "Uruchomiono HomeScore.")
	if err := server.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	<-shutdownDone
	ops.Record("info", "server", maintenance.NewID(), "Zatrzymano HomeScore.")
	return nil
}

func handler(db *sql.DB, location *time.Location, secure bool, assets string, devLogin bool, operations ...*maintenance.Service) http.Handler {
	mux := http.NewServeMux()
	registerRoutes(mux, db, location, secure, devLogin, operations...)
	var record func(string, string, string, string)
	if len(operations) > 0 {
		record = operations[0].Record
	}
	var frontend http.Handler = http.NotFoundHandler()
	if assets != "" {
		frontend = spa(assets)
	}
	protect := http.NewCrossOriginProtection()
	return web.Observe(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("Referrer-Policy", "same-origin")
		if r.URL.Path == "/password-reset" {
			w.Header().Set("Referrer-Policy", "no-referrer")
			w.Header().Set("Cache-Control", "no-store")
		}
		if r.URL.Path == "/internal/ready" || r.URL.Path == "/internal/frontend" {
			host, _, err := net.SplitHostPort(r.RemoteAddr)
			if err != nil || !net.ParseIP(host).IsLoopback() || r.Method != http.MethodGet {
				http.NotFound(w, r)
				return
			}
			if r.URL.Path == "/internal/frontend" {
				page := r.Clone(r.Context())
				page.URL.Path = "/"
				frontend.ServeHTTP(w, page)
				return
			}
			var count int
			if assets == "" || db.QueryRowContext(r.Context(), "SELECT count(*) FROM schema_migrations").Scan(&count) != nil || count == 0 {
				w.WriteHeader(http.StatusServiceUnavailable)
				return
			}
			if _, err := os.Stat(filepath.Join(assets, "index.html")); err != nil {
				w.WriteHeader(http.StatusServiceUnavailable)
				return
			}
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(map[string]string{"version": version, "commit": buildCommit})
			return
		}
		isAPI := r.URL.Path == "/api" || strings.HasPrefix(r.URL.Path, "/api/")
		if updater.Gated() {

			w.Header().Set("Retry-After", "5")
			web.WriteError(w, web.Error{Status: 503, Code: "service_updating", Message: "HomeScore jest chwilowo niedostępny."})
			return
		}
		if isAPI {
			if protect.Check(r) != nil {
				web.WriteError(w, web.Error{Status: 403, Message: "Żądanie pochodzi z innej witryny."})
				return
			}
			web.ServeAPI(mux, w, r)
			return
		}
		frontend.ServeHTTP(w, r)
	}), record)
}

func registerRoutes(mux web.Router, db *sql.DB, location *time.Location, secure bool, devLogin bool, operations ...*maintenance.Service) {
	session := &auth.Service{DB: db, SecureCookies: secure, DevLogin: devLogin}
	if len(operations) > 0 {
		session.MailKey = filepath.Join(filepath.Dir(operations[0].Database), "smtp.key")
		session.MailLog = operations[0].Record
		operations[0].Register(mux, session)
	}
	session.Register(mux)
	updater.API{Directory: updater.Mount, Version: version, Commit: buildCommit}.Register(mux, session)
	taskCatalog := tasks.Service{DB: db, Location: location}
	taskCatalog.Register(mux, session.Require)
	taskCatalog.RegisterBulkDeletion(mux, session.RequireOwner)
	catalog.Service{DB: db, Location: location}.Register(mux, session)
	devices := &push.Service{DB: db}
	devices.Register(mux, session)
	householdEvents(db, location, devices).Register(mux, session)
	reminders.Service{DB: db, Location: location, Push: devices}.Register(mux, session.Require)
	completions.Service{DB: db, Location: location}.Register(mux, session.Require)
	expenses.Service{DB: db, Location: location}.Register(mux, session)
	scoring.Service{DB: db, Location: location}.Register(mux, session.Require)
	recommendations.Service{Location: location, Tasks: taskCatalog}.Register(mux, session.Require)
}

func householdEvents(db *sql.DB, location *time.Location, devices *push.Service) notifications.Service {
	return notifications.Service{DB: db, Location: location, Push: devices,
		Suggestions: recommendations.Service{Location: location, Tasks: tasks.Service{DB: db, Location: location}}}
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
		if r.URL.Path != "/password-reset" {
			w.Header().Set("Cache-Control", "no-cache")
		}
		http.ServeFile(w, r, filepath.Join(directory, "index.html"))
	})
}

func env(key, defaultValue string) string {
	if value := os.Getenv(key); value != "" {
		return value
	}
	return defaultValue
}
