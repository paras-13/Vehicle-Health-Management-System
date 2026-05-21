import React, { useState, useRef } from 'react';
import { motion } from 'framer-motion';
import { UploadCloud, FileText, CheckCircle2 } from 'lucide-react';
import api from '../../api/axios';

interface BatchUploadProps {
  onUploadSuccess: (data: any) => void;
}

const BatchUpload: React.FC<BatchUploadProps> = ({ onUploadSuccess }) => {
  const [file, setFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [batchLoading, setBatchLoading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      setFile(e.dataTransfer.files[0]);
    }
  };

  const [errorDetails, setErrorDetails] = useState<any>(null);

  const handleBatchUpload = async () => {
    if(!file) return;
    setBatchLoading(true);
    setErrorDetails(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const response = await api.post('/upload-csv', formData, { headers: { 'Content-Type': 'multipart/form-data' }});
      const responseData = response.data;
      console.log(responseData);
      if(responseData.status === 'success') {
        const chartData = responseData.data_preview.map((row: any, idx: number) => ({ ...row, rowIndex: idx + 1 }));
        onUploadSuccess({ ...responseData, chartData });
      }
    }
    catch(error: any) {
      if (error.response?.data?.status === 'error') {
        setErrorDetails(error.response.data);
      } else {
        alert("Failed to process dataset. Please check backend connection.");
      }
    }
    finally {
      setBatchLoading(false);
    }
  };

  return (
    <div className="bg-white border border-gray-200/60 rounded-2xl shadow-[0_8px_30px_rgb(0,0,0,0.04)] p-12 flex flex-col items-center justify-center">
      <div 
        className={`w-full max-w-3xl p-16 border-2 border-dashed rounded-2xl flex flex-col items-center justify-center transition-all duration-300 ${
          isDragging ? 'border-indigo-500 bg-indigo-50/50 scale-[1.01]' : 'border-gray-200 hover:border-gray-300 bg-gray-50/30'
        }`}
        onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleFileDrop}
      >
        <div className="h-20 w-20 bg-white shadow-sm border border-gray-100 rounded-2xl flex items-center justify-center mb-6">
          <UploadCloud className="w-10 h-10 text-gray-800" />
        </div>
        <h3 className="text-2xl font-bold text-gray-900 tracking-tight">Drop Dataset Here</h3>
        <p className="text-gray-500 mt-2 mb-8 text-center max-w-md leading-relaxed">
          Upload your raw telemetry logs. Our engine will map the features and generate an exploratory profile.
        </p>
        
        <input type="file" accept=".csv" className="hidden" ref={fileInputRef} onChange={(e) => { if (e.target.files) setFile(e.target.files[0]); }} />
        
        {file ? (
          <motion.div initial={{ opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col items-center space-y-5">
            <div className="flex items-center space-x-3 text-sm text-gray-900 bg-white px-6 py-3 rounded-xl border border-gray-200 shadow-sm">
              <FileText className="w-5 h-5 text-indigo-500" />
              <span className="font-semibold truncate max-w-[250px]">{file.name}</span>
              <CheckCircle2 className="w-5 h-5 text-emerald-500" />
            </div>
            <button 
              onClick={handleBatchUpload}
              disabled={batchLoading}
              className="px-8 py-3 bg-gray-900 text-white rounded-xl text-sm font-semibold hover:bg-gray-800 disabled:opacity-50 transition-colors shadow-lg shadow-gray-900/20 flex items-center"
            >
              {batchLoading ? <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1, ease: "linear" }} className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full mr-2" /> : null}
              {batchLoading ? 'Processing Dataset...' : 'Generate Profile'}
            </button>
            
            {errorDetails && (
              <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mt-4 p-5 bg-red-50 border border-red-200 rounded-xl w-full max-w-md text-left">
                <div className="flex items-center text-red-700 mb-2">
                  <AlertCircle className="w-5 h-5 mr-2" />
                  <h4 className="font-bold text-base">Missing Identifiers Error</h4>
                </div>
                <p className="text-sm text-red-600 mb-4 font-medium">{errorDetails.detail}</p>
                <div className="space-y-2 text-sm text-red-500 font-semibold bg-white/50 p-3 rounded-lg border border-red-100 mb-4">
                  <p className="flex justify-between"><span>Total Rows Analyzed:</span> <span className="text-gray-900">{errorDetails.total_rows}</span></p>
                  <p className="flex justify-between"><span>Missing 'car_name':</span> <span className="text-gray-900">{errorDetails.missing_car_name_count} rows</span></p>
                  <p className="flex justify-between"><span>Missing 'vehicle_id':</span> <span className="text-gray-900">{errorDetails.missing_vehicle_id_count} rows</span></p>
                </div>
                <button 
                  onClick={() => { setErrorDetails(null); setFile(null); }}
                  className="w-full px-4 py-2 bg-red-100 hover:bg-red-200 text-red-700 rounded-lg text-sm font-bold transition-colors"
                >
                  Upload Corrected Dataset
                </button>
              </motion.div>
            )}
          </motion.div>
        ) : (
          <button 
            onClick={() => fileInputRef.current?.click()}
            className="px-6 py-2.5 bg-white border border-gray-200 text-gray-700 rounded-xl text-sm font-semibold hover:bg-gray-50 hover:border-gray-300 transition-all shadow-sm"
          >
            Browse Files
          </button>
        )}
      </div>
    </div>
  );
};

export default BatchUpload;
