# ============================================================
# IMPROVED FUZZY LOGIC SEVERITY GENERATOR (v3)
# ============================================================
# Uses triangular membership functions so a sensor value can
# PARTIALLY belong to multiple severity zones simultaneously.
#
# Zones: Normal, Warning, High, Critical
# Each zone has a triangular membership function (a, b, c)
# where membership = 0 at a and c, and = 1 at b (peak).
#
# Final severity = defuzzified weighted centroid of active zones.
#
# Fixes over reference code:
#   1. "Normal" baselines from HEALTHY records only
#   2. Actual std-based variance check
#   3. Correlation-based direction with threshold
#   4. NaN handling with configurable threshold
#   5. Real fuzzy membership functions (not just 3 quantiles)
#   6. Proper defuzzification to produce a [0,1] score
#   7. Weighted overall severity using |correlation|
#   8. All outputs saved (rulebook + scored data + audit log)
# ============================================================

import pandas as pd
import numpy as np
import os

# ===============================
# 1. CONFIGURATION
# ===============================

INPUT_FILE = "new eda.csv"
RULEBOOK_OUTPUT = "fuzzy_rulebook.csv"
SCORED_OUTPUT = "fuzzy_scored_data.csv"
AUDIT_LOG_OUTPUT = "fuzzy_audit_log.csv"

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

# Fuzzy zone centers (in units of healthy std from healthy mean)
# These define the PEAK of each triangular membership function.
# For "higher_worse": zones move to the right (higher values = worse)
# For "lower_worse":  zones move to the left  (lower values = worse)
ZONE_CENTERS_SIGMA = {
    "Normal":   0.0,   # centered at healthy mean
    "Warning":  1.0,   # 1σ from mean
    "High":     2.0,   # 2σ from mean
    "Critical": 3.0,   # 3σ from mean
}

# Severity score associated with each zone (used in defuzzification)
ZONE_SEVERITY = {
    "Normal":   0.0,
    "Warning":  0.33,
    "High":     0.67,
    "Critical": 1.0,
}


# ===============================
# 2. LOAD DATASET
# ===============================

print("=" * 60)
print("  FUZZY LOGIC SEVERITY GENERATOR v3")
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
# 5. FUZZY MEMBERSHIP FUNCTIONS
# ===============================

def triangular_membership(x, a, b, c):
    """
    Compute triangular membership degree for value x.

    Membership is 0 at 'a' and 'c', peaks at 1.0 at 'b'.
    Shape:  /\\
           a  b  c

    Parameters
    ----------
    x : float — input value
    a : float — left foot (membership = 0)
    b : float — peak (membership = 1)
    c : float — right foot (membership = 0)

    Returns
    -------
    float in [0, 1]
    """
    if a == b and b == c:
        return 1.0 if x == a else 0.0
    if x <= a or x >= c:
        return 0.0
    if a < x <= b:
        return (x - a) / (b - a) if (b - a) > 1e-12 else 1.0
    if b < x < c:
        return (c - x) / (c - b) if (c - b) > 1e-12 else 1.0
    return 0.0


def compute_fuzzy_memberships(x, zone_params):
    """
    Compute membership degree for each severity zone.

    Parameters
    ----------
    x           : float — raw sensor value
    zone_params : dict  — {zone_name: (a, b, c)} triangular params

    Returns
    -------
    dict — {zone_name: membership_degree}
    """
    memberships = {}
    for zone_name, (a, b, c) in zone_params.items():
        memberships[zone_name] = triangular_membership(x, a, b, c)
    return memberships


def defuzzify(memberships, zone_scores):
    """
    Weighted-average (centroid) defuzzification.

    Combines partial memberships into a single [0,1] severity score.

    Parameters
    ----------
    memberships  : dict — {zone_name: membership_degree}
    zone_scores  : dict — {zone_name: severity_value}

    Returns
    -------
    float in [0, 1]
    """
    numerator = 0.0
    denominator = 0.0

    for zone, degree in memberships.items():
        if degree > 0:
            numerator += degree * zone_scores[zone]
            denominator += degree

    if denominator < 1e-12:
        return 0.0

    return min(numerator / denominator, 1.0)


# ===============================
# 6. GENERATE FUZZY RULEBOOK
# ===============================

print("\n" + "-" * 60)
print("  GENERATING FUZZY RULEBOOK")
print("-" * 60)

rulebook = []
feature_zone_params = {}  # store for scoring

