// Shared Claude API call: structured JSON output, refusal fallbacks, friendly errors.

import Anthropic from '@anthropic-ai/sdk';
import { HttpError } from './http.js';
import { cleanKey, keyShape } from './key.js';

// Chat replies need to come back in a few seconds, so they run on Sonnet.
// Rewrites and transcript analysis need the most nuanced French, so they run on Opus.
export const CHAT_MODEL = 'claude-sonnet-5-5';
export const COACH_MODEL = 'claude-opus-5-5';

export async function claudeJson(env, { model, system, messages, schema, effort = 'low' }) {
  const client = new Anthropic({ apiKey: cleanKey(env.ANTHROPIC_API_KEY), baseURL: env.ANTHROPIC_BASE_URL || undefined });
  let response;
  try {
    response = await client.beta.messages.create({
      model,
      max_tokens: 16000,
      // If a safety classifier declines a benign request, re-run it on the recommended fallback model.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      cache_control: { type: 'ephemeral' },
      system,
      output_config: { effort, format: { type: 'json_schema', schema } },
      messages,
    });
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) throw new HttpError(429, 'busy');
    if (err instanceof Anthropic.AuthenticationError) {
      console.error('Anthropic API key rejected', JSON.stringify({ status: err.status, message: err.message, key: keyShape(env.ANTHROPIC_API_KEY) }));
      throw new HttpError(503, 'unavailable');
    }
    if (err instanceof Anthropic.APIError) {
      console.error('Anthropic API error', err.status, err.message);
      throw new HttpError(502, 'connection');
    }
    throw err;
  }

  // Record what this call used so the Worker can bill it to whoever made the request.
  env.meter?.push({ model: response.model || model, usage: response.usage });

  if (response.stop_reason === 'refusal') throw new HttpError(422, 'refused');
  const text = response.content.find((b) => b.type === 'text')?.text;
  try {
    return JSON.parse(text);
  } catch {
    console.error('Unparseable Claude reply', response.stop_reason);
    throw new HttpError(502, 'muddled');
  }
}
