package catalog

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http"

	"homescore/internal/auth"
	"homescore/internal/web"
)

type scoringInput struct {
	Week           string    `json:"week"`
	RateHundredths int       `json:"minutes_per_point_hundredths"`
	IncludeNonGoal bool      `json:"include_non_goal"`
	Selected       *[]string `json:"selected"`
	Confirmation   string    `json:"confirmation"`
}

type proposal struct {
	ID       string  `json:"id"`
	Name     string  `json:"name"`
	Room     string  `json:"room"`
	Category string  `json:"category"`
	Minutes  int     `json:"minutes"`
	Current  float64 `json:"current"`
	Proposed float64 `json:"proposed"`
}

type calibration struct {
	Rows           []proposal `json:"rows"`
	Archived       int        `json:"archived"`
	Unknown        int        `json:"unknown"`
	Excluded       int        `json:"excluded"`
	Selected       int        `json:"selected"`
	Changed        int        `json:"changed"`
	CurrentPoints  float64    `json:"current_points"`
	ProposedPoints float64    `json:"proposed_points"`
	Minutes        float64    `json:"minutes"`
	Confirmation   string     `json:"confirmation,omitempty"`
}

var calibrationSecret = rand.Text()

func proposedPoints(minutes, rate int) float64 {
	quarters := (2*minutes*400 + rate) / (2 * rate)
	return float64(min(max(quarters, 1), 400)) / 4
}

func planCalibration(data snapshot, input scoringInput, actor string) (calibration, map[string]float64) {
	out := calibration{Rows: []proposal{}}
	chosen, changes := map[string]bool{}, map[string]float64{}
	if input.Selected != nil {
		for _, id := range *input.Selected {
			chosen[id] = true
		}
	}
	for _, t := range data.Tasks {
		switch {
		case !t.Active:
			out.Archived++
		case t.Minutes == 0:
			out.Unknown++
		case !t.Eligible && !input.IncludeNonGoal:
			out.Excluded++
		default:
			p := proposedPoints(t.Minutes, input.RateHundredths)
			out.Rows = append(out.Rows, proposal{t.ID, t.Name, t.Room, t.Category, t.Minutes, t.Points, p})
			if chosen[t.ID] || input.Selected == nil {
				out.Selected++
				if p != t.Points {
					changes[t.ID] = p
				}
			}
		}
	}
	now, future := calculate(data, nil), calculate(data, changes)
	out.CurrentPoints, out.ProposedPoints, out.Minutes = now.Recurring.Points, future.Recurring.Points, now.Recurring.Minutes
	out.Changed = len(changes)
	if out.Changed > 0 && (input.Selected == nil || len(chosen) == out.Selected) {
		input.Confirmation = ""
		signed, _ := json.Marshal([]any{data, input, actor})
		mac := hmac.New(sha256.New, []byte(calibrationSecret))
		mac.Write(signed)
		out.Confirmation = hex.EncodeToString(mac.Sum(nil))
	}
	return out, changes
}

func (s Service) preview(w http.ResponseWriter, r *http.Request) (any, error) {
	return s.calibrate(w, r, false)
}
func (s Service) apply(w http.ResponseWriter, r *http.Request) (any, error) {
	return s.calibrate(w, r, true)
}

func (s Service) calibrate(w http.ResponseWriter, r *http.Request, commit bool) (any, error) {
	var input scoringInput
	if err := web.Decode(w, r, &input); err != nil {
		return nil, err
	}
	if input.RateHundredths < 25 || input.RateHundredths > 6000 || (input.Selected != nil && len(*input.Selected) > 5000) {
		return nil, web.BadRequest("Nieprawidłowy przelicznik lub wybór zadań.")
	}
	week, err := s.week(input.Week)
	if err != nil {
		return nil, err
	}
	input.Week = week.Format("2006-01-02")
	ctx := r.Context()
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	actor, err := auth.Recheck(r, tx)
	if err != nil {
		return nil, err
	}
	if actor.Role != "owner" {
		return nil, web.Error{Status: 403, Message: "Wymagany jest właściciel."}
	}
	data, err := readSnapshot(ctx, tx, week)
	if err != nil {
		return nil, err
	}
	report, changes := planCalibration(data, input, actor.ID)
	if !commit {
		return report, nil
	}
	if input.Confirmation == "" || !hmac.Equal([]byte(input.Confirmation), []byte(report.Confirmation)) {
		return nil, web.Error{Status: 409, Code: "calibration_changed", Message: "Katalog się zmienił. Odśwież podgląd punktacji."}
	}
	for id, points := range changes {
		if _, err := tx.ExecContext(ctx, "UPDATE tasks SET points=? WHERE id=?", points, id); err != nil {
			return nil, err
		}
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return map[string]int{"updated": len(changes)}, nil
}
