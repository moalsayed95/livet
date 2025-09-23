"""
Real-time translation middleware for LiveT.
Adapted from Zalanko's RTMiddleTier for translation-specific functionality.
"""

import asyncio
import json
import logging
from enum import Enum
from typing import Any, Callable, Optional

import aiohttp
from aiohttp import web
from azure.core.credentials import AzureKeyCredential
from azure.identity import DefaultAzureCredential, get_bearer_token_provider

logger = logging.getLogger("livet.rtmt")


class ToolResultDirection(Enum):
    TO_SERVER = 1
    TO_CLIENT = 2


class ToolResult:
    text: str
    destination: ToolResultDirection

    def __init__(self, text: str, destination: ToolResultDirection):
        self.text = text
        self.destination = destination

    def to_text(self) -> str:
        if self.text is None:
            return ""
        return self.text if type(self.text) == str else json.dumps(self.text)


class Tool:
    target: Callable[..., ToolResult]
    schema: Any

    def __init__(self, target: Any, schema: Any):
        self.target = target
        self.schema = schema


class RTToolCall:
    tool_call_id: str
    previous_id: str

    def __init__(self, tool_call_id: str, previous_id: str):
        self.tool_call_id = tool_call_id
        self.previous_id = previous_id


class TranslationMiddleTier:
    """
    Real-time translation middleware tier.
    Handles WebSocket communication with Azure OpenAI Realtime API for translation.
    """

    endpoint: str
    deployment: str
    key: Optional[str] = None

    # Tools for future extensibility (dictionary, cultural context, etc.)
    tools: dict[str, Tool] = {}

    # Server-enforced configuration optimized for translation
    model: Optional[str] = None
    system_message: Optional[str] = None
    temperature: Optional[float] = None
    max_tokens: Optional[int] = None
    disable_audio: Optional[bool] = None
    voice_choice: Optional[str] = None
    api_version: str = "2024-10-01-preview"
    _tools_pending = {}
    _token_provider = None

    # Language configuration
    source_language: str = "en"
    target_language: str = "de"
    source_language_name: str = "English"
    target_language_name: str = "German"
    base_system_message: Optional[str] = None

    def __init__(self, endpoint: str, deployment: str, credentials: AzureKeyCredential | DefaultAzureCredential, voice_choice: Optional[str] = None):
        self.endpoint = endpoint
        self.deployment = deployment
        self.voice_choice = voice_choice
        if voice_choice is not None:
            logger.info("Translation voice choice set to %s", voice_choice)
        if isinstance(credentials, AzureKeyCredential):
            self.key = credentials.key
        else:
            self._token_provider = get_bearer_token_provider(credentials, "https://cognitiveservices.azure.com/.default")
            self._token_provider()  # Warm up during startup

    def update_language_configuration(self, source_lang: str, target_lang: str, source_name: str, target_name: str):
        """Update language configuration and regenerate system message."""
        self.source_language = source_lang
        self.target_language = target_lang
        self.source_language_name = source_name
        self.target_language_name = target_name

        # Update system message with new languages
        if self.base_system_message:
            self.system_message = self.base_system_message.replace(
                "{source_language}", self.source_language_name
            ).replace(
                "{target_language}", self.target_language_name
            )
            logger.info(f"Updated system message with languages: {source_name} <-> {target_name}")
            logger.debug(f"System message preview: {self.system_message[:200]}...")

        logger.info(f"Updated language configuration: {source_name} <-> {target_name}")

    def set_base_system_message(self, message: str):
        """Set the base system message template with language placeholders."""
        self.base_system_message = message
        self.update_language_configuration(
            self.source_language,
            self.target_language,
            self.source_language_name,
            self.target_language_name
        )

    async def _process_message_to_client(self, msg: str, client_ws: web.WebSocketResponse, server_ws: web.WebSocketResponse) -> Optional[str]:
        """Process messages from Azure OpenAI to client."""
        message = json.loads(msg.data)
        updated_message = msg.data

        if message is not None:
            match message["type"]:
                case "session.created":
                    session = message["session"]
                    session["instructions"] = ""
                    session["tools"] = []
                    session["voice"] = self.voice_choice
                    session["tool_choice"] = "none"  # Start with no tools for pure translation
                    session["max_response_output_tokens"] = None
                    updated_message = json.dumps(message)

                case "response.output_item.added":
                    if "item" in message and message["item"]["type"] == "function_call":
                        updated_message = None

                case "conversation.item.created":
                    if "item" in message and message["item"]["type"] == "function_call":
                        item = message["item"]
                        if item["call_id"] not in self._tools_pending:
                            self._tools_pending[item["call_id"]] = RTToolCall(item["call_id"], message["previous_item_id"])
                        updated_message = None
                    elif "item" in message and message["item"]["type"] == "function_call_output":
                        updated_message = None

                case "response.function_call_arguments.delta":
                    updated_message = None

                case "response.function_call_arguments.done":
                    updated_message = None

                case "response.output_item.done":
                    if "item" in message and message["item"]["type"] == "function_call":
                        item = message["item"]
                        tool_call = self._tools_pending[message["item"]["call_id"]]
                        tool = self.tools[item["name"]]
                        args = item["arguments"]

                        result = await tool.target(json.loads(args))

                        await server_ws.send_json({
                            "type": "conversation.item.create",
                            "item": {
                                "type": "function_call_output",
                                "call_id": item["call_id"],
                                "output": result.to_text()
                            }
                        })
                        if result.destination == ToolResultDirection.TO_CLIENT:
                            await client_ws.send_json({
                                "type": "extension.middle_tier_tool_response",
                                "previous_item_id": tool_call.previous_id,
                                "tool_name": item["name"],
                                "tool_result": result.to_text()
                            })
                        updated_message = None

                case "response.done":
                    if len(self._tools_pending) > 0:
                        self._tools_pending.clear()
                        await server_ws.send_json({
                            "type": "response.create"
                        })
                    if "response" in message and "output" in message["response"]:
                        message["response"]["output"] = [
                            o for o in message["response"]["output"]
                            if o.get("type") != "function_call"]
                        updated_message = json.dumps(message)

        return updated_message

    async def _process_message_to_server(self, msg: str, ws: web.WebSocketResponse) -> Optional[str]:
        """Process messages from client to Azure OpenAI."""
        message = json.loads(msg.data)
        updated_message = msg.data
        if message is not None:
            match message["type"]:
                case "language.configure":
                    # Handle language configuration from client
                    self.update_language_configuration(
                        message.get("sourceLanguage", "en"),
                        message.get("targetLanguage", "de"),
                        message.get("sourceLanguageName", "English"),
                        message.get("targetLanguageName", "German")
                    )

                    # Create a session update message with the configured language instructions
                    # and return it to be sent to Azure OpenAI
                    session_update = {
                        "type": "session.update",
                        "session": {
                            "instructions": self.system_message,
                            "voice": self.voice_choice,
                            "temperature": self.temperature or 0.3,
                            "max_response_output_tokens": self.max_tokens or 800,
                            "tool_choice": "auto" if len(self.tools) > 0 else "none",
                            "tools": [tool.schema for tool in self.tools.values()]
                        }
                    }
                    return json.dumps(session_update)

                case "session.update":
                    session = message["session"]
                    if self.system_message is not None:
                        session["instructions"] = self.system_message
                        logger.info(f"Setting session instructions for {self.source_language_name} <-> {self.target_language_name}")
                        logger.debug(f"Instructions preview: {self.system_message[:150]}...")
                    if self.temperature is not None:
                        session["temperature"] = self.temperature
                    if self.max_tokens is not None:
                        session["max_response_output_tokens"] = self.max_tokens
                    if self.disable_audio is not None:
                        session["disable_audio"] = self.disable_audio
                    if self.voice_choice is not None:
                        session["voice"] = self.voice_choice
                    session["tool_choice"] = "auto" if len(self.tools) > 0 else "none"
                    session["tools"] = [tool.schema for tool in self.tools.values()]
                    updated_message = json.dumps(message)

        return updated_message

    async def _forward_messages(self, ws: web.WebSocketResponse):
        """Forward messages between client and Azure OpenAI."""
        async with aiohttp.ClientSession(base_url=self.endpoint) as session:
            params = {"api-version": self.api_version, "deployment": self.deployment}
            headers = {}
            if "x-ms-client-request-id" in ws.headers:
                headers["x-ms-client-request-id"] = ws.headers["x-ms-client-request-id"]
            if self.key is not None:
                headers = {"api-key": self.key}
            else:
                headers = {"Authorization": f"Bearer {self._token_provider()}"}

            async with session.ws_connect("/openai/realtime", headers=headers, params=params) as target_ws:
                async def from_client_to_server():
                    async for msg in ws:
                        if msg.type == aiohttp.WSMsgType.TEXT:
                            new_msg = await self._process_message_to_server(msg, ws)
                            if new_msg is not None:
                                await target_ws.send_str(new_msg)
                        else:
                            logger.warning("Unexpected message type: %s", msg.type)

                    # Close target connection when client disconnects
                    if target_ws:
                        logger.info("Closing Azure OpenAI realtime connection")
                        await target_ws.close()

                async def from_server_to_client():
                    async for msg in target_ws:
                        if msg.type == aiohttp.WSMsgType.TEXT:
                            new_msg = await self._process_message_to_client(msg, ws, target_ws)
                            if new_msg is not None:
                                await ws.send_str(new_msg)
                        else:
                            logger.warning("Unexpected message type: %s", msg.type)

                try:
                    await asyncio.gather(from_client_to_server(), from_server_to_client())
                except ConnectionResetError:
                    # Ignore errors from client disconnect
                    logger.info("Client disconnected from translation session")
                except Exception as e:
                    logger.error("Error in translation session: %s", e)

    async def _websocket_handler(self, request: web.Request):
        """Handle WebSocket connections for translation."""
        ws = web.WebSocketResponse()
        await ws.prepare(request)

        logger.info("New translation session started")
        try:
            await self._forward_messages(ws)
        except Exception as e:
            logger.error("Translation session error: %s", e)
        finally:
            logger.info("Translation session ended")

        return ws

    def attach_to_app(self, app, path):
        """Attach the translation WebSocket handler to the app."""
        app.router.add_get(path, self._websocket_handler)
        logger.info("Translation endpoint attached at %s", path)