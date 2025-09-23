import React, { useState, useRef, useEffect } from 'react';
import './App.css';

interface TranslationState {
  isConnected: boolean;
  isRecording: boolean;
  isTranslating: boolean;
  error: string | null;
  lastTranslation: string | null;
}

const App: React.FC = () => {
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

  // WebSocket connection management
  const connectWebSocket = () => {
    try {
      const ws = new WebSocket('ws://localhost:8766/translate');

      ws.onopen = () => {
        console.log('🔌 Connected to translation service');
        setState(prev => ({ ...prev, isConnected: true, error: null }));

        // Initialize session with basic configuration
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
              console.log('✅ Session created - ready for natural language translation');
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


  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (wsRef.current) {
        wsRef.current.close();
      }
      if (audioContextRef.current) {
        audioContextRef.current.close();
      }
      // Clear response ref
      currentResponseRef.current = '';
    };
  }, []);

  return (
    <div className="App">
      <header className="App-header">
        <h1>🌍 LiveT Translation</h1>

        <p>Real-time Translation with Natural Language Instructions</p>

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

      </header>
    </div>
  );
};

export default App;
