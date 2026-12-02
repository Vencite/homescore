package mailer

import (
	"context"
	"crypto/tls"
	"errors"
	"fmt"
	"net"
	"net/smtp"
	"strconv"
	"time"
)

// Config contains the transport and sender settings. Password is passed separately.
type Config struct {
	Enabled  bool   `json:"enabled"`
	Host     string `json:"host"`
	Port     int    `json:"port"`
	TLS      string `json:"tls"`
	Username string `json:"username"`
	From     string `json:"from"`
	Name     string `json:"name"`
	BaseURL  string `json:"baseUrl"`
}

func Send(ctx context.Context, c Config, password, to, message string) string {
	ctx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	dialer := &net.Dialer{Timeout: 5 * time.Second}
	address := net.JoinHostPort(c.Host, strconv.Itoa(c.Port))
	tlsConfig := &tls.Config{ServerName: c.Host, MinVersion: tls.VersionTLS12}
	conn, err := dialer.DialContext(ctx, "tcp", address)
	if err != nil {
		var dns *net.DNSError
		if errors.As(err, &dns) && !dns.Timeout() {
			return "dns"
		}
		return failure(err, "connection")
	}
	defer conn.Close()
	deadline, _ := ctx.Deadline()
	if err := conn.SetDeadline(deadline); err != nil {
		return "connection"
	}
	if c.TLS == "implicit" {
		secure := tls.Client(conn, tlsConfig)
		if err := secure.HandshakeContext(ctx); err != nil {
			return failure(err, "tls")
		}
		conn = secure
	}
	client, err := smtp.NewClient(conn, c.Host)
	if err != nil {
		return failure(err, "smtp")
	}
	defer client.Close()
	if c.TLS == "starttls" {
		if err := client.StartTLS(tlsConfig); err != nil {
			return failure(err, "tls")
		}
	}
	if c.Username != "" {
		if err := client.Auth(smtp.PlainAuth("", c.Username, password, c.Host)); err != nil {
			return failure(err, "auth")
		}
	}
	if err := client.Mail(c.From); err != nil {
		return failure(err, "smtp")
	}
	if err := client.Rcpt(to); err != nil {
		return failure(err, "smtp")
	}
	data, err := client.Data()
	if err != nil {
		return failure(err, "smtp")
	}
	if _, err := fmt.Fprint(data, message); err != nil {
		return failure(err, "smtp")
	}
	if err := data.Close(); err != nil {
		return failure(err, "smtp")
	}
	return "accepted"
}

func failure(err error, fallback string) string {
	var timeout net.Error
	if errors.Is(err, context.DeadlineExceeded) || (errors.As(err, &timeout) && timeout.Timeout()) {
		return "timeout"
	}
	return fallback
}
