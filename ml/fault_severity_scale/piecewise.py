# ============================================================
# IMPROVED PIECEWISE RULE-BASED SEVERITY GENERATOR (v3)
# ============================================================
# Assigns discrete severity zones: Normal / Warning / High / Critical
# Each sensor value falls into exactly ONE zone.
#
# Fixes over reference code:
#   1. "Normal" baselines from HEALTHY records only
#   2. Actual std-based variance check (not nunique)
#   3. Correlation-based direction detection with threshold
#   4. NaN handling with configurable threshold
#   5. Edge-case & division-by-zero guards
#   6. Weighted overall severity score (0–1 continuous)
#   7. All outputs saved (rulebook + scored data + audit log)
#   8. Audit log for skipped features
# ============================================================

import pandas as pd
import numpy as np
import os

# ===============================
# 1. CONFIGURATION
# ===============================

INPUT_FILE = "new eda.csv"
RULEBOOK_OUTPUT = "piecewise_rulebook.csv"
SCORED_OUTPUT = "piecewise_scored_data.csv"
AUDIT_LOG_OUTPUT = "piecewise_audit_log.csv"

TARGET = "fault_severity"
HEALTHY_INDICATOR = "has_fault"

EXCLUDE_COLS = [
    TARGET, HEALTHY_INDICATOR,
    "record_id", "vehicle_id",
    "fault_description", "health_status",
]

MIN_NON_NULL_RATIO = 0.70
MIN_STD_THRESHOLD = 1e-6
MIN_CORR_THRESHOLD = 0.05

# Zone boundaries (in units of healthy std from the healthy mean)
# Normal:   within 1σ
# Warning:  1σ – 2σ
# High:     2σ – 3σ
# Critical: beyond 3σ
ZONE_SIGMA = [1.0, 2.0, 3.0]

# Severity labels and their numeric scores
ZONE_LABELS = ["Normal", "Warning", "High", "Critical"]
ZONE_SCORES = [0.0, 0.33, 0.67, 1.0]


# ===============================
# 2. LOAD DATASET
# ===============================

print("=" * 60)
print("  PIECEWISE RULE-BASED SEVERITY GENERATOR v3")
print("=" * 60)

if not os.path.exists(INPUT_FILE):
    raise FileNotFoundError(f"Dataset not found: {INPUT_FILE}")

df = pd.read_csv(INPUT_FILE)
print(f"\n✅ Loaded dataset: {df.shape[0]} rows × {df.shape[1]} columns")

if HEALTHY_INDICATOR in df.columns:
    df_healthy = df[df[HEALTHY_INDICATOR] == 0].copy()
    print(f"   Healthy records: {len(df_healthy)}")
    print(f"   Faulty records:  {len(df) - len(df_healthy)}")
else:
    print(f"⚠️  '{HEALTHY_INDICATOR}' not found — using full dataset")
    df_healthy = df.copy()


# ===============================
# 3. FEATURE SELECTION
# ===============================

print("\n" + "-" * 60)
print("  FEATURE SELECTION")
print("-" * 60)

numeric_cols = df.select_dtypes(include=[np.number]).columns.tolist()
features = []
audit_log = []

for col in numeric_cols:
    if col in EXCLUDE_COLS:
        audit_log.append({"feature": col, "status": "EXCLUDED", "reason": "In exclusion list"})
        continue

    non_null_ratio = df[col].notna().mean()
    if non_null_ratio < MIN_NON_NULL_RATIO:
        reason = f"Too many NaNs ({(1 - non_null_ratio) * 100:.1f}% missing)"
        print(f"  ❌ Skipping '{col}' — {reason}")
        audit_log.append({"feature": col, "status": "SKIPPED", "reason": reason})
        continue

    col_std = df[col].std()
    if col_std < MIN_STD_THRESHOLD:
        reason = f"Near-zero variance (std={col_std:.2e})"
        print(f"  ❌ Skipping '{col}' — {reason}")
        audit_log.append({"feature": col, "status": "SKIPPED", "reason": reason})
        continue

    healthy_count = df_healthy[col].notna().sum()
    if healthy_count < 10:
        reason = f"Too few healthy samples ({healthy_count})"
        print(f"  ❌ Skipping '{col}' — {reason}")
        audit_log.append({"feature": col, "status": "SKIPPED", "reason": reason})
        continue

    features.append(col)
    audit_log.append({"feature": col, "status": "SELECTED", "reason": "Passed all checks"})

