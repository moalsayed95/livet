"""
Core Speech SDK translation logic for LiveT.
Handles speech-to-speech translation using Azure Cognitive Services.
"""

import asyncio
import base64
import logging
import time
from typing import Optional, Callable, Dict, Any
from dataclasses import dataclass

import azure.cognitiveservices.speech as speechsdk

logger = logging.getLogger("livet.speech_sdk.translator")


# Language code mappings: frontend code -> Speech SDK recognition code
LANGUAGE_TO_RECOGNITION_CODE = {
    "en": "en-US",
    "de": "de-DE",
    "es": "es-ES",
    "fr": "fr-FR",
    "it": "it-IT",
    "pt": "pt-BR",
    "ru": "ru-RU",
    "ja": "ja-JP",
    "ko": "ko-KR",
    "zh": "zh-CN",
    "nl": "nl-NL",
    "pl": "pl-PL",
    "ar": "ar-SA",
    "hi": "hi-IN",
    "tr": "tr-TR",
    "sv": "sv-SE",
    "da": "da-DK",
    "no": "nb-NO",
    "fi": "fi-FI",
    "el": "el-GR",
    "he": "he-IL",
    "th": "th-TH",
    "vi": "vi-VN",
    "id": "id-ID",
    "ms": "ms-MY",
    "cs": "cs-CZ",
    "hu": "hu-HU",
    "ro": "ro-RO",
    "uk": "uk-UA",
    "bg": "bg-BG",
}

# Language code mappings: frontend code -> Speech SDK translation target code
LANGUAGE_TO_TRANSLATION_CODE = {
    "en": "en",
    "de": "de",
    "es": "es",
    "fr": "fr",
    "it": "it",
    "pt": "pt",
    "ru": "ru",
    "ja": "ja",
    "ko": "ko",
    "zh": "zh-Hans",
    "nl": "nl",
    "pl": "pl",
    "ar": "ar",
    "hi": "hi",
    "tr": "tr",
    "sv": "sv",
    "da": "da",
    "no": "nb",
    "fi": "fi",
    "el": "el",
    "he": "he",
    "th": "th",
    "vi": "vi",
    "id": "id",
    "ms": "ms",
    "cs": "cs",
    "hu": "hu",
    "ro": "ro",
    "uk": "uk",
    "bg": "bg",
}

# Voice mapping for TTS synthesis
VOICE_MAP = {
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
    "nl": "nl-NL-ColetteNeural",
    "pl": "pl-PL-AgnieszkaNeural",
    "hi": "hi-IN-SwaraNeural",
    "tr": "tr-TR-EmelNeural",
    "sv": "sv-SE-SofieNeural",
    "da": "da-DK-ChristelNeural",
    "nb": "nb-NO-PernilleNeural",
    "fi": "fi-FI-NooraNeural",
    "el": "el-GR-AthinaNeural",
    "he": "he-IL-HilaNeural",
    "th": "th-TH-PremwadeeNeural",
    "vi": "vi-VN-HoaiMyNeural",
    "id": "id-ID-GadisNeural",
    "ms": "ms-MY-YasminNeural",
    "cs": "cs-CZ-VlastaNeural",
    "hu": "hu-HU-NoemiNeural",
    "ro": "ro-RO-AlinaNeural",
    "uk": "uk-UA-PolinaNeural",
    "bg": "bg-BG-KalinaNeural",
}


@dataclass
class TranslationResult:
    """Result of a translation operation."""
    success: bool
    recognized_text: str = ""
    translated_text: str = ""
    source_language: str = ""
    target_language: str = ""
    audio_data: Optional[bytes] = None
    error: Optional[str] = None
    # Timing metrics (in milliseconds)
    recognition_time_ms: float = 0
    translation_time_ms: float = 0
    synthesis_time_ms: float = 0
    total_time_ms: float = 0


