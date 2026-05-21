import os
import numpy as np
import pandas as pd
import seaborn as sns
from matplotlib import pyplot as plt


DATA_PATH = "/home/atharva/Documents/CAPSTONE/Dataset/Perfect dataset/vehicle_health_diagnostics_dataset.csv"
OUT_DIR = "eda_outputs"
REPORT_PATH = "eda_report.txt"


def _safe_title(s: str) -> str:
    return s.replace(" ", "_").replace("/", "_")


def save_plot(fig, name):
    os.makedirs(OUT_DIR, exist_ok=True)
    path = os.path.join(OUT_DIR, name)
    fig.tight_layout()
    fig.savefig(path, dpi=200, bbox_inches="tight")
    plt.close(fig)
    return path


def write_report(lines):
    with open(REPORT_PATH, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")


def detect_outliers_iqr(series):
    q1 = series.quantile(0.25)
    q3 = series.quantile(0.75)
    iqr = q3 - q1
    lower = q1 - 1.5 * iqr
    upper = q3 + 1.5 * iqr
    mask = (series < lower) | (series > upper)
    return int(mask.sum()), lower, upper


def main():
    if not os.path.exists(DATA_PATH):
        raise FileNotFoundError(f"Dataset not found at: {DATA_PATH}")

    df = pd.read_csv(DATA_PATH)

    report = []
    report.append("Vehicle Health Diagnostics - EDA Report")
    report.append("=" * 44)
    report.append("")
    report.append(f"Dataset path: {DATA_PATH}")
    report.append(f"Rows, Columns: {df.shape}")
    report.append("")

    # Basic info
    report.append("Column Types")
    report.append("-" * 12)
    dtypes = df.dtypes.astype(str)
    for col in df.columns:
        report.append(f"{col}: {dtypes[col]}")
    report.append("")

    # Missing values
    missing = df.isna().sum()
    report.append("Missing Values")
    report.append("-" * 14)
    for col, cnt in missing.items():
        report.append(f"{col}: {cnt}")
    report.append("")

    # Duplicate rows
    dup_count = int(df.duplicated().sum())
    report.append(f"Duplicate rows: {dup_count}")
    report.append("")

    # Numeric summary
    numeric_cols = df.select_dtypes(include="number").columns.tolist()
    categorical_cols = [c for c in df.columns if c not in numeric_cols]
    report.append("Numeric Summary (describe)")
    report.append("-" * 26)
    report.append(df[numeric_cols].describe().to_string())
    report.append("")

    # Categorical value counts (top 10)
    report.append("Categorical Value Counts (top 10)")
    report.append("-" * 34)
    for col in categorical_cols:
        report.append(f"{col}:")
        report.append(df[col].value_counts(dropna=False).head(10).to_string())
        report.append("")

    # Anomalies via IQR
    report.append("Outliers (IQR Rule)")
    report.append("-" * 21)
    for col in numeric_cols:
        count, lower, upper = detect_outliers_iqr(df[col])
        report.append(f"{col}: {count} outliers (range {lower:.3f} to {upper:.3f})")
    report.append("")

    # Correlation matrix (numeric)
    corr = df[numeric_cols].corr(numeric_only=True)
    report.append("Top Absolute Correlations (Numeric)")
    report.append("-" * 34)
    corr_pairs = (
        corr.where(~np.eye(corr.shape[0], dtype=bool))
        .stack()
        .sort_values(key=lambda s: s.abs(), ascending=False)
    )
    for (a, b), val in corr_pairs.head(15).items():
        report.append(f"{a} vs {b}: {val:.4f}")
    report.append("")

    # Correlation vs has_fault (binary)
    if "has_fault" in df.columns:
        report.append("Correlation vs has_fault (binary)")
        report.append("-" * 34)
        fault_map = df["has_fault"].map({False: 0, True: 1})
        if fault_map.notna().any():
            df["_has_fault_bin"] = fault_map
            hf_corr = df[numeric_cols + ["_has_fault_bin"]].corr(numeric_only=True)[
                "_has_fault_bin"
            ].drop("_has_fault_bin")
            for col, val in hf_corr.sort_values(
                key=lambda s: s.abs(), ascending=False
            ).items():
                report.append(f"{col}: {val:.4f}")
        report.append("")

    # Correlation vs fault_severity (ordinal if possible, else categorical codes)
    if "fault_severity" in df.columns:
        report.append("Correlation vs fault_severity")
        report.append("-" * 30)
        severity_order = ["low", "medium", "high", "critical"]
        severity_map = None
        if df["fault_severity"].astype(str).str.lower().isin(severity_order).any():
            severity_map = {k: i for i, k in enumerate(severity_order)}
            sev_series = (
                df["fault_severity"].astype(str).str.lower().map(severity_map)
            )
        else:
            sev_series = df["fault_severity"].astype("category").cat.codes
        if sev_series.notna().any():
            df["_fault_severity_code"] = sev_series
            fs_corr = df[numeric_cols + ["_fault_severity_code"]].corr(
                numeric_only=True
            )["_fault_severity_code"].drop("_fault_severity_code")
            for col, val in fs_corr.sort_values(
                key=lambda s: s.abs(), ascending=False
            ).items():
                report.append(f"{col}: {val:.4f}")
        report.append("")

    # Correlation vs fault_description (one-vs-rest, top categories)
    if "fault_description" in df.columns:
        report.append("Correlation vs fault_description (top categories)")
        report.append("-" * 50)
        top_faults = df["fault_description"].value_counts().head(10).index.tolist()
        if top_faults:
            fault_corr_rows = []
            for fault in top_faults:
                one_hot = (df["fault_description"] == fault).astype(int)
                temp = df[numeric_cols].corrwith(one_hot)
                fault_corr_rows.append(temp.rename(str(fault)))
            fault_corr_df = pd.DataFrame(fault_corr_rows)
            report.append(fault_corr_df.to_string())
        report.append("")

    # Numeric means by health status
    if "health_status" in df.columns:
        report.append("Numeric Means by health_status")
        report.append("-" * 31)
        means_by_status = df.groupby("health_status")[numeric_cols].mean()
        report.append(means_by_status.to_string())
        report.append("")

    # Plots
    sns.set_theme(style="whitegrid", context="talk")
    sns.set_context(
        "notebook",
        rc={
            "axes.titlesize": 14,
            "axes.labelsize": 12,
            "xtick.labelsize": 10,
            "ytick.labelsize": 10,
            "legend.fontsize": 10,
        },
    )

    # 1) Engine temperature distribution
    if "engine_temp_celsius" in df.columns:
        fig, ax = plt.subplots(figsize=(7.5, 4.5))
        sns.histplot(df["engine_temp_celsius"], kde=True, ax=ax)
        ax.set_title("Engine Temperature Distribution (Celsius)")
        ax.set_xlabel("Engine Temperature (C)")
        save_plot(fig, "engine_temperature_distribution.png")

    # 2) Engine temp vs Oil Pressure
    if {"engine_temp_celsius", "oil_pressure_psi"}.issubset(df.columns):
        fig, ax = plt.subplots(figsize=(7.5, 4.5))
        sns.scatterplot(
            data=df, x="engine_temp_celsius", y="oil_pressure_psi", alpha=0.7, ax=ax
        )
        ax.set_title("Engine Temperature vs Oil Pressure")
        ax.set_xlabel("Engine Temperature (C)")
        ax.set_ylabel("Oil Pressure (psi)")
        save_plot(fig, "engine_temp_vs_oil_pressure.png")

    # 3) Oil pressure by health status (boxplot)
    if {"oil_pressure_psi", "health_status"}.issubset(df.columns):
        fig, ax = plt.subplots(figsize=(8, 4.8))
        sns.boxplot(data=df, x="health_status", y="oil_pressure_psi", ax=ax)
        ax.set_title("Oil Pressure by Health Status")
        ax.tick_params(axis="x", rotation=25)
        ax.set_xlabel("Health Status")
        ax.set_ylabel("Oil Pressure (psi)")
        save_plot(fig, "oil_pressure_by_health_status.png")

    # 4) Vehicle speed relationships scatter plots
    speed_targets = [
        "engine_rpm",
        "wheel_speed_rpm",
        "crankshaft_rpm",
        "engine_temp_celsius",
        "oil_pressure_psi",
        "o2_sensor_percent",
    ]
    if "vehicle_speed_mph" in df.columns and any(
        t in df.columns for t in speed_targets
    ):
        fig, axes = plt.subplots(2, 3, figsize=(14, 8))
        axes = axes.flatten()
        idx = 0
        for col in speed_targets:
            if col in df.columns:
                sns.scatterplot(
                    data=df, x="vehicle_speed_mph", y=col, alpha=0.6, ax=axes[idx]
                )
                axes[idx].set_title(f"Speed vs {col}", fontsize=11)
                axes[idx].set_xlabel("Vehicle Speed (mph)")
                axes[idx].set_ylabel(col)
                idx += 1
        for j in range(idx, len(axes)):
            axes[j].axis("off")
        fig.suptitle("Vehicle Speed Relationships", y=1.02, fontsize=15)
        save_plot(fig, "vehicle_speed_relationships.png")

    # 5) Vibration by health status
    if {"chassis_vibration_1_3hz", "health_status"}.issubset(df.columns):
        fig, ax = plt.subplots(figsize=(8, 4.8))
        sns.boxplot(
            data=df,
            x="health_status",
            y="chassis_vibration_1_3hz",
            ax=ax,
        )
        ax.set_title("Chassis Vibration by Health Status")
        ax.tick_params(axis="x", rotation=25)
        ax.set_xlabel("Health Status")
        ax.set_ylabel("Chassis Vibration (1-3 Hz)")
        save_plot(fig, "chassis_vibration_by_health_status.png")

    # 6) Fault presence vs health status
    if {"has_fault", "health_status"}.issubset(df.columns):
        fig, ax = plt.subplots(figsize=(8, 4.8))
        sns.countplot(
            data=df,
            x="health_status",
            hue="has_fault",
            ax=ax,
        )
        ax.set_title("Fault Presence vs Health Status")
        ax.tick_params(axis="x", rotation=25)
        ax.set_xlabel("Health Status")
        ax.set_ylabel("Count")
        ax.legend(title="Has Fault", loc="upper right")
        save_plot(fig, "fault_presence_vs_health_status.png")

    # 7) Health status distribution
    if "health_status" in df.columns:
        fig, ax = plt.subplots(figsize=(7.5, 4.5))
        sns.countplot(data=df, x="health_status", ax=ax)
        ax.set_title("Health Status Distribution")
        ax.tick_params(axis="x", rotation=25)
        ax.set_xlabel("Health Status")
        ax.set_ylabel("Count")
        save_plot(fig, "health_status_distribution.png")

    # 8) Pair plot for extreme engine temperatures
    if "engine_temp_celsius" in df.columns and len(numeric_cols) >= 2:
        lower_q = df["engine_temp_celsius"].quantile(0.05)
        upper_q = df["engine_temp_celsius"].quantile(0.95)
        extreme = df[
            (df["engine_temp_celsius"] <= lower_q)
            | (df["engine_temp_celsius"] >= upper_q)
        ]
        preferred = [
            "engine_temp_celsius",
            "oil_pressure_psi",
            "engine_rpm",
            "vehicle_speed_mph",
            "o2_sensor_percent",
            "chassis_vibration_1_3hz",
        ]
        cols = [c for c in preferred if c in extreme.columns]
        if len(cols) >= 2:
            g = sns.pairplot(
                extreme[cols],
                corner=True,
                plot_kws={"s": 15, "alpha": 0.6},
                diag_kws={"bins": 20},
            )
            g.fig.suptitle("Pair Plot: Extreme Engine Temperatures", y=1.02)
            os.makedirs(OUT_DIR, exist_ok=True)
            g.savefig(
                os.path.join(OUT_DIR, "pairplot_extreme_engine_temp.png"), dpi=200
            )
            plt.close(g.fig)

    # 9) Fault severity vs health status
    if {"fault_severity", "health_status"}.issubset(df.columns):
        fig, ax = plt.subplots(figsize=(8, 4.8))
        sns.countplot(
            data=df,
            x="health_status",
            hue="fault_severity",
            ax=ax,
        )
        ax.set_title("Fault Severity vs Health Status")
        ax.tick_params(axis="x", rotation=25)
        ax.set_xlabel("Health Status")
        ax.set_ylabel("Count")
        ax.legend(title="Fault Severity", loc="upper right")
        save_plot(fig, "fault_severity_vs_health_status.png")

    # 10) Speed distribution across fault presence
    if {"vehicle_speed_mph", "has_fault"}.issubset(df.columns):
        fig, ax = plt.subplots(figsize=(7.5, 4.5))
        sns.boxplot(data=df, x="has_fault", y="vehicle_speed_mph", ax=ax)
        ax.set_title("Vehicle Speed by Fault Presence")
        ax.set_xlabel("Has Fault")
        ax.set_ylabel("Vehicle Speed (mph)")
        save_plot(fig, "vehicle_speed_by_fault_presence.png")

    # 11) Correlation heatmap
    if len(numeric_cols) >= 2:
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
        ax.set_title("Correlation Matrix Heatmap")
        save_plot(fig, "correlation_heatmap.png")

    # 11b) Fault correlation bar charts
    if "has_fault" in df.columns:
        fault_map = df["has_fault"].map({False: 0, True: 1})
        if fault_map.notna().any():
            hf_corr = df[numeric_cols].corrwith(fault_map).sort_values(
                key=lambda s: s.abs(), ascending=False
            )
            fig, ax = plt.subplots(figsize=(10, 6))
            sns.barplot(x=hf_corr.values, y=hf_corr.index, ax=ax)
            ax.set_title("Correlation of Numeric Features with has_fault")
            ax.set_xlabel("Correlation")
            ax.set_ylabel("Feature")
            save_plot(fig, "corr_with_has_fault.png")

    if "fault_severity" in df.columns:
        severity_order = ["low", "medium", "high", "critical"]
        if df["fault_severity"].astype(str).str.lower().isin(severity_order).any():
            sev_series = (
                df["fault_severity"].astype(str).str.lower().map(
                    {k: i for i, k in enumerate(severity_order)}
                )
            )
        else:
            sev_series = df["fault_severity"].astype("category").cat.codes
        if sev_series.notna().any():
            fs_corr = df[numeric_cols].corrwith(sev_series).sort_values(
                key=lambda s: s.abs(), ascending=False
            )
            fig, ax = plt.subplots(figsize=(10, 6))
            sns.barplot(x=fs_corr.values, y=fs_corr.index, ax=ax)
            ax.set_title("Correlation of Numeric Features with fault_severity")
            ax.set_xlabel("Correlation")
            ax.set_ylabel("Feature")
            save_plot(fig, "corr_with_fault_severity.png")

    if "fault_description" in df.columns:
        top_faults = df["fault_description"].value_counts().head(10).index.tolist()
        if top_faults:
            rows = []
            for fault in top_faults:
                one_hot = (df["fault_description"] == fault).astype(int)
                rows.append(df[numeric_cols].corrwith(one_hot).rename(str(fault)))
            fault_corr_df = pd.DataFrame(rows)
            fig, ax = plt.subplots(figsize=(12, 6))
            sns.heatmap(
                fault_corr_df,
                cmap="coolwarm",
                center=0,
                annot=False,
                ax=ax,
            )
            ax.set_title("Correlation: Numeric Features vs Top Fault Descriptions")
            ax.set_xlabel("Feature")
            ax.set_ylabel("Fault Description")
            save_plot(fig, "corr_fault_description_heatmap.png")

    # 12) Feature engineering: Temp to Pressure ratio
    if {"engine_temp_celsius", "oil_pressure_psi"}.issubset(df.columns):
        df["Temp_to_Pressure_Ratio"] = (
            df["engine_temp_celsius"] / df["oil_pressure_psi"]
        )
        fig, ax = plt.subplots(figsize=(7.5, 4.5))
        sns.histplot(df["Temp_to_Pressure_Ratio"], kde=True, ax=ax)
        ax.set_title("Temp to Pressure Ratio Distribution")
        ax.set_xlabel("Temp / Pressure Ratio")
        save_plot(fig, "temp_to_pressure_ratio.png")

    # Write report
    report.append("Outputs")
    report.append("-" * 7)
    report.append(f"Plots saved to: {OUT_DIR}")
    report.append(f"Report saved to: {REPORT_PATH}")
    report.append("New plots:")
    report.append("- corr_with_has_fault.png")
    report.append("- corr_with_fault_severity.png")
    report.append("- corr_fault_description_heatmap.png")
    write_report(report)


if __name__ == "__main__":
    main()
