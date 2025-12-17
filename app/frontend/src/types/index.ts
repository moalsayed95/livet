/**
 * Shared types for LiveT Translation frontend
 */

export interface Language {
  code: string;
  name: string;
}

export interface TranslationState {
  isConnected: boolean;
  isRecording: boolean;
  isTranslating: boolean;
  error: string | null;
  lastTranslation: string | null;
  lastSourceText: string | null;
}

export interface LatencyMetrics {
  lastLatencyMs: number | null;
  averageLatencyMs: number | null;
  minLatencyMs: number | null;
  maxLatencyMs: number | null;
  sampleCount: number;
}

export interface TranslationResult {
  source: string;
  translation: string;
  latencyMs: number | null;
  timestamp: number;
}

// WebSocket message types for Speech SDK
export interface SpeechSdkMessage {
  type: 'session.ready' | 'config.updated' | 'recording.started' | 'translation.processing' | 'translation.result' | 'error' | 'pong';
  success?: boolean;
  recognized_text?: string;
  translated_text?: string;
  source_language?: string;
  target_language?: string;
  audio?: string;  // base64 encoded
  audio_format?: string;
  error?: string;
  message?: string;
  metrics?: {
    recording_duration_ms?: number;
    recognition_time_ms?: number;
    translation_time_ms?: number;
    synthesis_time_ms?: number;
    total_time_ms?: number;
  };
}

// Health check response
export interface HealthResponse {
  status: string;
  service: string;
  version: string;
  supported_languages: Record<string, string>;
  features: {
    realtime_api: boolean;
    speech_sdk: boolean;
  };
}
