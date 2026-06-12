CREATE TABLE managed_node (
  node_id varchar(8) PRIMARY KEY,
  region text NOT NULL,
  role text NOT NULL,
  namespace text NOT NULL DEFAULT 'nexusgrid-workloads',
  deployment_name text NOT NULL UNIQUE,
  config jsonb NOT NULL DEFAULT '{"reportingInterval":5,"alertThreshold":85}',
  config_version integer NOT NULL DEFAULT 1
);
INSERT INTO managed_node(node_id,region,role,deployment_name)
SELECT 'node'||lpad(i::text,2,'0'), (ARRAY['us-east-1','us-west-2','eu-west-1'])[1+(i-1)%3],
  (ARRAY['compute','gateway','worker','storage'])[1+(i-1)%4], 'ng-node'||lpad(i::text,2,'0')
FROM generate_series(1,20) AS i;

CREATE TABLE telemetry_event (
  event_id varchar(180) PRIMARY KEY,
  run_id varchar(48) NOT NULL,
  node_id varchar(8) NOT NULL REFERENCES managed_node,
  sequence bigint NOT NULL CHECK(sequence>=0),
  metric varchar(32) NOT NULL CHECK(metric IN ('cpu_pct','memory_pct','network_bytes_sec')),
  observed_at timestamptz NOT NULL,
  value double precision NOT NULL CHECK(value>=0 AND value<'Infinity'::float8 AND (metric='network_bytes_sec' OR value<=100)),
  received_at timestamptz NOT NULL DEFAULT now(),
  schema_version smallint NOT NULL DEFAULT 1 CHECK(schema_version=1),
  UNIQUE(run_id,node_id,sequence,metric)
);
CREATE INDEX telemetry_history ON telemetry_event(run_id,node_id,metric,observed_at);
CREATE TABLE node_metric_latest (
  run_id varchar(48) NOT NULL,
  node_id varchar(8) NOT NULL REFERENCES managed_node,
  metric varchar(32) NOT NULL,
  sequence bigint NOT NULL,
  observed_at timestamptz NOT NULL,
  value double precision NOT NULL,
  PRIMARY KEY(run_id,node_id,metric)
);
CREATE TABLE quarantine (
  id bigserial PRIMARY KEY,
  source text NOT NULL,
  event_id text,
  reason text NOT NULL,
  payload text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE operation_request (
  operation_id uuid PRIMARY KEY,
  node_id varchar(8) NOT NULL REFERENCES managed_node,
  request_key varchar(128) NOT NULL UNIQUE,
  fingerprint text NOT NULL,
  kind text NOT NULL,
  desired jsonb NOT NULL,
  status text NOT NULL CHECK(status IN ('ACCEPTED','PROGRESSING','SUCCEEDED','FAILED','UNKNOWN')),
  target_uid text,
  target_generation bigint,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  reason text NOT NULL DEFAULT ''
);
CREATE UNIQUE INDEX one_active_operation ON operation_request(node_id) WHERE status IN ('ACCEPTED','PROGRESSING','UNKNOWN');
CREATE TABLE ml_result (
  run_id varchar(48) NOT NULL,
  node_id varchar(8) NOT NULL REFERENCES managed_node,
  window_end timestamptz NOT NULL,
  model_version text NOT NULL,
  result_kind text NOT NULL,
  horizon_minutes integer NOT NULL DEFAULT 15,
  value double precision NOT NULL,
  completeness double precision NOT NULL CHECK(completeness BETWEEN 0 AND 1),
  calculated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(run_id,node_id,window_end,model_version,result_kind,horizon_minutes)
);
CREATE INDEX ml_latest ON ml_result(run_id,node_id,model_version,window_end DESC);
