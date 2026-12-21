package main

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/ecdh"
	"crypto/hkdf"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"homescore/internal/auth"
	"homescore/internal/database"
	"homescore/internal/push"
	"homescore/internal/reminders"
)

type pushDevice struct {
	key    *ecdh.PrivateKey
	secret []byte
}

func newPushDevice(t *testing.T) pushDevice {
	t.Helper()
	key, err := ecdh.P256().GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	secret := make([]byte, 16)
	rand.Read(secret)
	return pushDevice{key, secret}
}

func (d pushDevice) subscription(endpoint string, confirm bool) string {
	encode := base64.RawURLEncoding.EncodeToString
	return fmt.Sprintf(`{"endpoint":%q,"p256dh":%q,"auth":%q,"confirm":%v}`, endpoint, encode(d.key.PublicKey().Bytes()), encode(d.secret), confirm)
}

// open decrypts a delivered body the way a browser does.
func (d pushDevice) open(t *testing.T, body []byte) push.Message {
	t.Helper()
	salt, sender, sealed := body[:16], body[21:86], body[86:]
	public, err := ecdh.P256().NewPublicKey(sender)
	if err != nil {
		t.Fatal(err)
	}
	shared, err := d.key.ECDH(public)
	if err != nil {
		t.Fatal(err)
	}
	derive := func(secret, salt []byte, info string, size int) []byte {
		out, err := hkdf.Key(sha256.New, secret, salt, info, size)
		if err != nil {
			t.Fatal(err)
		}
		return out
	}
	secret := derive(shared, d.secret, "WebPush: info\x00"+string(d.key.PublicKey().Bytes())+string(sender), 32)
	block, err := aes.NewCipher(derive(secret, salt, "Content-Encoding: aes128gcm\x00", 16))
	if err != nil {
		t.Fatal(err)
	}
	aead, err := cipher.NewGCM(block)
	if err != nil {
		t.Fatal(err)
	}
	plain, err := aead.Open(nil, derive(secret, salt, "Content-Encoding: nonce\x00", 12), sealed, nil)
	if err != nil {
		t.Fatal(err)
	}
	var message push.Message
	if err := json.Unmarshal(plain[:len(plain)-1], &message); err != nil {
		t.Fatal(err)
	}
	return message
}

type pushDelivery struct {
	endpoint string
	body     []byte
}

// pushNetwork stands in for the browser vendors' push services.
type pushNetwork struct {
	deliveries chan pushDelivery
	status     map[string]int
}

func (n *pushNetwork) RoundTrip(r *http.Request) (*http.Response, error) {
	if !strings.HasPrefix(r.Header.Get("Authorization"), "vapid t=") || r.Header.Get("Content-Encoding") != "aes128gcm" || r.Header.Get("TTL") == "" {
		return nil, errors.New("invalid push request")
	}
	body, err := io.ReadAll(r.Body)
	if err != nil {
		return nil, err
	}
	status := n.status[r.URL.String()]
	if status == 0 {
		status = 201
		n.deliveries <- pushDelivery{r.URL.String(), body}
	}
	return &http.Response{StatusCode: status, Status: http.StatusText(status), Body: http.NoBody, Header: http.Header{}, Request: r}, nil
}

func (n *pushNetwork) next(t *testing.T) pushDelivery {
	t.Helper()
	select {
	case delivery := <-n.deliveries:
		return delivery
	case <-time.After(5 * time.Second):
		t.Fatal("no push delivered")
		return pushDelivery{}
	}
}

