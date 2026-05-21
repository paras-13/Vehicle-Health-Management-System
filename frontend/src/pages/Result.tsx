import React, { useState, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ShieldCheck, AlertTriangle, AlertOctagon, Activity, ArrowLeft, ChevronDown, Search, Cpu, Zap, TrendingUp, BarChart3 } from 'lucide-react';
import { ResponsiveContainer, RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis, Radar, Tooltip as RechartsTooltip, BarChart, Bar, XAxis, YAxis, CartesianGrid } from 'recharts';
import { sensorConfig } from '../components/Diagnosis/shared';

/* ── helpers ─────────────────────────────────────────────────────────── */
const getStatusConfig = (xg: number) => {
  if (xg <= 0.35) return { label: 'System Healthy', accentFrom: 'from-emerald-400', accentTo: 'to-emerald-500', dot: 'bg-emerald-500', text: 'text-emerald-600', tag: 'bg-emerald-50 text-emerald-700 border-emerald-100', icon: <ShieldCheck className="w-5 h-5 text-emerald-500" />, action: 'Continue routine monitoring schedule.' };
  if (xg <= 0.65) return { label: 'Warning Detected', accentFrom: 'from-amber-400', accentTo: 'to-amber-500', dot: 'bg-amber-500', text: 'text-amber-600', tag: 'bg-amber-50 text-amber-700 border-amber-100', icon: <AlertTriangle className="w-5 h-5 text-amber-500" />, action: 'Schedule inspection within the next 500 km.' };
  return { label: 'Critical Alert', accentFrom: 'from-rose-400', accentTo: 'to-rose-500', dot: 'bg-rose-500', text: 'text-rose-600', tag: 'bg-rose-50 text-rose-700 border-rose-100', icon: <AlertOctagon className="w-5 h-5 text-rose-500" />, action: 'Halt operation immediately and service the vehicle.' };
};

const fmt = (n: string) => n ? n.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()) : 'None Detected';
const CARD = 'bg-white border border-gray-200/60 rounded-2xl p-6 shadow-[0_8px_30px_rgb(0,0,0,0.04)]';

