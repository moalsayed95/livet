import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Language, LatencyMetrics } from '../types';
import { LatencyDisplay } from '../components';
import './RealtimePage.css';

interface TranslationState {
  isConnected: boolean;
  isRecording: boolean;
  isTranslating: boolean;
  error: string | null;
  lastTranslation: string | null;
}

const RealtimePage: React.FC = () => {
  const navigate = useNavigate();
  
  // Language selection state
  const [languages, setLanguages] = useState<Language[]>([]);
  const [nativeLanguage, setNativeLanguage] = useState<string>('en');
  const [targetLanguage, setTargetLanguage] = useState<string>('de');
  const [languagesLoaded, setLanguagesLoaded] = useState<boolean>(false);

  const [state, setState] = useState<TranslationState>({
    isConnected: false,
    isRecording: false,
    isTranslating: false,
    error: null,
    lastTranslation: null
  });

  // Latency tracking - measure from speech END to first response
  const [latencyMetrics, setLatencyMetrics] = useState<LatencyMetrics>({
    lastLatencyMs: null,
    averageLatencyMs: null,
    minLatencyMs: null,
    maxLatencyMs: null,
    sampleCount: 0
  });
  const speechEndTimeRef = useRef<number | null>(null);
  const firstResponseReceivedRef = useRef<boolean>(false);
  const latencySamplesRef = useRef<number[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const audioQueueRef = useRef<Float32Array[]>([]);
  const isPlayingRef = useRef<boolean>(false);
  const currentResponseRef = useRef<string>('');
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);

  // Fetch available languages on mount
  useEffect(() => {
    const fetchLanguages = async () => {
      try {
        console.log('🌍 Fetching available languages...');
        const response = await fetch('http://localhost:8766/languages');
        const data = await response.json();
        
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

  const connectWebSocket = () => {
    try {
      const wsUrl = `ws://localhost:8766/translate?native=${nativeLanguage}&target=${targetLanguage}`;
      console.log(`🔌 Connecting: ${nativeLanguage} → ${targetLanguage}`);
      
      const ws = new WebSocket(wsUrl);

      ws.onopen = () => {
        console.log('🔌 Connected to OpenAI Realtime translation');
        setState(prev => ({ ...prev, isConnected: true, error: null }));

        ws.send(JSON.stringify({
          type: 'session.update',
          session: {
            voice: 'alloy',
            input_audio_format: 'pcm16',
            output_audio_format: 'pcm16',
            input_audio_transcription: {
              model: 'whisper-1'
            }
          }
        }));
      };

      ws.onmessage = (event) => {
        try {
          const message = JSON.parse(event.data);

          switch (message.type) {
            case 'session.created':
              console.log('✅ Session created');
              break;
            case 'response.audio.delta':
              // Calculate latency on FIRST audio response after speech ended
              if (speechEndTimeRef.current && !firstResponseReceivedRef.current) {
                const latency = Date.now() - speechEndTimeRef.current;
                console.log(`⏱️ API Latency: ${latency}ms (speech end → first audio)`);
                updateLatencyMetrics(latency);
                firstResponseReceivedRef.current = true;
              }
              if (message.delta) {
                playAudioDelta(message.delta);
              }
              break;
            case 'response.audio_transcript.delta':
              // Also capture latency on first transcript if no audio
              if (speechEndTimeRef.current && !firstResponseReceivedRef.current) {
                const latency = Date.now() - speechEndTimeRef.current;
                console.log(`⏱️ API Latency: ${latency}ms (speech end → first transcript)`);
                updateLatencyMetrics(latency);
                firstResponseReceivedRef.current = true;
              }
              if (message.delta) {
                currentResponseRef.current += message.delta;
                setState(prev => ({
                  ...prev,
                  lastTranslation: currentResponseRef.current
                }));
              }
              break;
            case 'response.done':
              setState(prev => ({ ...prev, isTranslating: false }));
              // Reset for next utterance
              speechEndTimeRef.current = null;
              break;
            case 'input_audio_buffer.speech_started':
              setState(prev => ({
                ...prev,
                isTranslating: true,
                lastTranslation: null
              }));
              currentResponseRef.current = '';
              audioQueueRef.current = [];
              isPlayingRef.current = false;
              // Reset latency tracking for new utterance
              firstResponseReceivedRef.current = false;
              break;
            case 'input_audio_buffer.speech_stopped':
              // Mark when speech ENDS - this is when we start timing API latency
              speechEndTimeRef.current = Date.now();
              console.log('🛑 Speech ended - starting latency timer');
              break;
            case 'error':
              console.error('❌ Error:', message);
              setState(prev => ({ ...prev, error: message.message || 'Unknown error' }));
              break;
          }
        } catch (error) {
          console.error('Error parsing message:', error);
        }
      };

      ws.onclose = () => {
        console.log('🔌 Disconnected');
        setState(prev => ({ ...prev, isConnected: false, isRecording: false }));
      };

      ws.onerror = () => {
        setState(prev => ({ ...prev, error: 'Connection error' }));
      };

      wsRef.current = ws;
    } catch (error) {
      setState(prev => ({ ...prev, error: 'Failed to connect' }));
    }
  };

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

  const playAudioDelta = (base64Audio: string) => {
    try {
      const audioContext = audioContextRef.current || new AudioContext({ sampleRate: 24000 });
      audioContextRef.current = audioContext;

      const binaryString = atob(base64Audio);
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }

      const pcm16Data = new Int16Array(bytes.buffer);
      const float32Data = new Float32Array(pcm16Data.length);
      for (let i = 0; i < pcm16Data.length; i++) {
        float32Data[i] = pcm16Data[i] / 32768;
      }

      audioQueueRef.current.push(float32Data);

      if (!isPlayingRef.current) {
        playQueuedAudio();
      }
    } catch (error) {
      console.error('Error processing audio:', error);
    }
  };

  const playQueuedAudio = async () => {
    if (isPlayingRef.current || audioQueueRef.current.length === 0) {
      return;
    }

    isPlayingRef.current = true;
    const audioContext = audioContextRef.current!;

    try {
      while (audioQueueRef.current.length > 0) {
        const audioData = audioQueueRef.current.shift()!;
        const audioBuffer = audioContext.createBuffer(1, audioData.length, 24000);
        audioBuffer.getChannelData(0).set(audioData);

        await new Promise<void>((resolve) => {
          const source = audioContext.createBufferSource();
          source.buffer = audioBuffer;
          source.connect(audioContext.destination);
          source.onended = () => resolve();
          source.start();
        });
      }
    } catch (error) {
      console.error('Error playing audio:', error);
    } finally {
      isPlayingRef.current = false;
    }
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          sampleRate: 24000,
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true
        }
      });

      mediaStreamRef.current = stream;
      const audioContext = new AudioContext({ sampleRate: 24000 });
      audioContextRef.current = audioContext;

      const source = audioContext.createMediaStreamSource(stream);
      const processor = audioContext.createScriptProcessor(1024, 1, 1);
      processorRef.current = processor;

      processor.onaudioprocess = (event) => {
        const inputData = event.inputBuffer.getChannelData(0);
        const pcm16 = new Int16Array(inputData.length);
        for (let i = 0; i < inputData.length; i++) {
          pcm16[i] = Math.max(-32768, Math.min(32767, inputData[i] * 32768));
        }

        if (wsRef.current?.readyState === WebSocket.OPEN) {
          const uint8Array = new Uint8Array(pcm16.buffer);
          const charArray = Array.from(uint8Array);
          const base64Audio = btoa(String.fromCharCode(...charArray));
          wsRef.current.send(JSON.stringify({
            type: 'input_audio_buffer.append',
            audio: base64Audio
          }));
        }
      };

      source.connect(processor);
      processor.connect(audioContext.destination);
      setState(prev => ({ ...prev, isRecording: true }));
    } catch (error) {
      console.error('Error starting recording:', error);
      setState(prev => ({ ...prev, error: 'Microphone access denied' }));
    }
  };

  const stopRecording = () => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach(track => track.stop());
      mediaStreamRef.current = null;
    }
    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current = null;
    }
    setState(prev => ({ ...prev, isRecording: false }));
  };

  const toggleTranslation = () => {
    if (!state.isConnected) {
      connectWebSocket();
    } else if (state.isRecording) {
      stopRecording();
    } else {
      startRecording();
    }
  };

  const getLanguageName = (code: string): string => {
    const lang = languages.find(l => l.code === code);
    return lang ? lang.name : code;
  };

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
    <div className="realtime-page">
      <header className="page-header">
        <button className="back-button" onClick={() => navigate('/')}>
          ← Back
        </button>
        <h1>🤖 OpenAI Realtime Translation</h1>
        <p className="subtitle">GPT-4 powered • Auto voice detection • Continuous translation</p>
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
                if (state.isConnected) disconnectWebSocket();
              }}
              disabled={!languagesLoaded || state.isConnected}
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
              if (state.isConnected) disconnectWebSocket();
            }}
            disabled={state.isConnected}
          >
            ⇄
          </button>
          
          <div className="language-selector">
            <label>Translate to:</label>
            <select
              value={targetLanguage}
              onChange={(e) => {
                setTargetLanguage(e.target.value);
                if (state.isConnected) disconnectWebSocket();
              }}
              disabled={!languagesLoaded || state.isConnected}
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
              ? `Connected: ${getLanguageName(nativeLanguage)} ↔ ${getLanguageName(targetLanguage)}` 
              : 'Disconnected'}
          </span>
        </div>

        {state.error && <div className="error-message">⚠️ {state.error}</div>}

        {/* Controls */}
        <div className="button-group">
          <button
            className={`translation-button ${state.isRecording ? 'recording' : ''} ${state.isTranslating ? 'translating' : ''}`}
            onClick={toggleTranslation}
            disabled={!languagesLoaded || nativeLanguage === targetLanguage}
          >
            {!state.isConnected ? '🔌 Connect & Start' :
             state.isRecording ? (state.isTranslating ? '🔄 Translating...' : '⏹️ Stop Recording') :
             '🎤 Start Recording'}
          </button>
          
          {state.isConnected && (
            <button className="disconnect-button" onClick={disconnectWebSocket}>
              🔌 Disconnect
            </button>
          )}
        </div>

        {nativeLanguage === targetLanguage && (
          <div className="warning-message">⚠️ Please select different languages</div>
        )}

        {/* Latency Display */}
        <LatencyDisplay 
          metrics={latencyMetrics} 
          label="API Latency" 
          subtitle="Time from speech end to first response"
        />

        {/* Translation Output */}
        {state.lastTranslation && (
          <div className="translation-output">
            <h3>Translation ({getLanguageName(targetLanguage)}):</h3>
            <p>{state.lastTranslation}</p>
          </div>
        )}
      </main>
    </div>
  );
};

export default RealtimePage;
