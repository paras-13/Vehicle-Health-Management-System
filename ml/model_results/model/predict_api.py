from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
import joblib
import pandas as pd
import numpy as np
import os
from model.common import SENSOR_LIMITS

app = FastAPI(title="VHMS Dynamic Hybrid Prediction API")

# Load models and artifacts globally when server starts
MODEL_DIR = "saved_models"
try:
    ann_model = joblib.load(os.path.join(MODEL_DIR, "ann_model.joblib"))
    rf_model = joblib.load(os.path.join(MODEL_DIR, "rf_model.joblib"))
    scaler = joblib.load(os.path.join(MODEL_DIR, "scaler.joblib"))
    le = joblib.load(os.path.join(MODEL_DIR, "label_encoder.joblib"))
    metadata = joblib.load(os.path.join(MODEL_DIR, "metadata.joblib"))
    
    feature_cols = metadata["feature_cols"]
    medians = metadata["medians"]
except Exception as e:
    print(f"Error loading models. Please run train_and_save.py first. Details: {e}")

from typing import List

class SensorData(BaseModel):
    data: List[dict]

def calculate_severity(row_dict):
    """Pipeline B: Rule-based severity scoring per row."""
    per_feat = []
    for feat, (_, low, high) in SENSOR_LIMITS.items():
        if feat not in row_dict:
            continue
        val = row_dict[feat]
        if val is None or pd.isna(val):
            continue
        try:
            val_f = float(val)
        except:
            continue
        
        if high == low:
            dev = 0.0
        elif val_f < low:
            dev = (low - val_f) / (high - low)
        elif val_f > high:
            dev = (val_f - high) / (high - low)
        else:
            dev = 0.0
            
        if dev <= 0.0: score = 0.0
        elif dev <= 0.05: score = 2.0
        elif dev <= 0.15: score = 4.0
        elif dev <= 0.30: score = 6.0
        elif dev <= 0.50: score = 8.0
        else: score = 10.0
        
        per_feat.append(score)
        
    if not per_feat:
        return 0.0
    
    # Use np.max instead of np.mean so that a single catastrophically 
    # failing sensor dictates the severity, preventing score dilution.
    return float(np.max(per_feat)) / 10.0 # Normalize 0 to 1

def _prob_from_model(model, X):
    if hasattr(model, "predict_proba"):
        proba = model.predict_proba(X)
        if isinstance(proba, list):
            # OneVsRest returns a list of [n_samples, 2] arrays for each class.
            # We want the probability of the positive class ([:, 1]) stacked into [n_samples, n_classes].
            proba = np.stack([p[:, 1] for p in proba], axis=1)
        return proba
    logits = model.decision_function(X)
    if logits.ndim == 1:
        p1 = 1 / (1 + np.exp(-logits))
        return np.vstack([1 - p1, p1]).T
    ex = np.exp(logits - logits.max(axis=1, keepdims=True))
    return ex / ex.sum(axis=1, keepdims=True)

@app.post("/predict")
def predict_fault(payload: SensorData):
    try:
        input_data_list = payload.data
        if not input_data_list:
            return {"results": []}
            
        # 1. Prepare raw dataframe from multiple rows
        df_unseen = pd.DataFrame(input_data_list)
        
        # 2. Pipeline B: Calculate severity score immediately for all rows
        severity_scores = [calculate_severity(row) for row in input_data_list]
        
        # 3. Align and fill missing data using saved medians
        for col in feature_cols:
            if col not in df_unseen.columns:
                df_unseen[col] = np.nan
        X = df_unseen[feature_cols].copy()
        X = X.replace([np.inf, -np.inf], np.nan)
        X = X.fillna(medians)
        
        # Missingness flags
        flags = {}
        for col in feature_cols:
            if col in df_unseen.columns:
                flags[f"{col}__missing"] = df_unseen[col].isna().astype(int)
            else:
                flags[f"{col}__missing"] = 1
        flags_df = pd.DataFrame(flags)
        
        X_full = pd.concat([X.reset_index(drop=True), flags_df.reset_index(drop=True)], axis=1)
        
        # 4. Scale features
        X_scaled = scaler.transform(X_full.values)
        
        # 5. Pipeline A: DYNAMIC HYBRID PREDICTION
        # Run through both models for ALL rows at once (Super Fast!)
        ann_probs = _prob_from_model(ann_model, X_scaled)
        rf_probs = _prob_from_model(rf_model, X_full.values)
        
        results = []
        for i in range(len(input_data_list)):
            a_prob = ann_probs[i]
            r_prob = rf_probs[i]
            
            ann_max_conf = np.max(a_prob)
            rf_max_conf = np.max(r_prob)
            
            if ann_max_conf > rf_max_conf:
                final_probs = a_prob
                winning_model = "ANN"
            else:
                final_probs = r_prob
                winning_model = "Random Forest"
                
            predicted_idx = np.argmax(final_probs)
            fault_name = le.inverse_transform([predicted_idx])[0]
            model_confidence = final_probs[predicted_idx]
            
            # 6. Final Merge (xG-Style Score)
            xg_score = model_confidence * severity_scores[i]
            
            # 7. Safety Override
            # If the rule-based severity identifies zero faults outside safe thresholds, 
            # we must override the ML classifier to prevent false-positive misinformation.
            if severity_scores[i] == 0.0:
                fault_name = "System Healthy (No Fault)"
            
            results.append({
                "row_index": i,
                "prediction": fault_name,
                "confidence": float(model_confidence),
                "severity_score": float(severity_scores[i]),
                "final_xg_score": float(xg_score),
                "selected_model": winning_model,
                "ann_confidence": float(ann_max_conf),
                "rf_confidence": float(rf_max_conf)
            })
            
        return {"results": results}
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
