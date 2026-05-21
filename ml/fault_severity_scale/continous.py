# ============================================================
# IMPROVED CONTINUOUS SEVERITY RULEBOOK GENERATOR (v3)
# ============================================================
# Fixes all drawbacks from previous versions:
#   1. "Normal" is computed from HEALTHY records only
#   2. Actual std-based variance check (not just nunique)
#   3. Correlation threshold to avoid random direction assignment
#   4. Proper NaN handling with configurable threshold
#   5. Division-by-zero & edge-case guards
#   6. Weights are used to compute an aggregated severity score
#   7. All outputs (rulebook + scored DataFrame) are saved
#   8. Audit log tracks all skipped features and reasons
# ============================================================

import pandas as pd
import numpy as np
import os

# ===============================
# 1. CONFIGURATION
# ===============================

# --- File paths ---
INPUT_FILE = "new eda.csv"
RULEBOOK_OUTPUT = "improved_continuous_rulebook.csv"
SCORED_OUTPUT = "severity_scored_data.csv"
AUDIT_LOG_OUTPUT = "rulebook_audit_log.csv"

# --- Target & exclusion ---
TARGET = "fault_severity"
HEALTHY_INDICATOR = "has_fault"  # column where 0 = healthy

EXCLUDE_COLS = [
    TARGET,
    HEALTHY_INDICATOR,
    "record_id",
    "vehicle_id",
    "fault_description",
    "health_status",
]

# --- Quality thresholds ---
MIN_NON_NULL_RATIO = 0.70       # skip columns with >30% NaNs
MIN_STD_THRESHOLD = 1e-6        # skip columns with near-zero variance
MIN_CORR_THRESHOLD = 0.05       # below this |correlation|, direction is uncertain
CRITICAL_STD_MULTIPLIER = 2.0   # normal ± N*std → critical boundary


# ===============================
# 2. LOAD DATASET
# ===============================

print("=" * 60)
print("  CONTINUOUS SEVERITY RULEBOOK GENERATOR v3")
print("=" * 60)

if not os.path.exists(INPUT_FILE):
    raise FileNotFoundError(f"Dataset not found: {INPUT_FILE}")

df = pd.read_csv(INPUT_FILE)
print(f"\n✅ Loaded dataset: {df.shape[0]} rows × {df.shape[1]} columns")

# Separate healthy vs all records for baseline computation
if HEALTHY_INDICATOR in df.columns:
    df_healthy = df[df[HEALTHY_INDICATOR] == 0].copy()
    print(f"   Healthy records: {len(df_healthy)}")
    print(f"   Faulty records:  {len(df) - len(df_healthy)}")
else:
    print(f"⚠️  '{HEALTHY_INDICATOR}' column not found — using full dataset as baseline")
    df_healthy = df.copy()


# ===============================
# 3. FEATURE SELECTION & VALIDATION
# ===============================

print("\n" + "-" * 60)
print("  FEATURE SELECTION")
print("-" * 60)

numeric_cols = df.select_dtypes(include=[np.number]).columns.tolist()
features = []
audit_log = []  # track skip reasons

for col in numeric_cols:
    # Skip excluded columns
    if col in EXCLUDE_COLS:
        audit_log.append({"feature": col, "status": "EXCLUDED", "reason": "In exclusion list"})
        continue

    # --- Check 1: Data quality (NaN ratio) ---
    non_null_ratio = df[col].notna().mean()
    if non_null_ratio < MIN_NON_NULL_RATIO:
        reason = f"Too many NaNs ({(1 - non_null_ratio) * 100:.1f}% missing)"
        print(f"  ❌ Skipping '{col}' — {reason}")
        audit_log.append({"feature": col, "status": "SKIPPED", "reason": reason})
        continue

    # --- Check 2: Variance check (actual std, not nunique) ---
    col_std = df[col].std()
    if col_std < MIN_STD_THRESHOLD:
        reason = f"Near-zero variance (std={col_std:.2e})"
        print(f"  ❌ Skipping '{col}' — {reason}")
        audit_log.append({"feature": col, "status": "SKIPPED", "reason": reason})
        continue

    # --- Check 3: Healthy subset must also have enough data ---
    healthy_non_null = df_healthy[col].notna().sum()
    if healthy_non_null < 10:
        reason = f"Too few healthy samples ({healthy_non_null})"
        print(f"  ❌ Skipping '{col}' — {reason}")
        audit_log.append({"feature": col, "status": "SKIPPED", "reason": reason})
        continue

    features.append(col)
    audit_log.append({"feature": col, "status": "SELECTED", "reason": "Passed all checks"})

