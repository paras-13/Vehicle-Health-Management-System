import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { ResponsiveContainer, Radar, RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis, Tooltip as RechartsTooltip } from 'recharts';
import api from '../../api/axios';
import { useNavigate } from 'react-router-dom';
import { sensorConfig, CustomRadarTooltip } from './shared';

const SingleDiagnosis: React.FC = () => {
  const navigate = useNavigate();
  
  const [carName, setCarName] = useState(() => sessionStorage.getItem('sd_carName') || '');
  const [vehicleId, setVehicleId] = useState(() => sessionStorage.getItem('sd_vehicleId') || '');

  const [sensors, setSensors] = useState<Record<string, number>>(() => {
    const saved = sessionStorage.getItem('sd_sensors');
    if (saved) return JSON.parse(saved);
    const defaults: Record<string, number> = {};
    sensorConfig.forEach((s) => (defaults[s.key] = s.default));
    return defaults;
  });
  
  useEffect(() => {
    sessionStorage.setItem('sd_carName', carName);
    sessionStorage.setItem('sd_vehicleId', vehicleId);
    sessionStorage.setItem('sd_sensors', JSON.stringify(sensors));
  }, [carName, vehicleId, sensors]);
  
  const [pasteString, setPasteString] = useState('');
  const [manualLoading, setManualLoading] = useState(false);

  const handlePaste = () => {
    if (!pasteString.trim()) return;
    const parts = pasteString.split(',');
    
    const PASTE_ORDER = [
      'car_name', 'vehicle_id',
      'engine_rpm', 'vehicle_speed_mph', 'engine_temp_celsius', 'ambient_temp_celsius',
      'o2_sensor_percent', 'hc_ppm', 'co_percent', 'nox_ppm',
      'oil_pressure_psi', 'oil_sensor_voltage', 'chassis_vibration_1_3hz',
      'knock_sensor_frequency_hz', 'engine_vibration_freq_hz', 'cabin_noise_db',
      'wheel_speed_rpm', 'crankshaft_rpm'
    ];
    
    if (parts.length >= 2) {
      setCarName(parts[0].trim());
      setVehicleId(parts[1].trim());
    }
    
    const newSensors = { ...sensors };
    for (let i = 2; i < Math.min(parts.length, PASTE_ORDER.length); i++) {
      const key = PASTE_ORDER[i];
      const raw = parts[i].trim();
      newSensors[key] = (raw === '') ? 0 : Number(raw);
    }
    setSensors(newSensors);
    setPasteString('');
  };

  const handleReset = () => {
    setCarName('');
    setVehicleId('');
    const zeros: Record<string, number> = {};
    sensorConfig.forEach(s => zeros[s.key] = 0);
    setSensors(zeros);
  };

  const handleSensorInput = (key: string, rawValue: string, sensor: typeof sensorConfig[0]) => {
    // Allow empty string while typing
    if (rawValue === '' || rawValue === '-') {
      setSensors(prev => ({ ...prev, [key]: Number(rawValue) || sensor.min }));
      return;
    }
    const num = parseFloat(rawValue);
    if (!isNaN(num)) {
      const clamped = Math.max(sensor.min, Math.min(sensor.max, num));
      setSensors(prev => ({ ...prev, [key]: clamped }));
    }
  };

  const handleManualDiagnose = async () => {
    if (!carName.trim() || !vehicleId.trim()) {
      alert('Please enter Car Name and Vehicle ID before diagnosing.');
      return;
    }
    setManualLoading(true);
    try {
      const payload = { car_name: carName, vehicle_id: vehicleId, sensors };
      const response = await api.post('/predict-single', payload);
      navigate('/result', { state: { result: response.data, isSingle: true } });
    }
    catch (error: any) {
      const msg = error?.response?.data?.error || 'AI Server unreachable. Ensure FastAPI is running on port 8000.';
      alert(msg);
    }
    finally {
      setManualLoading(false);
    }
  };


  const radarData = sensorConfig.map((sensor) => {
    const val = sensors[sensor.key];
    const normalized = Math.max(0, Math.min(100, ((val - sensor.min) / (sensor.max - sensor.min)) * 100));
    return { subject: sensor.label, A: normalized, realValue: val, unit: sensor.unit, fullMark: 100 };
  });

  return (
    <motion.div
      key="manual"
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -15 }}
      transition={{ duration: 0.4 }}
      className="flex flex-col xl:flex-row gap-8 items-start"
    >
      {/* Left Column: Form */}
      <div className="flex-1 w-full bg-white border border-gray-200/60 rounded-2xl p-8 shadow-[0_8px_30px_rgb(0,0,0,0.04)] xl:max-w-3xl">
        <div className="flex items-center justify-between mb-8 pb-4 border-b border-gray-100">
          <div>
            <h2 className="text-xl font-bold text-gray-900 tracking-tight">Telemetry Inputs</h2>
            <p className="text-sm text-gray-500 mt-1">Set parameters and vehicle identity for single-point inference.</p>
          </div>
          <button
            onClick={handleReset}
            className="text-sm font-semibold text-gray-500 hover:text-gray-900 transition-colors bg-gray-50 px-4 py-2 rounded-lg border border-gray-100"
          >
            Reset
          </button>
        </div>

        {/* Quick Paste */}
        <div className="bg-gray-50 border border-gray-200 rounded-xl p-4 flex flex-col md:flex-row items-center gap-4 mb-6">
          <div className="flex-1 w-full">
            <input
              type="text"
              placeholder="Quick Paste CSV: Car Name, VEH_ID, rpm, mph, temp..."
              value={pasteString}
              onChange={(e) => setPasteString(e.target.value)}
              className="w-full px-4 py-2 bg-white border border-gray-200 rounded-lg text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-gray-900"
            />
          </div>
          <div className="flex shrink-0 gap-2 w-full md:w-auto">
            <button
              onClick={handlePaste}
              className="px-4 py-2 bg-indigo-50 text-indigo-600 font-semibold text-sm rounded-lg hover:bg-indigo-100 transition-colors border border-indigo-100"
            >
              Apply Paste
            </button>
          </div>
        </div>

        {/* Identity Form */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pb-6 border-b border-gray-100">
          <div className="space-y-2">
            <label className="block text-sm font-semibold text-gray-700">Car Name</label>
            <input
              type="text"
              placeholder="e.g. Ford Mustang"
              value={carName}
              onChange={(e) => setCarName(e.target.value)}
              className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm font-medium text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent transition-all"
            />
          </div>
          <div className="space-y-2">
            <label className="block text-sm font-semibold text-gray-700">Vehicle ID</label>
            <input
              type="text"
              placeholder="e.g. VH-00421"
              value={vehicleId}
              onChange={(e) => setVehicleId(e.target.value)}
              className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm font-medium text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent transition-all"
            />
          </div>
        </div>

        {/* Sensor Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-8">
          {sensorConfig.map((sensor) => (
            <div key={sensor.key} className="space-y-3 group">
              <div className="flex justify-between items-end">
                <label className="font-semibold text-gray-700 text-sm group-hover:text-gray-900 transition-colors">
                  {sensor.label}
                </label>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    min={sensor.min}
                    max={sensor.max}
                    step={sensor.step || 1}
                    value={sensors[sensor.key]}
                    onChange={(e) => handleSensorInput(sensor.key, e.target.value, sensor)}
                    className="w-24 text-right text-gray-900 font-bold tabular-nums bg-gray-50 px-2 py-0.5 rounded text-sm border border-gray-200 focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent transition-all"
                  />
                  <span className="text-gray-400 text-xs font-medium">{sensor.unit}</span>
                </div>
              </div>
              <input 
                type="range" 
                min={sensor.min}
                max={sensor.max}
                step={sensor.step || 1}
                value={sensors[sensor.key]}
                onChange={(e) => setSensors(prev => ({ ...prev, [sensor.key]: Number(e.target.value) }))}
                className="w-full h-1.5 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-gray-900 focus:outline-none focus:ring-2 focus:ring-gray-400 focus:ring-offset-2"
              />
              <div className="flex justify-between text-[10px] text-gray-400 font-medium">
                <span>{sensor.min}</span>
                <span>{sensor.max}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
      
      {/* Right Column: Visualization & Submit */}
      <div className="w-full xl:w-[420px] shrink-0 sticky top-20 flex flex-col gap-6">
        
        <div className="bg-white border border-gray-200/60 rounded-2xl p-6 shadow-[0_8px_30px_rgb(0,0,0,0.04)]">
          <h3 className="text-base font-bold text-gray-900 mb-1">Live Topology</h3>
          <p className="text-xs text-gray-500 mb-6">Normalized geometric footprint of telemetry limits.</p>
          <div className="h-[280px] w-full relative -ml-4">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart cx="50%" cy="50%" outerRadius="75%" data={radarData}>
                <PolarGrid stroke="#F3F4F6" />
                <PolarAngleAxis dataKey="subject" tick={{ fill: '#9CA3AF', fontSize: 10, fontWeight: 600 }} />
                <PolarRadiusAxis angle={30} domain={[0, 100]} tick={false} axisLine={false} />
                <RechartsTooltip content={<CustomRadarTooltip />} />
                <Radar name="Telemetry" dataKey="A" stroke="#111827" strokeWidth={2} fill="#111827" fillOpacity={0.15} isAnimationActive={true} />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="space-y-4">
          <motion.button 
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            onClick={handleManualDiagnose}
            disabled={manualLoading}
            className="w-full px-4 py-4 bg-gray-900 hover:bg-gray-800 text-white rounded-2xl text-base font-bold transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-[0_8px_30px_rgb(0,0,0,0.12)] focus:ring-2 focus:ring-offset-2 focus:ring-gray-900 flex justify-center items-center"
          >
            {manualLoading ? <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1, ease: "linear" }} className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full mr-3" /> : null}
            {manualLoading ? 'Analyzing Structural Integrity...' : 'Diagnose System Health'}
          </motion.button>
        </div>
      </div>
    </motion.div>
  );
};

export default SingleDiagnosis;
