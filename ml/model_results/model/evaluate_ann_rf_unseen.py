"""Train ANN + RandomForest on main data, evaluate on unseen data."""

from __future__ import annotations

import argparse
import os
import json

import numpy as np
import pandas as pd

from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler, LabelEncoder
from sklearn.metrics import accuracy_score, f1_score, confusion_matrix
from sklearn.ensemble import RandomForestClassifier
from sklearn.neural_network import MLPClassifier

from common import (
    DEFAULT_DATA_PATH,
    DROP_COLS,
    evaluate_input_quality,
    SENSOR_LIMITS,
    rule_based_severity,
)


def _load_train():
    df = pd.read_csv(DEFAULT_DATA_PATH)
    num_cols = df.select_dtypes(include=["number"]).columns.tolist()
    feature_cols = [c for c in num_cols if c not in DROP_COLS]

    X = df[feature_cols].copy()
    X = X.replace([np.inf, -np.inf], np.nan)
    medians = X.median(numeric_only=True)
    X = X.fillna(medians)

    le = LabelEncoder()
    y = le.fit_transform(df["fault_description"].astype(str))
    labels = list(le.classes_)

    return X, y, labels, medians, feature_cols, le


def _align_unseen(df_unseen: pd.DataFrame, feature_cols: list[str], medians: pd.Series) -> pd.DataFrame:
    for col in feature_cols:
        if col not in df_unseen.columns:
            df_unseen[col] = np.nan
    X = df_unseen[feature_cols].copy()
    X = X.replace([np.inf, -np.inf], np.nan)
    X = X.fillna(medians)
    return X


def _add_missing_flags(df_raw: pd.DataFrame, feature_cols: list[str]) -> pd.DataFrame:
    flags = {}
    for col in feature_cols:
        if col in df_raw.columns:
            flags[f"{col}__missing"] = df_raw[col].isna().astype(int)
        else:
            flags[f"{col}__missing"] = 1
    return pd.DataFrame(flags)


def _choose_weight(proba_a: np.ndarray, proba_b: np.ndarray, y_true: np.ndarray) -> float:
    # Simple grid search on validation data for best accuracy
    best_w = 0.5
    best_acc = -1.0
    for w in [0.0, 0.25, 0.5, 0.75, 1.0]:
        fused = (w * proba_a) + ((1.0 - w) * proba_b)
        preds = np.argmax(fused, axis=1)
        acc = float(np.mean(preds == y_true))
        if acc > best_acc:
            best_acc = acc
            best_w = w
    return best_w


