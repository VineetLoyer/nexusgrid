"""Bounded lookback recomputes eligible windows outside the ingestion path."""

import os
from datetime import datetime, timedelta, timezone
import joblib
import numpy as np
import pandas as pd
import psycopg
from .features import FEATURES, ANOMALY_FEATURES, aggregate, features


def score_once(connection, artifact):
    run = os.getenv("RUN_ID", "run01")
    # Grace closes event-time windows; each node is scored independently.
    end = datetime.now(timezone.utc).replace(second=0, microsecond=0) - timedelta(
        minutes=1
    )
    start = end - timedelta(minutes=90)
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT event_id,run_id,node_id,metric,observed_at,value FROM telemetry_event WHERE run_id=%s AND observed_at>%s AND observed_at<=%s ORDER BY node_id,observed_at",
            (run, start, end),
        )
        rows = cursor.fetchall()
        columns = [d.name for d in cursor.description]
    if not rows:
        return 0
    frame = features(aggregate(pd.DataFrame(rows, columns=columns)))
    if frame.empty:
        return 0
    # Recompute a trailing ten-minute range with stable result keys.
    frame = frame[frame.window_end >= pd.Timestamp(end - timedelta(minutes=10))]
    if frame.empty:
        return 0
    forecast = np.clip(artifact["forecast"].predict(frame[FEATURES]), 0, 100)
    anomaly = -artifact["detector"].score_samples(frame[ANOMALY_FEATURES])
    version = artifact["metadata"]["model_version"]
    with connection.cursor() as cursor:
        for index, (_, row) in enumerate(frame.iterrows()):
            for kind, value in [
                ("forecast", forecast[index]),
                ("anomaly", anomaly[index]),
            ]:
                cursor.execute(
                    """INSERT INTO ml_result(run_id,node_id,window_end,model_version,result_kind,horizon_minutes,value,completeness)
                    VALUES(%s,%s,%s,%s,%s,15,%s,%s) ON CONFLICT(run_id,node_id,window_end,model_version,result_kind,horizon_minutes)
                    DO UPDATE SET value=EXCLUDED.value,completeness=EXCLUDED.completeness,calculated_at=now()""",
                    (
                        run,
                        row.node_id,
                        row.window_end.to_pydatetime(),
                        version,
                        kind,
                        float(value),
                        float(row.completeness),
                    ),
                )
    connection.commit()
    return len(frame)


def load_artifact():
    # Load only artifacts trained locally by the supplied training command.
    return joblib.load(os.getenv("MODEL_PATH", "models/resource-v1.joblib"))


def run_once():
    artifact = load_artifact()
    with psycopg.connect(os.environ["DATABASE_URL"]) as connection:
        return score_once(connection, artifact)
