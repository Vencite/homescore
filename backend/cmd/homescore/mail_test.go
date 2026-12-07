package main

import (
	"bufio"
	"crypto/tls"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"fmt"
	"homescore/internal/mailer"
	"io"
	"mime"
	"mime/multipart"
	"net"
	"net/http"
	"net/http/httptest"
	"net/mail"
	"net/textproto"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"testing"
	"time"

	"homescore/internal/database"
	"homescore/internal/maintenance"
)

func TestMailAndPasswordRecovery(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "homescore.sqlite")
	db, err := database.Open(t.Context(), path)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	port, delivered := smtpFixture(t, dir)
	ops := &maintenance.Service{DB: db, Database: path, Directory: filepath.Join(dir, "backups"), Location: time.UTC}
	server := httptest.NewServer(handler(db, time.UTC, false, "", false, ops))
	defer server.Close()
	owner, member, guest := browser(t), browser(t), http.DefaultClient
	hit := func(client *http.Client, method, path, body string, status int) string {
		t.Helper()
		return request(t, client, server.URL, method, "/api"+path, body, status)
	}
	const requestPath = "/password-reset/request"
	const confirmPath = "/password-reset/confirm"
	hit(guest, "POST", requestPath, `{"email":"owner@example.test"}`, 503)
	ownerID := idOf(t, hit(owner, "POST", "/setup", `{"household":"Fixture","name":"Owner","email":"owner@example.test","password":"old-owner-password","locale":"en"}`, 200))
	memberID := idOf(t, hit(owner, "POST", "/members", `{"name":"Member","email":"member@example.test","password":"old-member-password"}`, 200))
	hit(member, "POST", "/login", `{"email":"member@example.test","password":"old-member-password"}`, 200)
	const mailPath = "/settings/mail"
	for _, op := range []struct{ method, path, body string }{{"GET", mailPath, ""}, {"PUT", mailPath, `{}`}, {"POST", mailPath + "/test", `{}`}} {
		hit(guest, op.method, op.path, op.body, 401)
		hit(member, op.method, op.path, op.body, 403)
	}
	var integration struct{ Token string }
	if err := json.Unmarshal([]byte(hit(owner, "POST", "/tokens", `{"name":"Fixture","scopes":["read"]}`, 200)), &integration); err != nil {
		t.Fatal(err)
	}
	for _, op := range []struct{ method, path string }{{"GET", mailPath}, {"PUT", mailPath}, {"POST", mailPath + "/test"}, {"POST", requestPath}, {"POST", confirmPath}} {
		req, err := http.NewRequest(op.method, server.URL+"/api"+op.path, strings.NewReader("{}"))
		if err != nil {
			t.Fatal(err)
		}
		req.Header.Set("Authorization", "Bearer "+integration.Token)
		req.Header.Set("Content-Type", "application/json")
		response, err := owner.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		response.Body.Close()
		if response.StatusCode != 403 {
			t.Fatalf("%s %s accepted Authorization: %d", op.method, op.path, response.StatusCode)
		}
	}
	config := fmt.Sprintf(`{"enabled":true,"host":"127.0.0.1","port":%d,"tls":"implicit","username":"fixture","from":"mail@example.test","baseUrl":"https://home.example.test","password":"fixture-secret"}`, port)
	hit(owner, "PUT", mailPath, strings.Replace(config, "https://", "http://", 1), 400)
	hit(owner, "PUT", mailPath, config, 200)
	settings := hit(owner, "GET", mailPath, "", 200)
	checkJSON(t, settings, `"hasPassword":true`, `"configured":true`)
	if strings.Contains(settings, "fixture-secret") || strings.Contains(settings, `"password"`) {
		t.Fatal("password was returned")
	}
	var secret []byte
	if err := db.QueryRow("SELECT secret FROM mail_settings").Scan(&secret); err != nil || len(secret) == 0 || strings.Contains(string(secret), "fixture-secret") {
		t.Fatalf("invalid encrypted secret: %v", err)
	}
	hit(owner, "PUT", mailPath, strings.Replace(config, "fixture-secret", "", 1), 200)
	var retained []byte
	if err := db.QueryRow("SELECT secret FROM mail_settings").Scan(&retained); err != nil || string(retained) != string(secret) {
		t.Fatal("empty password did not retain the stored secret")
	}
	checkJSON(t, hit(owner, "POST", mailPath+"/test", `{}`, 200), `"result":"accepted"`)
	if message := receiveMail(t, delivered); !strings.Contains(message, "HomeScore test email") || strings.Contains(message, "#token") {
		t.Fatal("unexpected test email")
	}
	hit(owner, "POST", mailPath+"/test", `{}`, 429)
	transport := mailer.Config{Host: "127.0.0.1", Port: port, TLS: "implicit", Username: "fixture"}
	if result := mailer.Send(t.Context(), transport, "wrong-secret", "fixture@example.test", ""); result != "auth" {
		t.Fatalf("authentication result: %s", result)
	}
	transport.Host = "localhost"
	if result := mailer.Send(t.Context(), transport, "fixture-secret", "fixture@example.test", ""); result != "tls" {
		t.Fatalf("certificate result: %s", result)
	}

	if got := hit(guest, "POST", requestPath, `{"email":" OWNER@example.test "}`, 200); got != "null\n" && got != "null" {
		t.Fatalf("unexpected public response %q", got)
	}
	message := receiveMail(t, delivered)
	token := regexp.MustCompile(`https://home\.example\.test/password-reset#token=([A-Za-z0-9_-]{43})`).FindStringSubmatch(message)
	if len(token) != 2 {
		t.Fatal("configured origin and fragment token missing")
	}
	if got := hit(guest, "POST", requestPath, `{"email":"absent@example.test"}`, 200); strings.TrimSpace(got) != "null" {
		t.Fatal("response shape diverged")
	}
	body := fmt.Sprintf(`{"token":"%s","password":"new-owner-password"}`, token[1])
	hit(guest, "POST", confirmPath, body, 200)
	hit(owner, "GET", mailPath, "", 401)
	hit(member, "GET", "/tasks", "", 200)
	time.Sleep(260 * time.Millisecond)
	checkJSON(t, hit(guest, "POST", confirmPath, body, 400), `"code":"invalid_reset_token"`)
	var sessions, tokens int
	err = db.QueryRow("SELECT (SELECT count(*) FROM sessions WHERE user_id=?),(SELECT count(*) FROM api_tokens WHERE user_id=?)", ownerID, ownerID).Scan(&sessions, &tokens)
	if err != nil || sessions != 0 || tokens != 0 {
		t.Fatal("owner credentials survived reset")
	}
	hit(owner, "POST", "/login", `{"email":"owner@example.test","password":"new-owner-password"}`, 200)

	// Recreate the HTTP service with the same database and key to reset the
	// process-local throttles and exercise recovery for both roles.
	server.Close()
	server = httptest.NewServer(handler(db, time.UTC, false, "", false, ops))
	defer server.Close()
	hit(guest, "POST", requestPath, `{"email":"member@example.test"}`, 200)
	memberMessage := receiveMail(t, delivered)
	memberToken := regexp.MustCompile(`#token=([A-Za-z0-9_-]{43})`).FindStringSubmatch(memberMessage)
	if len(memberToken) != 2 {
		t.Fatal("member reset link missing")
	}
	memberBody := fmt.Sprintf(`{"token":"%s","password":"new-member-password"}`, memberToken[1])
	hit(guest, "POST", confirmPath, memberBody, 200)
	hit(member, "GET", "/tasks", "", 401)
	hit(owner, "GET", mailPath, "", 200)
	hit(member, "POST", "/login", `{"email":"member@example.test","password":"new-member-password"}`, 200)

	// Credential binding: the saved secret may not silently follow a new transport identity.
	base := strings.Replace(config, "fixture-secret", "", 1)
	checkJSON(t, hit(owner, "PUT", mailPath, strings.Replace(base, `"host":"127.0.0.1"`, `"host":"localhost"`, 1), 400), `"reason":"mail_password_binding"`)
	named := strings.Replace(base, `"from"`, `"name":"Fixture sender","from"`, 1)
	hit(owner, "PUT", mailPath, named, 200)
	cleared := hit(owner, "GET", mailPath, "", 200)
	checkJSON(t, cleared, `"lastTest":""`, `"testResult":""`, `"hasPassword":true`, `"name":"Fixture sender"`)
	if err := db.QueryRow("SELECT secret FROM mail_settings").Scan(&retained); err != nil || string(retained) != string(secret) {
		t.Fatal("an edit that preserved the transport identity lost the stored secret")
	}
	hit(owner, "PUT", mailPath, named, 200)
	checkJSON(t, hit(owner, "GET", mailPath, "", 200), `"lastTest":""`)

	// A definitely undelivered replacement link must not stay valid.
	hit(owner, "PUT", mailPath, strings.Replace(config, "fixture-secret", "wrong-secret", 1), 200)
	server.Close()
	server = httptest.NewServer(handler(db, time.UTC, false, "", false, ops))
	defer server.Close()
	hit(guest, "POST", requestPath, `{"email":"member@example.test"}`, 200)
	// The failure is logged after the worker invalidates the undelivered link.
	for deadline := time.Now().Add(10 * time.Second); ; {
		var events []maintenance.Event
		if err := json.Unmarshal([]byte(hit(owner, "GET", "/admin/diagnostics", "", 200)), &events); err != nil {
			t.Fatal(err)
		}
		if slices.ContainsFunc(events, func(event maintenance.Event) bool {
			return event.Module == "mail" && event.Message == "auth"
		}) {
			break
		}
		if !time.Now().Before(deadline) {
			t.Fatal("the failed reset delivery did not finish")
		}
		time.Sleep(50 * time.Millisecond)
	}
	var pending int
	if err := db.QueryRow("SELECT count(*) FROM password_resets").Scan(&pending); err != nil || pending != 0 {
		t.Fatalf("a failed reset delivery left %d valid links: %v", pending, err)
	}

	snapshot := filepath.Join(dir, "snapshot.sqlite")
	if _, err := db.Exec("INSERT INTO password_resets VALUES (?,zeroblob(32),?)", memberID, time.Now().Add(time.Hour).Unix()); err != nil {
		t.Fatal(err)
	}
	if err := database.Backup(t.Context(), db, snapshot); err != nil {
		t.Fatal(err)
	}
	restored := filepath.Join(dir, "restored", "homescore.sqlite")
	if err := database.Restore(t.Context(), restored, snapshot); err != nil {
		t.Fatal(err)
	}
	restoredDB, err := database.Open(t.Context(), restored)
	if err != nil {
		t.Fatal(err)
	}
	defer restoredDB.Close()
	if err := restoredDB.QueryRow("SELECT count(*) FROM password_resets").Scan(&pending); err != nil || pending != 0 {
		t.Fatal("restore preserved pending links")
	}
	if err := os.Remove(filepath.Join(dir, "smtp.key")); err != nil {
		t.Fatal(err)
	}
	checkJSON(t, hit(owner, "GET", mailPath, "", 200), `"hasPassword":true`, `"configured":false`)
	hit(guest, "POST", requestPath, `{"email":"member@example.test"}`, 503)
}

