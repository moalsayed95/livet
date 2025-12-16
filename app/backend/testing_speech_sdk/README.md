# Azure Speech SDK Testing

This directory contains test scripts for exploring real-time translation using **Azure Speech SDK** as an alternative to the current Azure OpenAI Realtime API approach.

## Prerequisites

### Azure Service Required

You need to deploy **Azure Speech Service** (also known as Cognitive Services Speech):

1. **Via Azure Portal:**
   - Go to [Azure Portal](https://portal.azure.com)
   - Search for "Speech" in the marketplace
   - Click "Create"
   - Fill in:
     - **Subscription**: Your Azure subscription
     - **Resource Group**: Create new or use existing
     - **Region**: Choose a region (e.g., `westeurope`, `eastus`)
     - **Name**: A unique name for your resource
     - **Pricing Tier**: `S0` (Standard) or `F0` (Free tier - limited)

2. **Via Azure CLI:**
   ```bash
   # Login to Azure
   az login

   # Create resource group (if needed)
   az group create --name livet-rg --location westeurope

   # Create Speech service
   az cognitiveservices account create \
       --name livet-speech \
       --resource-group livet-rg \
       --kind SpeechServices \
       --sku S0 \
       --location westeurope
   ```

### Environment Variables

After creating the Speech resource, set these environment variables:

```bash
# Get your key from Azure Portal > Your Speech Resource > Keys and Endpoint
export SPEECH_KEY="your-speech-service-key"
export SPEECH_REGION="westeurope"  # or your chosen region
```

## Files

| File | Description |
|------|-------------|
| `test_speech_translation.py` | Main test script with multiple translation modes |
| `README.md` | This file |

## Usage

1. **Install the Speech SDK:**
   ```bash
   pip install azure-cognitiveservices-speech
   ```

2. **Set environment variables:**
   ```bash
   export SPEECH_KEY="your-key"
   export SPEECH_REGION="westeurope"
   ```

3. **Run the test:**
   ```bash
   cd app/backend/testing_speech_sdk
   python test_speech_translation.py
   ```

## Test Modes

The test script offers several modes:

1. **One-shot translation** - Recognize and translate a single utterance
2. **Continuous translation** - Listen and translate continuously for a duration
3. **Speech-to-speech** - Translate and synthesize audio output
4. **Bidirectional test** - Test English ↔ German translation

## Key Differences: Speech SDK vs OpenAI Realtime API

| Feature | Speech SDK | OpenAI Realtime API |
|---------|-----------|---------------------|
| **Translation Engine** | Azure Translator (rule-based + neural) | GPT-4 Realtime (LLM-based) |
| **Latency** | Lower (~200-500ms) | Higher (~500-1500ms) |
| **Cost** | Per audio minute | Per token + audio |
| **Languages** | 100+ languages | Depends on model training |
| **Customization** | Custom speech models | Prompt engineering |
| **Audio Quality** | Fixed neural voices | GPT-generated voices |
| **Context Understanding** | Sentence-level | Conversation-level |

## Supported Languages

The Speech SDK supports 100+ languages for translation. Common ones:

| Code | Language |
|------|----------|
| `en-US` | English (US) |
| `de-DE` | German (Germany) |
| `es-ES` | Spanish (Spain) |
| `fr-FR` | French (France) |
| `it-IT` | Italian |
| `ja-JP` | Japanese |
| `ko-KR` | Korean |
| `zh-CN` | Chinese (Simplified) |
| `ar-SA` | Arabic |
| `ru-RU` | Russian |

Full list: https://learn.microsoft.com/en-us/azure/ai-services/speech-service/language-support

## Troubleshooting

### "Canceled: Error" with error code
- Check if `SPEECH_KEY` is correct (no extra spaces)
- Check if `SPEECH_REGION` matches where you created the resource
- Ensure your subscription is active

### "No speech could be recognized"
- Check your microphone is working
- Speak clearly and at a normal pace
- Ensure you're speaking the configured source language

### Audio issues on Linux
You may need to install ALSA:
```bash
sudo apt-get install libasound2
```
