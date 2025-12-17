import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import './LandingPage.css';

interface HealthStatus {
  realtime: boolean;
  speechSdk: boolean;
  loading: boolean;
  error: string | null;
}

const LandingPage: React.FC = () => {
  const navigate = useNavigate();
  const [health, setHealth] = useState<HealthStatus>({
    realtime: false,
    speechSdk: false,
    loading: true,
    error: null
  });

  useEffect(() => {
    const checkHealth = async () => {
      try {
        const response = await fetch('http://localhost:8766/health');
        const data = await response.json();
        
        setHealth({
          realtime: data.features?.realtime_api ?? true,
          speechSdk: data.features?.speech_sdk ?? false,
          loading: false,
          error: null
        });
      } catch (error) {
        console.error('Health check failed:', error);
        setHealth({
          realtime: false,
          speechSdk: false,
          loading: false,
          error: 'Backend server not reachable. Please ensure the server is running on localhost:8766'
        });
      }
    };

    checkHealth();
  }, []);

  const handleCardClick = (route: string, enabled: boolean) => {
    if (enabled) {
      navigate(route);
    }
  };

  return (
    <div className="landing-page">
      <header className="landing-header">
        <h1>🌍 LiveT Translation</h1>
        <p className="subtitle">Real-time voice translation powered by AI</p>
      </header>

      <main className="landing-content">
        <h2>Choose Translation Mode</h2>
        
        <div className="mode-cards">
          {/* OpenAI Realtime API Card */}
          <div 
            className={`mode-card realtime ${!health.realtime && !health.loading ? 'disabled' : ''}`}
            onClick={() => handleCardClick('/realtime', health.realtime)}
          >
            <div className="mode-icon">🤖</div>
            <h3>OpenAI Realtime API</h3>
            <p className="mode-description">
              GPT-4 powered translation with conversational context understanding.
              Best for natural, context-aware translations.
            </p>
            <div className="mode-features">
              <span className="feature">✓ Contextual understanding</span>
              <span className="feature">✓ Natural voice output</span>
              <span className="feature">✓ Auto voice detection</span>
            </div>
            <div className="mode-latency">
              <span className="latency-label">Typical latency:</span>
              <span className="latency-value">500-1500ms</span>
            </div>
            <div className={`mode-status ${health.loading ? 'loading' : health.realtime ? 'available' : 'unavailable'}`}>
              {health.loading ? '⏳ Checking...' : health.realtime ? '✅ Available' : '❌ Unavailable'}
            </div>
          </div>

          {/* Azure Speech SDK Card */}
          <div 
            className={`mode-card speech-sdk ${!health.speechSdk && !health.loading ? 'disabled' : ''}`}
            onClick={() => handleCardClick('/speech-sdk', health.speechSdk)}
          >
            <div className="mode-icon">🎙️</div>
            <h3>Azure Speech SDK</h3>
            <p className="mode-description">
              Neural translation with lower latency. Uses Push-to-Talk for precise control.
              Best for quick, sentence-level translations.
            </p>
            <div className="mode-features">
              <span className="feature">✓ Lower latency</span>
              <span className="feature">✓ Push-to-Talk control</span>
              <span className="feature">✓ 100+ languages</span>
            </div>
            <div className="mode-latency">
              <span className="latency-label">Typical latency:</span>
              <span className="latency-value">200-500ms</span>
            </div>
            <div className={`mode-status ${health.loading ? 'loading' : health.speechSdk ? 'available' : 'unavailable'}`}>
              {health.loading ? '⏳ Checking...' : health.speechSdk ? '✅ Available' : '❌ Not Configured'}
            </div>
          </div>
        </div>

        {health.error && (
          <div className="error-banner">
            ⚠️ {health.error}
          </div>
        )}
      </main>

      <footer className="landing-footer">
        <p>LiveT - Breaking Language Barriers with AI</p>
      </footer>
    </div>
  );
};

export default LandingPage;
