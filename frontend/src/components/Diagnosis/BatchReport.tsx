import React, { useState, useMemo } from 'react';
import { motion } from 'framer-motion';
import { Database, TrendingUp, CheckCircle2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import api from '../../api/axios';
import { FeatureCompletenessMatrix } from '../ui/FeatureCompletenessMatrix'; 
import { ParameterExplorer } from '../ui/ParameterExplorer';
import { IndividualVehicleTopology } from '../ui/IndividualVehicleTopology';

interface BatchReportProps {
  batchData: any;
  setBatchData: React.Dispatch<React.SetStateAction<any>>;
}

const BatchReport: React.FC<BatchReportProps> = ({ batchData, setBatchData }) => {
  const navigate = useNavigate();
  const [isPredicting, setIsPredicting] = useState(false);
  const [selectedChartParam, setSelectedChartParam] = useState<string>('engine_rpm');

  const handleBatchPredict = async () => {
    if (!batchData || !batchData.data_preview) return;
    setIsPredicting(true);
    try {
      const response = await api.post('/predict-health', {
        data: batchData.full_data || batchData.data_preview
      });
      
      const aiResults = response.data.data;
      console.log("AI Results:", aiResults);
      const chartData = aiResults.map((row: any, idx: number) => ({
        ...row,
        rowIndex: idx + 1,
        // Scale AI decimals to percentages for cleaner graphing in the UI
        confidence_pct: Number(((row.confidence || 0) * 100).toFixed(1)),
        severity_pct: Number(((row.severity_score || 0) * 100).toFixed(1)),
        xg_score_pct: Number(((row.final_xg_score || 0) * 100).toFixed(1))
      }));

      const updatedBatchData = {
        ...batchData,
        predictions: aiResults,
        chartData: chartData,
        ai_mapping: {
          ...batchData.ai_mapping,
          'AI Prediction Confidence (%)': 'confidence_pct',
          'Severity Score (%)': 'severity_pct',
          'Final Risk Score (%)': 'xg_score_pct'
        }
      };

      setBatchData(updatedBatchData);
      setSelectedChartParam('xg_score_pct');

      // Navigate to result page with the enriched batch results
      navigate('/result', { state: { result: aiResults, isSingle: false } });
      
    } catch (error) {
      alert("Failed to run prediction. Please ensure both Node and Python servers are running.");
    } finally {
      setIsPredicting(false);
    }
  };

  const dataHealthPercentage = useMemo(() => {
    if (!batchData || !batchData.total_rows || !batchData.mapped_features_count) return 100;
    const totalCells = batchData.total_rows * batchData.mapped_features_count;
    if (totalCells === 0) return 0;
    return Math.max(0, ((totalCells - (batchData.total_missing_fields || 0)) / totalCells) * 100).toFixed(1);
  }, [batchData]);

  return (
    <div className="space-y-6">
      {/* Top Health Header */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Score Card */}
        <div className="bg-white border border-gray-200/60 rounded-2xl p-6 shadow-[0_8px_30px_rgb(0,0,0,0.04)] flex flex-col justify-center items-center relative overflow-hidden">
          <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-emerald-400 to-emerald-500"></div>
          <p className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-2">Data Health Index</p>
          <div className="flex items-baseline space-x-1">
            <span className="text-5xl font-black text-gray-900 tracking-tighter">{dataHealthPercentage}</span>
            <span className="text-xl font-bold text-gray-400">%</span>
          </div>
          <p className="text-xs text-gray-400 mt-2 font-medium bg-gray-50 px-3 py-1 rounded-full">
            {(batchData.total_rows || 0).toLocaleString()} Rows Processed
          </p>
        </div>
        
        {/* AI Summary Card */}
        <div className="col-span-2 bg-gray-900 rounded-2xl p-6 shadow-[0_8px_30px_rgb(0,0,0,0.08)] text-white relative overflow-hidden">
          <div className="absolute -right-10 -top-10 opacity-10">
            <Database className="w-48 h-48" />
          </div>
          <h3 className="text-sm font-semibold text-gray-400 uppercase tracking-wider mb-3 flex items-center">
            <span className="w-2 h-2 rounded-full bg-indigo-500 mr-2"></span>
            AI Quality Assessment
          </h3>
          <p className="text-lg font-medium leading-relaxed text-gray-100 max-w-2xl relative z-10">
            {batchData.dq_summary || "The dataset structure has been analyzed and columns successfully mapped. Missing data vectors have been calculated."}
          </p>
          
          {!batchData.predictions && (
            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              onClick={handleBatchPredict}
              disabled={isPredicting}
              className="mt-6 relative z-10 px-6 py-2.5 bg-indigo-500 hover:bg-indigo-600 text-white rounded-xl text-sm font-semibold transition-all shadow-lg flex items-center disabled:opacity-70"
            >
              {isPredicting ? <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1, ease: "linear" }} className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full mr-2" /> : <TrendingUp className="w-4 h-4 mr-2" />}
              {isPredicting ? 'Running AI Engine...' : 'Run Full AI Diagnosis'}
            </motion.button>
          )}
          
          {batchData.predictions && (
            <div className="mt-6 relative z-10 flex items-center text-emerald-400 bg-emerald-400/10 w-fit px-4 py-2 rounded-xl border border-emerald-400/20">
              <CheckCircle2 className="w-5 h-5 mr-2" />
              <span className="text-sm font-semibold">AI Diagnosis Complete - AI Scores Added to Chart Options</span>
            </div>
          )}
        </div>
      </div>

      <FeatureCompletenessMatrix batchData={batchData} />
      <IndividualVehicleTopology batchData={batchData} />
      
      <ParameterExplorer 
        batchData={batchData} 
        selectedChartParam={selectedChartParam} 
        setSelectedChartParam={setSelectedChartParam} 
      />


    </div>
  );
};

export default BatchReport;
