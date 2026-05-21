"""Common utilities for fault detection + severity scoring experiments."""

from __future__ import annotations

import json
import os
from dataclasses import dataclass
from typing import Iterable, List, Optional, Tuple

import numpy as np

try:
    import pandas as pd
except Exception as exc:  # pragma: no cover - optional dependency
    pd = None

from sklearn.model_selection import train_test_split
from sklearn.preprocessing import MultiLabelBinarizer, StandardScaler
from sklearn.pipeline import Pipeline
from sklearn.metrics import (
    accuracy_score,
    average_precision_score,
    f1_score,
    r2_score,
    mean_squared_error,
)

DEFAULT_DATA_PATH = "/home/atharva/Desktop/TRIALS/fault severity scale/severity_scored_data.csv"
TARGET_FAULT_COL = "fault_description"
SEVERITY_COL = "fault_severity"

DROP_COLS = {
    "record_id",
    "vehicle_id",
    "health_status",
    "has_fault",
    TARGET_FAULT_COL,
    SEVERITY_COL,
}

SEVERITY_FEATURE_SUFFIX = "_severity"

# Sensor limits for input validation
SENSOR_LIMITS = {
    "oil_sensor_voltage": ("Volts (V)", 0.25, 4.75),
    "engine_temp_celsius": ("°C", -40.0, 125.0),
    "ambient_temp_celsius": ("°C", -40.0, 60.0),
    "engine_rpm": ("RPM", 0.0, 8500.0),
    "crankshaft_rpm": ("RPM", 0.0, 8500.0),
    "vehicle_speed_mph": ("MPH", 0.0, 160.0),
    "wheel_speed_rpm": ("RPM", 0.0, 2500.0),
    "oil_pressure_psi": ("PSI", 5.0, 100.0),
    "chassis_vibration_1_3hz": ("g / Amplitude", 0.0, 1.5),
    "engine_vibration_freq_hz": ("Hz", 0.0, 200.0),
    "knock_sensor_frequency_hz": ("Hz", 1000.0, 20000.0),
    "o2_sensor_percent": ("% (Lambda)", 0.1, 2.0),
    "hc_ppm": ("ppm", 0.0, 1000.0),
    "co_percent": ("%", 0.0, 10.0),
    "nox_ppm": ("ppm", 0.0, 5000.0),
    "cabin_noise_db": ("dB", 30.0, 100.0),
}


@dataclass
class DataBundle:
    X: np.ndarray
    y_fault: np.ndarray
    y_severity: np.ndarray
    fault_labels: List[str]
    feature_names: List[str]


def _require_pandas() -> None:
    if pd is None:
        raise RuntimeError(
            "pandas is required for these scripts. Please install pandas and retry."
        )


def _split_fault_labels(series: Iterable[str]) -> List[List[str]]:
    labels = []
    for raw in series:
        if raw is None or str(raw).strip() == "":
            labels.append([])
            continue
        text = str(raw)
        if ";" in text:
            parts = [p.strip() for p in text.split(";") if p.strip()]
        elif "|" in text:
            parts = [p.strip() for p in text.split("|") if p.strip()]
        elif "," in text and text.count(",") >= 1:
            parts = [p.strip() for p in text.split(",") if p.strip()]
        else:
            parts = [text.strip()]
        labels.append(parts)
    return labels


def evaluate_input_quality(
    df: "pd.DataFrame",
    critical_features: Optional[Iterable[str]] = None,
    limits: Optional[dict] = None,
) -> "pd.DataFrame":
    """Return per-row missing-critical and out-of-range flags for input data."""
    _require_pandas()
    critical = set(critical_features or SENSOR_LIMITS.keys())
    limits = limits or SENSOR_LIMITS

    missing_list = []
    out_of_range_list = []
    for _, row in df.iterrows():
        missing = []
        for feat in critical:
            if feat not in df.columns or pd.isna(row.get(feat)):
                missing.append(feat)

        out_of_range = []
        for feat, (_, low, high) in limits.items():
            if feat not in df.columns:
                continue
            val = row.get(feat)
            if pd.isna(val):
                continue
            try:
                if float(val) < low or float(val) > high:
                    out_of_range.append(feat)
            except Exception:
                out_of_range.append(feat)

        missing_list.append(";".join(sorted(missing)) if missing else "")
        out_of_range_list.append(";".join(sorted(out_of_range)) if out_of_range else "")

    return pd.DataFrame(
        {
            "missing_critical_features": missing_list,
            "out_of_range_features": out_of_range_list,
        }
    )