func TestReminderPushNotifications(t *testing.T) {
	db, err := database.Open(t.Context(), filepath.Join(t.TempDir(), "home.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	network := &pushNetwork{deliveries: make(chan pushDelivery, 10), status: map[string]int{}}
	notifications := &push.Service{DB: db, Transport: network}
	clock := time.Date(2026, 12, 21, 7, 30, 0, 0, time.UTC)
	service := reminders.Service{DB: db, Push: notifications, Now: func() time.Time { return clock }}
	mux, session := http.NewServeMux(), &auth.Service{DB: db}
	session.Register(mux)
	notifications.Register(mux, session)
	service.Register(mux, session.Require)
	server := httptest.NewServer(mux)
	defer server.Close()
	owner, member := browser(t), browser(t)
	with := func(client *http.Client, method, path, body string, status int) string {
		t.Helper()
		return request(t, client, server.URL, method, path, body, status)
	}
	silent := func(reason string) {
		t.Helper()
		if err := service.NotifyDue(t.Context()); err != nil {
			t.Fatal(err)
		}
		if len(network.deliveries) != 0 {
			t.Fatal(reason)
		}
	}
	with(owner, "GET", "/api/push", "", 401)
	with(owner, "POST", "/api/setup", `{"household":"Fixture","email":"owner@example.test","name":"Owner","password":"owner-password"}`, 200)
	memberID := idOf(t, with(owner, "POST", "/api/members", `{"email":"member@example.test","password":"member-password","name":"Member"}`, 200))
	login := func() {
		with(member, "POST", "/api/login", `{"email":"member@example.test","password":"member-password"}`, 200)
	}
	login()
	key := with(member, "GET", "/api/push", "", 200)
	if key != with(owner, "GET", "/api/push", "", 200) || !strings.Contains(key, "publicKey") {
		t.Fatal("the instance key must be stable")
	}

	device, endpoint := newPushDevice(t), "https://web.push.apple.com/member"
	checkJSON(t, with(member, "PUT", "/api/push/subscription", device.subscription("https://127.0.0.1/x", false), 400), `"reason":"push_subscription_invalid"`)
	network.status[endpoint] = 500
	checkJSON(t, with(member, "PUT", "/api/push/subscription", device.subscription(endpoint, true), 409), `"reason":"push_delivery_failed"`)
	delete(network.status, endpoint)
	with(member, "PUT", "/api/push/subscription", device.subscription(endpoint, true), 200)
	if got := device.open(t, network.next(t).body); got.Tag != "push-enabled" {
		t.Fatalf("confirmation: %+v", got)
	}

	send := func(key, due string) string {
		return idOf(t, with(owner, "POST", "/api/reminders", fmt.Sprintf(`{"recipient":%q,"kind":"text","text":"Buy milk","due":%q,"idempotency_key":%q}`, memberID, due, key), 200))
	}
	id := send("first", "2026-12-21")
	if got := device.open(t, network.next(t).body); got.Title != "Przypomnienie od: Owner" || got.Body != "Buy milk" || got.URL != "/przypomnienia/"+id {
		t.Fatalf("reminder: %+v", got)
	}
	if send("first", "2026-12-21") != id {
		t.Fatal("retry created another reminder")
	}
	silent("due reminder announced before the morning, or a retry was announced")
	clock = clock.Add(time.Hour)
	if err := service.NotifyDue(t.Context()); err != nil {
		t.Fatal(err)
	}
	if got := device.open(t, network.next(t).body); got.Title != "Na dziś" {
		t.Fatalf("due: %+v", got)
	}
	silent("due reminder announced twice")
	send("later", "2026-12-21")
	network.next(t)
	silent("reminder sent on its due date announced twice")

	// Another member cannot remove the subscription.
	with(owner, "POST", "/api/push/unsubscribe", fmt.Sprintf(`{"endpoint":%q}`, endpoint), 200)
	send("still", "")
	network.next(t)

	count := func() (n int) {
		if err := db.QueryRow("SELECT count(*) FROM push_subscriptions").Scan(&n); err != nil {
			t.Fatal(err)
		}
		return
	}
	with(member, "POST", "/api/logout", "", 200)
	if count() != 0 {
		t.Fatal("logout kept the subscription")
	}
	login()
	with(member, "PUT", "/api/push/subscription", device.subscription(endpoint, false), 200)
	network.status[endpoint] = 410
	if err := notifications.Send(t.Context(), memberID, push.Message{}); err == nil || strings.Contains(err.Error(), "/member") {
		t.Fatalf("expected a failure without the endpoint, got %v", err)
	}
	if count() != 0 {
		t.Fatal("an expired subscription was kept")
	}
}