print(f"\n✅ Selected {len(features)} features: {features}")


# ===============================
# 4. DETERMINE FEATURE DIRECTION
# ===============================
# Uses correlation with fault_severity.
# If |correlation| < threshold → mark as "uncertain" but still include.

print("\n" + "-" * 60)
print("  FEATURE DIRECTION (correlation with fault_severity)")
print("-" * 60)

correlations = df[features].corrwith(df[TARGET])
direction_map = {}

for col in features:
    corr = correlations[col]

    if abs(corr) < MIN_CORR_THRESHOLD:
        # Weak correlation — default to "higher_worse" but flag it
        direction_map[col] = "higher_worse"
        print(f"  ⚠️  '{col}': corr={corr:+.4f} (WEAK → defaulting to higher_worse)")
    elif corr >= 0:
        direction_map[col] = "higher_worse"
        print(f"  ✅ '{col}': corr={corr:+.4f} → higher_worse")
    else:
        direction_map[col] = "lower_worse"
        print(f"  ✅ '{col}': corr={corr:+.4f} → lower_worse")


# ===============================
# 5. GENERATE RULEBOOK
# ===============================
# "Normal" = mean of HEALTHY records only
# "Critical" = normal ± (N × std_of_healthy) based on direction

print("\n" + "-" * 60)
print("  GENERATING RULEBOOK")
print("-" * 60)

rulebook = []

for col in features:
    healthy_series = df_healthy[col].dropna()

    # Compute baselines from healthy records ONLY
    normal = healthy_series.mean()
    std = healthy_series.std()

    # Guard: if std is near-zero in healthy subset
    if std < MIN_STD_THRESHOLD:
        reason = f"Healthy subset has near-zero std ({std:.2e})"
        print(f"  ⚠️  Skipping '{col}' — {reason}")
        # Update audit log
        for entry in audit_log:
            if entry["feature"] == col:
                entry["status"] = "SKIPPED"
                entry["reason"] = reason
        continue

    # Compute critical threshold
    if direction_map[col] == "higher_worse":
        critical = normal + CRITICAL_STD_MULTIPLIER * std
    else:
        critical = normal - CRITICAL_STD_MULTIPLIER * std

    # Feature weight = |correlation with fault_severity|
    weight = abs(correlations[col])

    # Confidence flag based on correlation strength
    if abs(correlations[col]) < MIN_CORR_THRESHOLD:
        confidence = "low"
    elif abs(correlations[col]) < 0.3:
        confidence = "medium"
    else:
        confidence = "high"

    rulebook.append({
        "feature": col,
        "direction": direction_map[col],
        "normal_value": round(normal, 4),
        "critical_value": round(critical, 4),
        "healthy_std": round(std, 4),
        "weight": round(weight, 4),
        "correlation": round(correlations[col], 4),
        "confidence": confidence,
    })

    print(f"  ✅ {col}: normal={normal:.2f}, critical={critical:.2f}, "
          f"weight={weight:.3f}, confidence={confidence}")

rulebook_df = pd.DataFrame(rulebook)
print(f"\n✅ Rulebook: {len(rulebook_df)} features")


# ===============================
# 6. SEVERITY SCORING FUNCTION
# ===============================
# Linearly interpolates between normal (0) and critical (1).
# Values beyond critical are capped at 1.
# Values on the "safe" side of normal are capped at 0.

