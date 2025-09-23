import React, { useState, useRef, useEffect } from 'react';
import './App.css';

interface TranslationState {
  isConnected: boolean;
  isRecording: boolean;
  isTranslating: boolean;
  error: string | null;
  lastTranslation: string | null;
  sourceLanguage: string;
  targetLanguage: string;
}

interface Language {
  code: string;
  name: string;
}

const SUPPORTED_LANGUAGES: Language[] = [
  { code: 'en', name: 'English' },
  { code: 'de', name: 'German' },
  { code: 'es', name: 'Spanish' },
  { code: 'fr', name: 'French' },
  { code: 'it', name: 'Italian' },
  { code: 'pt', name: 'Portuguese' },
  { code: 'nl', name: 'Dutch' },
  { code: 'pl', name: 'Polish' },
  { code: 'ru', name: 'Russian' },
  { code: 'ja', name: 'Japanese' },
  { code: 'ko', name: 'Korean' },
  { code: 'zh', name: 'Chinese' }
];

const App: React.FC = () => {
  const [state, setState] = useState<TranslationState>({
    isConnected: false,
    isRecording: false,
    isTranslating: false,
    error: null,
    lastTranslation: null,
    sourceLanguage: 'en',
    targetLanguage: 'de'
  });

  const wsRef = useRef<WebSocket | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const audioQueueRef = useRef<Float32Array[]>([]);
  const isPlayingRef = useRef<boolean>(false);

  // WebSocket connection management
  const connectWebSocket = () => {
    try {
      const ws = new WebSocket('ws://localhost:8766/translate');

      ws.onopen = () => {
        console.log('🔌 Connected to translation service');
        setState(prev => ({ ...prev, isConnected: true, error: null }));

        // Send language configuration immediately before any session initialization
        const sourceLanguageName = SUPPORTED_LANGUAGES.find(l => l.code === state.sourceLanguage)?.name || 'English';
        const targetLanguageName = SUPPORTED_LANGUAGES.find(l => l.code === state.targetLanguage)?.name || 'German';

        ws.send(JSON.stringify({
          type: 'language.configure',
          sourceLanguage: state.sourceLanguage,
          targetLanguage: state.targetLanguage,
          sourceLanguageName: sourceLanguageName,
          targetLanguageName: targetLanguageName
        }));

        console.log(`🌍 Pre-configuring languages: ${sourceLanguageName} ↔ ${targetLanguageName}`);

        // Initialize session with basic configuration - backend will inject language instructions
        ws.send(JSON.stringify({
          type: 'session.update',
          session: {
            voice: 'nova',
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

          switch (message.type) {
            case 'session.created':
              console.log('✅ Session created with pre-configured languages');
              break;
            case 'response.audio.delta':
              // Play translated audio
              if (message.delta) {
                playAudioDelta(message.delta);
              }
              break;
            case 'response.audio_transcript.delta':
              // Display translation text
              if (message.delta) {
                setState(prev => ({
                  ...prev,
                  lastTranslation: (prev.lastTranslation || '') + message.delta
                }));
              }
              break;
            case 'response.done':
              setState(prev => ({ ...prev, isTranslating: false }));
              break;
            case 'input_audio_buffer.speech_started':
              setState(prev => ({ ...prev, isTranslating: true }));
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
        setState(prev => ({ ...prev, isConnected: false }));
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

      const audioContext = new AudioContext({ sampleRate: 24000 });
      audioContextRef.current = audioContext;

      const source = audioContext.createMediaStreamSource(stream);
      const processor = audioContext.createScriptProcessor(1024, 1, 1);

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
    if (audioContextRef.current) {
      audioContextRef.current.close();
      audioContextRef.current = null;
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

  const handleLanguageChange = (type: 'source' | 'target', languageCode: string) => {
    setState(prev => ({
      ...prev,
      [type === 'source' ? 'sourceLanguage' : 'targetLanguage']: languageCode
    }));

    // If connected, reconnect to update language settings
    if (state.isConnected) {
      if (wsRef.current) {
        wsRef.current.close();
      }
      setTimeout(() => connectWebSocket(), 100);
    }
  };

  const swapLanguages = () => {
    setState(prev => ({
      ...prev,
      sourceLanguage: prev.targetLanguage,
      targetLanguage: prev.sourceLanguage
    }));

    // If connected, reconnect to update language settings
    if (state.isConnected) {
      if (wsRef.current) {
        wsRef.current.close();
      }
      setTimeout(() => connectWebSocket(), 100);
    }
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
    };
  }, []);

  return (
    <div className="App">
      <header className="App-header">
        <h1>🌍 LiveT Translation</h1>

        {/* Language Selection */}
        <div className="language-selector">
          <div className="language-dropdown">
            <label htmlFor="source-language">From:</label>
            <select
              id="source-language"
              value={state.sourceLanguage}
              onChange={(e) => handleLanguageChange('source', e.target.value)}
              disabled={state.isRecording}
            >
              {SUPPORTED_LANGUAGES.map(lang => (
                <option key={lang.code} value={lang.code}>{lang.name}</option>
              ))}
            </select>
          </div>

          <button
            className="swap-button"
            onClick={swapLanguages}
            disabled={state.isRecording}
            title="Swap languages"
          >
            ⇄
          </button>

          <div className="language-dropdown">
            <label htmlFor="target-language">To:</label>
            <select
              id="target-language"
              value={state.targetLanguage}
              onChange={(e) => handleLanguageChange('target', e.target.value)}
              disabled={state.isRecording}
            >
              {SUPPORTED_LANGUAGES.map(lang => (
                <option key={lang.code} value={lang.code}>{lang.name}</option>
              ))}
            </select>
          </div>
        </div>

        <p>Real-time {SUPPORTED_LANGUAGES.find(l => l.code === state.sourceLanguage)?.name} ↔ {SUPPORTED_LANGUAGES.find(l => l.code === state.targetLanguage)?.name} Translation</p>

        <div className="status-indicator">
          <div className={`status-dot ${state.isConnected ? 'connected' : 'disconnected'}`} />
          <span>
            {state.isConnected ? 'Connected' : 'Disconnected'}
          </span>
        </div>

        {state.error && (
          <div className="error-message">
            ⚠️ {state.error}
          </div>
        )}

        <button
          className={`translation-button ${state.isRecording ? 'recording' : ''} ${state.isTranslating ? 'translating' : ''}`}
          onClick={toggleTranslation}
          disabled={!state.isConnected && state.isRecording}
        >
          {!state.isConnected ? (
            '🔌 Connect'
          ) : state.isRecording ? (
            state.isTranslating ? '🔄 Translating...' : '🎤 Recording'
          ) : (
            '▶️ Start Translation'
          )}
        </button>

        {state.lastTranslation && (
          <div className="translation-output">
            <h3>Last Translation:</h3>
            <p>{state.lastTranslation}</p>
          </div>
        )}

        <div className="instructions">
          <h3>How to use:</h3>
          <ol>
            <li>Select your source and target languages from the dropdowns</li>
            <li>Click "Connect" to connect to the translation service</li>
            <li>Click "Start Translation" to begin recording</li>
            <li>Speak in either language - translations are automatic</li>
            <li>Listen to the real-time translation in the target language</li>
            <li>Use the ⇄ button to quickly swap languages</li>
            <li>Click again to stop recording</li>
          </ol>
        </div>
      </header>
    </div>
  );
};

export default App;
