package money

import (
	"fmt"
	"strconv"
	"strings"
)

const MaxAmount int64 = 1_000_000_000_000
const MaxTotal int64 = 9_007_199_254_740_991

func Currencies() map[string]int {
	return map[string]int{"PLN": 2, "EUR": 2, "USD": 2, "GBP": 2, "CHF": 2, "CZK": 2, "SEK": 2, "NOK": 2, "DKK": 2, "JPY": 0, "KWD": 3}
}

func Parse(raw string, digits int) (int64, error) {
	whole, fraction, decimal := strings.Cut(strings.ReplaceAll(strings.TrimSpace(raw), ",", "."), ".")
	if whole == "" || len(fraction) > digits || decimal && fraction == "" {
		return 0, fmt.Errorf("invalid decimal amount")
	}
	value := whole + fraction + strings.Repeat("0", digits-len(fraction))
	for _, ch := range value {
		if ch < '0' || ch > '9' {
			return 0, fmt.Errorf("invalid decimal amount")
		}
	}
	amount, err := strconv.ParseInt(value, 10, 64)
	if err != nil || amount > MaxAmount {
		return 0, fmt.Errorf("amount out of bounds")
	}
	return amount, nil
}

func Decimal(amount int64, digits int) string {
	raw := strconv.FormatInt(amount, 10)
	if digits == 0 {
		return raw
	}
	if len(raw) <= digits {
		raw = strings.Repeat("0", digits+1-len(raw)) + raw
	}
	return raw[:len(raw)-digits] + "." + raw[len(raw)-digits:]
}
