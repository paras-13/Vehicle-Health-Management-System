# Rule‑Based Severity Hybrid Pipeline (Shareable)

## Pipeline A — Fault Probability (Hybrid ANN + RF)
1. **Dataset ingestion**
   - Load sensor dataset.
2. **EDA + Correlation (feature understanding/selection)**
   - Identify informative numeric features.
3. **Feature preprocessing**
   - Keep numeric features.
   - Drop target/leakage columns.
   - Replace `inf/-inf` with `NaN`.
   - Impute missing values using median.
4. **Parallel fault models**
   - **ANN (MLPClassifier)** on standardized features.
   - **Random Forest** on raw numeric features.
5. **Hybrid probability fusion**
   - Average probabilities:
     \[
     P_{hybrid} = \frac{P_{ANN}+P_{RF}}{2}
     \]

## Pipeline B — Rule‑Based Severity (Piecewise)
1. **Dataset + paper severity ranges**
   - Use predefined sensor limits and ranges from the paper.
2. **Piecewise severity scoring**
   - Compute deviation outside limits.
   - Map deviation to severity buckets (0–10).
3. **Normalize severity**
   - \[
     S = \frac{Severity\_Pred}{10}
     \]

## Merge — xG‑Style Fault Confidence
1. **Final weighted score**
   - \[
     Score_i = P_{hybrid,i} \times S
     \]
2. **Output**
   - Multi‑fault confidence scores.
   - Missing‑input and out‑of‑range warnings.

## Implementation References (Project Files)
- Hybrid ANN+RF scoring: `models/evaluate_ann_rf_unseen.py`
- Rule‑based severity: `models/common.py` → `rule_based_severity(...)`
- xG scoring: `models/common.py` → `compute_fault_scores(...)`