func receiveMail(t *testing.T, delivered <-chan string) string {
	t.Helper()
	select {
	case message := <-delivered:
		return message
	case <-time.After(5 * time.Second):
		t.Fatal("SMTP fixture received no email")
	}
	return ""
}

func smtpFixture(t *testing.T, dir string) (int, <-chan string) {
	t.Helper()
	certSource := httptest.NewTLSServer(http.NotFoundHandler())
	cert := certSource.TLS.Certificates[0]
	certSource.Close()
	ca := filepath.Join(dir, "fixture-ca.pem")
	if err := os.WriteFile(ca, pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: cert.Certificate[0]}), 0600); err != nil {
		t.Fatal(err)
	}
	t.Setenv("SSL_CERT_FILE", ca)
	listener, err := tls.Listen("tcp", "127.0.0.1:0", &tls.Config{Certificates: []tls.Certificate{cert}})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { listener.Close() })
	delivered := make(chan string, 2)
	go func() {
		for {
			conn, err := listener.Accept()
			if err != nil {
				return
			}
			func() {
				defer conn.Close()
				_ = conn.SetDeadline(time.Now().Add(5 * time.Second))
				reader := textproto.NewReader(bufio.NewReader(conn))
				fmt.Fprint(conn, "220 smtp.example.test ready\r\n")
				for {
					line, err := reader.ReadLine()
					if err != nil {
						return
					}
					switch {
					case strings.HasPrefix(line, "EHLO "):
						fmt.Fprint(conn, "250-smtp.example.test\r\n250 AUTH PLAIN\r\n")
					case strings.HasPrefix(line, "AUTH PLAIN "):
						credentials := base64.StdEncoding.EncodeToString([]byte("\x00fixture\x00fixture-secret"))
						if line == "AUTH PLAIN "+credentials {
							fmt.Fprint(conn, "235 accepted\r\n")
						} else {
							fmt.Fprint(conn, "535 denied\r\n")
						}
					case strings.HasPrefix(line, "MAIL FROM:") || strings.HasPrefix(line, "RCPT TO:"):
						fmt.Fprint(conn, "250 ok\r\n")
					case line == "DATA":
						fmt.Fprint(conn, "354 send message\r\n")
						data, err := reader.ReadDotBytes()
						if err != nil {
							return
						}
						message, err := mail.ReadMessage(strings.NewReader(string(data)))
						if err != nil {
							return
						}
						_, params, err := mime.ParseMediaType(message.Header.Get("Content-Type"))
						if err != nil {
							return
						}
						part, err := multipart.NewReader(message.Body, params["boundary"]).NextPart()
						if err != nil {
							return
						}
						body, err := io.ReadAll(part)
						if err != nil {
							return
						}
						fmt.Fprint(conn, "250 queued\r\n")
						delivered <- message.Header.Get("Subject") + "\n" + string(body)
						return
					default:
						fmt.Fprint(conn, "500 unexpected command\r\n")
					}
				}
			}()
		}
	}()
	return listener.Addr().(*net.TCPAddr).Port, delivered
}
