"""
Configuration management for LiveT translation backend.
Centralizes all environment variables and provides validation.
"""

import os
from typing import Optional
from dotenv import load_dotenv


class Settings:
    """Application settings with validation and defaults."""

    def __init__(self):
        # Load environment variables
        if not os.environ.get("RUNNING_IN_PRODUCTION"):
            load_dotenv(override=True)

        self._validate_required_settings()

    # Azure OpenAI Settings
    @property
    def azure_openai_endpoint(self) -> str:
        return self._get_required("AZURE_OPENAI_ENDPOINT")

    @property
    def azure_openai_api_key(self) -> Optional[str]:
        return os.environ.get("AZURE_OPENAI_API_KEY")

    @property
    def azure_openai_realtime_deployment(self) -> str:
        return self._get_required("AZURE_OPENAI_REALTIME_DEPLOYMENT")

    @property
    def azure_openai_api_version(self) -> str:
        return os.environ.get("AZURE_OPENAI_API_VERSION", "2024-10-01-preview")

    @property
    def azure_openai_voice_choice(self) -> str:
        # Valid voices: alloy, ash, ballad, coral, echo, sage, shimmer, verse
        return os.environ.get("AZURE_OPENAI_REALTIME_VOICE_CHOICE", "alloy")

    # Azure Speech SDK Settings
    @property
    def speech_key(self) -> Optional[str]:
        """Azure Speech service subscription key."""
        return os.environ.get("SPEECH_KEY")

    @property
    def speech_region(self) -> Optional[str]:
        """Azure Speech service region."""
        return os.environ.get("SPEECH_REGION")

    @property
    def speech_sdk_enabled(self) -> bool:
        """Check if Speech SDK is configured and enabled."""
        return bool(self.speech_key and self.speech_region)

    # Azure Tenant Settings
    @property
    def azure_tenant_id(self) -> Optional[str]:
        return os.environ.get("AZURE_TENANT_ID")

    # Server Settings
    @property
    def server_host(self) -> str:
        return os.environ.get("SERVER_HOST", "localhost")

    @property
    def server_port(self) -> int:
        return int(os.environ.get("SERVER_PORT", "8766"))

    @property
    def max_request_size_mb(self) -> int:
        return int(os.environ.get("MAX_REQUEST_SIZE_MB", "16"))

    # Translation Settings
    @property
    def supported_languages(self) -> dict:
        """
        Supported languages with full names for translation.
        Key: language code, Value: full language name
        """
        return {
            "en": "English",
            "de": "German",
            "es": "Spanish",
            "fr": "French",
            "it": "Italian",
            "pt": "Portuguese",
            "ru": "Russian",
            "ja": "Japanese",
            "ko": "Korean",
            "zh": "Chinese (Mandarin)",
            "nl": "Dutch",
            "pl": "Polish",
            "ar": "Arabic",
            "hi": "Hindi",
            "tr": "Turkish",
            "sv": "Swedish",
            "da": "Danish",
            "no": "Norwegian",
            "fi": "Finnish",
            "el": "Greek",
            "he": "Hebrew",
            "th": "Thai",
            "vi": "Vietnamese",
            "id": "Indonesian",
            "ms": "Malay",
            "cs": "Czech",
            "hu": "Hungarian",
            "ro": "Romanian",
            "uk": "Ukrainian",
            "bg": "Bulgarian"
        }
    
    def get_language_name(self, code: str) -> str:
        """Get the full language name from code."""
        return self.supported_languages.get(code, code)

    # Logging Settings
    @property
    def log_level(self) -> str:
        # Default to DEBUG for troubleshooting
        return os.environ.get("LOG_LEVEL", "DEBUG")

    @property
    def enable_debug_logging(self) -> bool:
        # Enable debug by default for troubleshooting
        return os.environ.get("ENABLE_DEBUG_LOGGING", "true").lower() == "true"

    def _get_required(self, key: str) -> str:
        """Get required environment variable or raise error."""
        value = os.environ.get(key)
        if not value:
            raise ValueError(f"Required environment variable {key} is not set")
        return value

    def _validate_required_settings(self) -> None:
        """Validate that all required settings are present."""
        required_settings = [
            "AZURE_OPENAI_ENDPOINT",
            "AZURE_OPENAI_REALTIME_DEPLOYMENT"
        ]

        missing_settings = []
        for setting in required_settings:
            if not os.environ.get(setting):
                missing_settings.append(setting)

        if missing_settings:
            raise ValueError(f"Missing required environment variables: {', '.join(missing_settings)}")

        # Validate that either API key or tenant ID is provided for authentication
        api_key = os.environ.get("AZURE_OPENAI_API_KEY")
        tenant_id = os.environ.get("AZURE_TENANT_ID")

        if not api_key and not tenant_id:
            raise ValueError("Either AZURE_OPENAI_API_KEY or AZURE_TENANT_ID must be provided for authentication")


# Global settings instance
settings = Settings()