def load_data(
    path: str = DEFAULT_DATA_PATH,
    target_fault_col: str = TARGET_FAULT_COL,
    severity_col: str = SEVERITY_COL,
    include_severity_features: bool = True,
) -> DataBundle:
    _require_pandas()

    df = pd.read_csv(path)

    # Identify numeric feature columns
    numeric_cols = df.select_dtypes(include=["number"]).columns.tolist()

    # Optionally drop the engineered per-feature severity columns
    if not include_severity_features:
        numeric_cols = [c for c in numeric_cols if not c.endswith(SEVERITY_FEATURE_SUFFIX)]
        numeric_cols = [c for c in numeric_cols if c != "overall_severity"]

    # Remove target/leakage columns
    feature_cols = [c for c in numeric_cols if c not in DROP_COLS]

    # Build X
    X = df[feature_cols].copy()
    X = X.replace([np.inf, -np.inf], np.nan)
    X = X.fillna(X.median(numeric_only=True))

    # Fault labels (multi-label)
    fault_series = df[target_fault_col]
    labels = _split_fault_labels(fault_series)
    mlb = MultiLabelBinarizer()
    y_fault = mlb.fit_transform(labels)

    # Severity target
    y_severity = df[severity_col].astype(float).to_numpy()

    return DataBundle(
        X=X.to_numpy(),
        y_fault=y_fault,
        y_severity=y_severity,
        fault_labels=list(mlb.classes_),
        feature_names=feature_cols,
    )


def make_pipeline(model, scale: bool) -> Pipeline:
    if scale:
        return Pipeline([
            ("scaler", StandardScaler()),
            ("model", model),
        ])
    return Pipeline([("model", model)])


def compute_fault_scores(
    fault_proba: np.ndarray,
    severity_pred: np.ndarray,
) -> np.ndarray:
    # Normalize severity to 0-1 range using dataset scale 0-10
    severity_score = np.clip(severity_pred / 10.0, 0.0, 1.0)
    if severity_score.ndim == 1:
        severity_score = severity_score[:, None]
    return fault_proba * severity_score


def rule_based_severity(
    df: "pd.DataFrame",
    limits: Optional[dict] = None,
) -> Tuple[np.ndarray, np.ndarray]:
    """Piecewise severity score based on out-of-range distance from limits.

    Returns:
        severity_pred_0_10, severity_score_0_1
    """
    _require_pandas()
    limits = limits or SENSOR_LIMITS

    # Piecewise bins on normalized deviation beyond limits
    # 0 -> 0, <=0.05 -> 2, <=0.15 -> 4, <=0.30 -> 6, <=0.50 -> 8, >0.50 -> 10
    def _piecewise(dev: float) -> float:
        if dev <= 0.0:
            return 0.0
        if dev <= 0.05:
            return 2.0
        if dev <= 0.15:
            return 4.0
        if dev <= 0.30:
            return 6.0
        if dev <= 0.50:
            return 8.0
        return 10.0

    severity_vals = []
    for _, row in df.iterrows():
        per_feat = []
        for feat, (_, low, high) in limits.items():
            if feat not in df.columns:
                continue
            val = row.get(feat)
            if pd.isna(val):
                continue
            try:
                val_f = float(val)
            except Exception:
                continue

            if high == low:
                dev = 0.0
            elif val_f < low:
                dev = (low - val_f) / (high - low)
            elif val_f > high:
                dev = (val_f - high) / (high - low)
            else:
                dev = 0.0

            per_feat.append(_piecewise(dev))

        if not per_feat:
            severity_vals.append(0.0)
        else:
            # Average severity across available features
            severity_vals.append(float(np.mean(per_feat)))

    severity_pred = np.array(severity_vals, dtype=float)
    severity_score = np.clip(severity_pred / 10.0, 0.0, 1.0)
    return severity_pred, severity_score


