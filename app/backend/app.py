"""
LiveT Real-time Translation Backend Application.
Provides seamless bidirectional translation via Azure OpenAI Realtime API
and Azure Speech SDK.
"""

import signal
import sys
from aiohttp import web
from aiohttp_cors import setup as cors_setup, ResourceOptions
from azure.core.credentials import AzureKeyCredential
from azure.identity import AzureDeveloperCliCredential, DefaultAzureCredential

from config.settings import settings
from utils.logger import setup_logging, get_logger, set_request_id
from prompts.translation_prompts import TRANSLATION_SYSTEM_MESSAGE
from rtmt import TranslationMiddleTier


# Setup logging first
setup_logging(settings.log_level, settings.enable_debug_logging)
logger = get_logger(__name__)


async def create_app() -> web.Application:
    """
    Create and configure the aiohttp application.

    Returns:
        Configured aiohttp application

    Raises:
        ConfigurationError: If required configuration is missing
    """
    try:
        logger.info("Starting LiveT translation backend")

        # Create application with proper configuration
        app = web.Application(
            client_max_size=settings.max_request_size_mb * 1024 * 1024,
            middlewares=[request_logging_middleware, error_handling_middleware]
        )

        # Setup credentials
        credentials = _setup_credentials()

        # Setup translation middleware
        translation_middleware = _setup_translation_middleware(credentials)

        # Attach translation endpoint
        translation_middleware.attach_to_app(app, "/translate")

        # Setup Speech SDK endpoint if configured
        _setup_speech_sdk(app)

        # Setup health check routes
        _setup_routes(app)
        
        # Setup CORS - must be done AFTER routes are added
        _setup_cors(app)

        logger.info("LiveT translation backend created successfully")
        logger.info("OpenAI Realtime endpoint available at /translate")
        if settings.speech_sdk_enabled:
            logger.info("Speech SDK endpoint available at /translate-sdk")
        logger.info("Health check available at /health")
        return app

    except Exception as e:
        logger.error(f"Failed to create application: {e}")
        raise


def _setup_cors(app: web.Application) -> None:
    """Setup CORS configuration for all routes."""
    cors = cors_setup(app, defaults={
        "*": ResourceOptions(
            allow_credentials=True,
            expose_headers="*",
            allow_headers="*",
            allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"]
        )
    })
    
    # Configure CORS for all existing routes
    for route in list(app.router.routes()):
        try:
            cors.add(route)
        except ValueError:
            # Route already has CORS configured or is not configurable
            pass
    
    logger.debug("CORS configured for all routes")


def _setup_speech_sdk(app: web.Application) -> None:
    """Setup Speech SDK translation endpoint if configured."""
    if settings.speech_sdk_enabled:
        try:
            from speech_sdk.handler import SpeechSDKHandler
            
            handler = SpeechSDKHandler(
                speech_key=settings.speech_key,
                speech_region=settings.speech_region
            )
            handler.attach_to_app(app, "/translate-sdk")
            logger.info("Speech SDK translation endpoint configured")
        except ImportError as e:
            logger.warning(f"Speech SDK module not available: {e}")
        except Exception as e:
            logger.error(f"Failed to setup Speech SDK: {e}")
    else:
        logger.info("Speech SDK not configured (SPEECH_KEY or SPEECH_REGION missing)")


def _setup_credentials():
    """Setup Azure credentials with fallback."""
    try:
        credential = None
        if not settings.azure_openai_api_key:
            if settings.azure_tenant_id:
                logger.info("Using AzureDeveloperCliCredential with tenant_id")
                credential = AzureDeveloperCliCredential(
                    tenant_id=settings.azure_tenant_id, process_timeout=60
                )
            else:
                logger.info("Using DefaultAzureCredential")
                credential = DefaultAzureCredential()
        else:
            logger.info("Using Azure OpenAI API key authentication")
            credential = AzureKeyCredential(settings.azure_openai_api_key)

        logger.debug("Azure credentials configured successfully")
        return credential

    except Exception as e:
        logger.error(f"Failed to setup credentials: {e}")
        raise


