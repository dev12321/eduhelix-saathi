// Registers every provider plugin. Order = "auto" preference order.
// To add a provider: write one file implementing the plugin interface and add it here.
import { register } from './registry';
import { anthropic } from './llm/anthropic';
import { openai } from './llm/openai';
import { gemini } from './llm/gemini';
import { elevenlabsStt } from './stt/elevenlabs';
import { sarvamStt } from './stt/sarvam';
import { openaiStt } from './stt/openai';
import { elevenlabsTts } from './tts/elevenlabs';

register('llm', [anthropic, openai, gemini]);
register('stt', [elevenlabsStt, sarvamStt, openaiStt]);
register('tts', [elevenlabsTts]);

export * from './registry';
