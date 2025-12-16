"""
LiveT Speech SDK Translation Test

This script tests real-time speech translation using Azure Speech SDK.
It demonstrates bidirectional translation between two languages.

Azure Services Required:
========================
1. Azure Speech Service (Cognitive Services)
   - Create via Azure Portal: https://portal.azure.com/#create/Microsoft.CognitiveServicesSpeechServices
   - Or use Azure CLI:
     az cognitiveservices account create \
         --name <your-resource-name> \
         --resource-group <your-resource-group> \
         --kind SpeechServices \
         --sku S0 \
         --location <region>

Environment Variables Required:
===============================
- SPEECH_KEY: Your Azure Speech service subscription key
- SPEECH_REGION: Your Azure Speech service region (e.g., "westeurope", "eastus")

How to get credentials:
=======================
1. Go to Azure Portal > Your Speech Resource > Keys and Endpoint
2. Copy Key 1 or Key 2 for SPEECH_KEY
3. Copy Location/Region for SPEECH_REGION

Supported Regions:
==================
westus, westus2, eastus, eastus2, centralus, northcentralus, southcentralus,
westeurope, northeurope, southeastasia, eastasia, australiaeast, brazilsouth,
canadacentral, centralindia, japaneast, japanwest, koreacentral, uksouth, etc.

Usage:
======
1. Add to your .env file (in app/backend/):
   SPEECH_KEY=your-key-here
   SPEECH_REGION=your-region-here

2. Run the script:
   python test_speech_translation.py
"""

import os
import sys
import time

# Add parent directory to path to access shared modules
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from dotenv import load_dotenv
import azure.cognitiveservices.speech as speechsdk

# Load environment variables from .env file
env_path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), '.env')
load_dotenv(env_path, override=True)
print(f"📁 Loading environment from: {env_path}")


def check_environment():
    """Check if required environment variables are set."""
    speech_key = os.environ.get('SPEECH_KEY')
    speech_region = os.environ.get('SPEECH_REGION')
    
    if not speech_key:
        print("❌ ERROR: SPEECH_KEY environment variable is not set!")
        print("   Please set it with: export SPEECH_KEY='your-key-here'")
        return None, None
    
    if not speech_region:
        print("❌ ERROR: SPEECH_REGION environment variable is not set!")
        print("   Please set it with: export SPEECH_REGION='your-region-here'")
        return None, None
    
    print(f"✅ SPEECH_KEY is set (length: {len(speech_key)})")
    print(f"✅ SPEECH_REGION is set: {speech_region}")
    
    return speech_key, speech_region


def translate_speech_once(speech_key: str, speech_region: str, 
                          source_language: str = "en-US", 
                          target_language: str = "de"):
    """
    Simple one-shot speech translation.
    Listens for a single utterance and translates it.
    
    Args:
        speech_key: Azure Speech service key
        speech_region: Azure Speech service region
        source_language: Source language code (e.g., "en-US")
        target_language: Target language code (e.g., "de", "fr", "es")
    """
    print(f"\n🎯 One-shot Translation: {source_language} → {target_language}")
    print("-" * 50)
    
    # Create translation configuration
    translation_config = speechsdk.translation.SpeechTranslationConfig(
        subscription=speech_key,
        region=speech_region
    )
    
    # Set source language (what you speak)
    translation_config.speech_recognition_language = source_language
    
    # Add target language (what you want to translate to)
    translation_config.add_target_language(target_language)
    
    # Use default microphone
    audio_config = speechsdk.audio.AudioConfig(use_default_microphone=True)
    
    # Create translation recognizer
    translation_recognizer = speechsdk.translation.TranslationRecognizer(
        translation_config=translation_config,
        audio_config=audio_config
    )
    
    print(f"🎤 Speak something in {source_language}...")
    print("   (Waiting for speech...)")
    
    # Recognize once (blocks until speech is detected and processed)
    result = translation_recognizer.recognize_once()
    
    # Process result
    if result.reason == speechsdk.ResultReason.TranslatedSpeech:
        print(f"\n✅ RECOGNIZED ({source_language}): {result.text}")
        print(f"✅ TRANSLATED ({target_language}): {result.translations[target_language]}")
        return True
        
    elif result.reason == speechsdk.ResultReason.RecognizedSpeech:
        print(f"\n⚠️  RECOGNIZED (but not translated): {result.text}")
        return False
        
    elif result.reason == speechsdk.ResultReason.NoMatch:
        print(f"\n❌ NO MATCH: Speech could not be recognized")
        print(f"   Details: {result.no_match_details}")
        return False
        
    elif result.reason == speechsdk.ResultReason.Canceled:
        cancellation = result.cancellation_details
        print(f"\n❌ CANCELED: {cancellation.reason}")
        if cancellation.reason == speechsdk.CancellationReason.Error:
            print(f"   Error Code: {cancellation.error_code}")
            print(f"   Error Details: {cancellation.error_details}")
            print("\n   💡 Possible fixes:")
            print("      - Check if SPEECH_KEY is correct")
            print("      - Check if SPEECH_REGION is correct")
            print("      - Check your internet connection")
        return False


