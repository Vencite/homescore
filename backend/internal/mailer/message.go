package mailer

import (
	"bytes"
	"fmt"
	"html"
	"mime"
	"mime/multipart"
	"mime/quotedprintable"
	"net/mail"
	"net/textproto"
)

func Message(c Config, to, locale, link string) string {
	subject, body, action := "HomeScore password reset", "This link expires in 30 minutes. If you did not request a password reset, ignore this message.", "Set a new password"
	if locale == "pl" {
		subject, body, action = "Reset hasła HomeScore", "Link wygasa za 30 minut. Jeśli nie proszono o reset hasła, zignoruj tę wiadomość.", "Ustaw nowe hasło"
	}
	if link == "" {
		subject, body = "HomeScore test email", "HomeScore accepted your test request."
		if locale == "pl" {
			subject, body = "Wiadomość testowa HomeScore", "HomeScore przyjął żądanie wysyłki testowej."
		}
	}
	var content bytes.Buffer
	writer := multipart.NewWriter(&content)
	text := body
	markup := "<p>" + html.EscapeString(body) + "</p>"
	if link != "" {
		text += "\r\n\r\n" + action + ": " + link
		markup += `<p><a style="background:#652db2;color:white;padding:10px 16px" href="` + html.EscapeString(link) + `">` + html.EscapeString(action) + `</a></p>`
	}
	for _, part := range []struct{ kind, value string }{{"plain", text}, {"html", markup}} {
		out, _ := writer.CreatePart(textproto.MIMEHeader{"Content-Type": {"text/" + part.kind + "; charset=UTF-8"}, "Content-Transfer-Encoding": {"quoted-printable"}})
		encoder := quotedprintable.NewWriter(out)
		fmt.Fprint(encoder, part.value)
		encoder.Close()
	}
	writer.Close()
	from := (&mail.Address{Name: c.Name, Address: c.From}).String()
	return fmt.Sprintf("From: %s\r\nTo: %s\r\nSubject: %s\r\nMIME-Version: 1.0\r\nContent-Type: multipart/alternative; boundary=%q\r\n\r\n%s", from, to, mime.QEncoding.Encode("UTF-8", subject), writer.Boundary(), content.String())
}
