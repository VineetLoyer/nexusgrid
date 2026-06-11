package telemetry

import (
	"encoding/json"
	"fmt"
	"math"
	"regexp"
	"time"
)

var runPattern = regexp.MustCompile(`^[a-zA-Z0-9_-]{1,48}$`)
var nodePattern = regexp.MustCompile(`^node(0[1-9]|1[0-9]|20)$`)

type Event struct {
	EventID       string  `json:"eventId"`
	RunID         string  `json:"runId"`
	NodeID        string  `json:"nodeId"`
	Sequence      int64   `json:"sequence"`
	ObservedAt    string  `json:"observedAt"`
	Metric        string  `json:"metric"`
	Value         float64 `json:"value"`
	SchemaVersion int     `json:"schemaVersion"`
}

func (e Event) Validate() error {
	if !runPattern.MatchString(e.RunID) || !nodePattern.MatchString(e.NodeID) || e.Sequence < 0 || e.Sequence > 9007199254740991 || e.SchemaVersion != 1 {
		return fmt.Errorf("invalid identity or schema")
	}
	if e.EventID != fmt.Sprintf("%s-%s-%d-%s", e.RunID, e.NodeID, e.Sequence, e.Metric) {
		return fmt.Errorf("event identity mismatch")
	}
	if e.Metric != "cpu_pct" && e.Metric != "memory_pct" && e.Metric != "network_bytes_sec" {
		return fmt.Errorf("unsupported metric")
	}
	if math.IsNaN(e.Value) || math.IsInf(e.Value, 0) || e.Value < 0 || (e.Metric != "network_bytes_sec" && e.Value > 100) {
		return fmt.Errorf("metric outside bounds")
	}
	stamp, err := time.Parse(time.RFC3339Nano, e.ObservedAt)
	if err != nil || stamp.Location() != time.UTC || e.ObservedAt[len(e.ObservedAt)-1:] != "Z" {
		return fmt.Errorf("UTC timestamp required")
	}
	return nil
}
func Decode(payload []byte) (Event, error) {
	var e Event
	if len(payload) > 4096 {
		return e, fmt.Errorf("payload exceeds 4096 bytes")
	}
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(payload, &fields); err != nil {
		return e, err
	}
	if len(fields) != 8 {
		return e, fmt.Errorf("exactly eight contract fields required")
	}
	for _, key := range []string{"eventId", "runId", "nodeId", "sequence", "observedAt", "metric", "value", "schemaVersion"} {
		if _, ok := fields[key]; !ok {
			return e, fmt.Errorf("missing %s", key)
		}
	}
	if err := json.Unmarshal(payload, &e); err != nil {
		return e, err
	}
	return e, e.Validate()
}