class SpeechSDKTranslator:
    """
    Handles speech translation using Azure Speech SDK.
    Supports push-to-talk model with audio streaming.
    """

    def __init__(self, speech_key: str, speech_region: str):
        """
        Initialize the translator.
        
        Args:
            speech_key: Azure Speech service subscription key
            speech_region: Azure Speech service region
        """
        self.speech_key = speech_key
        self.speech_region = speech_region
        self._recognizer: Optional[speechsdk.translation.TranslationRecognizer] = None
        self._push_stream: Optional[speechsdk.audio.PushAudioInputStream] = None
        self._is_active = False
        
        logger.info(f"SpeechSDKTranslator initialized for region: {speech_region}")

    def get_recognition_language(self, lang_code: str) -> str:
        """Convert frontend language code to Speech SDK recognition code."""
        return LANGUAGE_TO_RECOGNITION_CODE.get(lang_code, f"{lang_code}-{lang_code.upper()}")

    def get_translation_language(self, lang_code: str) -> str:
        """Convert frontend language code to Speech SDK translation code."""
        return LANGUAGE_TO_TRANSLATION_CODE.get(lang_code, lang_code)

    def get_voice_name(self, lang_code: str) -> Optional[str]:
        """Get the voice name for a language."""
        return VOICE_MAP.get(lang_code)

    async def translate_audio(
        self,
        audio_data: bytes,
        source_language: str,
        target_language: str,
        synthesize_audio: bool = True
    ) -> TranslationResult:
        """
        Translate audio data from source to target language.
        
        Args:
            audio_data: Raw PCM16 audio bytes (16kHz, mono)
            source_language: Source language code (e.g., "en")
            target_language: Target language code (e.g., "de")
            synthesize_audio: Whether to synthesize translated audio
            
        Returns:
            TranslationResult with translation and timing metrics
        """
        start_time = time.perf_counter()
        recognition_start = start_time
        
        try:
            # Create translation config
            translation_config = speechsdk.translation.SpeechTranslationConfig(
                subscription=self.speech_key,
                region=self.speech_region
            )
            
            # Set languages
            recognition_lang = self.get_recognition_language(source_language)
            translation_lang = self.get_translation_language(target_language)
            
            translation_config.speech_recognition_language = recognition_lang
            translation_config.add_target_language(translation_lang)
            
            # Set voice for synthesis if requested
            voice_name = self.get_voice_name(translation_lang)
            if synthesize_audio and voice_name:
                translation_config.voice_name = voice_name
                logger.debug(f"Using voice: {voice_name}")
            
            # Create push stream for audio input
            stream_format = speechsdk.audio.AudioStreamFormat(
                samples_per_second=16000,
                bits_per_sample=16,
                channels=1
            )
            push_stream = speechsdk.audio.PushAudioInputStream(stream_format)
            audio_config = speechsdk.audio.AudioConfig(stream=push_stream)
            
            # Create recognizer
            recognizer = speechsdk.translation.TranslationRecognizer(
                translation_config=translation_config,
                audio_config=audio_config
            )
            
            # Capture synthesized audio
            synthesized_audio = bytearray()
            
            def handle_synthesizing(evt):
                if evt.result.audio and len(evt.result.audio) > 0:
                    synthesized_audio.extend(evt.result.audio)
            
            if synthesize_audio:
                recognizer.synthesizing.connect(handle_synthesizing)
            
            # Push audio data and close stream
            push_stream.write(audio_data)
            push_stream.close()
            
            recognition_end = time.perf_counter()
            recognition_time = (recognition_end - recognition_start) * 1000
            
            # Perform recognition (run in executor to not block)
            translation_start = time.perf_counter()
            loop = asyncio.get_event_loop()
            result = await loop.run_in_executor(None, recognizer.recognize_once)
            translation_end = time.perf_counter()
            translation_time = (translation_end - translation_start) * 1000
            
            # Process result
            if result.reason == speechsdk.ResultReason.TranslatedSpeech:
                translated_text = result.translations.get(translation_lang, "")
                
                synthesis_time = 0
                audio_bytes = None
                if synthesized_audio:
                    synthesis_time = (time.perf_counter() - translation_end) * 1000
                    audio_bytes = bytes(synthesized_audio)
                
                total_time = (time.perf_counter() - start_time) * 1000
                
                logger.info(f"Translation successful: '{result.text}' -> '{translated_text}'")
                logger.info(f"Timing: recognition={recognition_time:.0f}ms, translation={translation_time:.0f}ms, total={total_time:.0f}ms")
                
                return TranslationResult(
                    success=True,
                    recognized_text=result.text,
                    translated_text=translated_text,
                    source_language=source_language,
                    target_language=target_language,
                    audio_data=audio_bytes,
                    recognition_time_ms=recognition_time,
                    translation_time_ms=translation_time,
                    synthesis_time_ms=synthesis_time,
                    total_time_ms=total_time
                )
                
            elif result.reason == speechsdk.ResultReason.NoMatch:
                logger.warning("No speech recognized in audio")
                return TranslationResult(
                    success=False,
                    error="No speech detected",
                    total_time_ms=(time.perf_counter() - start_time) * 1000
                )
                
            elif result.reason == speechsdk.ResultReason.Canceled:
                cancellation = result.cancellation_details
                error_msg = f"Canceled: {cancellation.reason}"
                if cancellation.reason == speechsdk.CancellationReason.Error:
                    error_msg = f"Error: {cancellation.error_details}"
                logger.error(error_msg)
                return TranslationResult(
                    success=False,
                    error=error_msg,
                    total_time_ms=(time.perf_counter() - start_time) * 1000
                )
            else:
                return TranslationResult(
                    success=False,
                    error=f"Unexpected result: {result.reason}",
                    total_time_ms=(time.perf_counter() - start_time) * 1000
                )
                
        except Exception as e:
            logger.exception(f"Translation error: {e}")
            return TranslationResult(
                success=False,
                error=str(e),
                total_time_ms=(time.perf_counter() - start_time) * 1000
            )
