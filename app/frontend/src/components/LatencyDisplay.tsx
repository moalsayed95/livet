import React from 'react';
import { LatencyMetrics } from '../types';
import './LatencyDisplay.css';

interface LatencyDisplayProps {
  metrics: LatencyMetrics;
  label?: string;
  subtitle?: string;
}

const LatencyDisplay: React.FC<LatencyDisplayProps> = ({ metrics, label = "API Latency", subtitle }) => {
  const getLatencyColor = (latency: number | null): string => {
    if (latency === null) return '#9ca3af';  // Gray
    if (latency < 500) return '#4ade80';     // Green - excellent
    if (latency < 1000) return '#fbbf24';    // Yellow - good
    if (latency < 2000) return '#fb923c';    // Orange - acceptable
    return '#f87171';                         // Red - slow
  };

  const formatLatency = (ms: number | null): string => {
    if (ms === null) return '--';
    if (ms < 1000) return `${Math.round(ms)}ms`;
    return `${(ms / 1000).toFixed(1)}s`;
  };

  return (
    <div className="latency-display">
      <h4>{label}</h4>
      {subtitle && <p className="latency-subtitle">{subtitle}</p>}
      <div className="latency-metrics">
        <div className="latency-metric">
          <span className="metric-label">Last</span>
          <span 
            className="metric-value"
            style={{ color: getLatencyColor(metrics.lastLatencyMs) }}
          >
            {formatLatency(metrics.lastLatencyMs)}
          </span>
        </div>
        
        <div className="latency-metric">
          <span className="metric-label">Avg</span>
          <span 
            className="metric-value"
            style={{ color: getLatencyColor(metrics.averageLatencyMs) }}
          >
            {formatLatency(metrics.averageLatencyMs)}
          </span>
        </div>
        
        <div className="latency-metric">
          <span className="metric-label">Min</span>
          <span className="metric-value" style={{ color: '#4ade80' }}>
            {formatLatency(metrics.minLatencyMs)}
          </span>
        </div>
        
        <div className="latency-metric">
          <span className="metric-label">Max</span>
          <span className="metric-value" style={{ color: '#fb923c' }}>
            {formatLatency(metrics.maxLatencyMs)}
          </span>
        </div>
        
        <div className="latency-metric">
          <span className="metric-label">Samples</span>
          <span className="metric-value">{metrics.sampleCount}</span>
        </div>
      </div>
    </div>
  );
};

export default LatencyDisplay;
