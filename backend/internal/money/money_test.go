package money

import "testing"

func TestMinorUnitRoundTrip(t *testing.T) {
	for _, test := range []struct {
		raw, canonical string
		digits         int
		units          int64
	}{
		{"0.01", "0.01", 2, 1}, {"100,01", "100.01", 2, 10001}, {"120", "120", 0, 120}, {"1,005", "1.005", 3, 1005},
	} {
		amount, err := Parse(test.raw, test.digits)
		if err != nil || amount != test.units || Decimal(amount, test.digits) != test.canonical {
			t.Fatalf("%q: %d %v", test.raw, amount, err)
		}
	}
	for _, raw := range []string{"-1", "+1", "1.001", "1e2", "1000000000000.00", "1,0.2"} {
		if _, err := Parse(raw, 2); err == nil {
			t.Fatalf("accepted %q", raw)
		}
	}
}
