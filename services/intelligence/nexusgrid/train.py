"""Train, threshold on validation, and evaluate once on the held-out period."""

import argparse
import json
from pathlib import Path
import joblib
import numpy as np
from sklearn.ensemble import HistGradientBoostingRegressor, IsolationForest
from sklearn.metrics import (
    precision_recall_fscore_support,
    mean_absolute_error,
    mean_squared_error,
    confusion_matrix,
)
from .dataset import dataset
from .features import FEATURES, ANOMALY_FEATURES, features, chronological_split


def train(
    seed=42,
    nodes=20,
    output="models/resource-v1.joblib",
    report="reports/evaluation.json",
):
    frame = features(dataset(seed=seed, nodes=nodes), target=True)
    training, validation, test = chronological_split(frame)
    detector = IsolationForest(
        n_estimators=100, max_samples=256, random_state=seed, n_jobs=2
    )
    detector.fit(training.loc[training.label == 0, ANOMALY_FEATURES])
    scores = -detector.score_samples(validation[ANOMALY_FEATURES])
    thresholds = np.quantile(scores, np.linspace(0.90, 0.999, 120))

    def f1_at(threshold):
        return precision_recall_fscore_support(
            validation.label, scores >= threshold, average="binary", zero_division=0
        )[2]

    threshold = float(max(thresholds, key=f1_at))
    forecast = HistGradientBoostingRegressor(
        max_iter=100, max_leaf_nodes=20, learning_rate=0.08, random_state=seed
    )
    forecast.fit(training[FEATURES], training.target)
    predicted = (-detector.score_samples(test[ANOMALY_FEATURES]) >= threshold).astype(
        int
    )
    precision, recall, f1, _ = precision_recall_fscore_support(
        test.label, predicted, average="binary", zero_division=0
    )
    forecast_values = np.clip(forecast.predict(test[FEATURES]), 0, 100)
    result = {
        "model_version": "resource-v1",
        "seed": seed,
        "nodes": nodes,
        "features": FEATURES,
        "anomaly_features": ANOMALY_FEATURES,
        "horizon_minutes": 15,
        "split_rows": {
            "train": len(training),
            "validation": len(validation),
            "test": len(test),
        },
        "anomaly": {
            "precision": precision,
            "recall": recall,
            "f1": f1,
            "threshold": threshold,
            "confusion_matrix_tn_fp_fn_tp": confusion_matrix(
                test.label, predicted, labels=[0, 1]
            )
            .ravel()
            .tolist(),
        },
        "forecast": {
            "mae_pp": mean_absolute_error(test.target, forecast_values),
            "rmse_pp": float(np.sqrt(mean_squared_error(test.target, forecast_values))),
            "persistence_mae_pp": mean_absolute_error(test.target, test.cpu_mean),
        },
        "training_cutoff": str(training.window_end.max()),
        "test_start": str(test.window_end.min()),
        "test_end": str(test.window_end.max()),
    }
    Path(output).parent.mkdir(parents=True, exist_ok=True)
    Path(report).parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(
        {
            "detector": detector,
            "forecast": forecast,
            "threshold": threshold,
            "metadata": result,
        },
        output,
    )
    Path(report).write_text(json.dumps(result, indent=2), encoding="utf-8")
    print(json.dumps(result, indent=2))
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--nodes", type=int, default=20)
    parser.add_argument("--output", default="models/resource-v1.joblib")
    parser.add_argument("--report", default="reports/evaluation.json")
    args = parser.parse_args()
    train(**vars(args))
