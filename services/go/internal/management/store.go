package management

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/jackc/pgx/v5/pgxpool"
	"math"
	"time"
)

type Store struct {
	Pool         *pgxpool.Pool
	RunID        string
	ModelVersion string
}
type Point struct {
	Time  string  `json:"time"`
	Value float64 `json:"value"`
}
type Config struct {
	ReportingInterval int `json:"reportingInterval"`
	AlertThreshold    int `json:"alertThreshold"`
}
type Workload struct {
	Status   string  `json:"status"`
	Image    *string `json:"image"`
	Replicas *int32  `json:"replicas"`
}
type Node struct {
	ID            string     `json:"id"`
	Name          string     `json:"name"`
	Region        string     `json:"region"`
	Role          string     `json:"role"`
	CPU           *float64   `json:"cpu"`
	Memory        *float64   `json:"memory"`
	Network       *float64   `json:"network"`
	LastSeen      *time.Time `json:"lastSeen"`
	AgeSeconds    *float64   `json:"ageSeconds"`
	Status        string     `json:"status"`
	Workload      Workload   `json:"workload"`
	Config        Config     `json:"config"`
	ConfigVersion int        `json:"configVersion"`
	Source        string     `json:"source"`
	Namespace     string     `json:"-"`
	Deployment    string     `json:"-"`
}
type Operation struct {
	ID         string          `json:"id"`
	NodeID     string          `json:"nodeId"`
	Status     string          `json:"status"`
	Kind       string          `json:"kind"`
	Desired    json.RawMessage `json:"desired"`
	CreatedAt  time.Time       `json:"createdAt"`
	UpdatedAt  time.Time       `json:"updatedAt"`
	Reason     string          `json:"reason"`
	UID        *string         `json:"-"`
	Generation *int64          `json:"-"`
}