def _setup_translation_middleware(credentials) -> TranslationMiddleTier:
    """Setup translation middleware."""
    try:
        middleware = TranslationMiddleTier(
            credentials=credentials,
            endpoint=settings.azure_openai_endpoint,
            deployment=settings.azure_openai_realtime_deployment,
            voice_choice=settings.azure_openai_voice_choice
        )

        # Configure middleware parameters for translation
        # Lower temperature = more deterministic, less creative/conversational
        middleware.temperature = 0.6
        middleware.max_tokens = 500  # Translations don't need many tokens
        middleware.set_system_message(TRANSLATION_SYSTEM_MESSAGE)

        logger.debug("Translation middleware configured successfully")
        return middleware

    except Exception as e:
        logger.error(f"Failed to setup translation middleware: {e}")
        raise


def _setup_routes(app: web.Application) -> None:
    """Setup application routes."""
    app.router.add_get("/health", health_check)
    app.router.add_get("/languages", supported_languages_endpoint)
    app.router.add_get("/languages-sdk", speech_sdk_languages_endpoint)
    logger.debug("Routes configured")


async def health_check(request: web.Request) -> web.Response:
    """Health check endpoint."""
    set_request_id()
    return web.json_response({
        "status": "healthy",
        "service": "livet-translation",
        "version": "1.0.0",
        "supported_languages": settings.supported_languages,
        "features": {
            "realtime_api": True,
            "speech_sdk": settings.speech_sdk_enabled
        }
    })


async def supported_languages_endpoint(request: web.Request) -> web.Response:
    """Return supported languages for dropdown selection."""
    set_request_id()
    
    # Convert to list format suitable for frontend dropdowns
    languages_list = [
        {"code": code, "name": name}
        for code, name in settings.supported_languages.items()
    ]
    
    # Sort by name for better UX
    languages_list.sort(key=lambda x: x["name"])
    
    logger.info(f"Returning {len(languages_list)} supported languages")
    
    return web.json_response({
        "languages": languages_list,
        "default_native": "en",
        "default_target": "de",
        "message": "Select your native language and target language, then start translation"
    })


async def speech_sdk_languages_endpoint(request: web.Request) -> web.Response:
    """Return supported languages for Speech SDK translation."""
    set_request_id()
    
    if not settings.speech_sdk_enabled:
        return web.json_response({
            "error": "Speech SDK not configured",
            "enabled": False
        }, status=503)
    
    # Convert to list format suitable for frontend dropdowns
    languages_list = [
        {"code": code, "name": name}
        for code, name in settings.supported_languages.items()
    ]
    
    # Sort by name for better UX
    languages_list.sort(key=lambda x: x["name"])
    
    return web.json_response({
        "languages": languages_list,
        "enabled": True,
        "default_native": "en",
        "default_target": "de"
    })


@web.middleware
async def request_logging_middleware(request: web.Request, handler):
    """Middleware for request logging."""
    set_request_id()

    if request.path != "/health":  # Don't log health checks
        logger.info(f"Incoming {request.method} request to {request.path}")

    try:
        response = await handler(request)
        if request.path != "/health":
            logger.info(f"Request completed with status {response.status}")
        return response
    except Exception as e:
        logger.error(f"Request failed with error: {e}")
        raise


@web.middleware
async def error_handling_middleware(request: web.Request, handler):
    """Middleware for error handling."""
    try:
        return await handler(request)
    except web.HTTPException:
        raise
    except Exception as e:
        logger.error(f"Unhandled error in request handler: {e}")
        return web.json_response(
            {"error": "Internal server error", "message": str(e)},
            status=500
        )


def setup_signal_handlers():
    """Setup signal handlers for graceful shutdown."""
    def signal_handler(signum, frame):
        logger.info(f"Received signal {signum}, shutting down gracefully...")
        sys.exit(0)

    signal.signal(signal.SIGINT, signal_handler)
    signal.signal(signal.SIGTERM, signal_handler)


def main():
    """Main application entry point."""
    try:
        setup_signal_handlers()

        # Create the app synchronously using asyncio.run
        import asyncio
        app = asyncio.run(create_app())

        logger.info(f"Starting server on {settings.server_host}:{settings.server_port}")

        # Run the web app (this handles its own event loop)
        web.run_app(
            app,
            host=settings.server_host,
            port=settings.server_port,
            access_log=logger
        )

    except Exception as e:
        logger.error(f"Failed to start server: {e}")
        sys.exit(1)


if __name__ == "__main__":
    main()