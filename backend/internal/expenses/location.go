package expenses

import (
	"bytes"
	"encoding/json"
	"io"
	"math"
	"strconv"
	"strings"
	"time"
)

type expenseLocation struct {
	Place      string   `json:"place_label,omitempty"`
	Latitude   *float64 `json:"latitude,omitempty"`
	Longitude  *float64 `json:"longitude,omitempty"`
	Accuracy   *float64 `json:"accuracy_m,omitempty"`
	CapturedAt string   `json:"captured_at,omitempty"`
}

func normalizeLocation(raw json.RawMessage) (*expenseLocation, error) {
	var item *expenseLocation
	decoder := json.NewDecoder(bytes.NewReader(raw))
	decoder.DisallowUnknownFields()
	if decoder.Decode(&item) != nil || decoder.Decode(new(any)) != io.EOF {
		return nil, invalid("location")
	}
	if item == nil {
		return nil, nil
	}
	item.Place = strings.TrimSpace(item.Place)
	if len([]rune(item.Place)) > 160 || (item.Latitude == nil) != (item.Longitude == nil) {
		return nil, invalid("location")
	}
	if item.Latitude == nil {
		if item.Accuracy != nil || item.CapturedAt != "" {
			return nil, invalid("location")
		}
		if item.Place == "" {
			return nil, nil
		}
		return item, nil
	}
	if !within(*item.Latitude, -90, 90) || !within(*item.Longitude, -180, 180) || item.Accuracy != nil && !within(*item.Accuracy, 0, 10_000_000) {
		return nil, invalid("location")
	}
	captured, err := time.Parse(time.RFC3339Nano, item.CapturedAt)
	if err != nil {
		return nil, invalid("location")
	}
	lat, long := math.Round(*item.Latitude*10_000)/10_000, math.Round(*item.Longitude*10_000)/10_000
	if lat == 0 {
		lat = 0
	}
	if long == 0 {
		long = 0
	}
	item.Latitude = &lat
	item.Longitude = &long
	if item.Accuracy != nil {
		rounded := math.Round(*item.Accuracy)
		item.Accuracy = &rounded
	}
	item.CapturedAt = captured.UTC().Format(time.RFC3339Nano)
	return item, nil
}

func within(value, min, max float64) bool {
	return !math.IsNaN(value) && !math.IsInf(value, 0) && value >= min && value <= max
}

func asLocationColumn(item *expenseLocation) any {
	if item == nil {
		return nil
	}
	stored, _ := json.Marshal(item)
	return string(stored)
}

func csvLocationFields(item *expenseLocation) []string {
	if item == nil {
		return []string{"", "", "", "", ""}
	}
	decimal := func(value *float64, digits int) string {
		if value == nil {
			return ""
		}
		return strconv.FormatFloat(*value, 'f', digits, 64)
	}
	return []string{escape(item.Place), decimal(item.Latitude, 4), decimal(item.Longitude, 4), decimal(item.Accuracy, 0), item.CapturedAt}
}

func csvLocation(fields []string) (*expenseLocation, error) {
	if fields == nil {
		return nil, nil
	}
	item := expenseLocation{Place: unescape(fields[0]), CapturedAt: strings.TrimSpace(fields[4])}
	for i, field := range []**float64{&item.Latitude, &item.Longitude, &item.Accuracy} {
		if raw := strings.TrimSpace(fields[i+1]); raw != "" {
			number, err := strconv.ParseFloat(strings.ReplaceAll(raw, ",", "."), 64)
			if err != nil || !within(number, -10_000_000, 10_000_000) {
				return nil, invalid("location")
			}
			*field = &number
		}
	}
	raw, err := json.Marshal(item)
	if err != nil {
		return nil, invalid("location")
	}
	return normalizeLocation(raw)
}
