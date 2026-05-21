import React from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';

const Landing: React.FC = () => {
  const containerVariants = {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: {
        staggerChildren: 0.15,
        delayChildren: 0.1,
      },
    },
  };

  const itemVariants = {
    hidden: { opacity: 0, y: 20 },
    visible: {
      opacity: 1,
      y: 0,
      transition: { type: 'spring', stiffness: 100, damping: 20 },
    },
  };

  return (
    <motion.div 
      className="flex flex-col items-center justify-center min-h-[70vh] text-center max-w-3xl mx-auto px-4"
      variants={containerVariants}
      initial="hidden"
      animate="visible"
    >
      <motion.div className="space-y-4 mb-10" variants={itemVariants}>
        <h1 className="text-4xl md:text-5xl font-semibold tracking-tight text-gray-900">
          Vehicle Health Monitoring
        </h1>
        <p className="text-lg text-gray-500 leading-relaxed">
          Predictive maintenance powered by hybrid machine learning. An enterprise-grade diagnostic engine analyzing 16 distinct telemetric sensors in real-time.
        </p>
      </motion.div>
      
      <motion.div className="flex justify-center" variants={itemVariants}>
        <Link
          to="/diagnosis"
          className="inline-flex items-center justify-center px-6 py-2.5 text-sm font-medium text-white bg-gray-900 rounded-lg hover:bg-gray-800 transition-colors focus:ring-2 focus:ring-offset-2 focus:ring-gray-900 shadow-sm"
        >
          Run Diagnostics
        </Link>
      </motion.div>

      <motion.div 
        className="grid grid-cols-2 md:grid-cols-4 gap-6 w-full pt-16 border-t border-gray-200 mt-16"
        variants={itemVariants}
      >
        {[
          { label: 'Dataset Records', value: '5,000+' },
          { label: 'Models Evaluated', value: '20' },
          { label: 'Sensor Inputs', value: '16' },
          { label: 'Peak Accuracy', value: '99.0%' },
        ].map((stat, i) => (
          <div key={i} className="flex flex-col items-center space-y-1">
            <span className="text-2xl font-semibold text-gray-900">{stat.value}</span>
            <span className="text-sm text-gray-500">{stat.label}</span>
          </div>
        ))}
      </motion.div>
    </motion.div>
  );
};

export default Landing;
