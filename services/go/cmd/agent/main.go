package main

import (
	"context"
	"encoding/json"
	"fmt"
	"github.com/VineetLoyer/nexusgrid/services/go/internal/telemetry"
	mqtt "github.com/eclipse/paho.mqtt.golang"
	"log"
	"math"
	"os"
	"os/signal"
	"path/filepath"
	"strconv"
	"syscall"
	"time"
)

func env(key, fallback string) string {
	if s := os.Getenv(key); s != "" {
		return s
	}
	return fallback
}
func main() {
	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()
	run := env("RUN_ID", fmt.Sprintf("run-%d", time.Now().Unix()))
	speed, _ := strconv.ParseFloat(env("REPLAY_SPEED", "1"), 64)
	if speed <= 0 || speed > 100 {
		log.Fatal("REPLAY_SPEED must be in (0,100]")
	}
	opts := mqtt.NewClientOptions().AddBroker(env("MQTT_BROKER", "tcp://localhost:1883")).SetClientID("nexusgrid-agent-" + run).SetCleanSession(false).SetAutoReconnect(true).SetStore(mqtt.NewFileStore(env("SPOOL_PATH", ".local/agent-spool")))
	client := mqtt.NewClient(opts)
	token := client.Connect()
	token.Wait()
	if token.Error() != nil {
		log.Fatal(token.Error())
	}
	defer client.Disconnect(1000)
	logical := time.Now().UTC().Truncate(5 * time.Second)
	checkpointPath := env("CHECKPOINT_PATH", ".local/agent-checkpoint.json")
	if err := os.MkdirAll(filepath.Dir(checkpointPath), 0700); err != nil {
		log.Fatal(err)
	}
	var checkpoint struct {
		RunID    string    `json:"runId"`
		Sequence int64     `json:"sequence"`
		Logical  time.Time `json:"logical"`
	}
	if data, err := os.ReadFile(checkpointPath); err == nil {
		if err = json.Unmarshal(data, &checkpoint); err != nil {
			log.Fatal("invalid agent checkpoint: ", err)
		}
		if checkpoint.RunID != run {
			log.Fatal("checkpoint belongs to a different run; select a separate checkpoint path")
		}
		logical = checkpoint.Logical
	}
	ticker := time.NewTicker(time.Duration(float64(5*time.Second) / speed))
	defer ticker.Stop()
	sequence := checkpoint.Sequence
	persist := func() {
		checkpoint.RunID = run
		checkpoint.Sequence = sequence
		checkpoint.Logical = logical
		data, err := json.Marshal(checkpoint)
		if err != nil {
			log.Fatal(err)
		}
		if err = os.WriteFile(checkpointPath+".tmp", data, 0600); err != nil {
			log.Fatal(err)
		}
		if err = os.Rename(checkpointPath+".tmp", checkpointPath); err != nil {
			log.Fatal(err)
		}
	}
	persist() // Persist the interval identity before its first network publication.
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			for n := 1; n <= 20; n++ {
				for _, metric := range []string{"cpu_pct", "memory_pct", "network_bytes_sec"} {
					node := fmt.Sprintf("node%02d", n)
					v := 35 + float64(n)*1.1 + math.Sin(float64(sequence)/95+float64(n))*10
					if metric == "memory_pct" {
						v = 50 + float64(n) + math.Sin(float64(sequence)/130)*6
					}
					if metric == "network_bytes_sec" {
						v = (1 + float64(n)*.2) * 1048576
					}
					if n == 7 && metric == "cpu_pct" && sequence%180 > 120 {
						v = 94
					}
					if n == 14 && metric == "memory_pct" && sequence%300 > 230 {
						v = 95
					}
					event := telemetry.Event{EventID: fmt.Sprintf("%s-%s-%d-%s", run, node, sequence, metric), RunID: run, NodeID: node, Sequence: sequence, ObservedAt: logical.Format(time.RFC3339Nano), Metric: metric, Value: v, SchemaVersion: 1}
					payload, _ := json.Marshal(event)
					// A bounded single publisher retains the same payload until broker confirmation.
					for {
						pub := client.Publish("nexusgrid/nodes/"+node+"/telemetry", 1, false, payload)
						if pub.WaitTimeout(10*time.Second) && pub.Error() == nil {
							break
						}
						log.Printf("publish pending: %s", event.EventID)
						select {
						case <-ctx.Done():
							return
						case <-time.After(time.Second):
						}
					}
				}
			}
			sequence++
			logical = logical.Add(5 * time.Second)
			if speed == 1 && logical.Before(time.Now().UTC().Truncate(5*time.Second)) {
				logical = time.Now().UTC().Truncate(5 * time.Second)
			}
			persist()
		}
	}
}
