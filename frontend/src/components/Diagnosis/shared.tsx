import React from 'react';

export const sensorConfig = [
  { key: 'engine_rpm', label: 'RPM', min: 0, max: 8500, default: 3000, unit: 'RPM' },
  { key: 'engine_temp_celsius', label: 'Temp', min: -40, max: 125, default: 90, unit: '°C' },
  { key: 'oil_pressure_psi', label: 'Oil Press', min: 5, max: 100, default: 55, unit: 'PSI' },
  { key: 'vehicle_speed_mph', label: 'Speed', min: 0, max: 160, default: 60, unit: 'MPH' },
  { key: 'chassis_vibration_1_3hz', label: 'Chassis Vib', min: 0, max: 1.5, default: 0.3, step: 0.01, unit: 'g' },
  { key: 'knock_sensor_frequency_hz', label: 'Knock Freq', min: 1000, max: 20000, default: 1500, unit: 'Hz' },
  { key: 'o2_sensor_percent', label: 'O2 Sens', min: 0.1, max: 2.0, default: 1.0, step: 0.01, unit: '%' },
  { key: 'hc_ppm', label: 'HC', min: 0, max: 1000, default: 100, unit: 'ppm' },
  { key: 'co_percent', label: 'CO', min: 0, max: 10, default: 0.2, step: 0.01, unit: '%' },
  { key: 'nox_ppm', label: 'NOx', min: 0, max: 5000, default: 500, unit: 'ppm' },
  { key: 'cabin_noise_db', label: 'Noise', min: 30, max: 100, default: 55, unit: 'dB' },
  { key: 'crankshaft_rpm', label: 'Crank RPM', min: 0, max: 8500, default: 3000, unit: 'RPM' },
  { key: 'wheel_speed_rpm', label: 'Wheel RPM', min: 0, max: 2500, default: 800, unit: 'RPM' },
  { key: 'engine_vibration_freq_hz', label: 'Eng Vib', min: 0, max: 200, default: 45, step: 0.1, unit: 'Hz' },
  { key: 'oil_sensor_voltage', label: 'Oil Volt', min: 0.25, max: 4.75, default: 2.5, step: 0.01, unit: 'V' },
  { key: 'ambient_temp_celsius', label: 'Amb Temp', min: -40, max: 60, default: 25, unit: '°C' },
];

export const CustomRadarTooltip = ({ active, payload }: any) => {
  if (active && payload && payload.length) {
    return (
      <div className="bg-white border border-gray-100 p-3 rounded-lg shadow-xl text-xs">
        <p className="font-semibold text-gray-900 mb-1">{payload[0].payload.subject}</p>
        <p className="text-gray-600">Value: <span className="font-medium text-gray-900">{payload[0].payload.realValue}</span> {payload[0].payload.unit}</p>
      </div>
    );
  }
  return null;
};

export const CustomAreaTooltip = ({ active, payload, label, unit }: any) => {
  if (active && payload && payload.length) {
    return (
      <div className="bg-white/90 backdrop-blur-md border border-gray-100 p-3 rounded-xl shadow-lg text-xs">
        <p className="font-semibold text-gray-500 mb-1 uppercase tracking-wider">Row Index: {label}</p>
        <p className="text-gray-900 text-lg font-bold">
          {Number(payload[0].value).toFixed(2)} <span className="text-sm font-normal text-gray-500">{unit}</span>
        </p>
      </div>
    );
  }
  return null;
};
