import React, { useState, useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer, AreaChart, Area } from 'recharts';
import { Play, Pause, RotateCcw, Activity, MapPin, AlertOctagon, AlertTriangle, ShieldCheck, Cpu } from 'lucide-react';
import Papa from 'papaparse';
import api from '../../api/axios';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';

// Fix for default Leaflet marker icon in React
const defaultIcon = new L.Icon({
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
  iconSize: [25, 41],
  iconAnchor: [12, 41]
});

// Component to dynamically pan the map as the marker moves
const RecenterMap = ({ lat, lng }: { lat: number; lng: number }) => {
  const map = useMap();
  useEffect(() => {
    map.flyTo([lat, lng], map.getZoom(), { animate: true, duration: 1 });
  }, [lat, lng, map]);
  return null;
};

const CARD = "bg-white border border-gray-100 rounded-2xl p-6 shadow-sm";

const LiveStream: React.FC = () => {
  const [data, setData] = useState<any[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [liveResults, setLiveResults] = useState<any[]>([]);
  const [fileSelected, setFileSelected] = useState(false);

  // Parse CSV
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      dynamicTyping: true,
      complete: (results) => {
        setData(results.data);
        setFileSelected(true);
        setCurrentIndex(0);
        setLiveResults([]);
      }
    });
  };

  // Streaming Engine
  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (isStreaming && currentIndex < data.length) {
      interval = setInterval(async () => {
        const row = data[currentIndex];
        try {
          // Extract only the 16 sensor keys + car_name + vehicle_id for API
          const payload = {
            car_name: row.car_name,
            vehicle_id: row.vehicle_id,
            sensors: {
              engine_rpm: row.engine_rpm,
              vehicle_speed_mph: row.vehicle_speed_mph,
              engine_temp_celsius: row.engine_temp_celsius,
              ambient_temp_celsius: row.ambient_temp_celsius,
              o2_sensor_percent: row.o2_sensor_percent,
              hc_ppm: row.hc_ppm,
              co_percent: row.co_percent,
              nox_ppm: row.nox_ppm,
              oil_pressure_psi: row.oil_pressure_psi,
              oil_sensor_voltage: row.oil_sensor_voltage,
              chassis_vibration_1_3hz: row.chassis_vibration_1_3hz,
              knock_sensor_frequency_hz: row.knock_sensor_frequency_hz,
              engine_vibration_freq_hz: row.engine_vibration_freq_hz,
              cabin_noise_db: row.cabin_noise_db,
              wheel_speed_rpm: row.wheel_speed_rpm,
              crankshaft_rpm: row.crankshaft_rpm
            }
          };

          const response = await api.post('/predict-single', payload);
          
          setLiveResults(prev => [...prev, {
            time: row.timestamp || `T+${currentIndex}`,
            lat: row.latitude,
            lng: row.longitude,
            rawRow: row,
            xg_score: response.data.final_xg_score ?? 0,
            prediction: response.data.prediction,
            confidence: response.data.confidence
          }]);
          
          setCurrentIndex(prev => prev + 1);
        } catch (err) {
          console.error("Live streaming API error:", err);
          setIsStreaming(false); // pause on error
        }
      }, 1500); // Send data every 1.5 seconds
    } else if (currentIndex >= data.length && data.length > 0) {
      setIsStreaming(false); // Stop when end of file reached
    }

    return () => clearInterval(interval);
  }, [isStreaming, currentIndex, data]);

  const toggleStream = () => setIsStreaming(!isStreaming);
  const resetStream = () => {
    setIsStreaming(false);
    setCurrentIndex(0);
    setLiveResults([]);
  };

  // Derive current state from the most recent result
  const currentResult = liveResults[liveResults.length - 1];
  const xg = currentResult ? currentResult.xg_score : 0;
  
  let status = { label: 'Awaiting Data', dot: 'bg-gray-300', text: 'text-gray-500', icon: <Activity className="w-8 h-8 text-gray-400" /> };
  if (currentResult) {
    if (xg > 0.65) status = { label: 'CRITICAL', dot: 'bg-rose-500', text: 'text-rose-600', icon: <AlertOctagon className="w-8 h-8 text-rose-500" /> };
    else if (xg > 0.35) status = { label: 'WARNING', dot: 'bg-amber-500', text: 'text-amber-600', icon: <AlertTriangle className="w-8 h-8 text-amber-500" /> };
    else status = { label: 'HEALTHY', dot: 'bg-emerald-500', text: 'text-emerald-600', icon: <ShieldCheck className="w-8 h-8 text-emerald-500" /> };
  }

  // Graph Data (Map Risk Score to 0-100 percentages)
  const graphData = liveResults.map((r, i) => ({
    time: `T+${i}`,
    risk: parseFloat((r.xg_score * 100).toFixed(1))
  }));

  return (
    <div className="max-w-6xl mx-auto pb-20 animate-in fade-in slide-in-from-bottom-4 duration-500">
      
      {/* Header & Controls */}
      <div className="flex flex-col md:flex-row justify-between items-center mb-8 gap-4">
        <div>
          <h1 className="text-2xl font-black text-gray-900 tracking-tight flex items-center gap-2">
            <Activity className="w-6 h-6 text-indigo-600" /> Real-Time Telemetry Feed
          </h1>
          <p className="text-gray-500 text-sm mt-1">Upload a time-series CSV to simulate live vehicle tracking.</p>
        </div>
        <div className="flex gap-2">
          {!fileSelected ? (
            <label className="bg-gray-900 text-white px-5 py-2.5 rounded-xl text-sm font-semibold cursor-pointer hover:bg-gray-800 transition-colors shadow-sm">
              Upload Live Trajectory CSV
              <input type="file" accept=".csv" onChange={handleFileUpload} className="hidden" />
            </label>
          ) : (
            <>
              <button onClick={toggleStream} className={`flex items-center px-5 py-2.5 rounded-xl text-sm font-semibold transition-colors shadow-sm ${isStreaming ? 'bg-amber-100 text-amber-800 hover:bg-amber-200' : 'bg-indigo-600 text-white hover:bg-indigo-700'}`}>
                {isStreaming ? <><Pause className="w-4 h-4 mr-2" /> Pause Stream</> : <><Play className="w-4 h-4 mr-2" /> Start Stream</>}
              </button>
              <button onClick={resetStream} className="flex items-center bg-gray-100 text-gray-600 px-4 py-2.5 rounded-xl text-sm font-semibold hover:bg-gray-200 transition-colors">
                <RotateCcw className="w-4 h-4" />
              </button>
            </>
          )}
        </div>
      </div>

      {fileSelected && (
        <div className="space-y-6">
          
          {/* Top Massive Status Badge */}
          <div className={`${CARD} flex flex-col md:flex-row justify-between items-center transition-colors duration-1000 border-l-4`} style={{ borderLeftColor: status.dot.replace('bg-', '') }}>
            <div className="flex items-center gap-4">
              {status.icon}
              <div>
                <p className="text-xs font-bold text-gray-500 uppercase tracking-widest mb-1">Live Fleet Status</p>
                <h2 className={`text-3xl font-black tracking-tight ${status.text}`}>{status.label}</h2>
              </div>
            </div>
            {currentResult && (
              <div className="flex items-center gap-6 mt-4 md:mt-0 bg-gray-50 p-4 rounded-xl border border-gray-100">
                 <div>
                    <p className="text-[10px] font-bold text-gray-500 uppercase tracking-widest mb-1">Current Risk Score</p>
                    <div className="flex items-baseline gap-1">
                      <span className="text-3xl font-black text-gray-900 tracking-tighter tabular-nums">{(xg * 100).toFixed(0)}</span>
                      <span className="text-sm font-bold text-gray-400">/100</span>
                    </div>
                 </div>
                 <div className="w-px h-10 bg-gray-200"></div>
                 <div>
                    <p className="text-[10px] font-bold text-gray-500 uppercase tracking-widest mb-1">Predicted Anomaly</p>
                    <p className="text-sm font-bold text-gray-900">{currentResult.prediction}</p>
                 </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Live Map */}
            <div className={`${CARD} p-0 overflow-hidden h-[400px] relative`}>
              <div className="absolute top-4 left-4 z-[400] bg-white/90 backdrop-blur px-3 py-1.5 rounded-lg shadow-sm border border-gray-100 flex items-center gap-2">
                <MapPin className="w-4 h-4 text-indigo-600" />
                <span className="text-xs font-bold text-gray-900 uppercase tracking-wider">GPS Tracker</span>
              </div>
              {currentResult && currentResult.lat && currentResult.lng ? (
                <MapContainer center={[currentResult.lat, currentResult.lng]} zoom={15} style={{ height: '100%', width: '100%', zIndex: 10 }}>
                  <TileLayer url="https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png" />
                  <RecenterMap lat={currentResult.lat} lng={currentResult.lng} />
                  <Marker position={[currentResult.lat, currentResult.lng]} icon={defaultIcon}>
                    <Popup className="font-semibold text-sm">Vehicle Location</Popup>
                  </Marker>
                </MapContainer>
              ) : (
                <div className="w-full h-full bg-gray-50 flex items-center justify-center text-gray-400 text-sm font-medium">Waiting for GPS Fix...</div>
              )}
            </div>

            {/* Live Graph */}
            <div className={CARD}>
              <h3 className="text-sm font-bold text-gray-900 tracking-tight uppercase flex items-center gap-2 mb-6">
                <Cpu className="w-4 h-4 text-indigo-500" />
                Real-Time Risk Trajectory
              </h3>
              <div className="h-[280px] -ml-4">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={graphData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="colorRisk" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#ef4444" stopOpacity={0.3}/>
                        <stop offset="95%" stopColor="#ef4444" stopOpacity={0}/>
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F3F4F6" />
                    <XAxis dataKey="time" tick={{ fontSize: 10, fill: '#9CA3AF' }} axisLine={false} tickLine={false} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: '#9CA3AF' }} axisLine={false} tickLine={false} unit="%" />
                    <RechartsTooltip 
                      contentStyle={{ borderRadius: '12px', border: '1px solid #F3F4F6', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}
                      labelStyle={{ fontWeight: 'bold', color: '#111827', fontSize: '12px' }}
                      itemStyle={{ fontWeight: 600, fontSize: '12px' }}
                    />
                    <Area type="monotone" dataKey="risk" stroke="#ef4444" strokeWidth={3} fillOpacity={1} fill="url(#colorRisk)" isAnimationActive={false} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Live Telemetry Ticker (Sensors) */}
          {currentResult && (
             <div className={CARD}>
               <h3 className="text-sm font-bold text-gray-900 tracking-tight uppercase mb-4">Raw Telemetry Ping (Row {currentIndex})</h3>
               <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-3">
                 {Object.entries(currentResult.rawRow).filter(([k]) => k !== 'latitude' && k !== 'longitude' && k !== 'record_id' && k !== 'timestamp' && k !== 'vehicle_id' && k !== 'car_name' && k !== 'model' && k !== 'year').map(([key, val]) => (
                   <div key={key} className="bg-gray-900 p-3 rounded-xl border border-gray-800 flex flex-col justify-between h-20 transition-all duration-300">
                     <p className="text-[9px] font-bold text-gray-500 uppercase tracking-wider line-clamp-1 truncate">{key.replace(/_/g, ' ')}</p>
                     <p className="text-sm font-black text-white tabular-nums text-right font-mono">
                        {typeof val === 'number' ? (val > 10 ? val.toFixed(1) : val.toFixed(2)) : String(val)}
                     </p>
                   </div>
                 ))}
               </div>
             </div>
          )}

        </div>
      )}
    </div>
  );
};

export default LiveStream;
