# Resource intelligence

The intelligence path turns committed observations into advisory capacity information. It is independent of telemetry acceptance: a model failure must never prevent an event from reaching durable history.

## Two runtime models

| Runtime        | Model version         | Purpose                                                                    |
| -------------- | --------------------- | -------------------------------------------------------------------------- |
| Local console  | `rolling-baseline-v1` | Immediate fifteen-minute trend outlook from local CPU history              |
| Python service | `resource-v1`         | Isolation Forest resource-pressure score and gradient-boosted CPU forecast |

The version appears in the console. The local baseline is not presented as a trained model result. Both paths expose window time, calculation time, horizon, and input coverage.

![Resource intelligence cards](./screenshots/intelligence.png)

## Window preparation

Raw observations are deduplicated by event identity before aggregation. A one-minute window `(t−60s,t]` contains twelve expected values for each resource metric. The worker computes CPU mean/max, memory mean, network mean, and the minimum per-metric coverage. Incomplete windows are excluded from scoring; missing data remains unavailable.

Within each run and node, the feature function reindexes time to one-minute intervals. A missing minute therefore creates a missing lag, rather than silently making “one minute ago” mean “the previous available row.” The same implementation serves offline training and online scoring.

### Causal features

| Feature group          | Inputs                                                                  |
| ---------------------- | ----------------------------------------------------------------------- |
| Current resource state | CPU mean/max, memory mean, network throughput                           |
| CPU history            | 1-, 5-, and 15-minute lags                                              |
| Recent behavior        | Trailing five-minute mean, variability, and slope                       |
| Clock context          | Sine and cosine encoding of minute-of-day                               |
| Pressure context       | Positive CPU/memory change and network ratio against the preceding hour |

The detector uses the three pressure-context features. This makes the detection objective explicit: saturation, memory growth, and traffic pressure relative to recent operating context. A negative recovery edge is not itself a new pressure incident. This detector does not attempt to classify arbitrary decreases or missing telemetry as resource-pressure anomalies.

The forecast uses the complete ordered feature list. Hourly pressure context requires sixty minutes of history; the worker uses a ninety-minute lookback and scores a bounded trailing ten-minute range. Scoring becomes available after sufficient complete history has arrived.

## Training and evaluation

The seeded dataset produces fourteen days of one-minute windows for twenty logical nodes. It combines node baselines, daily cycles, correlated CPU/network movement, ordinary variation, and independently labelled pressure intervals. The raw-event workload and the offline window dataset are separate: training does not require replaying fourteen days through Kafka.

Chronological eligibility:

| Period     | Use                                             |
| ---------- | ----------------------------------------------- |
| Days 1–10  | Fit models using eligible training rows         |
| Days 11–12 | Select the detector score threshold             |
| Days 13–14 | Held-out evaluation with the selected threshold |

The CPU target is the mean for the minute ending fifteen minutes after the feature window. A training row is excluded if its target crosses the training boundary; validation uses the same rule. All preprocessing and feature definitions are fixed before final scoring. Training artifacts record cutoffs, feature order, threshold, model version, and measurement counts.

### Anomaly detection

Isolation Forest uses one hundred trees, at most 256 samples per tree, and a fixed random seed. It is fit on normal training windows. Scores use `-score_samples()`, so higher means more unusual pressure context. The decision threshold maximizes validation F1 over a bounded quantile grid, then stays fixed on the test period.

Evaluation reports precision, recall, F1, and the `[TN, FP, FN, TP]` confusion matrix. Ordinary accuracy is insufficient for rare incidents. Window-level metrics also differ from incident-level grouping; the supplied evaluation uses windows.

### CPU forecast

`HistGradientBoostingRegressor` predicts the fifteen-minute CPU target. Output is bounded to 0–100%. The report compares MAE in CPU percentage points and RMSE against a persistence baseline that predicts current CPU at the future target time. A lower MAE is useful only when both methods score the same eligible targets.

## Reproduce locally

Create a Python 3.11 virtual environment and install the pinned requirements:

```sh
python -m venv .venv
# Windows: .venv\Scripts\activate
# macOS / Linux: source .venv/bin/activate
python -m pip install -r services/intelligence/requirements.txt
```

From the repository root:

```sh
# macOS / Linux
PYTHONPATH=services/intelligence python -m pytest services/intelligence/tests -q
PYTHONPATH=services/intelligence OMP_NUM_THREADS=2 python -m nexusgrid.train --seed 73 --nodes 20
```

PowerShell:

```powershell
$env:PYTHONPATH = 'services/intelligence'
$env:OMP_NUM_THREADS = '2'
& .venv/Scripts/python.exe -m pytest services/intelligence/tests -q
& .venv/Scripts/python.exe -m nexusgrid.train --seed 73 --nodes 20
```

Outputs are `models/resource-v1.joblib` and `reports/evaluation.json`; both are excluded from Git. The checked-in [validation record](./testing.md) gives the result of the latest verified run. Use the report produced by your own command when assessing another seed or configuration.

## Serving

Compose trains the artifact in the intelligence image and starts FastAPI with a thirty-second window job. `DATABASE_URL`, `RUN_ID`, and `MODEL_PATH` select the input and artifact. `/health` reports worker outcome and `/model` returns training metadata. Go reads the selected `MODEL_VERSION` from persisted `ml_result` rows.

Result keys contain run, node, window end, model version, kind, and horizon. A retry updates the same key. The worker recomputes a bounded lookback to pick up recent late observations. Corrections outside that lookback need targeted recomputation. The selected management model version prevents a late result from a different version replacing the active version's output.

Only load joblib artifacts produced by the local training command or another explicitly trusted source. Promote model and feature schema together. Drift monitoring, calibrated intervals, negative-load anomaly classes, held-out node evaluation, and externally sourced operational datasets are extension points before broadening the use case.
