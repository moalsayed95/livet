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
        # Use a clear voice optimized for translation
        return os.environ.get("AZURE_OPENAI_REALTIME_VOICE_CHOICE", "nova")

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
    def default_source_language(self) -> str:
        return os.environ.get("DEFAULT_SOURCE_LANGUAGE", "en")

    @property
    def default_target_language(self) -> str:
        return os.environ.get("DEFAULT_TARGET_LANGUAGE", "de")

    @property
    def supported_languages(self) -> list:
        """Supported language codes for translation."""
        return ["en", "de", "es", "fr", "it", "pt", "ru", "ja", "ko", "zh"]

    # Logging Settings
    @property
    def log_level(self) -> str:
        return os.environ.get("LOG_LEVEL", "INFO")

    @property
    def enable_debug_logging(self) -> bool:
        return os.environ.get("ENABLE_DEBUG_LOGGING", "false").lower() == "true"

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