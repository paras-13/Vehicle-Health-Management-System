import React from 'react';
import { Link, useLocation } from 'react-router-dom';

const Navbar: React.FC = () => {
  const location = useLocation();

  const links = [
    { name: 'Overview', path: '/' },
    { name: 'Data Upload', path: '/diagnosis' },
    { name: 'Result', path: '/result' },
    // { name: 'Analytics', path: '/analytics' },
    // { name: 'Pipeline', path: '/pipeline' },
    // { name: 'EDA', path: '/eda' },
  ];

  return (
    <nav className="bg-white/80 backdrop-blur-md sticky top-0 z-50 border-b border-gray-200">
      <div className="max-w-6xl mx-auto px-4">
        <div className="flex items-center justify-between h-14">
          <Link to="/" className="text-lg font-semibold tracking-tight text-gray-900">
            COAR
          </Link>
          <div className="flex space-x-1 overflow-x-auto">
            {links.map((link) => (
              <Link
                key={link.path}
                to={link.path}
                className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors whitespace-nowrap ${
                  location.pathname === link.path
                    ? 'bg-gray-100 text-gray-900'
                    : 'text-gray-500 hover:text-gray-900 hover:bg-gray-50'
                }`}
              >
                {link.name}
              </Link>
            ))}
          </div>
        </div>
      </div>
    </nav>
  );
};

export default Navbar;
