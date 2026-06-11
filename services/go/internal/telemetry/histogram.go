package telemetry

import (
	"fmt"
	"io"
	"sync/atomic"
)

var latencyBounds = []float64{.005, .01, .025, .05, .075, .1, .15, .25, .5, 1, 5}

type Histogram struct {
	Buckets   [11]atomic.Uint64
	Count     atomic.Uint64
	SumMicros atomic.Uint64
}

func (h *Histogram) Observe(seconds float64) {
	h.Count.Add(1)
	h.SumMicros.Add(uint64(seconds * 1e6))
	for i, b := range latencyBounds {
		if seconds <= b {
			h.Buckets[i].Add(1)
		}
	}
}
func (h *Histogram) Write(w io.Writer) {
	fmt.Fprintln(w, "# HELP nexusgrid_ingestion_duration_seconds Gateway receipt to confirmed Kafka publication, including queue time.\n# TYPE nexusgrid_ingestion_duration_seconds histogram")
	for i, b := range latencyBounds {
		fmt.Fprintf(w, "nexusgrid_ingestion_duration_seconds_bucket{le=\"%g\"} %d\n", b, h.Buckets[i].Load())
	}
	fmt.Fprintf(w, "nexusgrid_ingestion_duration_seconds_bucket{le=\"+Inf\"} %d\nnexusgrid_ingestion_duration_seconds_count %d\nnexusgrid_ingestion_duration_seconds_sum %f\n", h.Count.Load(), h.Count.Load(), float64(h.SumMicros.Load())/1e6)
}
