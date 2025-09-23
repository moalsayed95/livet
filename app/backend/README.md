# LiveT - Real-Time Translation System Backend

## Project Overview

LiveT is a real-time translation system that enables seamless bidirectional conversation between speakers of different languages (initially English ↔ German). The system leverages Azure OpenAI's gpt-realtime model for live audio processing and translation.

## Architecture Analysis

Based on the analysis of the Zalanko fashion e-commerce backend, we identified the following reusable components:

### Key Reusable Components from Zalanko:
1. **RTMiddleTier Class** (`rtmt.py`) - WebSocket middleware for Azure OpenAI Realtime API
2. **Settings Management** - Configuration and environment variable handling
3. **Application Structure** - aiohttp web server with proper CORS, logging, and error handling
4. **Tool System** - Function calling capability for future extensions

### Core Translation System Architecture:

```
┌─────────────────┐    WebSocket     ┌─────────────────┐    WebSocket     ┌─────────────────┐
│   Frontend      │ ←──────────────→ │   LiveT Backend │ ←──────────────→ │ Azure OpenAI    │
│   (React)       │                  │   (Python)      │                  │ Realtime API    │
└─────────────────┘                  └─────────────────┘                  └─────────────────┘
        │                                      │
        │                                      │
        ▼                                      ▼
┌─────────────────┐                  ┌─────────────────┐
│ Audio Recording │                  │ Language        │
│ & Playback      │                  │ Detection &     │
│                 │                  │ Translation     │
└─────────────────┘                  └─────────────────┘
```

## Translation Flow Design

### 1. Language Detection Strategy
- **Conversation State Tracking**: Maintain conversation state to know expected languages
- **Automatic Detection**: Use gpt-realtime's natural language understanding
- **Manual Override**: Allow users to specify their primary languages

### 2. Translation Logic
```
User A (English) speaks → AI hears English → Translates to German → Plays German audio
User B (German) speaks → AI hears German → Translates to English → Plays English audio
```

### 3. System Message Strategy
The AI will be instructed to:
- Act as a real-time translator
- Detect the input language automatically
- Respond with translation in the target language
- Maintain conversation context for better translations
- Handle cultural nuances and context

## Implementation Plan

### Phase 1: Core Translation Backend (MVP)
1. **Setup Basic Structure**
   - Copy and adapt RTMiddleTier from Zalanko
   - Create translation-specific system message
   - Setup basic aiohttp server with `/translate` WebSocket endpoint

2. **Translation Logic**
   - Configure system message for translation behavior
   - Implement language detection through AI prompting
   - Remove fashion-specific tools but keep tool infrastructure

3. **Audio Handling**
   - Direct audio passthrough to gpt-realtime
   - Configure voice settings for clear speech
   - Optimize for low latency

### Phase 2: Enhanced Features
1. **Language Persistence**
   - Remember user language preferences per session
   - Support for multiple language pairs (not just EN↔DE)

2. **Translation Tools** (Future Extension)
   - Dictionary lookup tool
   - Cultural context tool
   - Phrase suggestion tool
   - Conversation summary tool

3. **Quality Improvements**
   - Translation confidence scoring
   - Fallback mechanisms
   - Error handling for unclear speech

### Phase 3: Advanced Features
1. **Multi-language Support**
   - Support for 3+ languages in same conversation
   - Automatic language detection improvements

2. **Conversation Management**
   - Session recording and playback
   - Translation history
   - Export conversation transcripts

## Technical Implementation Details

### Backend Structure:
```
livet/app/backend/
├── README.md (this file)
├── app.py                 # Main application entry
├── rtmt.py               # Real-time middleware (adapted from Zalanko)
├── config/
│   └── settings.py       # Environment configuration
├── prompts/
│   └── translation_prompts.py  # System messages for translation
├── utils/
│   └── logger.py         # Logging utilities
└── requirements.txt      # Dependencies
```

### Configuration Requirements:
- Azure OpenAI endpoint and API key
- gpt-realtime deployment name
- Voice configuration (optimized for clear speech)

### API Endpoints:
1. **`/translate`** (WebSocket) - Main translation endpoint
2. **`/health`** (GET) - Health check endpoint
3. **`/languages`** (GET) - Supported language pairs (future)

## System Message Design

The AI system message will be designed to:
1. **Role Definition**: Act as a professional real-time translator
2. **Language Behavior**:
   - Detect input language automatically
   - Respond only with translation in target language
   - Maintain conversation context
3. **Quality Guidelines**:
   - Preserve meaning and tone
   - Handle colloquialisms appropriately
   - Clarify when unsure

## Frontend Integration Points

The React frontend will:
1. **Connect via WebSocket** to `/translate` endpoint
2. **Handle Audio** recording and playback
3. **Manage State** for conversation flow
4. **Display** real-time translation status
5. **Control** start/stop of translation session

## Development Timeline

### Week 1: MVP Backend
- [x] Analysis and planning
- [ ] Basic backend setup with RTMiddleTier adaptation
- [ ] Translation system message implementation
- [ ] `/translate` WebSocket endpoint
- [ ] Basic testing with audio

### Week 2: Frontend + Integration
- [ ] React frontend with audio recording
- [ ] WebSocket integration
- [ ] Basic UI for translation control
- [ ] End-to-end testing

### Week 3: Polish + Enhancement
- [ ] Error handling and edge cases
- [ ] Performance optimization
- [ ] UI/UX improvements
- [ ] Documentation

## Future Extensions

The tool calling infrastructure will be preserved to enable:
1. **Dictionary Tools** - Word definitions and alternatives
2. **Cultural Context Tools** - Explain cultural references
3. **Language Learning Tools** - Grammar explanations
4. **Meeting Tools** - Summarization and action items
5. **Integration Tools** - Connect with calendars, notes, etc.

## Getting Started

1. **Prerequisites:**
   - Python 3.12+
   - Azure OpenAI access with gpt-realtime deployment
   - Node.js 18+ (for frontend)

2. **Environment Setup:**
   ```bash
   cd livet/app/backend
   python -m venv .venv
   source .venv/bin/activate  # On Windows: .venv\Scripts\activate
   pip install -r requirements.txt
   ```

3. **Configuration:**
   - Copy environment variables from main Zalanko project
   - Adjust for translation-specific settings

4. **Run Backend:**
   ```bash
   python app.py
   ```

5. **Run Frontend:**
   ```bash
   cd ../frontend
   npm install
   npm run dev
   ```

## Success Metrics

- **Latency**: < 2 seconds from speech to translation
- **Accuracy**: Natural, contextually appropriate translations
- **Reliability**: Stable WebSocket connections and error recovery
- **Usability**: Simple one-button start/stop interface

This plan leverages the proven architecture from Zalanko while adapting it specifically for real-time translation needs.