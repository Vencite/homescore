package push

import (
	"crypto/ecdh"
	"encoding/base64"
	"testing"
)

func decode(t *testing.T, value string) []byte {
	t.Helper()
	raw, err := base64.RawURLEncoding.DecodeString(value)
	if err != nil {
		t.Fatal(err)
	}
	return raw
}

// The example from RFC 8291 section 5.
func TestSealMatchesRFC8291(t *testing.T) {
	sender, err := ecdh.P256().NewPrivateKey(decode(t, "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw"))
	if err != nil {
		t.Fatal(err)
	}
	body, err := seal(sender, decode(t, "DGv6ra1nlYgDCS1FRnbzlw"),
		decode(t, "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4"),
		decode(t, "BTBZMqHH6r4Tts7J_aSIgg"), []byte("When I grow up, I want to be a watermelon"))
	if err != nil {
		t.Fatal(err)
	}
	want := "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN"
	if got := base64.RawURLEncoding.EncodeToString(body); got != want {
		t.Fatalf("got %s", got)
	}
}

func TestAllowedEndpoint(t *testing.T) {
	for value, want := range map[string]bool{
		"https://web.push.apple.com/abc":                       true,
		"https://fcm.googleapis.com/fcm/send/abc":              true,
		"https://updates.push.services.mozilla.com/wpush/v2/a": true,
		"https://wns2-par02p.notify.windows.com/w/?token=a":    true,
		"http://web.push.apple.com/abc":                        false,
		"https://web.push.apple.com:8443/abc":                  false,
		"https://user@web.push.apple.com/abc":                  false,
		"https://push.apple.com.example.test/abc":              false,
		"https://evilpush.apple.com/abc":                       false,
		"https://127.0.0.1/abc":                                false,
		"":                                                     false,
	} {
		if allowedEndpoint(value) != want {
			t.Errorf("%q: want %v", value, want)
		}
	}
}
