import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Language, LatencyMetrics, SpeechSdkMessage } from '../types';
import { LatencyDisplay } from '../components';
import './SpeechSdkPage.css';

interface TranslationState {
  isConnected: boolean;
  isRecording: boolean;
  isProcessing: boolean;
  error: string | null;
  recognizedText: string | null;
  translatedText: string | null;
}

const SpeechSdkPage: React.FC = () => {
  const navigate = useNavigate();
  
  // Language selection state
  const [languages, setLanguages] = useState<Language[]>([]);
  const [nativeLanguage, setNativeLanguage] = useState<string>('en');
  const [targetLanguage, setTargetLanguage] = useState<string>('de');
  const [languagesLoaded, setLanguagesLoaded] = useState<boolean>(false);

  const [state, setState] = useState<TranslationState>({
    isConnected: false,
    isRecording: false,
    isProcessing: false,
    error: null,
    recognizedText: null,
    translatedText: null
  });

  // Latency tracking - measure from button release (audio_end) to translation result
  const [latencyMetrics, setLatencyMetrics] = useState<LatencyMetrics>({
    lastLatencyMs: null,
    averageLatencyMs: null,
    minLatencyMs: null,
    maxLatencyMs: null,
    sampleCount: 0
  });
  const latencySamplesRef = useRef<number[]>([]);
  const audioEndTimeRef = useRef<number | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);

  // Fetch available languages on mount
  useEffect(() => {
    const fetchLanguages = async () => {
      try {
        console.log('🌍 Fetching Speech SDK languages...');
        const response = await fetch('http://localhost:8766/languages-sdk');
        const data = await response.json();
        
        if (data.enabled === false) {
          setState(prev => ({ ...prev, error: 'Speech SDK not configured on server' }));
          return;
        }
        
        console.log('📋 Languages received:', data.languages);
        setLanguages(data.languages);
        
        if (data.default_native) setNativeLanguage(data.default_native);
        if (data.default_target) setTargetLanguage(data.default_target);
        
        setLanguagesLoaded(true);
      } catch (error) {
        console.error('Failed to fetch languages:', error);
        setState(prev => ({ ...prev, error: 'Failed to load languages' }));
      }
    };
    
    fetchLanguages();
  }, []);

  const updateLatencyMetrics = (latencyMs: number) => {
    latencySamplesRef.current.push(latencyMs);
    const samples = latencySamplesRef.current;
    
    setLatencyMetrics({
      lastLatencyMs: latencyMs,
      averageLatencyMs: samples.reduce((a, b) => a + b, 0) / samples.length,
      minLatencyMs: Math.min(...samples),
      maxLatencyMs: Math.max(...samples),
      sampleCount: samples.length
    });
  };

  const connectWebSocket = useCallback(() => {
    try {
      const wsUrl = `ws://localhost:8766/translate-sdk?native=${nativeLanguage}&target=${targetLanguage}`;
      console.log(`🔌 Connecting to Speech SDK: ${nativeLanguage} → ${targetLanguage}`);
      
      const ws = new WebSocket(wsUrl);

      ws.onopen = () => {
        console.log('🔌 Connected to Speech SDK translation');
        setState(prev => ({ ...prev, isConnected: true, error: null }));
        
        // Send config message
        ws.send(JSON.stringify({
          type: 'config',
          native: nativeLanguage,
          target: targetLanguage
        }));
      };

      ws.onmessage = (event) => {
        try {
          const message: SpeechSdkMessage = JSON.parse(event.data);
          console.log('📨 Received:', message.type);

          switch (message.type) {
            case 'session.ready':
              console.log('✅ Speech SDK session ready');
              break;
              
            case 'config.updated':
              console.log(`🌍 Config updated: ${message.source_language} → ${message.target_language}`);
              break;
              
            case 'recording.started':
              console.log('🎙️ Recording started');
              break;
              
            case 'translation.processing':
              console.log('⏳ Processing translation...');
              setState(prev => ({ ...prev, isProcessing: true }));
              break;
              
            case 'translation.result':
              console.log('✅ Translation result:', message);
              
              // Calculate client-side latency: button release → translation result
              let clientLatencyMs: number | null = null;
              if (audioEndTimeRef.current) {
                clientLatencyMs = Date.now() - audioEndTimeRef.current;
                console.log(`⏱️ Client latency: ${clientLatencyMs}ms (button release → result)`);
                updateLatencyMetrics(clientLatencyMs);
                audioEndTimeRef.current = null;
              }
              
              setState(prev => ({
                ...prev,
                isProcessing: false,
                recognizedText: message.recognized_text || null,
                translatedText: message.translated_text || null,
                error: message.error || null
              }));
              
              // Log backend metrics for comparison
              if (message.metrics) {
                console.log(`⏱️ Backend metrics: recognition=${message.metrics.recognition_time_ms}ms, translation=${message.metrics.translation_time_ms}ms, total=${message.metrics.total_time_ms}ms`);
              }
              
              // Play audio if available
              if (message.audio) {
                playTranslatedAudio(message.audio);
              }
              break;
              
            case 'error':
              console.error('❌ Error:', message.error);
              setState(prev => ({ ...prev, error: message.error || 'Unknown error', isProcessing: false }));
              break;
          }
        } catch (error) {
          console.error('Error parsing message:', error);
        }
      };

      ws.onclose = () => {
        console.log('🔌 Disconnected from Speech SDK');
        setState(prev => ({ ...prev, isConnected: false, isRecording: false }));
      };

      ws.onerror = () => {
        setState(prev => ({ ...prev, error: 'Connection error' }));
      };

      wsRef.current = ws;
    } catch (error) {
      setState(prev => ({ ...prev, error: 'Failed to connect' }));
    }
  }, [nativeLanguage, targetLanguage]);

  const disconnectWebSocket = () => {
    if (state.isRecording) {
      stopRecording();
    }
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    setState(prev => ({ ...prev, isConnected: false }));
  };

  const playTranslatedAudio = async (base64Audio: string) => {
    try {
      // The audio from Speech SDK is usually in WAV format
      const audioData = Uint8Array.from(atob(base64Audio), c => c.charCodeAt(0));
      const audioBlob = new Blob([audioData], { type: 'audio/wav' });
      const audioUrl = URL.createObjectURL(audioBlob);
      
      const audio = new Audio(audioUrl);
      audio.onended = () => URL.revokeObjectURL(audioUrl);
      await audio.play();
    } catch (error) {
      console.error('Error playing audio:', error);
    }
  };

  const startRecording = async () => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      setState(prev => ({ ...prev, error: 'Not connected' }));
      return;
    }

    try {
      // Request microphone access with 16kHz sample rate for Speech SDK
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          sampleRate: 16000,
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true
        }
      });

      mediaStreamRef.current = stream;
      
      // Create audio context at 16kHz for Speech SDK
      const audioContext = new AudioContext({ sampleRate: 16000 });
      audioContextRef.current = audioContext;

      const source = audioContext.createMediaStreamSource(stream);
      const processor = audioContext.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;

      // Send audio_start message
      wsRef.current.send(JSON.stringify({ type: 'audio_start' }));

      processor.onaudioprocess = (event) => {
        if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
        
        const inputData = event.inputBuffer.getChannelData(0);
        
        // Convert Float32 to Int16 (PCM16)
        const pcm16 = new Int16Array(inputData.length);
        for (let i = 0; i < inputData.length; i++) {
          pcm16[i] = Math.max(-32768, Math.min(32767, Math.round(inputData[i] * 32768)));
        }

        // Convert to base64
        const uint8Array = new Uint8Array(pcm16.buffer);
        let binary = '';
        for (let i = 0; i < uint8Array.length; i++) {
          binary += String.fromCharCode(uint8Array[i]);
        }
        const base64Audio = btoa(binary);

        // Send audio chunk
        wsRef.current.send(JSON.stringify({
          type: 'audio_data',
          audio: base64Audio
        }));
      };

      source.connect(processor);
      processor.connect(audioContext.destination);

      setState(prev => ({ 
        ...prev, 
        isRecording: true,
        recognizedText: null,
        translatedText: null,
        error: null
      }));
      
      console.log('🎙️ Push-to-Talk: Recording started');
    } catch (error) {
      console.error('Error starting recording:', error);
      setState(prev => ({ ...prev, error: 'Microphone access denied' }));
    }
  };

  const stopRecording = () => {
    // Stop media stream tracks
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach(track => track.stop());
      mediaStreamRef.current = null;
    }
    
    // Disconnect processor
    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current = null;
    }
    
    // Close audio context
    if (audioContextRef.current) {
      audioContextRef.current.close();
      audioContextRef.current = null;
    }
    
    // Send audio_end message to trigger translation
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      // Start latency timer when we send audio_end (button release)
      audioEndTimeRef.current = Date.now();
      console.log('⏱️ Starting latency timer (button released)');
      wsRef.current.send(JSON.stringify({ type: 'audio_end' }));
    }
    
    setState(prev => ({ ...prev, isRecording: false }));
    console.log('⏹️ Push-to-Talk: Recording stopped');
  };

  const handlePushToTalkStart = () => {
    if (!state.isConnected) {
      connectWebSocket();
      // Wait for connection before starting recording
      setTimeout(() => {
        if (wsRef.current?.readyState === WebSocket.OPEN) {
          startRecording();
        }
      }, 500);
    } else {
      startRecording();
    }
  };

  const handlePushToTalkEnd = () => {
    if (state.isRecording) {
      stopRecording();
    }
  };

  const getLanguageName = (code: string): string => {
    const lang = languages.find(l => l.code === code);
    return lang ? lang.name : code;
  };

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (wsRef.current) wsRef.current.close();
      if (audioContextRef.current) audioContextRef.current.close();
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach(track => track.stop());
      }
    };
  }, []);

  return (
    <div className="speech-sdk-page">
      <header className="page-header">
        <button className="back-button" onClick={() => navigate('/')}>
          ← Back
        </button>
        <h1>🎙️ Azure Speech SDK Translation</h1>
        <p className="subtitle">Neural translation • Push-to-Talk • Lower latency</p>
      </header>

      <main className="page-content">
        {/* Language Selection */}
        <div className="language-selection">
          <div className="language-selector">
            <label>I speak:</label>
            <select
              value={nativeLanguage}
              onChange={(e) => {
                setNativeLanguage(e.target.value);
                if (state.isConnected) {
                  wsRef.current?.send(JSON.stringify({
                    type: 'config',
                    native: e.target.value,
                    target: targetLanguage
                  }));
                }
              }}
              disabled={!languagesLoaded || state.isRecording}
            >
              {languages.map((lang) => (
                <option key={lang.code} value={lang.code}>{lang.name}</option>
              ))}
            </select>
          </div>
          
          <button
            className="swap-button"
            onClick={() => {
              const temp = nativeLanguage;
              setNativeLanguage(targetLanguage);
              setTargetLanguage(temp);
              if (state.isConnected && wsRef.current) {
                wsRef.current.send(JSON.stringify({
                  type: 'config',
                  native: targetLanguage,
                  target: temp
                }));
              }
            }}
            disabled={state.isRecording}
          >
            ⇄
          </button>
          
          <div className="language-selector">
            <label>Translate to:</label>
            <select
              value={targetLanguage}
              onChange={(e) => {
                setTargetLanguage(e.target.value);
                if (state.isConnected) {
                  wsRef.current?.send(JSON.stringify({
                    type: 'config',
                    native: nativeLanguage,
                    target: e.target.value
                  }));
                }
              }}
              disabled={!languagesLoaded || state.isRecording}
            >
              {languages.map((lang) => (
                <option key={lang.code} value={lang.code}>{lang.name}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Status */}
        <div className="status-indicator">
          <div className={`status-dot ${state.isConnected ? 'connected' : 'disconnected'}`} />
          <span>
            {state.isConnected 
              ? `Connected: ${getLanguageName(nativeLanguage)} → ${getLanguageName(targetLanguage)}` 
              : 'Disconnected'}
          </span>
        </div>

        {state.error && <div className="error-message">⚠️ {state.error}</div>}

        {nativeLanguage === targetLanguage && (
          <div className="warning-message">⚠️ Please select different languages</div>
        )}

        {/* Push-to-Talk Button */}
        <div className="push-to-talk-container">
          <p className="ptt-instructions">
            {state.isConnected 
              ? 'Hold the button and speak, release to translate' 
              : 'Press to connect and start speaking'}
          </p>
          
          <button
            className={`push-to-talk-button ${state.isRecording ? 'recording' : ''} ${state.isProcessing ? 'processing' : ''}`}
            onMouseDown={handlePushToTalkStart}
            onMouseUp={handlePushToTalkEnd}
            onMouseLeave={handlePushToTalkEnd}
            onTouchStart={handlePushToTalkStart}
            onTouchEnd={handlePushToTalkEnd}
            disabled={!languagesLoaded || nativeLanguage === targetLanguage}
          >
            {state.isProcessing ? (
              <>
                <span className="ptt-icon">⏳</span>
                <span className="ptt-text">Processing...</span>
              </>
            ) : state.isRecording ? (
              <>
                <span className="ptt-icon recording-icon">🎙️</span>
                <span className="ptt-text">Recording...</span>
              </>
            ) : (
              <>
                <span className="ptt-icon">🎤</span>
                <span className="ptt-text">Push to Talk</span>
              </>
            )}
          </button>
        </div>

        {/* Connection Controls */}
        <div className="connection-controls">
          {!state.isConnected ? (
            <button className="connect-button" onClick={connectWebSocket} disabled={!languagesLoaded}>
              🔌 Connect
            </button>
          ) : (
            <button className="disconnect-button" onClick={disconnectWebSocket}>
              🔌 Disconnect
            </button>
          )}
        </div>

        {/* Latency Display */}
        <LatencyDisplay 
          metrics={latencyMetrics} 
          label="API Latency" 
          subtitle="Time from button release to translation result"
        />

        {/* Translation Output */}
        {(state.recognizedText || state.translatedText) && (
          <div className="translation-results">
            {state.recognizedText && (
              <div className="result-section source">
                <h3>Recognized ({getLanguageName(nativeLanguage)}):</h3>
                <p>{state.recognizedText}</p>
              </div>
            )}
            {state.translatedText && (
              <div className="result-section translation">
                <h3>Translation ({getLanguageName(targetLanguage)}):</h3>
                <p>{state.translatedText}</p>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
};

export default SpeechSdkPage;
