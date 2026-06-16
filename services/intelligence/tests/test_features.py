import pandas as pd
import numpy as np
from nexusgrid.features import features, aggregate, chronological_split, FEATURES
from nexusgrid.dataset import dataset


def test_future_changes_cannot_change_past_features():
    windows = dataset(days=1, nodes=2)
    before = features(windows)
    boundary = pd.Timestamp("2026-06-08T12:00:00Z")
    windows.loc[windows.window_end > boundary, "cpu_mean"] = 99
    after = features(windows)
    pd.testing.assert_frame_equal(
        before.loc[before.window_end <= boundary, FEATURES],
        after.loc[after.window_end <= boundary, FEATURES],
    )


def test_splits_exclude_targets_crossing_boundaries():
    frame = features(dataset(nodes=1), target=True)
    train, validation, test = chronological_split(frame)
    assert train.target_time.max() < validation.window_end.min()
    assert validation.target_time.max() < test.window_end.min()
    assert set(FEATURES) <= set(frame.columns)


def test_missing_minute_does_not_compress_a_lag():
    windows = dataset(days=1, nodes=1).iloc[:140].copy()
    missing = windows.window_end.iloc[80]
    frame = features(windows[windows.window_end != missing])
    assert windows.window_end.iloc[75] in set(frame.window_end)
    assert missing + pd.Timedelta(minutes=1) not in set(frame.window_end)


def test_window_endpoint_deduplication_and_completeness():
    rows = []
    for metric in ["cpu_pct", "memory_pct", "network_bytes_sec"]:
        for index in range(1, 13):
            rows.append(
                {
                    "event_id": f"{metric}-{index}",
                    "run_id": "r",
                    "node_id": "node01",
                    "metric": metric,
                    "observed_at": pd.Timestamp("2026-06-08T00:00:00Z")
                    + pd.Timedelta(seconds=index * 5),
                    "value": float(index),
                }
            )
    result = aggregate(pd.DataFrame(rows + [rows[0]]))
    assert len(result) == 1 and result.completeness.iloc[0] == 1
    assert result.window_end.iloc[0] == pd.Timestamp("2026-06-08T00:01:00Z")
    assert result.cpu_mean.iloc[0] == 6.5
    incomplete = aggregate(pd.DataFrame(rows[1:]))
    assert np.isclose(incomplete.completeness.iloc[0], 11 / 12)
