package main

import (
	"context"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"github.com/VineetLoyer/nexusgrid/services/go/internal/management"
	"github.com/jackc/pgx/v5/pgxpool"
	"log"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"strings"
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
	pool, err := pgxpool.New(ctx, env("DATABASE_URL", "postgres://nexusgrid:nexusgrid@localhost:5432/nexusgrid?sslmode=disable"))
	if err != nil {
		log.Fatal(err)
	}
	defer pool.Close()
	if err = pool.Ping(ctx); err != nil {
		log.Fatal(err)
	}
	store := &management.Store{Pool: pool, RunID: env("RUN_ID", "run01"), ModelVersion: env("MODEL_VERSION", "resource-v1")}
	var kube *management.Kubernetes
	if env("KUBERNETES_ENABLED", "false") == "true" {
		kube, err = management.NewKubernetes(store, os.Getenv("KUBECONFIG"))
		if err != nil {
			log.Fatal(err)
		}
		go func() {
			ticker := time.NewTicker(3 * time.Second)
			defer ticker.Stop()
			for {
				select {
				case <-ctx.Done():
					return
				case <-ticker.C:
					if err := kube.Reconcile(ctx); err != nil {
						log.Print("operation reconciliation: ", err)
					}
				}
			}
		}()
	}
	token := env("OPERATOR_TOKEN", "")
	if len(token) < 24 {
		log.Fatal("OPERATOR_TOKEN must contain at least 24 characters")
	}
	mux := http.NewServeMux()
	write := func(w http.ResponseWriter, status int, value any) {
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		w.WriteHeader(status)
		_ = json.NewEncoder(w).Encode(value)
	}
	fail := func(w http.ResponseWriter, err error) {
		if errors.Is(err, management.ErrConflict) {
			write(w, 409, map[string]string{"error": err.Error()})
			return
		}
		log.Print(err)
		write(w, 503, map[string]string{"error": "Service unavailable; inspect management logs"})
	}
	mux.HandleFunc("GET /api/health", func(w http.ResponseWriter, r *http.Request) {
		if err := pool.Ping(r.Context()); err != nil {
			fail(w, err)
			return
		}
		write(w, 200, map[string]string{"status": "ok", "mode": "distributed", "runId": store.RunID})
	})
	mux.HandleFunc("GET /api/overview", func(w http.ResponseWriter, r *http.Request) {
		v, e := store.Overview(r.Context())
		if e != nil {
			fail(w, e)
			return
		}
		write(w, 200, v)
	})
	getNodes := func(r *http.Request) ([]management.Node, error) {
		nodes, err := store.Nodes(r.Context())
		if err == nil && kube != nil {
			for i, n := range nodes {
				nodes[i].Workload = kube.Observe(r.Context(), n)
			}
		}
		return nodes, err
	}
	mux.HandleFunc("GET /api/nodes", func(w http.ResponseWriter, r *http.Request) {
		nodes, e := getNodes(r)
		if e != nil {
			fail(w, e)
			return
		}
		write(w, 200, nodes)
	})
	find := func(w http.ResponseWriter, r *http.Request) (management.Node, bool) {
		nodes, e := store.Nodes(r.Context())
		if e != nil {
			fail(w, e)
			return management.Node{}, false
		}
		for _, n := range nodes {
			if n.ID == r.PathValue("id") {
				return n, true
			}
		}
		write(w, 404, map[string]string{"error": "Node not found"})
		return management.Node{}, false
	}
	mux.HandleFunc("GET /api/nodes/{id}", func(w http.ResponseWriter, r *http.Request) {
		n, ok := find(w, r)
		if !ok {
			return
		}
		if kube != nil {
			n.Workload = kube.Observe(r.Context(), n)
		}
		write(w, 200, n)
	})
	mux.HandleFunc("GET /api/nodes/{id}/history", func(w http.ResponseWriter, r *http.Request) {
		n, ok := find(w, r)
		if !ok {
			return
		}
		minutes := 60
		if q := r.URL.Query().Get("minutes"); q != "" {
			minutes, _ = strconv.Atoi(q)
		}
		metric := r.URL.Query().Get("metric")
		if metric == "" {
			metric = "cpu_pct"
		}
		if minutes < 1 || minutes > 1440 || (metric != "cpu_pct" && metric != "memory_pct" && metric != "network_bytes_sec") {
			write(w, 400, map[string]string{"error": "Invalid history bounds"})
			return
		}
		v, e := store.History(r.Context(), n.ID, metric, minutes)
		if e != nil {
			fail(w, e)
			return
		}
		write(w, 200, v)
	})
	mux.HandleFunc("GET /api/nodes/{id}/intelligence", func(w http.ResponseWriter, r *http.Request) {
		n, ok := find(w, r)
		if !ok {
			return
		}
		v, e := store.Intelligence(r.Context(), n.ID)
		if e != nil {
			fail(w, e)
			return
		}
		write(w, 200, v)
	})
	mux.HandleFunc("GET /api/operations", func(w http.ResponseWriter, r *http.Request) {
		v, e := store.Operations(r.Context())
		if e != nil {
			fail(w, e)
			return
		}
		write(w, 200, v)
	})
	operation := func(w http.ResponseWriter, r *http.Request, id string) {
		ops, e := store.Operations(r.Context())
		if e != nil {
			fail(w, e)
			return
		}
		for _, op := range ops {
			if op.ID == id {
				write(w, 200, op)
				return
			}
		}
		write(w, 404, map[string]string{"error": "Operation not found"})
	}
	mux.HandleFunc("GET /api/operations/{id}", func(w http.ResponseWriter, r *http.Request) { operation(w, r, r.PathValue("id")) })
	authorized := func(w http.ResponseWriter, r *http.Request) bool {
		given := strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")
		if subtle.ConstantTimeCompare([]byte(given), []byte(token)) != 1 {
			write(w, 401, map[string]string{"error": "Operator token required"})
			return false
		}
		if origin := r.Header.Get("Origin"); origin != "" && origin != "http://"+r.Host && origin != "https://"+r.Host {
			write(w, 403, map[string]string{"error": "Origin not allowed"})
			return false
		}
		key := r.Header.Get("Idempotency-Key")
		if len(key) < 1 || len(key) > 128 {
			write(w, 400, map[string]string{"error": "Idempotency-Key required"})
			return false
		}
		return true
	}
	decode := func(w http.ResponseWriter, r *http.Request, v any) bool {
		decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096))
		decoder.DisallowUnknownFields()
		if decoder.Decode(v) != nil {
			write(w, 400, map[string]string{"error": "Invalid request body"})
			return false
		}
		return true
	}
	mux.HandleFunc("PATCH /api/nodes/{id}/config", func(w http.ResponseWriter, r *http.Request) {
		if !authorized(w, r) {
			return
		}
		n, ok := find(w, r)
		if !ok {
			return
		}
		var v struct {
			Config          management.Config `json:"config"`
			ExpectedVersion int               `json:"expectedVersion"`
		}
		if !decode(w, r, &v) {
			return
		}
		if v.Config.ReportingInterval < 1 || v.Config.ReportingInterval > 60 || v.Config.AlertThreshold < 50 || v.Config.AlertThreshold > 100 {
			write(w, 400, map[string]string{"error": "Configuration outside permitted ranges"})
			return
		}
		id, e := store.Configure(r.Context(), n.ID, r.Header.Get("Idempotency-Key"), v.Config, v.ExpectedVersion)
		if e != nil {
			fail(w, e)
			return
		}
		operation(w, r, id)
	})
	mux.HandleFunc("POST /api/nodes/{id}/operations", func(w http.ResponseWriter, r *http.Request) {
		if !authorized(w, r) {
			return
		}
		n, ok := find(w, r)
		if !ok {
			return
		}
		if kube == nil {
			write(w, 409, map[string]string{"error": "Kubernetes management is disabled"})
			return
		}
		var v management.DeploymentChange
		if !decode(w, r, &v) {
			return
		}
		if v.Image != "nginx:1.27-alpine" || v.Replicas < 0 || v.Replicas > 3 {
			write(w, 400, map[string]string{"error": "Only approved image and 0–3 replicas are allowed"})
			return
		}
		id, e := kube.Submit(r.Context(), n, r.Header.Get("Idempotency-Key"), v)
		if e != nil {
			fail(w, e)
			return
		}
		operation(w, r, id)
	})
	server := &http.Server{Addr: env("HOST", "127.0.0.1") + ":" + env("PORT", "8080"), Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		requestCtx, stop := context.WithTimeout(r.Context(), 15*time.Second)
		defer stop()
		mux.ServeHTTP(w, r.WithContext(requestCtx))
	}), ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 15 * time.Second, WriteTimeout: 20 * time.Second, IdleTimeout: 60 * time.Second}
	go func() {
		log.Printf("Management API: %s", server.Addr)
		if err := server.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Print(err)
			cancel()
		}
	}()
	<-ctx.Done()
	shutdown, stop := context.WithTimeout(context.Background(), 5*time.Second)
	defer stop()
	_ = server.Shutdown(shutdown)
}
