# LiveT - Real-Time Translation System

LiveT is a real-time bidirectional translation system that enables seamless conversation between speakers of different languages. Built with Azure OpenAI's gpt-realtime model for live audio processing and translation.

## Features

- **Real-time Translation**: Instant English ↔ German translation
- **Voice-to-Voice**: Speak and hear translations in real-time
- **Seamless Communication**: AI acts as invisible translator
- **Simple Interface**: One-button start/stop operation
- **Extensible Architecture**: Built with tool calling support for future features

## Architecture

```
┌─────────────────┐    WebSocket     ┌─────────────────┐    WebSocket     ┌─────────────────┐
│   React         │ ←──────────────→ │   Python        │ ←──────────────→ │ Azure OpenAI    │
│   Frontend      │                  │   Backend       │                  │ Realtime API    │
│   (Port 3000)   │                  │   (Port 8766)   │                  │                 │
└─────────────────┘                  └─────────────────┘                  └─────────────────┘
```

## Quick Start

### Prerequisites
- Python 3.12+
- Node.js 18+
- Azure OpenAI access with gpt-realtime deployment

### Backend Setup
```bash
cd app/backend

# Copy environment variables
cp .env.template .env
# Edit .env with your Azure OpenAI credentials

# Install dependencies
pip install -r requirements.txt

# Start backend
python app.py
```

### Frontend Setup
```bash
cd app/frontend

# Install dependencies
npm install

# Start frontend
npm start
```

## Usage

1. **Start Backend**: Run `python app.py` in the backend directory
2. **Start Frontend**: Run `npm start` in the frontend directory
3. **Open Browser**: Navigate to `http://localhost:3000`
4. **Connect**: Click the "Connect" button
5. **Translate**: Click "Start Translation" and speak in English or German
6. **Listen**: Hear the real-time translation

## Configuration

### Backend Configuration (`.env`)
```bash
# Azure OpenAI (Required)
AZURE_OPENAI_ENDPOINT=https://your-resource.openai.azure.com/
AZURE_OPENAI_REALTIME_DEPLOYMENT=gpt-4o-realtime-preview
AZURE_OPENAI_API_KEY=your_api_key

# Voice Settings
AZURE_OPENAI_REALTIME_VOICE_CHOICE=nova

# Server Settings
SERVER_PORT=8766
```

### Supported Languages
- English ↔ German (primary)
- Extensible to other language pairs

## API Endpoints

- **WebSocket**: `ws://localhost:8766/translate` - Main translation endpoint
- **GET**: `/health` - Health check
- **GET**: `/languages` - Supported language pairs

## Development

### Project Structure
```
livet/
├── app/
│   ├── backend/           # Python translation backend
│   │   ├── app.py         # Main application
│   │   ├── rtmt.py        # Real-time middleware
│   │   ├── config/        # Configuration
│   │   ├── prompts/       # AI system messages
│   │   └── utils/         # Utilities
│   └── frontend/          # React frontend
│       ├── src/
│       │   ├── App.tsx    # Main component
│       │   └── App.css    # Styling
│       └── public/
└── README.md
```

### Key Components

#### Backend
- **TranslationMiddleTier**: WebSocket middleware for Azure OpenAI
- **Translation Prompts**: Optimized system messages for translation
- **Settings Management**: Environment configuration
- **Health Checks**: System monitoring

#### Frontend
- **Real-time WebSocket**: Connection to translation service
- **Audio Processing**: Microphone input and speaker output
- **State Management**: Translation session state
- **Responsive UI**: Mobile-friendly interface

## Future Extensions

The system is designed for extensibility with:

- **Dictionary Tools**: Word definitions and alternatives
- **Cultural Context**: Explain cultural references
- **Language Learning**: Grammar explanations
- **Meeting Tools**: Summarization and action items
- **Multi-language Support**: 3+ languages in same conversation

## Troubleshooting

### Common Issues

1. **Connection Failed**: Check backend is running on port 8766
2. **Microphone Access**: Ensure browser permissions are granted
3. **Audio Issues**: Check browser audio settings
4. **Translation Quality**: Speak clearly and pause between sentences

### Debugging

- Check browser console for WebSocket errors
- Monitor backend logs for connection issues
- Verify Azure OpenAI credentials and quota

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Test thoroughly
5. Submit a pull request

## License

MIT License - See LICENSE file for details

---

Built with ❤️ using Azure OpenAI Realtime API