/* ── single vehicle result card ──────────────────────────────────────── */
const SingleResultCard: React.FC<{ data: any }> = ({ data }) => {
  const xg = data.final_xg_score ?? data.severity_score ?? 0;
  const s = getStatusConfig(xg);
  const getSV = (key: string) => Number(data.sensors?.[key] ?? data[key]) || 0;

  const radarData = sensorConfig.map(sensor => {
    const val = getSV(sensor.key);
    return { subject: sensor.label, A: Math.max(0, Math.min(100, ((val - sensor.min) / (sensor.max - sensor.min)) * 100)), realValue: val, unit: sensor.unit, fullMark: 100 };
  });

  const modelData = [
    { model: 'ANN', confidence: +((data.ann_confidence ?? 0) * 100).toFixed(1) },
    { model: 'Random Forest', confidence: +((data.rf_confidence ?? 0) * 100).toFixed(1) },
  ];

  return (
    <div className="space-y-6">
      {/* Executive Summary */}
      <div className={`${CARD} flex flex-col lg:flex-row lg:items-center justify-between gap-6 border-t-4 ${s.text.replace('text-', 'border-')}`}>
        <div>
          <div className="flex items-center gap-3 mb-2">
            {s.icon}
            <h2 className="text-2xl font-extrabold text-gray-900 tracking-tight">{data.car_name || 'Unknown Vehicle'}</h2>
            <span className="text-xs font-bold text-gray-500 bg-gray-100 px-3 py-1 rounded-full uppercase tracking-wider">{data.vehicle_id || 'N/A'}</span>
          </div>
          <p className="text-gray-900 font-bold mb-1">Diagnostic Status: <span className={s.text}>{s.label}</span></p>
          <p className="text-sm text-gray-500 max-w-2xl leading-relaxed">{s.action}</p>
        </div>
        
        <div className="flex items-center gap-6 bg-gray-50 p-5 rounded-xl border border-gray-100 shrink-0">
          <div>
            <p className="text-[10px] font-bold text-gray-500 uppercase tracking-widest mb-1">Risk Score</p>
            <div className="flex items-baseline gap-1">
              <span className="text-3xl font-black text-gray-900 tabular-nums tracking-tighter">{(xg * 100).toFixed(0)}</span>
              <span className="text-sm font-bold text-gray-400">/100</span>
            </div>
          </div>
          <div className="w-px h-10 bg-gray-200"></div>
          <div>
            <p className="text-[10px] font-bold text-gray-500 uppercase tracking-widest mb-1">Predicted Fault</p>
            <p className="text-sm font-bold text-gray-900">{fmt(data.prediction) || 'None'}</p>
            <p className="text-[10px] font-bold text-gray-400 mt-1 uppercase tracking-wider">{((data.confidence ?? 0) * 100).toFixed(1)}% Confidence ({data.ai_model_used || 'ANN'})</p>
          </div>
        </div>
      </div>

      {/* Severity bar */}
      <div className={CARD}>
        <div className="flex justify-between text-sm items-end mb-2">
          <span className="text-xs font-bold text-gray-500 uppercase tracking-widest">Calculated Risk Index</span>
          <span className="text-sm font-bold text-gray-900 tabular-nums">{(xg * 100).toFixed(1)}%</span>
        </div>
        <div className="w-full bg-gray-100 rounded-full h-1.5 overflow-hidden">
          <motion.div initial={{ width: 0 }} animate={{ width: `${xg * 100}%` }} transition={{ duration: 1.2, ease: [0.22, 1, 0.36, 1] }} className={`h-full rounded-full bg-gradient-to-r ${s.accentFrom} ${s.accentTo}`} />
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className={CARD}>
          <h3 className="text-base font-bold text-gray-900 tracking-tight flex items-center mb-1">
            <Activity className="w-5 h-5 mr-2 text-indigo-500" />Telemetry Topology
          </h3>
          <p className="text-sm text-gray-500 mb-4">Normalized sensor footprint across all parameters.</p>
          <div className="h-[260px] -ml-4">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart cx="50%" cy="50%" outerRadius="72%" data={radarData}>
                <PolarGrid stroke="#F3F4F6" />
                <PolarAngleAxis dataKey="subject" tick={{ fill: '#9CA3AF', fontSize: 9, fontWeight: 600 }} />
                <PolarRadiusAxis angle={30} domain={[0, 100]} tick={false} axisLine={false} />
                <RechartsTooltip content={({ active, payload }: any) => active && payload?.length ? (
                  <div className="bg-white border border-gray-100 p-2 rounded-lg shadow-lg text-xs">
                    <p className="font-bold text-gray-900">{payload[0].payload.subject}</p>
                    <p className="text-gray-500">Value: <span className="font-semibold">{payload[0].payload.realValue} {payload[0].payload.unit}</span></p>
                  </div>
                ) : null} />
                <Radar dataKey="A" stroke="#111827" strokeWidth={2} fill="#111827" fillOpacity={0.15} />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className={CARD}>
          <h3 className="text-base font-bold text-gray-900 tracking-tight flex items-center mb-1">
            <Cpu className="w-5 h-5 mr-2 text-indigo-500" />Model Confidence
          </h3>
          <p className="text-sm text-gray-500 mb-4">ANN vs Random Forest prediction confidence.</p>
          <div className="h-[200px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={modelData} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F3F4F6" />
                <XAxis dataKey="model" tick={{ fontSize: 12, fill: '#6B7280', fontWeight: 600 }} axisLine={false} tickLine={false} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#9CA3AF' }} axisLine={false} tickLine={false} unit="%" />
                <RechartsTooltip content={({ active, payload }: any) => active && payload?.length ? (
                  <div className="bg-white border border-gray-100 p-2 rounded-lg shadow-lg text-xs">
                    <p className="font-semibold text-gray-900">{payload[0].name}: {payload[0].value}%</p>
                  </div>
                ) : null} />
                <Bar dataKey="confidence" fill="#111827" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 text-center">
            <span className="text-xs font-semibold bg-gray-100 text-gray-600 px-3 py-1 rounded-full">Selected: {data.ai_model_used || '—'}</span>
          </div>
        </div>
      </div>

      {/* Telemetry Snapshot */}
      <div className={CARD}>
        <div className="flex items-center justify-between mb-6">
          <h3 className="text-base font-bold text-gray-900 tracking-tight flex items-center">
            <Activity className="w-5 h-5 mr-2 text-gray-400" />
            Full Telemetry Snapshot
          </h3>
          <span className="text-xs font-semibold bg-gray-100 text-gray-600 px-3 py-1 rounded-full border border-gray-200">{sensorConfig.length} Parameters</span>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-8 gap-3">
          {sensorConfig.map(sensor => {
            const val = getSV(sensor.key);
            const pct = Math.max(0, Math.min(100, ((val - sensor.min) / (sensor.max - sensor.min)) * 100));
            return (
              <div key={sensor.key} className="p-3 rounded-xl border border-gray-100 bg-gray-50/50 flex flex-col justify-between h-24 transition-all hover:shadow-md hover:border-gray-200">
                <p className="text-[10px] font-bold text-gray-500 uppercase tracking-wider line-clamp-2 leading-tight">{sensor.label}</p>
                <div>
                  <p className="text-sm font-bold text-gray-900 tabular-nums">{val}<span className="text-[10px] text-gray-400 ml-0.5">{sensor.unit}</span></p>
                  <div className="w-full h-1 bg-gray-200 rounded-full overflow-hidden mt-1">
                    <div className="h-full bg-gray-400 rounded-full" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

/* ── Vehicle Dropdown (shared between batch level-2 and single) ───────── */
const VehicleDropdown: React.FC<{ ids: string[]; selectedId: string; onSelect: (id: string) => void }> = ({ ids, selectedId, onSelect }) => {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [visible, setVisible] = useState(50);
  const filtered = ids.filter(id => id.toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="relative w-full md:w-80">
      <button onClick={() => { setOpen(v => !v); setSearch(''); setVisible(50); }}
        className="w-full flex items-center justify-between bg-gray-900 text-white text-sm font-semibold rounded-xl px-4 py-2.5 shadow-sm focus:outline-none focus:ring-2 focus:ring-gray-900">
        <span className="truncate">{selectedId || 'Select Vehicle'}</span>
        <ChevronDown className={`w-4 h-4 ml-2 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="absolute z-20 top-full mt-2 w-full bg-white border border-gray-200 rounded-xl shadow-xl overflow-hidden">
          <div className="p-2 border-b border-gray-100">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input autoFocus type="text" placeholder="Search Vehicle ID..." value={search}
                onChange={e => { setSearch(e.target.value); setVisible(50); }}
                className="w-full pl-8 pr-3 py-2 bg-gray-50 border border-gray-100 rounded-lg text-xs font-medium focus:outline-none focus:ring-1 focus:ring-gray-900" />
            </div>
          </div>
          <ul className="max-h-52 overflow-y-auto">
            {filtered.slice(0, visible).map(id => (
              <li key={id}><button onClick={() => { onSelect(id); setOpen(false); }}
                className={`w-full text-left px-4 py-2.5 text-sm font-medium transition-colors ${id === selectedId ? 'bg-gray-900 text-white' : 'text-gray-700 hover:bg-gray-50'}`}>{id}</button></li>
            ))}
            {filtered.length === 0 && <li className="px-4 py-4 text-xs text-gray-400 text-center">No matches found.</li>}
          </ul>
          {visible < filtered.length && (
            <div className="border-t border-gray-100 p-2">
              <button onClick={() => setVisible(p => p + 50)}
                className="w-full text-xs font-semibold text-indigo-600 hover:text-indigo-800 py-2 rounded-lg hover:bg-indigo-50 transition-colors flex items-center justify-center">
                <ChevronDown className="w-3.5 h-3.5 mr-1" />Show {Math.min(50, filtered.length - visible)} more
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

/* ── batch result view ───────────────────────────────────────────────── */
type HealthCat = 'healthy' | 'warning' | 'critical';

const catMeta: Record<HealthCat, { label: string; accentFrom: string; accentTo: string; dot: string; icon: React.ReactNode; text: string }> = {
  healthy:  { label: 'Healthy',  accentFrom: 'from-emerald-400', accentTo: 'to-emerald-500', dot: 'bg-emerald-500', icon: <ShieldCheck  className="w-6 h-6 text-emerald-500" />, text: 'text-emerald-600' },
  warning:  { label: 'Warning',  accentFrom: 'from-amber-400',   accentTo: 'to-amber-500',   dot: 'bg-amber-500',   icon: <AlertTriangle className="w-6 h-6 text-amber-500"  />, text: 'text-amber-600'   },
  critical: { label: 'Critical', accentFrom: 'from-rose-400',    accentTo: 'to-rose-500',     dot: 'bg-rose-500',    icon: <AlertOctagon  className="w-6 h-6 text-rose-500"   />, text: 'text-rose-600'   },
};

const BatchResultView: React.FC<{ records: any[] }> = ({ records }) => {
  const normalized = useMemo(() => records.map((r, i) => {
    const xg = r.final_xg_score ?? 0;
    const health_status: HealthCat = xg > 0.65 ? 'critical' : xg > 0.35 ? 'warning' : 'healthy';
    return { ...r, health_status, _displayId: r.vehicle_id ? `${r.vehicle_id} (${r.record_id || i + 1})` : `Row ${i + 1}` };
  }), [records]);

  const grouped = useMemo(() => ({
    healthy:  normalized.filter(r => r.health_status === 'healthy'),
    warning:  normalized.filter(r => r.health_status === 'warning'),
    critical: normalized.filter(r => r.health_status === 'critical'),
  }), [normalized]);

  const [activeCat, setActiveCat] = useState<HealthCat | null>(null);
  const [selectedId, setSelectedId] = useState('');

  const handleCatClick = (cat: HealthCat) => {
    if (!grouped[cat].length) return;
    setActiveCat(cat);
    setSelectedId(grouped[cat][0]._displayId);
  };

  const catRecords  = activeCat ? grouped[activeCat] : [];
  const catIds      = catRecords.map(r => r._displayId);
  const selectedRec = catRecords.find(r => r._displayId === selectedId) || null;

  return (
    <div className="space-y-6">
      {/* Level 1 — Category cards (system style) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {(Object.keys(catMeta) as HealthCat[]).map(cat => {
          const m     = catMeta[cat];
          const count = grouped[cat].length;
          const pct   = normalized.length ? ((count / normalized.length) * 100).toFixed(0) : '0';
          const isActive = activeCat === cat;
          const isEmpty  = count === 0;
          return (
            <motion.button key={cat}
              whileHover={!isEmpty ? { scale: 1.01 } : {}}
              whileTap={!isEmpty ? { scale: 0.99 } : {}}
              onClick={() => handleCatClick(cat)}
              disabled={isEmpty}
              className={`${CARD} relative overflow-hidden text-left w-full transition-all ${isActive ? 'ring-2 ring-gray-900 ring-offset-2' : ''} ${isEmpty ? 'opacity-40 cursor-not-allowed' : 'hover:shadow-[0_12px_40px_rgb(0,0,0,0.08)] cursor-pointer'}`}>
              <div className={`absolute top-0 left-0 w-full h-1 bg-gradient-to-r ${m.accentFrom} ${m.accentTo}`} />
              <div className="flex items-center justify-between mb-4 mt-1">
                {m.icon}
                {isActive && <span className="text-[10px] font-bold uppercase tracking-widest bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full">Selected</span>}
              </div>
              <p className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-1">{m.label} Vehicles</p>
              <div className="flex items-baseline gap-1">
                <span className="text-5xl font-black text-gray-900 tracking-tighter">{count}</span>
                <span className="text-xl font-bold text-gray-400">/{normalized.length}</span>
              </div>
              <div className="w-full bg-gray-100 rounded-full h-1.5 overflow-hidden mt-4">
                <motion.div initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.8, ease: 'easeOut' }}
                  className={`h-full rounded-full bg-gradient-to-r ${m.accentFrom} ${m.accentTo}`} />
              </div>
              <p className="text-xs text-gray-400 mt-1 font-medium">{pct}% of fleet</p>
            </motion.button>
          );
        })}
      </div>

      {/* Hint */}
      {!activeCat && <p className="text-center text-sm text-gray-400 py-2">Click a category above to view vehicles in that group.</p>}

      {/* Level 2 — Vehicle selector + result */}
      {activeCat && (
        <motion.div key={activeCat} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }} className="space-y-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-gray-100">
            <div>
              <h3 className={`text-base font-bold tracking-tight ${catMeta[activeCat].text}`}>{catMeta[activeCat].label} Vehicles</h3>
              <p className="text-sm text-gray-500 mt-0.5">{catRecords.length} vehicle{catRecords.length !== 1 ? 's' : ''} — select one to view its full report.</p>
            </div>
            <VehicleDropdown ids={catIds} selectedId={selectedId} onSelect={setSelectedId} />
          </div>
          {selectedRec
            ? <SingleResultCard data={selectedRec} />
            : <p className="text-sm text-gray-400 text-center py-10">Select a vehicle from the dropdown.</p>
          }
        </motion.div>
      )}
    </div>
  );
};

/* ── main page ───────────────────────────────────────────────────────── */
const Result: React.FC = () => {
  const location = useLocation();
  const navigate  = useNavigate();

  if (!location.state?.result) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center text-center space-y-6 px-4">
        <div className="w-20 h-20 rounded-2xl bg-white border border-gray-200/60 shadow-[0_8px_30px_rgb(0,0,0,0.04)] flex items-center justify-center">
          <BarChart3 className="w-10 h-10 text-gray-400" />
        </div>
        <div>
          <h2 className="text-2xl font-bold text-gray-900 tracking-tight">No Diagnostic Data Available</h2>
          <p className="text-gray-500 mt-2 max-w-sm leading-relaxed text-sm">Results appear here after running a Single Diagnosis or uploading a CSV dataset and triggering AI prediction.</p>
        </div>
        <button onClick={() => navigate('/diagnosis')} className="px-6 py-2.5 bg-gray-900 text-white text-sm font-semibold rounded-xl hover:bg-gray-800 transition-colors shadow-md">
          Go to Data Upload
        </button>
      </div>
    );
  }

  const { result, isSingle } = location.state;
  const isBatch = !isSingle && Array.isArray(result);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between border-b border-gray-200 pb-4">
        <div className="flex items-center space-x-4">
          <button onClick={() => navigate(-1)} className="p-2 bg-white border border-gray-200 rounded-xl hover:bg-gray-50 transition-colors shadow-sm">
            <ArrowLeft className="w-5 h-5 text-gray-600" />
          </button>
          <div>
            <h1 className="text-2xl font-bold text-gray-900 tracking-tight">Diagnostic Analysis Result</h1>
            <p className="text-sm text-gray-500 mt-0.5">
              {isBatch ? `Batch prediction — ${result.length} vehicles analysed` : `Single vehicle — ${result.car_name || 'N/A'}`}
            </p>
          </div>
        </div>
      </div>

      {isBatch ? <BatchResultView records={result} /> : <SingleResultCard data={result} />}
    </div>
  );
};

export default Result;
