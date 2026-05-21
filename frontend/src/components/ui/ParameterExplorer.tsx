import React, { useMemo, useEffect } from 'react';
import { TrendingUp } from 'lucide-react';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip } from 'recharts';
import { sensorConfig, CustomAreaTooltip } from '../Diagnosis/shared';

interface ParameterExplorerProps {
  batchData: any;
  selectedChartParam: string;
  setSelectedChartParam: React.Dispatch<React.SetStateAction<string>>;
}

export const ParameterExplorer: React.FC<ParameterExplorerProps> = ({ batchData, selectedChartParam, setSelectedChartParam }) => {
  useEffect(() => {
    if (batchData?.ai_mapping && Object.values(batchData.ai_mapping).length > 0 && selectedChartParam === 'engine_rpm') {
      setSelectedChartParam(Object.values(batchData.ai_mapping)[0] as string);
    }
  }, [batchData, selectedChartParam, setSelectedChartParam]);

  const selectedParamConfig = useMemo(() => {
    return sensorConfig.find(s => s.key === selectedChartParam) || { label: selectedChartParam, unit: '' };
  }, [selectedChartParam]);

  return (
    <div className="bg-white border border-gray-200/60 rounded-2xl p-6 shadow-[0_8px_30px_rgb(0,0,0,0.04)]">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-8 gap-4">
        <div>
          <h3 className="text-lg font-bold text-gray-900 tracking-tight flex items-center">
            <TrendingUp className="w-5 h-5 mr-2 text-indigo-500" />
            Parameter Explorer
          </h3>
          <p className="text-sm text-gray-500 mt-1">Visualize data variation across the uploaded timeline.</p>
        </div>
        
        <div className="relative">
          <select 
            value={selectedChartParam}
            onChange={(e) => setSelectedChartParam(e.target.value)}
            className="appearance-none bg-gray-50 border border-gray-200 text-gray-900 text-sm font-semibold rounded-xl pl-4 pr-10 py-2.5 focus:outline-none focus:ring-2 focus:ring-gray-900 cursor-pointer shadow-sm"
          >
            {Object.values(batchData.ai_mapping || {}).map((param: any, idx) => (
              <option key={idx} value={param}>{param.replace(/_/g, ' ').toUpperCase()}</option>
            ))}
          </select>
          <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-3 text-gray-500">
            <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7"></path></svg>
          </div>
        </div>
      </div>

      <div className="w-full h-[400px]">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={batchData.chartData} margin={{ top: 10, right: 0, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="colorValue" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#111827" stopOpacity={0.3}/>
                <stop offset="95%" stopColor="#111827" stopOpacity={0}/>
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F3F4F6" />
            <XAxis dataKey="rowIndex" tick={{ fontSize: 11, fill: '#9CA3AF' }} axisLine={false} tickLine={false} dy={10} minTickGap={30} />
            <YAxis tick={{ fontSize: 11, fill: '#9CA3AF', fontWeight: 600 }} axisLine={false} tickLine={false} dx={-10} />
            <RechartsTooltip content={<CustomAreaTooltip unit={selectedParamConfig.unit} />} cursor={{ stroke: '#D1D5DB', strokeWidth: 1, strokeDasharray: '3 3' }} />
            <Area 
              type="monotone" 
              dataKey={selectedChartParam} 
              stroke="#111827" 
              strokeWidth={2.5}
              fillOpacity={1} 
              fill="url(#colorValue)" 
              animationDuration={1500}
              animationEasing="ease-out"
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};
