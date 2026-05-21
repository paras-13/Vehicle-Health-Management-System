import os

import numpy as np
import pandas as pd
import seaborn as sns
from matplotlib import pyplot as plt


DATA_PATH = "/home/atharva/Desktop/TRIALS/new eda.csv"
OUT_DIR = "pearson_outputs"
REPORT_PATH = "pearson_report.txt"


def save_plot(fig, name):
    os.makedirs(OUT_DIR, exist_ok=True)
    path = os.path.join(OUT_DIR, name)
    fig.tight_layout()
    fig.savefig(path, dpi=200, bbox_inches="tight")
    plt.close(fig)
    return path


def main():
    if not os.path.exists(DATA_PATH):
        raise FileNotFoundError(f"Dataset not found at: {DATA_PATH}")

    df = pd.read_csv(DATA_PATH)
    numeric_cols = df.select_dtypes(include="number").columns.tolist()
    if len(numeric_cols) < 2:
        raise ValueError("Need at least two numeric columns for Pearson correlation.")

    corr = df[numeric_cols].corr()

    os.makedirs(OUT_DIR, exist_ok=True)
    corr.to_csv(os.path.join(OUT_DIR, "pearson_corr.csv"))

    sns.set_theme(style="whitegrid", context="talk")
    fig, ax = plt.subplots(figsize=(10, 8))
    annot = True if corr.shape[0] <= 12 else False
    sns.heatmap(
        corr,
        annot=annot,
        fmt=".2f",
        cmap="coolwarm",
        vmin=-1,
        vmax=1,
        ax=ax,
    )
    ax.set_title("Pearson Correlation Heatmap")
    save_plot(fig, "pearson_corr_heatmap.png")

    corr_pairs = (
        corr.where(~(np.eye(corr.shape[0], dtype=bool)))
        .stack()
        .sort_values(key=lambda s: s.abs(), ascending=False)
    )

    # Thresholded correlations
    threshold = 0.7
    top_n = 20
    strong_pairs = corr_pairs[corr_pairs.abs() >= threshold]
    top_pairs = strong_pairs.head(top_n)
    if len(top_pairs) > 0:
        labels = [f"{a} vs {b}" for (a, b) in top_pairs.index]
        fig, ax = plt.subplots(figsize=(12, 7))
        sns.barplot(x=top_pairs.values, y=labels, ax=ax)
        ax.set_title(f"Pearson Correlations (|r| >= {threshold})")
        ax.set_xlabel("Correlation")
        ax.set_ylabel("Feature Pair")
        save_plot(fig, "pearson_top_correlations.png")
    else:
        # If no strong pairs, still record an empty plot note
        fig, ax = plt.subplots(figsize=(8, 2.5))
        ax.text(0.5, 0.5, f"No pairs with |r| >= {threshold}", ha="center", va="center")
        ax.axis("off")
        save_plot(fig, "pearson_top_correlations.png")

    report_lines = []
    report_lines.append("Pearson Correlation Report")
    report_lines.append("=" * 28)
    report_lines.append(f"Dataset: {DATA_PATH}")
    report_lines.append(f"Numeric columns: {len(numeric_cols)}")
    report_lines.append("")
    report_lines.append(f"Threshold: |r| >= {threshold}")
    report_lines.append("Strong Correlations (Numeric)")
    report_lines.append("-" * 34)
    if len(strong_pairs) == 0:
        report_lines.append("No pairs met the threshold.")
    else:
        for (a, b), val in strong_pairs.items():
            report_lines.append(f"{a} vs {b}: {val:.4f}")
    report_lines.append("")

    # Fault vs feature correlations
    targets = [c for c in ["has_fault", "fault_severity"] if c in numeric_cols]
    if targets:
        report_lines.append("Fault vs Feature Correlations (Pearson)")
        report_lines.append("-" * 41)
        for target in targets:
            series = corr[target].drop(target).sort_values(
                key=lambda s: s.abs(), ascending=False
            )
            report_lines.append(f"Target: {target}")
            report_lines.append(series.to_string())
            report_lines.append("")

    # Fault type (fault_description) vs feature correlations
    if "fault_description" in df.columns:
        report_lines.append("Fault Type vs Feature (Pearson, one-vs-rest)")
        report_lines.append("-" * 52)
        top_faults = df["fault_description"].value_counts().head(10).index.tolist()
        for fault in top_faults:
            indicator = (df["fault_description"] == fault).astype(int)
            temp = df[numeric_cols].corrwith(indicator)
            temp = temp.sort_values(key=lambda s: s.abs(), ascending=False)
            report_lines.append(f"Fault: {fault}")
            report_lines.append(temp.to_string())
            report_lines.append("")

    with open(REPORT_PATH, "w", encoding="utf-8") as f:
        f.write("\n".join(report_lines) + "\n")


if __name__ == "__main__":
    main()
