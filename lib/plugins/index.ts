// Registers every provider plugin. Order = "auto" preference order.
// To add a provider: write one file implementing the plugin interface and add it here.
import { register } from './registry';
import { anthropic } from './llm/anthropic';
import { openai } from './llm/openai';
import { gemini } from './llm/gemini';

register('llm', [anthropic, openai, gemini]);

export * from './registry';
