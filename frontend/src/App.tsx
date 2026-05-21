import React from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import Navbar from './components/Navbar';
import Landing from './pages/Landing';
import Diagnosis from './pages/Diagnosis';
import Result from './pages/Result';

function App() {
  return (
    <Router>
      <div className="min-h-screen bg-[#FDFCF8] text-gray-900 font-sans selection:bg-gray-200">
        <Navbar />
        <main className="max-w-6xl mx-auto px-4 py-12">
          <Routes>
            <Route path="/" element={<Landing />} />
            <Route path="/diagnosis" element={<Diagnosis />} />
            <Route path="/result" element={<Result />} />
          </Routes>
        </main>
      </div>
    </Router>
  );
}

export default App;