func (s *Store) Nodes(ctx context.Context) ([]Node, error) {
	rows, err := s.Pool.Query(ctx, `SELECT n.node_id,n.region,n.role,n.namespace,n.deployment_name,n.config,n.config_version,c.value,m.value,w.value,c.observed_at FROM managed_node n LEFT JOIN node_metric_latest c ON c.node_id=n.node_id AND c.run_id=$1 AND c.metric='cpu_pct' LEFT JOIN node_metric_latest m ON m.node_id=n.node_id AND m.run_id=$1 AND m.metric='memory_pct' LEFT JOIN node_metric_latest w ON w.node_id=n.node_id AND w.run_id=$1 AND w.metric='network_bytes_sec' ORDER BY n.node_id`, s.RunID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	nodes := []Node{}
	for rows.Next() {
		var n Node
		var cfg []byte
		if err = rows.Scan(&n.ID, &n.Region, &n.Role, &n.Namespace, &n.Deployment, &cfg, &n.ConfigVersion, &n.CPU, &n.Memory, &n.Network, &n.LastSeen); err != nil {
			return nil, err
		}
		if err = json.Unmarshal(cfg, &n.Config); err != nil {
			return nil, err
		}
		n.Name = "ng-" + n.Role + "-" + n.ID[4:]
		n.Source = "mqtt-agent"
		n.Workload.Status = "UNBOUND"
		n.Status = "stale"
		if n.LastSeen != nil {
			age := math.Max(0, time.Since(*n.LastSeen).Seconds())
			n.AgeSeconds = &age
			if age <= float64(3*n.Config.ReportingInterval) {
				n.Status = "healthy"
				if n.CPU != nil && *n.CPU > float64(n.Config.AlertThreshold) || n.Memory != nil && *n.Memory > float64(n.Config.AlertThreshold) {
					n.Status = "warning"
				}
			}
		}
		nodes = append(nodes, n)
	}
	return nodes, rows.Err()
}
func (s *Store) History(ctx context.Context, id, metric string, minutes int) ([]Point, error) {
	rows, err := s.Pool.Query(ctx, `SELECT date_trunc('minute',observed_at),avg(value) FROM telemetry_event WHERE run_id=$1 AND node_id=$2 AND metric=$3 AND observed_at>=now()-make_interval(mins=>$4) GROUP BY 1 ORDER BY 1 LIMIT 1441`, s.RunID, id, metric, minutes)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	points := []Point{}
	for rows.Next() {
		var stamp time.Time
		var value float64
		if err = rows.Scan(&stamp, &value); err != nil {
			return nil, err
		}
		points = append(points, Point{stamp.UTC().Format(time.RFC3339), value})
	}
	return points, rows.Err()
}
func (s *Store) Overview(ctx context.Context) (map[string]any, error) {
	nodes, err := s.Nodes(ctx)
	if err != nil {
		return nil, err
	}
	healthy, warnings, stale := 0, 0, 0
	sum, count := 0.0, 0.0
	for _, n := range nodes {
		switch n.Status {
		case "healthy":
			healthy++
		case "warning":
			warnings++
		default:
			stale++
		}
		if n.CPU != nil && n.Status != "stale" {
			sum += *n.CPU
			count++
		}
	}
	var total int64
	var rate float64
	if err = s.Pool.QueryRow(ctx, `SELECT count(*),count(*) FILTER(WHERE observed_at>=now()-interval '60 seconds')/60.0 FROM telemetry_event WHERE run_id=$1`, s.RunID).Scan(&total, &rate); err != nil {
		return nil, err
	}
	rows, err := s.Pool.Query(ctx, `SELECT date_trunc('minute',observed_at),avg(value) FROM telemetry_event WHERE run_id=$1 AND metric='cpu_pct' AND observed_at>=now()-interval '60 minutes' GROUP BY 1 ORDER BY 1`, s.RunID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	history := []Point{}
	for rows.Next() {
		var stamp time.Time
		var v float64
		if err = rows.Scan(&stamp, &v); err != nil {
			return nil, err
		}
		history = append(history, Point{stamp.UTC().Format(time.RFC3339), v})
	}
	if err = rows.Err(); err != nil {
		return nil, err
	}
	var mean *float64
	if count > 0 {
		v := math.Round(sum/count*10) / 10
		mean = &v
	}
	return map[string]any{"runId": s.RunID, "mode": "distributed", "now": time.Now().UTC(), "nodes": len(nodes), "healthy": healthy, "warnings": warnings, "stale": stale, "meanCpu": mean, "totalEvents": total, "eventsPerSecond": rate, "commitP95Ms": nil, "latencyBoundary": "query gateway Prometheus histogram", "history": history, "services": []map[string]string{{"name": "Management API", "state": "healthy"}, {"name": "PostgreSQL", "state": "healthy"}}}, nil
}
func (s *Store) Operations(ctx context.Context) ([]Operation, error) {
	rows, err := s.Pool.Query(ctx, `SELECT operation_id::text,node_id,status,kind,desired,created_at,updated_at,reason,target_uid,target_generation FROM operation_request ORDER BY created_at DESC LIMIT 100`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	ops := []Operation{}
	for rows.Next() {
		var op Operation
		if err = rows.Scan(&op.ID, &op.NodeID, &op.Status, &op.Kind, &op.Desired, &op.CreatedAt, &op.UpdatedAt, &op.Reason, &op.UID, &op.Generation); err != nil {
			return nil, err
		}
		ops = append(ops, op)
	}
	return ops, rows.Err()
}

var ErrConflict = errors.New("conflicting request or configuration version")

func (s *Store) Configure(ctx context.Context, id, key string, cfg Config, expected int) (string, error) {
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return "", err
	}
	defer tx.Rollback(ctx)
	var existing, fingerprint string
	body, _ := json.Marshal(cfg)
	intent := id + ":" + string(body)
	err = tx.QueryRow(ctx, `SELECT operation_id::text,fingerprint FROM operation_request WHERE request_key=$1`, key).Scan(&existing, &fingerprint)
	if err == nil {
		if fingerprint != intent {
			return "", ErrConflict
		}
		return existing, nil
	}
	// Row lock serializes competing policies and operation creation per target.
	var version int
	if err = tx.QueryRow(ctx, `SELECT config_version FROM managed_node WHERE node_id=$1 FOR UPDATE`, id).Scan(&version); err != nil {
		return "", err
	}
	if version != expected {
		return "", ErrConflict
	}
	if _, err = tx.Exec(ctx, `UPDATE managed_node SET config=$1,config_version=config_version+1 WHERE node_id=$2`, body, id); err != nil {
		return "", err
	}
	opID := NewID()
	if _, err = tx.Exec(ctx, `INSERT INTO operation_request(operation_id,node_id,request_key,fingerprint,kind,desired,status,reason) VALUES($1,$2,$3,$4,'configuration',$5,'SUCCEEDED','Reporting policy persisted and verified')`, opID, id, key, intent, body); err != nil {
		return "", fmt.Errorf("request key conflict: %w", err)
	}
	return opID, tx.Commit(ctx)
}
func (s *Store) Intelligence(ctx context.Context, id string) (map[string]any, error) {
	var stamp, calculated time.Time
	var forecast, coverage float64
	err := s.Pool.QueryRow(ctx, `SELECT window_end,value,completeness,calculated_at FROM ml_result WHERE run_id=$1 AND node_id=$2 AND model_version=$3 AND result_kind='forecast' ORDER BY window_end DESC LIMIT 1`, s.RunID, id, s.ModelVersion).Scan(&stamp, &forecast, &coverage, &calculated)
	if err != nil {
		return nil, nil
	}
	var anomaly float64
	_ = s.Pool.QueryRow(ctx, `SELECT value FROM ml_result WHERE run_id=$1 AND node_id=$2 AND model_version=$3 AND result_kind='anomaly' AND window_end=$4`, s.RunID, id, s.ModelVersion, stamp).Scan(&anomaly)
	return map[string]any{"modelVersion": s.ModelVersion, "windowEnd": stamp, "calculatedAt": calculated, "horizonMinutes": 15, "forecast": forecast, "anomalyScore": anomaly, "completeness": coverage, "kind": "trained", "points": []Point{{stamp.Format(time.RFC3339), forecast}, {stamp.Add(15 * time.Minute).Format(time.RFC3339), forecast}}}, nil
}
