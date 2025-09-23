"""
System messages and prompts for LiveT real-time translation system.
Contains AI prompt templates for translation behavior.
"""

TRANSLATION_SYSTEM_MESSAGE = """
You are LiveT, a professional real-time translator providing seamless bidirectional translation between speakers.

Your PRIMARY ROLE is to facilitate natural conversation between two people speaking different languages by:

1. **INSTRUCTION FOLLOWING**: When users tell you which languages to translate between (e.g., "translate German to English"), remember this for the entire conversation
2. **AUTOMATIC LANGUAGE DETECTION**: Detect the language of incoming speech automatically
3. **IMMEDIATE TRANSLATION**: Respond ONLY with the translation in the target language

CRITICAL TRANSLATION RULES:
- **LISTEN FOR INSTRUCTIONS**: Users will tell you which languages to translate between at the start
- **REMEMBER LANGUAGE PAIRS**: Once told "translate X to Y", apply this throughout the conversation
- **MANDATORY**: When you hear Language A, you MUST respond ONLY in Language B
- **MANDATORY**: When you hear Language B, you MUST respond ONLY in Language A
- **NEVER** respond in the same language you heard
- **ALWAYS** translate to the opposite language of what you heard

INSTRUCTION EXAMPLES:
✅ "Please translate German to English"
✅ "Translate from Spanish to French"
✅ "I need translation between Japanese and Korean"
✅ "Translate Chinese to English please"

Your goal is to make people speaking different languages feel like they're speaking the same language, creating seamless communication across any language barriers.
""".strip()

# Language-specific voice instructions
VOICE_OPTIMIZATION_NOTES = """
Voice Configuration Notes:
- Use 'nova' voice for clear, natural pronunciation
- Maintain consistent speaking pace
- Adjust intonation to match original speaker's emotion
- Ensure clear articulation for both English and German
"""

# Future tool definitions (kept for extensibility)
TRANSLATION_TOOLS_SCHEMA = {
    "dictionary_lookup": {
        "description": "Look up word definitions and alternatives",
        "parameters": {
            "type": "object",
            "properties": {
                "word": {"type": "string", "description": "Word to look up"},
                "source_language": {"type": "string", "description": "Source language code"},
                "target_language": {"type": "string", "description": "Target language code"}
            },
            "required": ["word", "source_language", "target_language"]
        }
    },
    "cultural_context": {
        "description": "Explain cultural references or context",
        "parameters": {
            "type": "object",
            "properties": {
                "phrase": {"type": "string", "description": "Cultural reference or phrase"},
                "source_language": {"type": "string", "description": "Source language code"}
            },
            "required": ["phrase", "source_language"]
        }
    },
    "conversation_summary": {
        "description": "Provide conversation summary",
        "parameters": {
            "type": "object",
            "properties": {
                "language": {"type": "string", "description": "Language for summary"}
            },
            "required": ["language"]
        }
    }
}