print(f"\n✅ Selected {len(features)} features: {features}")


# ===============================
# 4. FEATURE DIRECTION
# ===============================

print("\n" + "-" * 60)
print("  FEATURE DIRECTION")
print("-" * 60)

correlations = df[features].corrwith(df[TARGET])
direction_map = {}

for col in features:
    corr = correlations[col]
    if abs(corr) < MIN_CORR_THRESHOLD:
        direction_map[col] = "higher_worse"
        print(f"  ⚠️  '{col}': corr={corr:+.4f} (WEAK → defaulting higher_worse)")
    elif corr >= 0:
        direction_map[col] = "higher_worse"
        print(f"  ✅ '{col}': corr={corr:+.4f} → higher_worse")
    else:
        direction_map[col] = "lower_worse"
        print(f"  ✅ '{col}': corr={corr:+.4f} → lower_worse")


# ===============================
# 5. GENERATE PIECEWISE RULEBOOK
# ===============================

print("\n" + "-" * 60)
print("  GENERATING PIECEWISE RULEBOOK")
print("-" * 60)

rulebook = []

for col in features:
    healthy_series = df_healthy[col].dropna()
    normal_mean = healthy_series.mean()
    healthy_std = healthy_series.std()

    if healthy_std < MIN_STD_THRESHOLD:
        reason = f"Healthy subset near-zero std ({healthy_std:.2e})"
        print(f"  ⚠️  Skipping '{col}' — {reason}")
        for entry in audit_log:
            if entry["feature"] == col:
                entry["status"] = "SKIPPED"
                entry["reason"] = reason
        continue

    direction = direction_map[col]

    # Compute zone boundaries
    if direction == "higher_worse":
        # Higher values = more dangerous
        warning_threshold = normal_mean + ZONE_SIGMA[0] * healthy_std
        high_threshold = normal_mean + ZONE_SIGMA[1] * healthy_std
        critical_threshold = normal_mean + ZONE_SIGMA[2] * healthy_std
    else:
        # Lower values = more dangerous (thresholds go downward)
        warning_threshold = normal_mean - ZONE_SIGMA[0] * healthy_std
        high_threshold = normal_mean - ZONE_SIGMA[1] * healthy_std
        critical_threshold = normal_mean - ZONE_SIGMA[2] * healthy_std

    weight = abs(correlations[col])

    if abs(correlations[col]) < MIN_CORR_THRESHOLD:
        confidence = "low"
    elif abs(correlations[col]) < 0.3:
        confidence = "medium"
    else:
        confidence = "high"

    rulebook.append({
        "feature": col,
        "direction": direction,
        "healthy_mean": round(normal_mean, 4),
        "healthy_std": round(healthy_std, 4),
        "warning_threshold": round(warning_threshold, 4),
        "high_threshold": round(high_threshold, 4),
        "critical_threshold": round(critical_threshold, 4),
        "weight": round(weight, 4),
        "correlation": round(correlations[col], 4),
        "confidence": confidence,
    })

    print(f"  ✅ {col} ({direction}): "
          f"Normal≤{warning_threshold:.2f}, "
          f"Warning≤{high_threshold:.2f}, "
          f"High≤{critical_threshold:.2f}, "
          f"Critical>{critical_threshold:.2f}")

rulebook_df = pd.DataFrame(rulebook)
print(f"\n✅ Piecewise Rulebook: {len(rulebook_df)} features")


# ===============================
# 6. PIECEWISE SCORING FUNCTION
# ===============================

def piecewise_severity(x, warning_thresh, high_thresh, critical_thresh, direction):
    """
    Assign a discrete severity zone and numeric score.

    For 'higher_worse':
        x ≤ warning   → Normal   (0.00)
        x ≤ high      → Warning  (0.33)
        x ≤ critical  → High     (0.67)
        x > critical  → Critical (1.00)

    For 'lower_worse':
        x ≥ warning   → Normal   (0.00)
        x ≥ high      → Warning  (0.33)
        x ≥ critical  → High     (0.67)
        x < critical  → Critical (1.00)

    Returns: (label, score)
    """
    if pd.isna(x):
        return "Unknown", np.nan

    if direction == "higher_worse":
        if x <= warning_thresh:
            return "Normal", 0.0
        elif x <= high_thresh:
            return "Warning", 0.33
        elif x <= critical_thresh:
            return "High", 0.67
        else:
            return "Critical", 1.0
    else:  # lower_worse
        if x >= warning_thresh:
            return "Normal", 0.0
        elif x >= high_thresh:
            return "Warning", 0.33
        elif x >= critical_thresh:
            return "High", 0.67
        else:
            return "Critical", 1.0


