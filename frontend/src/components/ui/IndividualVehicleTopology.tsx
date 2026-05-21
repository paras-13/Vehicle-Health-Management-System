import React, { useState, useMemo, useEffect } from 'react';
import { Search, Car, ChevronDown } from 'lucide-react';
import { ResponsiveContainer, Radar, RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis, Tooltip as RechartsTooltip } from 'recharts';
import { sensorConfig, CustomRadarTooltip } from '../Diagnosis/shared';

interface IndividualVehicleTopologyProps {
  batchData: any;
}

const PAGE_SIZE = 50;

export const IndividualVehicleTopology: React.FC<IndividualVehicleTopologyProps> = ({ batchData }) => {
  const uniqueVehicles = useMemo(() => {
    if (!batchData?.full_data) return [];
    const ids = new Set<string>();
    batchData.full_data.forEach((row: any) => {
      if (row.vehicle_id) ids.add(String(row.vehicle_id));
    });
    return Array.from(ids);
  }, [batchData]);

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>('');
  const [dropdownVisible, setDropdownVisible] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  useEffect(() => {
    if (uniqueVehicles.length > 0 && !selectedVehicleId) {
      setSelectedVehicleId(uniqueVehicles[0]);
    }
  }, [uniqueVehicles, selectedVehicleId]);

  // Search searches ALL records
  const filteredVehicles = useMemo(() => {
    if (!searchTerm.trim()) return uniqueVehicles;
    return uniqueVehicles.filter(id => id.toLowerCase().includes(searchTerm.toLowerCase()));
  }, [uniqueVehicles, searchTerm]);

  // Dropdown only shows current visible slice
  const dropdownVehicles = filteredVehicles.slice(0, visibleCount);

  const selectedVehicleData = useMemo(() => {
    if (!batchData?.full_data || !selectedVehicleId) return null;
    return batchData.full_data.find((row: any) => String(row.vehicle_id) === selectedVehicleId) || null;
  }, [batchData, selectedVehicleId]);

  const radarData = useMemo(() => {
    if (!selectedVehicleData) return [];
    return sensorConfig.map((sensor) => {
      const val = Number(selectedVehicleData[sensor.key]) || 0;
      const normalized = Math.max(0, Math.min(100, ((val - sensor.min) / (sensor.max - sensor.min)) * 100));
      return { subject: sensor.label, A: normalized, realValue: val, unit: sensor.unit, fullMark: 100 };
    });
  }, [selectedVehicleData]);

  if (uniqueVehicles.length === 0) return null;

  const handleSelect = (id: string) => {
    setSelectedVehicleId(id);
    setDropdownVisible(false);
    setSearchTerm('');
  };

  return (
    <div className="bg-white border border-gray-200/60 rounded-2xl p-6 shadow-[0_8px_30px_rgb(0,0,0,0.04)]">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-8 gap-4">
        <div>
          <h3 className="text-lg font-bold text-gray-900 tracking-tight flex items-center">
            <Car className="w-5 h-5 mr-2 text-indigo-500" />
            Individual Vehicle Topology
          </h3>
          <p className="text-sm text-gray-500 mt-1">Read-only diagnostic snapshot — {uniqueVehicles.length} vehicles in dataset.</p>
        </div>

        {/* Custom Dropdown with Search + Pagination */}
        <div className="relative w-full md:w-80">
          {/* Trigger */}
          <button
            onClick={() => { setDropdownVisible(v => !v); setSearchTerm(''); setVisibleCount(PAGE_SIZE); }}
            className="w-full flex items-center justify-between bg-gray-900 text-white text-sm font-semibold rounded-xl px-4 py-2.5 focus:outline-none focus:ring-2 focus:ring-gray-900 shadow-sm"
          >
            <span className="truncate">{selectedVehicleId || 'Select Vehicle'}</span>
            <ChevronDown className={`w-4 h-4 ml-2 shrink-0 transition-transform ${dropdownVisible ? 'rotate-180' : ''}`} />
          </button>

          {dropdownVisible && (
            <div className="absolute z-20 top-full mt-2 w-full bg-white border border-gray-200 rounded-xl shadow-xl overflow-hidden">
              {/* Search within dropdown */}
              <div className="p-2 border-b border-gray-100">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type="text"
                    placeholder="Search all Vehicle IDs..."
                    value={searchTerm}
                    onChange={(e) => { setSearchTerm(e.target.value); setVisibleCount(PAGE_SIZE); }}
                    className="w-full pl-8 pr-3 py-2 bg-gray-50 border border-gray-100 rounded-lg text-xs font-medium focus:outline-none focus:ring-1 focus:ring-gray-900"
                    autoFocus
                  />
                </div>
              </div>

              {/* Vehicle list */}
              <ul className="max-h-48 overflow-y-auto">
                {dropdownVehicles.length > 0 ? dropdownVehicles.map(id => (
                  <li key={id}>
                    <button
                      onClick={() => handleSelect(id)}
                      className={`w-full text-left px-4 py-2.5 text-sm font-medium transition-colors ${
                        id === selectedVehicleId
                          ? 'bg-gray-900 text-white'
                          : 'text-gray-700 hover:bg-gray-50'
                      }`}
                    >
                      {id}
                    </button>
                  </li>
                )) : (
                  <li className="px-4 py-4 text-xs text-gray-400 text-center">No vehicles match search.</li>
                )}
              </ul>

              {/* Show more inside dropdown */}
              {visibleCount < filteredVehicles.length && (
                <div className="border-t border-gray-100 p-2">
                  <button
                    onClick={() => setVisibleCount(prev => prev + PAGE_SIZE)}
                    className="w-full text-xs font-semibold text-indigo-600 hover:text-indigo-800 py-2 rounded-lg hover:bg-indigo-50 transition-colors flex items-center justify-center"
                  >
                    <ChevronDown className="w-3.5 h-3.5 mr-1" />
                    Show next {Math.min(PAGE_SIZE, filteredVehicles.length - visibleCount)} more ({filteredVehicles.length - visibleCount} remaining)
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {selectedVehicleData ? (
        <div className="flex flex-col xl:flex-row gap-8 items-start border-t border-gray-100 pt-8">
          {/* Left Column: Read-Only Form */}
          <div className="flex-1 w-full bg-gray-50/50 border border-gray-200/60 rounded-2xl p-6 xl:max-w-3xl">
            <div className="mb-6 pb-4 border-b border-gray-200 flex justify-between items-end">
              <div>
                <h4 className="text-base font-bold text-gray-900">Telemetry Snapshot</h4>
                <p className="text-xs text-gray-500 mt-1">Car Name: <span className="font-semibold text-gray-700">{selectedVehicleData.car_name || 'N/A'}</span></p>
              </div>
              <span className="text-xs font-bold text-indigo-600 bg-indigo-50 px-3 py-1 rounded-full uppercase tracking-wide border border-indigo-100">
                ID: {selectedVehicleId}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-6">
              {sensorConfig.map((sensor) => {
                const val = Number(selectedVehicleData[sensor.key]) || 0;
                return (
                  <div key={sensor.key} className="space-y-2">
                    <div className="flex justify-between items-end">
                      <label className="font-semibold text-gray-600 text-xs">{sensor.label}</label>
                      <span className="text-gray-900 font-bold tabular-nums text-sm">
                        {val} <span className="text-gray-400 text-[10px] font-medium ml-0.5">{sensor.unit}</span>
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-gray-200 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-gray-400 rounded-full"
                        style={{ width: `${Math.max(0, Math.min(100, ((val - sensor.min) / (sensor.max - sensor.min)) * 100))}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right Column: Radar Chart */}
          <div className="w-full xl:w-[380px] shrink-0">
            <div className="bg-white border border-gray-200/60 rounded-2xl p-6 shadow-sm">
              <h3 className="text-base font-bold text-gray-900 mb-1">Topology Map</h3>
              <p className="text-xs text-gray-500 mb-4">Geometric footprint of current snapshot.</p>
              <div className="h-[280px] w-full relative -ml-4">
                <ResponsiveContainer width="100%" height="100%">
                  <RadarChart cx="50%" cy="50%" outerRadius="75%" data={radarData}>
                    <PolarGrid stroke="#F3F4F6" />
                    <PolarAngleAxis dataKey="subject" tick={{ fill: '#9CA3AF', fontSize: 10, fontWeight: 600 }} />
                    <PolarRadiusAxis angle={30} domain={[0, 100]} tick={false} axisLine={false} />
                    <RechartsTooltip content={<CustomRadarTooltip />} />
                    <Radar name="Telemetry" dataKey="A" stroke="#4F46E5" strokeWidth={2} fill="#4F46E5" fillOpacity={0.15} isAnimationActive={true} />
                  </RadarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="text-center py-12 text-gray-500 text-sm font-medium">
          No data snapshot available for this vehicle.
        </div>
      )}
    </div>
  );
};