def evaluate_and_save(
    model_name: str,
    out_dir: str,
    y_fault_true: np.ndarray,
    y_fault_proba: Optional[np.ndarray],
    y_sev_true: Optional[np.ndarray],
    y_sev_pred: Optional[np.ndarray],
    fault_labels: List[str],
) -> None:
    os.makedirs(out_dir, exist_ok=True)
    metrics = {}

    if y_fault_proba is not None:
        y_fault_pred = (y_fault_proba >= 0.5).astype(int)
        metrics["fault_accuracy"] = float(accuracy_score(y_fault_true, y_fault_pred))
        metrics["fault_f1_micro"] = float(f1_score(y_fault_true, y_fault_pred, average="micro"))
        metrics["fault_f1_macro"] = float(f1_score(y_fault_true, y_fault_pred, average="macro"))
        try:
            metrics["fault_avg_precision_micro"] = float(
                average_precision_score(y_fault_true, y_fault_proba, average="micro")
            )
        except Exception:
            metrics["fault_avg_precision_micro"] = None

        scores = compute_fault_scores(y_fault_proba, y_sev_pred if y_sev_pred is not None else np.zeros(len(y_fault_proba)))
        scores_path = os.path.join(out_dir, f"{model_name}_fault_scores.csv")
        with open(scores_path, "w", encoding="utf-8") as f:
            header = ["sample_id"] + [f"score::{lbl}" for lbl in fault_labels]
            f.write(",".join(header) + "\n")
            for i, row in enumerate(scores):
                f.write(",".join([str(i)] + [f"{v:.6f}" for v in row]) + "\n")

    if y_sev_pred is not None and y_sev_true is not None:
        # Compatible with sklearn versions that don't expose squared= in mean_squared_error
        mse = mean_squared_error(y_sev_true, y_sev_pred)
        metrics["severity_rmse"] = float(np.sqrt(mse))
        metrics["severity_r2"] = float(r2_score(y_sev_true, y_sev_pred))

    with open(os.path.join(out_dir, f"{model_name}_metrics.json"), "w", encoding="utf-8") as f:
        json.dump(metrics, f, indent=2)


def run_experiment(
    model_name: str,
    classifier=None,
    regressor=None,
    scale_classifier: bool = False,
    scale_regressor: bool = False,
    data_path: str = DEFAULT_DATA_PATH,
    include_severity_features: bool = True,
) -> None:
    bundle = load_data(path=data_path, include_severity_features=include_severity_features)

    X_train, X_test, y_fault_train, y_fault_test, y_sev_train, y_sev_test = train_test_split(
        bundle.X,
        bundle.y_fault,
        bundle.y_severity,
        test_size=0.2,
        random_state=42,
    )

    fault_proba = None
    if classifier is not None:
        clf = make_pipeline(classifier, scale_classifier)
        clf.fit(X_train, y_fault_train)
        if hasattr(clf, "predict_proba"):
            proba = clf.predict_proba(X_test)
            # OneVsRest returns list for each class in some estimators
            if isinstance(proba, list):
                proba = np.stack([p[:, 1] for p in proba], axis=1)
            fault_proba = proba
        else:
            # Fallback to decision_function scaled to 0-1
            if hasattr(clf, "decision_function"):
                decision = clf.decision_function(X_test)
                fault_proba = 1 / (1 + np.exp(-decision))

    sev_pred = None
    if regressor is not None:
        reg = make_pipeline(regressor, scale_regressor)
        reg.fit(X_train, y_sev_train)
        sev_pred = reg.predict(X_test)

    out_dir = os.path.join("/home/atharva/Desktop/TRIALS/model results/results", model_name)
    evaluate_and_save(
        model_name=model_name,
        out_dir=out_dir,
        y_fault_true=y_fault_test,
        y_fault_proba=fault_proba,
        y_sev_true=y_sev_test,
        y_sev_pred=sev_pred,
        fault_labels=bundle.fault_labels,
    )
