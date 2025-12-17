"""
WebSocket handler for Speech SDK translation.
Handles push-to-talk audio streaming from frontend.
"""

import asyncio
import base64
import json
import logging
import time
from typing import Optional

from aiohttp import web, WSMsgType

from .translator import SpeechSDKTranslator, TranslationResult

logger = logging.getLogger("livet.speech_sdk.handler")


class SpeechSDKHandler:
    """
    WebSocket handler for Speech SDK translation.
    Implements push-to-talk model where frontend sends audio chunks
    and receives translation results with timing metrics.
    """

    def __init__(self, speech_key: str, speech_region: str):
        """
        Initialize the handler.
        
        Args:
            speech_key: Azure Speech service subscription key
            speech_region: Azure Speech service region
        """
        self.speech_key = speech_key
        self.speech_region = speech_region
        logger.info("SpeechSDKHandler initialized")

    async def websocket_handler(self, request: web.Request) -> web.WebSocketResponse:
        """
        Handle WebSocket connections for Speech SDK translation.
        
        Protocol:
        - Client sends: {"type": "config", "native": "en", "target": "de"}
        - Client sends: {"type": "audio_start"}
        - Client sends: {"type": "audio_data", "audio": "<base64 PCM16>"}
        - Client sends: {"type": "audio_end"}
        - Server responds: {"type": "translation", "result": {...}, "metrics": {...}}
        """
        ws = web.WebSocketResponse()
        await ws.prepare(request)
        
        # Extract language parameters from query string (fallback)
        native_lang = request.query.get('native', 'en')
        target_lang = request.query.get('target', 'de')
        
        logger.info(f"🎤 New Speech SDK session - Native: {native_lang}, Target: {target_lang}")
        
        # Create translator for this session
        translator = SpeechSDKTranslator(self.speech_key, self.speech_region)
        
        # Audio buffer for collecting chunks
        audio_buffer = bytearray()
        is_recording = False
        recording_start_time: Optional[float] = None
        
        try:
            # Send session ready message
            await ws.send_json({
                "type": "session.ready",
                "native": native_lang,
                "target": target_lang,
                "message": "Speech SDK translation ready"
            })
            
            async for msg in ws:
                if msg.type == WSMsgType.TEXT:
                    try:
                        data = json.loads(msg.data)
                        msg_type = data.get("type", "")
                        
                        logger.debug(f"📥 Received: {msg_type}")
                        
                        if msg_type == "config":
                            # Update language configuration
                            native_lang = data.get("native", native_lang)
                            target_lang = data.get("target", target_lang)
                            logger.info(f"🌍 Config updated: {native_lang} -> {target_lang}")
                            await ws.send_json({
                                "type": "config.updated",
                                "native": native_lang,
                                "target": target_lang
                            })
                            
                        elif msg_type == "audio_start":
                            # Start collecting audio
                            audio_buffer.clear()
                            is_recording = True
                            recording_start_time = time.perf_counter()
                            logger.info("🎙️ Recording started")
                            await ws.send_json({
                                "type": "recording.started"
                            })
                            
                        elif msg_type == "audio_data":
                            # Append audio chunk
                            if is_recording and "audio" in data:
                                audio_bytes = base64.b64decode(data["audio"])
                                audio_buffer.extend(audio_bytes)
                                logger.debug(f"📊 Audio chunk received: {len(audio_bytes)} bytes, total: {len(audio_buffer)} bytes")
                                
                        elif msg_type == "audio_end":
                            # Stop recording and translate
                            is_recording = False
                            recording_duration = 0
                            if recording_start_time:
                                recording_duration = (time.perf_counter() - recording_start_time) * 1000
                            
                            logger.info(f"⏹️ Recording ended - {len(audio_buffer)} bytes, {recording_duration:.0f}ms")
                            
                            if len(audio_buffer) > 0:
                                # Send processing status
                                await ws.send_json({
                                    "type": "translation.processing",
                                    "audio_size": len(audio_buffer),
                                    "recording_duration_ms": recording_duration
                                })
                                
                                # Perform translation
                                result = await translator.translate_audio(
                                    audio_data=bytes(audio_buffer),
                                    source_language=native_lang,
                                    target_language=target_lang,
                                    synthesize_audio=True
                                )
                                
                                # Send result
                                response = {
                                    "type": "translation.result",
                                    "success": result.success,
                                    "recognized_text": result.recognized_text,
                                    "translated_text": result.translated_text,
                                    "source_language": result.source_language,
                                    "target_language": result.target_language,
                                    "metrics": {
                                        "recording_duration_ms": recording_duration,
                                        "recognition_time_ms": result.recognition_time_ms,
                                        "translation_time_ms": result.translation_time_ms,
                                        "synthesis_time_ms": result.synthesis_time_ms,
                                        "total_time_ms": result.total_time_ms
                                    }
                                }
                                
                                # Include audio if available
                                if result.audio_data:
                                    response["audio"] = base64.b64encode(result.audio_data).decode('utf-8')
                                    response["audio_format"] = "wav"
                                
                                if result.error:
                                    response["error"] = result.error
                                
                                await ws.send_json(response)
                                logger.info(f"✅ Translation sent: success={result.success}, total_time={result.total_time_ms:.0f}ms")
                            else:
                                await ws.send_json({
                                    "type": "translation.result",
                                    "success": False,
                                    "error": "No audio data received"
                                })
                            
                            # Clear buffer
                            audio_buffer.clear()
                            recording_start_time = None
                            
                        elif msg_type == "ping":
                            await ws.send_json({"type": "pong"})
                            
                    except json.JSONDecodeError as e:
                        logger.error(f"Invalid JSON: {e}")
                        await ws.send_json({
                            "type": "error",
                            "error": "Invalid JSON message"
                        })
                        
                elif msg.type == WSMsgType.ERROR:
                    logger.error(f"WebSocket error: {ws.exception()}")
                    break
                    
        except Exception as e:
            logger.exception(f"Session error: {e}")
        finally:
            logger.info("🔌 Speech SDK session ended")
            
        return ws

    def attach_to_app(self, app: web.Application, path: str = "/translate-sdk"):
        """Attach the WebSocket handler to the application."""
        app.router.add_get(path, self.websocket_handler)
        logger.info(f"Speech SDK endpoint attached at {path}")
