import axios from 'axios';

/**
 * GET /api/health
 * Simple health check endpoint.
 */
const healthCheck = (req, res) => {
  return res.json({
    status: 'ok',
    message: 'Backend engine is running.',
  });
};

/**
 * POST /api/predict-health
 * Sends cleaned CSV records to Python FastAPI for prediction.
 */
const predictHealth = async (req, res, next) => {
  try {
    const { data } = req.body;
    
    if (!data || !Array.isArray(data)) {
      return res.status(400).json({ error: "Invalid payload. 'data' must be an array of records." });
    }

    // Call Python FastAPI
    const pythonResponse = await axios.post('http://localhost:8000/predict', {
      data: data
    });
    // console.log("Python AI Server Response:", pythonResponse.data.results);
    const aiResults = pythonResponse.data.results;
    
    // Merge AI math into each row
    const finalRecords = data.map((row, i) => {
      const aiData = aiResults[i] || {};
      return {
        ...row,
        prediction: aiData.prediction || "Unknown",
        confidence: aiData.confidence || 0,
        severity_score: aiData.severity_score || 0,
        final_xg_score: aiData.final_xg_score || 0,
        ai_model_used: aiData.selected_model || "None",
        ann_confidence: aiData.ann_confidence || 0,
        rf_confidence: aiData.rf_confidence || 0
      };
    });

    return res.json({
      status: 'success',
      message: 'AI Health Prediction completed successfully.',
      data: finalRecords
    });
  }
  catch (error) {
    console.error("Failed to reach Python AI Server:", error.message);
    return res.status(500).json({ error: "AI Server is unreachable or failed to process." });
  }
};

/**
 * POST /api/predict-single
 * Sends a single vehicle's sensor object to Python FastAPI for prediction.
 */
const predictSingle = async (req, res, next) => {
  try {
    const { car_name, vehicle_id, sensors } = req.body;

    if (!sensors || typeof sensors !== 'object') {
      return res.status(400).json({ error: "Invalid payload. 'sensors' object is required." });
    }

    // FastAPI expects an array of rows
    const pythonResponse = await axios.post('http://localhost:8000/predict', {
      data: [sensors]
    });

    const aiData = pythonResponse.data.results[0];

    // Determine status based on final_xg_score
    const score = aiData.final_xg_score;
    let status;
    if (score <= 0.35) status = 'healthy';
    else if (score <= 0.65) status = 'warning';
    else status = 'critical';

    return res.json({
      status: 'success',
      car_name: car_name || 'Unknown',
      vehicle_id: vehicle_id || 'N/A',
      prediction: aiData.prediction,
      confidence: aiData.confidence,
      severity_score: aiData.severity_score,
      final_xg_score: aiData.final_xg_score,
      ai_model_used: aiData.selected_model,
      ann_confidence: aiData.ann_confidence,
      rf_confidence: aiData.rf_confidence,
      health_status: status,
      sensors: sensors
    });
  }
  catch (error) {
    console.error("Failed to reach Python AI Server:", error.message);
    return res.status(500).json({ error: "AI Server is unreachable. Make sure the FastAPI server is running on port 8000." });
  }
};

export { healthCheck, predictHealth, predictSingle };