def compute_severity(x, normal, critical, direction):
    """
    Compute a [0, 1] severity score for a single value.

    Parameters
    ----------
    x         : float — the raw sensor value
    normal    : float — the "normal" baseline (mean of healthy records)
    critical  : float — the "critical" threshold (normal ± 2σ)
    direction : str   — 'higher_worse' or 'lower_worse'

    Returns
    -------
    float in [0, 1] or NaN if input is NaN.
    """
    if pd.isna(x):
        return np.nan

    # Denominator guard (should never happen after validation, but just in case)
    denom = abs(critical - normal)
    if denom < 1e-12:
        return 0.0

    if direction == "higher_worse":
        if x <= normal:
            return 0.0
        return min((x - normal) / denom, 1.0)
    else:  # lower_worse
        if x >= normal:
            return 0.0
        return min((normal - x) / denom, 1.0)


# ===============================
# 7. APPLY PER-FEATURE SEVERITY
# ===============================

print("\n" + "-" * 60)
print("  APPLYING SEVERITY SCORES")
print("-" * 60)

severity_cols = []

for _, row in rulebook_df.iterrows():
    col = row["feature"]
    sev_col = col + "_severity"

    df[sev_col] = df[col].apply(
        lambda x, n=row["normal_value"], c=row["critical_value"], d=row["direction"]:
            compute_severity(x, n, c, d)
    )

    severity_cols.append(sev_col)

    # Stats for this severity column
    mean_sev = df[sev_col].mean()
    max_sev = df[sev_col].max()
    pct_flagged = (df[sev_col] > 0).mean() * 100
    print(f"  ✅ {sev_col}: mean={mean_sev:.3f}, max={max_sev:.3f}, "
          f"flagged={pct_flagged:.1f}%")


# ===============================
# 8. WEIGHTED OVERALL SEVERITY
# ===============================

print("\n" + "-" * 60)
print("  COMPUTING OVERALL SEVERITY SCORE")
print("-" * 60)

weights = rulebook_df["weight"].values
weight_sum = weights.sum()

if weight_sum > 0:
    # Weighted average of all per-feature severity scores
    severity_matrix = df[severity_cols].values  # shape: (n_rows, n_features)

    # Handle NaNs: replace with 0 for weighted sum, track coverage
    nan_mask = np.isnan(severity_matrix)
    severity_filled = np.nan_to_num(severity_matrix, nan=0.0)

    # Weighted sum
    weighted_scores = severity_filled @ weights

    # Adjust denominator for NaN features (only count features that had values)
    valid_weights = (~nan_mask).astype(float) @ weights
    valid_weights = np.where(valid_weights == 0, np.nan, valid_weights)

    df["overall_severity"] = weighted_scores / valid_weights

    print(f"  ✅ Overall severity computed (weighted by |correlation|)")
    print(f"     Mean: {df['overall_severity'].mean():.4f}")
    print(f"     Max:  {df['overall_severity'].max():.4f}")
    print(f"     Std:  {df['overall_severity'].std():.4f}")
else:
    print("  ⚠️  All weights are zero — cannot compute overall severity")
    df["overall_severity"] = np.nan


# ===============================
# 9. SAVE ALL OUTPUTS
# ===============================

print("\n" + "-" * 60)
print("  SAVING OUTPUTS")
print("-" * 60)

# Save rulebook
rulebook_df.to_csv(RULEBOOK_OUTPUT, index=False)
print(f"  ✅ Rulebook       → {RULEBOOK_OUTPUT}")

# Save scored data
df.to_csv(SCORED_OUTPUT, index=False)
print(f"  ✅ Scored data     → {SCORED_OUTPUT}")

# Save audit log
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
print(f"  Severity columns added  : {len(severity_cols)}")
print(f"  Output files created    : 3")
print()
print("  📋 RULEBOOK PREVIEW:")
print(rulebook_df.to_string(index=False))
print()
print("  📊 SCORED DATA PREVIEW (first 5 rows):")
preview_cols = ["record_id"] + severity_cols + ["overall_severity"]
preview_cols = [c for c in preview_cols if c in df.columns]
print(df[preview_cols].head().to_string(index=False))
print()
print("=" * 60)
print("  ✅ ALL DONE!")
print("=" * 60)
