import React from 'react';
import { CheckCircle2, AlertCircle } from 'lucide-react';

interface FeatureCompletenessMatrixProps {
  batchData: any;
}

export const FeatureCompletenessMatrix: React.FC<FeatureCompletenessMatrixProps> = ({ batchData }) => {
  return (
    <div className="bg-white border border-gray-200/60 rounded-2xl p-6 shadow-[0_8px_30px_rgb(0,0,0,0.04)]">
      <div className="flex items-center justify-between mb-6">
        <h3 className="text-base font-bold text-gray-900 tracking-tight">Feature Completeness Matrix</h3>
        <span className="text-xs font-semibold bg-gray-100 text-gray-600 px-3 py-1 rounded-full">{batchData.mapped_features_count} Mapped Features</span>
      </div>
      
      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-8 gap-3">
        {Object.entries(batchData?.null_counts || {}).map(([param, count]: any, idx) => {
          const isComplete = count === 0;
          return (
            <div key={idx} className={`p-3 rounded-xl border ${isComplete ? 'bg-emerald-50/30 border-emerald-100' : 'bg-red-50/50 border-red-100'} flex flex-col justify-between h-24 transition-all hover:shadow-md`}>
              <p className="text-[10px] font-bold text-gray-500 uppercase tracking-wider line-clamp-2 leading-tight">
                {param.replace(/_/g, ' ')}
              </p>
              <div className="flex items-center mt-2">
                {isComplete ? (
                  <div className="flex items-center text-emerald-600">
                    <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
                    <span className="text-xs font-bold">100%</span>
                  </div>
                ) : (
                  <div className="flex items-center text-red-600">
                    <AlertCircle className="w-3.5 h-3.5 mr-1" />
                    <span className="text-xs font-bold">-{count}</span>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
