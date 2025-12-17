"""
Speech SDK Translation Module for LiveT.
Production-ready Azure Speech SDK integration.
"""

from .translator import SpeechSDKTranslator
from .handler import SpeechSDKHandler

__all__ = ["SpeechSDKTranslator", "SpeechSDKHandler"]