def translate_speech_continuous(speech_key: str, speech_region: str,
                                 source_language: str = "en-US",
                                 target_language: str = "de",
                                 duration_seconds: int = 30):
    """
    Continuous speech translation.
    Listens and translates continuously for a specified duration.
    
    Args:
        speech_key: Azure Speech service key
        speech_region: Azure Speech service region
        source_language: Source language code
        target_language: Target language code
        duration_seconds: How long to listen (in seconds)
    """
    print(f"\n🎯 Continuous Translation: {source_language} → {target_language}")
    print(f"   Duration: {duration_seconds} seconds")
    print("-" * 50)
    
    # Create translation configuration
    translation_config = speechsdk.translation.SpeechTranslationConfig(
        subscription=speech_key,
        region=speech_region
    )
    
    # Set source and target languages
    translation_config.speech_recognition_language = source_language
    translation_config.add_target_language(target_language)
    
    # Use default microphone
    audio_config = speechsdk.audio.AudioConfig(use_default_microphone=True)
    
    # Create translation recognizer
    translation_recognizer = speechsdk.translation.TranslationRecognizer(
        translation_config=translation_config,
        audio_config=audio_config
    )
    
    # Flag to track when to stop
    done = False
    
    def handle_recognizing(evt):
        """Handle intermediate recognition results."""
        if evt.result.reason == speechsdk.ResultReason.TranslatingSpeech:
            print(f"🔄 [Recognizing] {evt.result.text}")
            if target_language in evt.result.translations:
                print(f"   → {evt.result.translations[target_language]}")
    
    def handle_recognized(evt):
        """Handle final recognition results."""
        if evt.result.reason == speechsdk.ResultReason.TranslatedSpeech:
            print(f"\n✅ [FINAL] {evt.result.text}")
            if target_language in evt.result.translations:
                print(f"   → {evt.result.translations[target_language]}\n")
        elif evt.result.reason == speechsdk.ResultReason.NoMatch:
            print("⚠️  [No speech detected]")
    
    def handle_canceled(evt):
        """Handle cancellation events."""
        nonlocal done
        print(f"\n❌ CANCELED: {evt.reason}")
        if evt.reason == speechsdk.CancellationReason.Error:
            print(f"   Error: {evt.error_details}")
        done = True
    
    def handle_session_stopped(evt):
        """Handle session stopped events."""
        nonlocal done
        print("\n📍 Session stopped")
        done = True
    
    # Connect event handlers
    translation_recognizer.recognizing.connect(handle_recognizing)
    translation_recognizer.recognized.connect(handle_recognized)
    translation_recognizer.canceled.connect(handle_canceled)
    translation_recognizer.session_stopped.connect(handle_session_stopped)
    translation_recognizer.session_started.connect(
        lambda evt: print("📍 Session started - Start speaking!")
    )
    
    # Start continuous recognition
    print(f"🎤 Starting continuous translation...")
    print(f"   Press Ctrl+C to stop early\n")
    
    translation_recognizer.start_continuous_recognition()
    
    # Wait for the specified duration or until stopped
    try:
        start_time = time.time()
        while not done and (time.time() - start_time) < duration_seconds:
            time.sleep(0.5)
    except KeyboardInterrupt:
        print("\n\n⏹️  Stopping (user interrupted)...")
    
    # Stop recognition
    translation_recognizer.stop_continuous_recognition()
    print("✅ Translation session ended")


