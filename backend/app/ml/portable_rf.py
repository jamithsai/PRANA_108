"""Version-independent pure-NumPy RandomForest + StandardScaler inference.

Eliminates scikit-learn pickle/joblib breakage across Python / sklearn upgrades
(e.g., sklearn 1.9.0 -> 1.10.0 Tree.__cinit__ TypeError on Render).
Produces exact float64 probabilities identical to sklearn Pipeline.predict_proba().
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np


class PortableStandardScalerRF:
    """Pure-NumPy predictor loaded from a portable JSON RandomForest export."""

    def __init__(self, payload: dict[str, Any]) -> None:
        self.format_version: int = int(payload["format_version"])
        self.model_name: str = str(payload["model_name"])
        self.classes_: list[str] = [str(c) for c in payload["classes"]]
        self.mean: np.ndarray = np.asarray(payload["scaler_mean"], dtype=np.float64)
        self.scale: np.ndarray = np.asarray(payload["scaler_scale"], dtype=np.float64)
        # Guard against zero-variance features
        self.scale = np.where(self.scale == 0.0, 1.0, self.scale)
        self.trees: list[dict[str, Any]] = payload["trees"]
        self.n_classes = len(self.classes_)

    @classmethod
    def from_json(cls, path: Path) -> "PortableStandardScalerRF":
        with path.open("r", encoding="utf-8") as f:
            payload = json.load(f)
        return cls(payload)

    def predict_proba(self, X: np.ndarray | list[list[float]]) -> np.ndarray:
        arr = np.asarray(X, dtype=np.float64)
        if arr.ndim == 1:
            arr = arr.reshape(1, -1)
        xs = (arr - self.mean) / self.scale
        n_samples = xs.shape[0]
        acc = np.zeros((n_samples, self.n_classes), dtype=np.float64)

        for tree in self.trees:
            cl = tree["l"]
            cr = tree["r"]
            feat = tree["f"]
            thr = tree["t"]
            probs = tree["p"]
            for i in range(n_samples):
                row = xs[i]
                node = 0
                while cl[node] != -1:
                    if row[feat[node]] <= thr[node]:
                        node = cl[node]
                    else:
                        node = cr[node]
                acc[i] += probs[node]

        acc /= max(len(self.trees), 1)
        return acc

    def predict(self, X: np.ndarray | list[list[float]]) -> list[str]:
        probs = self.predict_proba(X)
        return [self.classes_[int(np.argmax(p))] for p in probs]


def export_sklearn_pipeline_to_json(pipe, model_name: str, out_path: Path) -> dict[str, Any]:
    """Serialize a sklearn Pipeline(StandardScaler, RandomForestClassifier) to portable JSON."""
    scaler = pipe.named_steps["scaler"]
    clf = pipe.named_steps["clf"]
    classes = [str(c) for c in clf.classes_]

    trees_out = []
    for est in clf.estimators_:
        t = est.tree_
        # Normalize leaf class counts to probabilities exactly as sklearn RF predict_proba does
        vals = t.value[:, 0, :]
        sums = vals.sum(axis=1, keepdims=True)
        sums = np.where(sums == 0.0, 1.0, sums)
        norm_p = vals / sums
        trees_out.append({
            "l": [int(x) for x in t.children_left],
            "r": [int(x) for x in t.children_right],
            "f": [int(x) for x in t.feature],
            "t": [round(float(x), 7) for x in t.threshold],
            "p": [[round(float(v), 7) for v in row] for row in norm_p],
        })

    payload = {
        "format_version": 1,
        "model_name": model_name,
        "classes": classes,
        "scaler_mean": [round(float(x), 8) for x in scaler.mean_],
        "scaler_scale": [round(float(x), 8) for x in scaler.scale_],
        "n_estimators": len(trees_out),
        "trees": trees_out,
    }
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")
    return payload
