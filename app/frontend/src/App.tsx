import React, { useState, useRef, useEffect } from 'react';
import './App.css';

interface Language {
  code: string;
  name: string;
}

interface TranslationState {
  isConnected: boolean;
  isRecording: boolean;
  isTranslating: boolean;
  error: string | null;
  lastTranslation: string | null;
}

const App: React.FC = () => {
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
        
        // Set defaults if provided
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

  // WebSocket connection management with language parameters
  const connectWebSocket = () => {
    try {
      // Pass language selection as query parameters
      const wsUrl = `ws://localhost:8766/translate?native=${nativeLanguage}&target=${targetLanguage}`;
      console.log(`🔌 Connecting with languages: native=${nativeLanguage}, target=${targetLanguage}`);
      console.log(`🔗 WebSocket URL: ${wsUrl}`);
      
      const ws = new WebSocket(wsUrl);

      ws.onopen = () => {
        console.log('🔌 Connected to translation service');
        console.log(`🌍 Translation configured: ${nativeLanguage} <-> ${targetLanguage}`);
        setState(prev => ({ ...prev, isConnected: true, error: null }));

        // Initialize session with basic configuration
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
          console.log('📨 Received:', message.type);

          // Log full message for debugging
          if (message.type === 'error') {
            console.error('❌ Error from server:', JSON.stringify(message, null, 2));
          }

          switch (message.type) {
            case 'session.created':
              console.log('✅ Session created - translation ready!');
              console.log(`🎯 Languages: ${nativeLanguage} <-> ${targetLanguage}`);
              break;
            case 'response.audio.delta':
              // Play translated audio
              if (message.delta) {
                playAudioDelta(message.delta);
              }
              break;
            case 'response.audio_transcript.delta':
              // Accumulate deltas for current response only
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
              break;
            case 'input_audio_buffer.speech_started':
              setState(prev => ({
                ...prev,
                isTranslating: true,
                lastTranslation: null  // Clear previous translation when new speech starts
              }));
              // Clear current response for new translation
              currentResponseRef.current = '';
              // Clear audio queue for new translation
              audioQueueRef.current = [];
              isPlayingRef.current = false;
              break;
          }
        } catch (error) {
          console.error('Error parsing WebSocket message:', error);
        }
      };

      ws.onclose = () => {
        console.log('🔌 Disconnected from translation service');
        setState(prev => ({ ...prev, isConnected: false, isRecording: false }));
      };

      ws.onerror = (error) => {
        console.error('WebSocket error:', error);
        setState(prev => ({ ...prev, error: 'Connection error' }));
      };

      wsRef.current = ws;
    } catch (error) {
      setState(prev => ({ ...prev, error: 'Failed to connect' }));
    }
  };

  // Disconnect WebSocket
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

  // Audio handling - queue audio chunks for sequential playback
  const playAudioDelta = (base64Audio: string) => {
    try {
      const audioContext = audioContextRef.current || new AudioContext({ sampleRate: 24000 });
      audioContextRef.current = audioContext;

      // Decode base64 to raw PCM16 data
      const binaryString = atob(base64Audio);
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }

      // Convert bytes to 16-bit signed integers (PCM16)
      const pcm16Data = new Int16Array(bytes.buffer);

      // Convert PCM16 to Float32 for AudioBuffer
      const float32Data = new Float32Array(pcm16Data.length);
      for (let i = 0; i < pcm16Data.length; i++) {
        float32Data[i] = pcm16Data[i] / 32768; // Convert to [-1, 1] range
      }

      // Add to audio queue
      audioQueueRef.current.push(float32Data);

      // Start playing if not already playing
      if (!isPlayingRef.current) {
        playQueuedAudio();
      }
    } catch (error) {
      console.error('Error processing audio delta:', error);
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

        // Create AudioBuffer for this chunk
        const audioBuffer = audioContext.createBuffer(1, audioData.length, 24000);
        audioBuffer.getChannelData(0).set(audioData);

        // Play the audio chunk and wait for it to finish
        await new Promise<void>((resolve) => {
          const source = audioContext.createBufferSource();
          source.buffer = audioBuffer;
          source.connect(audioContext.destination);
          source.onended = () => resolve();
          source.start();
        });
      }
    } catch (error) {
      console.error('Error playing queued audio:', error);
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
        const inputBuffer = event.inputBuffer;
        const inputData = inputBuffer.getChannelData(0);

        // Convert to PCM16 and send to WebSocket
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
    
    // Close audio context (but keep it for playback)
    // Note: We don't close audioContextRef here to allow continued playback
    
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

  // Get language name from code
  const getLanguageName = (code: string): string => {
    const lang = languages.find(l => l.code === code);
    return lang ? lang.name : code;
  };

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (wsRef.current) {
        wsRef.current.close();
      }
      if (audioContextRef.current) {
        audioContextRef.current.close();
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach(track => track.stop());
      }
      currentResponseRef.current = '';
    };
  }, []);

  return (
    <div className="App">
      <header className="App-header">
        <h1>🌍 LiveT Translation</h1>
        <p className="subtitle">Real-time voice translation</p>
        
        {/* Language Selection */}
        <div className="language-selection">
          <div className="language-selector">
            <label htmlFor="native-language">I speak:</label>
            <select
              id="native-language"
              value={nativeLanguage}
              onChange={(e) => {
                setNativeLanguage(e.target.value);
                console.log(`🗣️ Native language changed to: ${e.target.value}`);
                // Disconnect if connected (user needs to reconnect with new language)
                if (state.isConnected) {
                  disconnectWebSocket();
                }
              }}
              disabled={!languagesLoaded || state.isConnected}
              className="language-dropdown"
            >
              {languages.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.name}
                </option>
              ))}
            </select>
          </div>
          
          <div className="language-swap">
            <button
              className="swap-button"
              onClick={() => {
                const temp = nativeLanguage;
                setNativeLanguage(targetLanguage);
                setTargetLanguage(temp);
                console.log(`🔄 Swapped languages: ${targetLanguage} <-> ${temp}`);
                if (state.isConnected) {
                  disconnectWebSocket();
                }
              }}
              disabled={state.isConnected}
              title="Swap languages"
            >
              ⇄
            </button>
          </div>
          
          <div className="language-selector">
            <label htmlFor="target-language">Translate to:</label>
            <select
              id="target-language"
              value={targetLanguage}
              onChange={(e) => {
                setTargetLanguage(e.target.value);
                console.log(`🎯 Target language changed to: ${e.target.value}`);
                if (state.isConnected) {
                  disconnectWebSocket();
                }
              }}
              disabled={!languagesLoaded || state.isConnected}
              className="language-dropdown"
            >
              {languages.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Connection indicator */}
        <div className="status-indicator">
          <div className={`status-dot ${state.isConnected ? 'connected' : 'disconnected'}`} />
          <span>
            {state.isConnected 
              ? `Connected: ${getLanguageName(nativeLanguage)} ↔ ${getLanguageName(targetLanguage)}` 
              : 'Disconnected'}
          </span>
        </div>

        {state.error && (
          <div className="error-message">
            ⚠️ {state.error}
          </div>
        )}

        {/* Action buttons */}
        <div className="button-group">
          <button
            className={`translation-button ${state.isRecording ? 'recording' : ''} ${state.isTranslating ? 'translating' : ''}`}
            onClick={toggleTranslation}
            disabled={(!languagesLoaded) || (nativeLanguage === targetLanguage)}
          >
            {!state.isConnected ? (
              '🔌 Connect & Start'
            ) : state.isRecording ? (
              state.isTranslating ? '🔄 Translating...' : '⏹️ Stop Recording'
            ) : (
              '🎤 Start Recording'
            )}
          </button>
          
          {state.isConnected && (
            <button
              className="disconnect-button"
              onClick={disconnectWebSocket}
            >
              🔌 Disconnect
            </button>
          )}
        </div>

        {/* Validation message */}
        {nativeLanguage === targetLanguage && (
          <div className="warning-message">
            ⚠️ Please select different languages for translation
          </div>
        )}

        {state.lastTranslation && (
          <div className="translation-output">
            <h3>Translation ({getLanguageName(targetLanguage)}):</h3>
            <p>{state.lastTranslation}</p>
          </div>
        )}

      </header>
    </div>
  );
};

export default App;