def translate_speech_to_speech(speech_key: str, speech_region: str,
                                source_language: str = "en-US",
                                target_language: str = "de"):
    """
    Speech-to-speech translation with synthesized audio output.
    Translates speech and speaks the translation.
    
    Args:
        speech_key: Azure Speech service key
        speech_region: Azure Speech service region
        source_language: Source language code
        target_language: Target language code
    """
    print(f"\n🎯 Speech-to-Speech Translation: {source_language} → {target_language}")
    print("-" * 50)
    
    # Voice mapping for different languages
    voice_map = {
        "de": "de-DE-KatjaNeural",
        "en": "en-US-AriaNeural",
        "es": "es-ES-ElviraNeural",
        "fr": "fr-FR-DeniseNeural",
        "it": "it-IT-ElsaNeural",
        "ja": "ja-JP-NanamiNeural",
        "ko": "ko-KR-SunHiNeural",
        "pt": "pt-BR-FranciscaNeural",
        "zh-Hans": "zh-CN-XiaoxiaoNeural",
        "ar": "ar-SA-ZariyahNeural",
        "ru": "ru-RU-SvetlanaNeural",
    }
    
    # Create translation configuration
    translation_config = speechsdk.translation.SpeechTranslationConfig(
        subscription=speech_key,
        region=speech_region
    )
    
    # Set source and target languages
    translation_config.speech_recognition_language = source_language
    translation_config.add_target_language(target_language)
    
    # Set voice for synthesis (optional - enables audio output)
    if target_language in voice_map:
        translation_config.voice_name = voice_map[target_language]
        print(f"🔊 Using voice: {voice_map[target_language]}")
    else:
        print(f"⚠️  No voice mapping for {target_language}, audio output disabled")
    
    # Use default microphone
    audio_config = speechsdk.audio.AudioConfig(use_default_microphone=True)
    
    # Create translation recognizer
    translation_recognizer = speechsdk.translation.TranslationRecognizer(
        translation_config=translation_config,
        audio_config=audio_config
    )
    
    # Handle synthesis events (when translation is spoken)
    def handle_synthesizing(evt):
        audio_length = len(evt.result.audio)
        if audio_length > 0:
            print(f"🔊 Audio synthesized: {audio_length} bytes")
            # You could save to file here:
            # with open('translation_output.wav', 'wb') as f:
            #     f.write(evt.result.audio)
        else:
            print("🔊 Synthesis complete")
    
    translation_recognizer.synthesizing.connect(handle_synthesizing)
    
    print(f"🎤 Speak something in {source_language}...")
    
    # Recognize once
    result = translation_recognizer.recognize_once()
    
    if result.reason == speechsdk.ResultReason.TranslatedSpeech:
        print(f"\n✅ RECOGNIZED: {result.text}")
        print(f"✅ TRANSLATED: {result.translations[target_language]}")
        print("🔊 Translation was spoken (if voice was configured)")
        return True
    else:
        print(f"❌ Translation failed: {result.reason}")
        return False


def main():
    """Main entry point for testing."""
    print("=" * 60)
    print("🌍 LiveT Speech SDK Translation Test")
    print("=" * 60)
    
    # Check environment variables
    speech_key, speech_region = check_environment()
    if not speech_key or not speech_region:
        print("\n" + "=" * 60)
        print("📋 SETUP INSTRUCTIONS")
        print("=" * 60)
        print("""
1. Create an Azure Speech Service:
   - Go to: https://portal.azure.com
   - Search for "Speech" in the marketplace
   - Create a new Speech resource
   - Choose your subscription and resource group
   - Select a region (e.g., westeurope)
   - Select pricing tier (S0 for production, F0 for free tier)

2. Get your credentials:
   - Go to your Speech resource
   - Click on "Keys and Endpoint"
   - Copy Key 1 and Location/Region

3. Set environment variables:
   export SPEECH_KEY="your-key-here"
   export SPEECH_REGION="westeurope"

4. Run this script again:
   python test_speech_translation.py
        """)
        return
    
    print("\n" + "=" * 60)
    print("🧪 SELECT TEST MODE")
    print("=" * 60)
    print("""
1. One-shot translation (single utterance)
2. Continuous translation (listen for 30 seconds)
3. Speech-to-speech translation (with audio output)
4. Test bidirectional translation (English ↔ German)
5. Exit
    """)
    
    try:
        choice = input("Enter your choice (1-5): ").strip()
        
        if choice == "1":
            source = input("Source language (default: en-US): ").strip() or "en-US"
            target = input("Target language (default: de): ").strip() or "de"
            translate_speech_once(speech_key, speech_region, source, target)
            
        elif choice == "2":
            source = input("Source language (default: en-US): ").strip() or "en-US"
            target = input("Target language (default: de): ").strip() or "de"
            duration = int(input("Duration in seconds (default: 30): ").strip() or "30")
            translate_speech_continuous(speech_key, speech_region, source, target, duration)
            
        elif choice == "3":
            source = input("Source language (default: en-US): ").strip() or "en-US"
            target = input("Target language (default: de): ").strip() or "de"
            translate_speech_to_speech(speech_key, speech_region, source, target)
            
        elif choice == "4":
            print("\n--- Test 1: English → German ---")
            translate_speech_once(speech_key, speech_region, "en-US", "de")
            
            input("\nPress Enter to continue with German → English...")
            
            print("\n--- Test 2: German → English ---")
            translate_speech_once(speech_key, speech_region, "de-DE", "en")
            
        elif choice == "5":
            print("👋 Goodbye!")
            return
            
        else:
            print("❌ Invalid choice")
            
    except KeyboardInterrupt:
        print("\n\n👋 Test interrupted")
    except Exception as e:
        print(f"\n❌ Error: {e}")


if __name__ == "__main__":
    main()
