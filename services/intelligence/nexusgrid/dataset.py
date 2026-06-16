"""Seeded, labelled workload windows for repeatable model evaluation."""

import numpy as np
import pandas as pd


def dataset(seed: int = 42, days: int = 14, nodes: int = 20) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    minutes = np.arange(days * 1440)
    stamps = pd.date_range("2026-06-08", periods=len(minutes), freq="min", tz="UTC")
    frames = []
    for node in range(nodes):
        phase = node * 0.38
        cpu = (
            36
            + node * 0.6
            + 12 * np.sin(minutes * 2 * np.pi / 1440 + phase)
            + 4 * np.sin(minutes / 43)
            + rng.normal(0, 1.4, len(minutes))
        )
        memory = (
            48
            + node * 0.9
            + 4 * np.sin(minutes / 270 + phase)
            + rng.normal(0, 0.8, len(minutes))
        )
        network = (2 + cpu / 40 + rng.normal(0, 0.08, len(minutes))) * 1048576
        labels = np.zeros(len(minutes), dtype=int)
        # Independently scheduled incidents; detector outputs never define labels.
        for day in range(days):
            start = day * 1440 + int(rng.integers(120, 1250))
            end = min(start + int(rng.integers(15, 40)), len(minutes))
            labels[start:end] = 1
            if (node + day) % 3 == 0:
                memory[start:end] += np.linspace(15, 35, end - start)
            elif (node + day) % 3 == 1:
                cpu[start:end] += 37
                network[start:end] *= 2.8
            else:
                cpu[start:end] += 30
                memory[start:end] += 22
        cpu = np.clip(cpu, 0, 100)
        frames.append(
            pd.DataFrame(
                {
                    "run_id": f"training-{seed}",
                    "node_id": f"node{node+1:02d}",
                    "window_end": stamps,
                    "cpu_mean": cpu,
                    "cpu_max": np.minimum(cpu + rng.uniform(1, 4, len(cpu)), 100),
                    "memory_mean": np.clip(memory, 0, 100),
                    "network_mean": network,
                    "completeness": 1.0,
                    "label": labels,
                }
            )
        )
    return pd.concat(frames, ignore_index=True)