# ===============================
# 7. APPLY PIECEWISE SEVERITY
# ===============================

print("\n" + "-" * 60)
print("  APPLYING PIECEWISE SEVERITY SCORES")
print("-" * 60)

severity_cols = []
label_cols = []

for _, row in rulebook_df.iterrows():
    col = row["feature"]
    sev_col = col + "_severity"
    lbl_col = col + "_zone"

    results = df[col].apply(
        lambda x, w=row["warning_threshold"], h=row["high_threshold"],
               c=row["critical_threshold"], d=row["direction"]:
            piecewise_severity(x, w, h, c, d)
    )

    df[lbl_col] = results.apply(lambda r: r[0])
    df[sev_col] = results.apply(lambda r: r[1])

    severity_cols.append(sev_col)
    label_cols.append(lbl_col)

    # Zone distribution
    zone_counts = df[lbl_col].value_counts()
    dist = ", ".join(f"{z}: {zone_counts.get(z, 0)}" for z in ZONE_LABELS)
    print(f"  ✅ {col}: {dist}")


# ===============================
# 8. WEIGHTED OVERALL SEVERITY
# ===============================

print("\n" + "-" * 60)
print("  COMPUTING OVERALL SEVERITY SCORE")
print("-" * 60)

weights = rulebook_df["weight"].values
weight_sum = weights.sum()

if weight_sum > 0:
    severity_matrix = df[severity_cols].values
    nan_mask = np.isnan(severity_matrix)
    severity_filled = np.nan_to_num(severity_matrix, nan=0.0)

    weighted_scores = severity_filled @ weights
    valid_weights = (~nan_mask).astype(float) @ weights
    valid_weights = np.where(valid_weights == 0, np.nan, valid_weights)

    df["overall_severity"] = weighted_scores / valid_weights

    # Also assign an overall zone label
    df["overall_zone"] = pd.cut(
        df["overall_severity"],
        bins=[-0.01, 0.165, 0.5, 0.835, 1.01],
        labels=["Normal", "Warning", "High", "Critical"]
    )

    print(f"  ✅ Overall severity computed (weighted by |correlation|)")
    print(f"     Mean: {df['overall_severity'].mean():.4f}")
    print(f"     Max:  {df['overall_severity'].max():.4f}")
    print(f"     Zone distribution:")
    print(f"     {df['overall_zone'].value_counts().to_dict()}")
else:
    print("  ⚠️  All weights are zero — cannot compute overall severity")
    df["overall_severity"] = np.nan
    df["overall_zone"] = "Unknown"


# ===============================
# 9. SAVE ALL OUTPUTS
# ===============================

print("\n" + "-" * 60)
print("  SAVING OUTPUTS")
print("-" * 60)

rulebook_df.to_csv(RULEBOOK_OUTPUT, index=False)
print(f"  ✅ Rulebook       → {RULEBOOK_OUTPUT}")

df.to_csv(SCORED_OUTPUT, index=False)
print(f"  ✅ Scored data     → {SCORED_OUTPUT}")

audit_df = pd.DataFrame(audit_log)
audit_df.to_csv(AUDIT_LOG_OUTPUT, index=False)
print(f"  ✅ Audit log       → {AUDIT_LOG_OUTPUT}")


# ===============================
# 10. FINAL SUMMARY
# ===============================

print("\n" + "=" * 60)
print("  SUMMARY")
print("=" * 60)
print(f"  Total columns processed : {len(numeric_cols)}")
print(f"  Features selected       : {len(features)}")
print(f"  Rules in final rulebook : {len(rulebook_df)}")
print(f"  Zone columns added      : {len(label_cols)}")
print(f"  Severity columns added  : {len(severity_cols)}")
print(f"  Output files created    : 3")
print()
print("  📋 RULEBOOK PREVIEW:")
print(rulebook_df.to_string(index=False))
print()
print("  📊 SCORED DATA PREVIEW (first 5 rows):")
preview_cols = ["record_id"] + label_cols[:5] + ["overall_severity", "overall_zone"]
preview_cols = [c for c in preview_cols if c in df.columns]
print(df[preview_cols].head().to_string(index=False))
print()
print("=" * 60)
print("  ✅ PIECEWISE SEVERITY — ALL DONE!")
print("=" * 60)
