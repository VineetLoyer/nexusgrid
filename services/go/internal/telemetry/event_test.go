package telemetry

import (
	"fmt"
	"testing"
)

func TestContract(t *testing.T) {
	raw := `{"eventId":"r-node01-1-cpu_pct","runId":"r","nodeId":"node01","sequence":1,"observedAt":"2026-06-10T12:00:05Z","metric":"cpu_pct","value":72.4,"schemaVersion":1}`
	e, err := Decode([]byte(raw))
	if err != nil {
		t.Fatal(err)
	}
	for _, value := range []float64{-1, 101} {
		e.Value = value
		if e.Validate() == nil {
			t.Fatal(fmt.Sprint("accepted ", value))
		}
	}
	if _, err := Decode([]byte(`{"schemaVersion":1}`)); err == nil {
		t.Fatal("accepted incomplete payload")
	}
}