zone_names = list(ZONE_CENTERS_SIGMA.keys())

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
    sign = 1.0 if direction == "higher_worse" else -1.0

    # Build triangular membership functions for each zone
    # Centers are at mean + sigma_offset * std (adjusted for direction)
    centers = {}
    for zone_name, sigma_offset in ZONE_CENTERS_SIGMA.items():
        centers[zone_name] = normal_mean + sign * sigma_offset * healthy_std

    # Build (a, b, c) triangles — each zone overlaps with its neighbors
    zone_params = {}
    sorted_zones = sorted(centers.items(), key=lambda x: x[1])

    for i, (zone_name, center) in enumerate(sorted_zones):
        if i == 0:
            # First zone: extends to -infinity (use a large left bound)
            a = center - 2.0 * healthy_std
            b = center
            c = sorted_zones[i + 1][1] if i + 1 < len(sorted_zones) else center + healthy_std
        elif i == len(sorted_zones) - 1:
            # Last zone: extends to +infinity (use a large right bound)
            a = sorted_zones[i - 1][1]
            b = center
            c = center + 2.0 * healthy_std
        else:
            # Middle zones: span between neighbors
            a = sorted_zones[i - 1][1]
            b = center
            c = sorted_zones[i + 1][1]

        zone_params[zone_name] = (a, b, c)

    feature_zone_params[col] = zone_params

    weight = abs(correlations[col])

    if abs(correlations[col]) < MIN_CORR_THRESHOLD:
        confidence = "low"
    elif abs(correlations[col]) < 0.3:
        confidence = "medium"
    else:
        confidence = "high"

    # Store rulebook entry (flatten zone params for CSV readability)
    entry = {
        "feature": col,
        "direction": direction,
        "healthy_mean": round(normal_mean, 4),
        "healthy_std": round(healthy_std, 4),
    }
    for zone_name, (a, b, c) in zone_params.items():
        entry[f"{zone_name}_a"] = round(a, 4)
        entry[f"{zone_name}_b"] = round(b, 4)
        entry[f"{zone_name}_c"] = round(c, 4)

    entry["weight"] = round(weight, 4)
    entry["correlation"] = round(correlations[col], 4)
    entry["confidence"] = confidence

    rulebook.append(entry)

    print(f"  ✅ {col} ({direction}): "
          f"zones at σ=[0, {sign*1:.0f}, {sign*2:.0f}, {sign*3:.0f}], "
          f"weight={weight:.3f}, confidence={confidence}")

rulebook_df = pd.DataFrame(rulebook)
print(f"\n✅ Fuzzy Rulebook: {len(rulebook_df)} features")


# ===============================
# 7. APPLY FUZZY SEVERITY
# ===============================

print("\n" + "-" * 60)
print("  APPLYING FUZZY SEVERITY SCORES")
print("-" * 60)

severity_cols = []
membership_detail_cols = []

for col, zone_params in feature_zone_params.items():
    sev_col = col + "_severity"
    dom_col = col + "_dominant_zone"

    severities = []
    dominant_zones = []

    for x in df[col]:
        if pd.isna(x):
            severities.append(np.nan)
            dominant_zones.append("Unknown")
            continue

        memberships = compute_fuzzy_memberships(x, zone_params)
        score = defuzzify(memberships, ZONE_SEVERITY)
        severities.append(score)

        # Dominant zone = zone with highest membership
        if max(memberships.values()) > 0:
            dominant = max(memberships, key=memberships.get)
        else:
            dominant = "Normal"
        dominant_zones.append(dominant)

    df[sev_col] = severities
    df[dom_col] = dominant_zones

    severity_cols.append(sev_col)

    mean_sev = pd.Series(severities).mean()
    max_sev = pd.Series(severities).max()
    dom_dist = pd.Series(dominant_zones).value_counts().to_dict()
    print(f"  ✅ {col}: mean_sev={mean_sev:.3f}, max_sev={max_sev:.3f}, "
          f"dominant_zones={dom_dist}")


# ===============================
# 8. WEIGHTED OVERALL SEVERITY
# ===============================

print("\n" + "-" * 60)
print("  COMPUTING OVERALL SEVERITY SCORE")
print("-" * 60)

weights = rulebook_df["weight"].values
weight_sum = weights.sum()

if weight_sum > 0:
    severity_matrix = df[severity_cols].values.astype(float)
    nan_mask = np.isnan(severity_matrix)
    severity_filled = np.nan_to_num(severity_matrix, nan=0.0)

    weighted_scores = severity_filled @ weights
    valid_weights = (~nan_mask).astype(float) @ weights
    valid_weights = np.where(valid_weights == 0, np.nan, valid_weights)

    df["overall_severity"] = weighted_scores / valid_weights

    # Map overall severity to a fuzzy zone label
    def overall_zone_label(score):
        if pd.isna(score):
            return "Unknown"
        if score <= 0.165:
            return "Normal"
        elif score <= 0.50:
            return "Warning"
        elif score <= 0.835:
            return "High"
        else:
            return "Critical"

    df["overall_zone"] = df["overall_severity"].apply(overall_zone_label)

    print(f"  ✅ Overall severity computed (weighted by |correlation|)")
    print(f"     Mean: {df['overall_severity'].mean():.4f}")
    print(f"     Max:  {df['overall_severity'].max():.4f}")
    print(f"     Std:  {df['overall_severity'].std():.4f}")
    print(f"     Zone distribution: {df['overall_zone'].value_counts().to_dict()}")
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
print(f"  Severity columns added  : {len(severity_cols)}")
print(f"  Output files created    : 3")
print()
print("  📋 RULEBOOK PREVIEW (first 5 features):")
print(rulebook_df.head().to_string(index=False))
print()
print("  📊 SCORED DATA PREVIEW (first 5 rows):")
dom_cols = [c.replace("_severity", "_dominant_zone") for c in severity_cols[:4]]
preview_cols = ["record_id"] + dom_cols + ["overall_severity", "overall_zone"]
preview_cols = [c for c in preview_cols if c in df.columns]
print(df[preview_cols].head().to_string(index=False))
print()
print("=" * 60)
print("  ✅ FUZZY LOGIC SEVERITY — ALL DONE!")
print("=" * 60)
