import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { FileUp, Database, Radio } from 'lucide-react';
import BatchUpload from '../components/Diagnosis/BatchUpload';
import BatchReport from '../components/Diagnosis/BatchReport';
import SingleDiagnosis from '../components/Diagnosis/SingleDiagnosis';
import LiveStream from '../components/Diagnosis/LiveStream';

const Diagnosis: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'batch' | 'manual' | 'live'>('manual');
  const [batchData, setBatchData] = useState<any>(null);

  return (
    <div className="space-y-6">
      {/* Sleek Tab Navigation */}
      <div className="flex bg-white/50 backdrop-blur-sm p-1 rounded-xl border border-gray-100 w-fit shadow-sm">
        <button
          onClick={() => setActiveTab('batch')}
          className={`flex items-center px-5 py-2.5 rounded-lg text-sm font-semibold transition-all duration-200 ${
            activeTab === 'batch' ? 'bg-gray-900 text-white shadow-md' : 'text-gray-500 hover:text-gray-900 hover:bg-gray-50'
          }`}
        >
          <Database className="w-4 h-4 mr-2" />
          Batch Inference
        </button>
        <button
          onClick={() => setActiveTab('manual')}
          className={`flex items-center px-5 py-2.5 rounded-lg text-sm font-semibold transition-all duration-200 ${
            activeTab === 'manual' ? 'bg-gray-900 text-white shadow-md' : 'text-gray-500 hover:text-gray-900 hover:bg-gray-50'
          }`}
        >
          <FileUp className="w-4 h-4 mr-2" />
          Single Diagnosis
        </button>
        <button
          onClick={() => setActiveTab('live')}
          className={`flex items-center px-5 py-2.5 rounded-lg text-sm font-semibold transition-all duration-200 ${
            activeTab === 'live' ? 'bg-indigo-600 text-white shadow-md' : 'text-gray-500 hover:text-indigo-600 hover:bg-indigo-50'
          }`}
        >
          <Radio className="w-4 h-4 mr-2" />
          Live Stream
        </button>
      </div>

      <AnimatePresence mode="wait">
        {activeTab === 'batch' && (
          <motion.div
            key="batch"
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -15 }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
            className="w-full"
          >
            {!batchData ? (
              <BatchUpload onUploadSuccess={setBatchData} />
            ) : (
              <BatchReport batchData={batchData} setBatchData={setBatchData} />
            )}
          </motion.div>
        )}
        
        {activeTab === 'manual' && (
          <SingleDiagnosis key="manual" />
        )}
        
        {activeTab === 'live' && (
          <LiveStream key="live" />
        )}
      </AnimatePresence>
    </div>
  );
};

export default Diagnosis;
