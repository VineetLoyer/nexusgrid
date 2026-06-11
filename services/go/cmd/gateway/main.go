package main

import (
	"context"
	"encoding/json"
	"fmt"
	"github.com/VineetLoyer/nexusgrid/services/go/internal/telemetry"
	mqtt "github.com/eclipse/paho.mqtt.golang"
	"github.com/segmentio/kafka-go"
	"log"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"sync/atomic"
	"syscall"
	"time"
)

func env(key, fallback string) string {
	if s := os.Getenv(key); s != "" {
		return s
	}
	return fallback
}

type delivery struct {
	index    uint64
	message  mqtt.Message
	received time.Time
}
type completion struct {
	delivery
	success bool
}

func main() {
	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()
	writer := &kafka.Writer{Addr: kafka.TCP(strings.Split(env("KAFKA_BROKERS", "localhost:9092"), ",")...), Balancer: &kafka.Hash{}, RequiredAcks: kafka.RequireAll, BatchTimeout: 5 * time.Millisecond, WriteTimeout: 10 * time.Second}
	defer writer.Close()
	jobs := make(chan delivery, 64)
	done := make(chan completion, 64)
	slots := make(chan struct{}, 64)
	var index uint64
	var accepted, rejected, failed atomic.Uint64
	var unresolved atomic.Bool
	var latency telemetry.Histogram
	// Complete concurrent handoffs, but issue MQTT acknowledgements in delivery order.
	go func() {
		next := uint64(1)
		pending := map[uint64]completion{}
		for {
			select {
			case <-ctx.Done():
				return
			case result := <-done:
				pending[result.index] = result
				for {
					r, ok := pending[next]
					if !ok || !r.success {
						break
					}
					r.message.Ack()
					delete(pending, next)
					<-slots
					next++
				}
			}
		}
	}()
	for worker := 0; worker < 4; worker++ {
		go func() {
			for {
				select {
				case <-ctx.Done():
					return
				case job := <-jobs:
					event, err := telemetry.Decode(job.message.Payload())
					topic := "telemetry.raw"
					key := "invalid"
					payload := job.message.Payload()
					parts := strings.Split(job.message.Topic(), "/")
					if err == nil && (len(parts) != 4 || parts[2] != event.NodeID) {
						err = fmt.Errorf("topic identity mismatch")
					}
					if err != nil {
						topic = "telemetry.quarantine"
						payload, _ = json.Marshal(map[string]any{"source": job.message.Topic(), "reason": err.Error(), "payload": string(payload), "receivedAt": time.Now().UTC()})
						rejected.Add(1)
					} else {
						key = event.RunID + ":" + event.NodeID
					}
					success := false
					for attempt := 0; attempt < 6; attempt++ {
						publishCtx, stop := context.WithTimeout(ctx, 12*time.Second)
						writeErr := writer.WriteMessages(publishCtx, kafka.Message{Topic: topic, Key: []byte(key), Value: payload, Time: time.Now()})
						stop()
						if writeErr == nil {
							success = true
							accepted.Add(1)
							if topic == "telemetry.raw" {
								latency.Observe(time.Since(job.received).Seconds())
							}
							break
						}
						failed.Add(1)
						select {
						case <-ctx.Done():
							return
						case <-time.After(time.Duration(1<<attempt) * 100 * time.Millisecond):
						}
					}
					select {
					case done <- completion{job, success}:
					case <-ctx.Done():
						return
					}
					if !success {
						log.Print("handoff unresolved; stopping without MQTT acknowledgement")
						unresolved.Store(true)
						cancel()
						return
					}
				}
			}
		}()
	}
	opts := mqtt.NewClientOptions().AddBroker(env("MQTT_BROKER", "tcp://localhost:1883")).SetClientID("nexusgrid-gateway").SetCleanSession(false).SetAutoReconnect(true).SetAutoAckDisabled(true).SetOrderMatters(true)
	opts.OnConnect = func(c mqtt.Client) {
		token := c.Subscribe("nexusgrid/nodes/+/telemetry", 1, func(_ mqtt.Client, m mqtt.Message) {
			received := time.Now()
			select {
			case slots <- struct{}{}:
			case <-ctx.Done():
				return
			}
			index++
			select {
			case jobs <- delivery{index, m, received}:
			case <-ctx.Done():
			}
		})
		token.Wait()
		if token.Error() != nil {
			log.Print(token.Error())
			unresolved.Store(true)
			cancel()
		}
	}
	client := mqtt.NewClient(opts)
	token := client.Connect()
	token.Wait()
	if token.Error() != nil {
		log.Fatal(token.Error())
	}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, r *http.Request) {
		if !client.IsConnected() {
			http.Error(w, "broker disconnected", 503)
			return
		}
		w.Write([]byte("ok"))
	})
	mux.HandleFunc("GET /metrics", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/plain; version=0.0.4")
		fmt.Fprintf(w, "# TYPE nexusgrid_gateway_handoffs_total counter\nnexusgrid_gateway_handoffs_total %d\n# TYPE nexusgrid_gateway_rejections_total counter\nnexusgrid_gateway_rejections_total %d\n# TYPE nexusgrid_gateway_retries_total counter\nnexusgrid_gateway_retries_total %d\n# TYPE nexusgrid_gateway_inflight gauge\nnexusgrid_gateway_inflight %d\n", accepted.Load(), rejected.Load(), failed.Load(), len(slots))
		latency.Write(w)
	})
	server := &http.Server{Addr: ":8081", Handler: mux, ReadHeaderTimeout: 5 * time.Second}
	go func() {
		if err := server.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Print(err)
			cancel()
		}
	}()
	<-ctx.Done()
	client.Disconnect(1000)
	shutdown, stop := context.WithTimeout(context.Background(), 5*time.Second)
	defer stop()
	_ = server.Shutdown(shutdown)
	if unresolved.Load() {
		os.Exit(1)
	}
}