def _prob_from_model(model, X: np.ndarray) -> np.ndarray:
    if hasattr(model, "predict_proba"):
        return model.predict_proba(X)
    # fallback
    logits = model.decision_function(X)
    # binary or multiclass
    if logits.ndim == 1:
        p1 = 1 / (1 + np.exp(-logits))
        return np.vstack([1 - p1, p1]).T
    ex = np.exp(logits - logits.max(axis=1, keepdims=True))
    return ex / ex.sum(axis=1, keepdims=True)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--unseen", required=True, help="Path to unseen CSV")
    parser.add_argument("--out_dir", default="results/ann_rf_unseen", help="Output folder")
    args = parser.parse_args()

    os.makedirs(args.out_dir, exist_ok=True)

    X_train_df, y_train, labels, medians, feature_cols, le = _load_train()

    # Add missingness flags to improve robustness
    flags_train = _add_missing_flags(pd.read_csv(DEFAULT_DATA_PATH), feature_cols)
    X_train_full = pd.concat([X_train_df.reset_index(drop=True), flags_train.reset_index(drop=True)], axis=1)

    # Train ANN (MLP) and RF on full training data
    scaler = StandardScaler().fit(X_train_full.values)
    X_train_scaled = scaler.transform(X_train_full.values)

    ann = MLPClassifier(
        hidden_layer_sizes=(256, 128, 64),
        max_iter=1200,
        early_stopping=True,
        n_iter_no_change=25,
        random_state=42,
    )
    rf = RandomForestClassifier(n_estimators=300, random_state=42, n_jobs=-1)

    ann.fit(X_train_scaled, y_train)
    rf.fit(X_train_full.values, y_train)

    # Weight selection on train/val split
    X_tr, X_val, y_tr, y_val = train_test_split(X_train_full.values, y_train, test_size=0.2, random_state=42, stratify=y_train)
    X_tr_scaled = scaler.transform(X_tr)
    X_val_scaled = scaler.transform(X_val)
    ann_val = _prob_from_model(ann, X_val_scaled)
    rf_val = _prob_from_model(rf, X_val)
    best_w = _choose_weight(ann_val, rf_val, y_val)

    # Load unseen data and compute warnings
    unseen_df = pd.read_csv(args.unseen)
    warnings_df = evaluate_input_quality(
        unseen_df,
        critical_features=SENSOR_LIMITS.keys(),
        limits=SENSOR_LIMITS,
    )

    X_unseen_df = _align_unseen(unseen_df, feature_cols, medians)
    flags_unseen = _add_missing_flags(unseen_df, feature_cols)
    X_unseen_full = pd.concat([X_unseen_df.reset_index(drop=True), flags_unseen.reset_index(drop=True)], axis=1)
    X_unseen_scaled = scaler.transform(X_unseen_full.values)

    # Combine probabilities (average)
    proba_ann = _prob_from_model(ann, X_unseen_scaled)
    proba_rf = _prob_from_model(rf, X_unseen_full.values)
    proba = (best_w * proba_ann) + ((1.0 - best_w) * proba_rf)

    y_pred = np.argmax(proba, axis=1)
    y_pred_label = le.inverse_transform(y_pred)

    # Metrics (if ground-truth exists)
    metrics = {}
    if "fault_description" in unseen_df.columns:
        y_text = unseen_df["fault_description"].astype(str).tolist()
        known_set = set(labels)
        keep_idx = [i for i, v in enumerate(y_text) if v in known_set]
        unknown_idx = [i for i, v in enumerate(y_text) if v not in known_set]

        if keep_idx:
            y_true = le.transform([y_text[i] for i in keep_idx])
            y_pred_known = y_pred[keep_idx]
            metrics["accuracy"] = float(accuracy_score(y_true, y_pred_known))
            metrics["f1_micro"] = float(f1_score(y_true, y_pred_known, average="micro"))
            metrics["f1_macro"] = float(f1_score(y_true, y_pred_known, average="macro"))

            cm = confusion_matrix(y_true, y_pred_known, labels=list(range(len(labels))))
            rows = []
            total = cm.sum()
            for i, lbl in enumerate(labels):
                tp = int(cm[i, i])
                fp = int(cm[:, i].sum() - tp)
                fn = int(cm[i, :].sum() - tp)
                tn = int(total - tp - fp - fn)
                rows.append({"label": lbl, "tp": tp, "fp": fp, "fn": fn, "tn": tn})
            pd.DataFrame(rows).to_csv(os.path.join(args.out_dir, "ann_rf_confusion.csv"), index=False)

        metrics["unknown_label_count"] = int(len(unknown_idx))

    with open(os.path.join(args.out_dir, "ann_rf_metrics.json"), "w", encoding="utf-8") as f:
        json.dump(metrics, f, indent=2)

    # Rule-based severity (piecewise) for xG-style weighting
    sev_pred_rule, sev_score_rule = rule_based_severity(unseen_df, limits=SENSOR_LIMITS)
    weighted_scores = proba * sev_score_rule[:, None]

    # Save scores + warnings
    scores_path = os.path.join(args.out_dir, "ann_rf_fault_scores.csv")
    with open(scores_path, "w", encoding="utf-8") as f:
        header = (
            ["sample_id", "predicted_fault"]
            + [f"score::{lbl}" for lbl in labels]
            + [f"weighted_score::{lbl}" for lbl in labels]
            + ["severity_pred", "severity_score"]
            + ["missing_critical_features", "out_of_range_features"]
        )
        f.write(",".join(header) + "\n")
        for i, row in enumerate(proba):
            miss = warnings_df.iloc[i]["missing_critical_features"]
            oor = warnings_df.iloc[i]["out_of_range_features"]
            f.write(
                ",".join(
                    [str(i), str(y_pred_label[i])]
                    + [f"{v:.6f}" for v in row]
                    + [f"{v:.6f}" for v in weighted_scores[i]]
                    + [f"{sev_pred_rule[i]:.6f}", f"{sev_score_rule[i]:.6f}"]
                    + [miss, oor]
                )
                + "\n"
            )

    # Human-readable txt
    txt_path = os.path.join(args.out_dir, "ann_rf_summary.txt")
    with open(txt_path, "w", encoding="utf-8") as f:
        f.write("ANN + RandomForest Ensemble Evaluation\n\n")
        if metrics:
            f.write(f"Accuracy: {metrics.get('accuracy')}\n")
            f.write(f"F1 Micro: {metrics.get('f1_micro')}\n")
            f.write(f"F1 Macro: {metrics.get('f1_macro')}\n")
        else:
            f.write("No ground-truth labels found in unseen dataset; metrics not computed.\n")
        f.write(f"Hybrid weight (ANN): {best_w}\n")
        f.write("Severity: rule-based piecewise scoring (0-10 -> 0-1)\n")
        f.write("\nOutputs:\n")
        f.write(f"- {scores_path}\n")
        f.write(f"- {os.path.join(args.out_dir, 'ann_rf_confusion.csv')}\n")
        f.write(f"- {os.path.join(args.out_dir, 'ann_rf_metrics.json')}\n")

    print(args.out_dir)
if __name__ == "__main__":
    main()
