"""One-minute windows and causal features shared by training and serving."""

import numpy as np
import pandas as pd

FEATURES = [
    "cpu_mean",
    "cpu_max",
    "memory_mean",
    "network_mean",
    "cpu_lag_1",
    "cpu_lag_5",
    "cpu_lag_15",
    "cpu_rolling_5",
    "cpu_std_5",
    "cpu_slope_5",
    "hour_sin",
    "hour_cos",
]
ANOMALY_FEATURES = ["cpu_excess_60", "memory_excess_60", "network_excess_60"]
FEATURES += ANOMALY_FEATURES
KEYS = ["run_id", "node_id"]


def aggregate(events: pd.DataFrame) -> pd.DataFrame:
    """Windows are (t-60s,t]; require all 12 expected values per metric."""
    events = events.drop_duplicates("event_id").copy()
    events["observed_at"] = pd.to_datetime(events["observed_at"], utc=True)
    events["window_end"] = events["observed_at"].dt.ceil("min")
    group = events.groupby(KEYS + ["window_end", "metric"])["value"]
    means = group.mean().unstack("metric")
    counts = group.count().unstack("metric").fillna(0)
    maxima = group.max().unstack("metric")
    required = ["cpu_pct", "memory_pct", "network_bytes_sec"]
    for metric in required:
        if metric not in means:
            means[metric] = np.nan
            counts[metric] = 0
    result = means.rename(
        columns={
            "cpu_pct": "cpu_mean",
            "memory_pct": "memory_mean",
            "network_bytes_sec": "network_mean",
        }
    )
    result["cpu_max"] = maxima.get("cpu_pct", np.nan)
    result["completeness"] = (counts[required].min(axis=1) / 12).clip(upper=1)
    return result.reset_index()


def features(windows: pd.DataFrame, target: bool = False) -> pd.DataFrame:
    results = []
    for _, group in windows.groupby(KEYS, sort=False):
        group = group.sort_values("window_end").copy()
        group["window_end"] = pd.to_datetime(group["window_end"], utc=True)
        # Reindex every minute so a lag means elapsed time, not the previous row.
        index = pd.date_range(
            group.window_end.min(), group.window_end.max(), freq="min"
        )
        run, node = group.iloc[0][KEYS]
        group = group.set_index("window_end").reindex(index)
        group.index.name = "window_end"
        group["run_id"], group["node_id"] = run, node
        valid_cpu = group.cpu_mean.where(group.completeness >= 1)
        for lag in [1, 5, 15]:
            group[f"cpu_lag_{lag}"] = valid_cpu.shift(lag)
        group["cpu_rolling_5"] = valid_cpu.rolling(5, min_periods=5).mean()
        group["cpu_std_5"] = valid_cpu.rolling(5, min_periods=5).std(ddof=0)
        group["cpu_slope_5"] = (valid_cpu - valid_cpu.shift(5)) / 5
        # Pressure is an increase relative to a causal hourly context. Negative
        # recovery edges remain ordinary recovery, rather than new incidents.
        group["cpu_excess_60"] = (valid_cpu - valid_cpu.shift(60)).clip(lower=0)
        memory = group.memory_mean.where(group.completeness >= 1)
        network = group.network_mean.where(group.completeness >= 1)
        group["memory_excess_60"] = (memory - memory.shift(60)).clip(lower=0)
        group["network_excess_60"] = (
            network / network.shift(60).replace(0, np.nan) - 1
        ).clip(lower=0)
        minute = group.index.hour * 60 + group.index.minute
        group["hour_sin"] = np.sin(minute * 2 * np.pi / 1440)
        group["hour_cos"] = np.cos(minute * 2 * np.pi / 1440)
        if target:
            group["target"] = valid_cpu.shift(-15)
            group["target_time"] = group.index + pd.Timedelta(minutes=15)
        group = group.reset_index()
        group = group.loc[group.completeness >= 1].dropna(
            subset=FEATURES + (["target"] if target else [])
        )
        results.append(group)
    return pd.concat(results, ignore_index=True) if results else pd.DataFrame()


def chronological_split(frame: pd.DataFrame):
    start = frame.window_end.min().normalize()
    train_end, validation_end = start + pd.Timedelta(days=10), start + pd.Timedelta(
        days=12
    )
    train = frame[(frame.window_end < train_end) & (frame.target_time < train_end)]
    validation = frame[
        (frame.window_end >= train_end)
        & (frame.window_end < validation_end)
        & (frame.target_time < validation_end)
    ]
    test = frame[
        (frame.window_end >= validation_end)
        & (frame.target_time < start + pd.Timedelta(days=14))
    ]
    return train, validation, test
