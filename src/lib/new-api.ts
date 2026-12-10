import Anthropic from '@anthropic-ai/sdk';
import OpenAI from 'openai';

export type NewApiProtocol = 'openai' | 'anthropic';

export interface NewApiConfig {
  apiKey: string;
  baseURL: string;
  model: string;
  protocol: NewApiProtocol;
}

export function getNewApiConfig(): NewApiConfig {
  const apiKey = process.env.NEW_API_KEY?.trim();
  const baseURL = process.env.NEW_API_BASE_URL?.trim();
  const model = process.env.NEW_API_MODEL?.trim();
  const protocol = process.env.NEW_API_PROTOCOL?.trim().toLowerCase() || 'openai';

  if (!apiKey) {
    throw new Error('Missing NEW_API_KEY in environment.');
  }

  if (!baseURL) {
    throw new Error('Missing NEW_API_BASE_URL in environment.');
  }

  if (!model) {
    throw new Error('Missing NEW_API_MODEL in environment.');
  }

  if (protocol !== 'openai' && protocol !== 'anthropic') {
    throw new Error('NEW_API_PROTOCOL must be either "openai" or "anthropic".');
  }

  return { apiKey, baseURL, model, protocol };
}

export function createNewApiClient(): OpenAI {
  const { apiKey, baseURL } = getNewApiConfig();
  return new OpenAI({ apiKey, baseURL });
}

export function createNewApiAnthropicClient(): Anthropic {
  const { apiKey, baseURL } = getNewApiConfig();
  const anthropicBaseURL = baseURL.replace(/\/v1\/?$/, '');
  return new Anthropic({ apiKey, baseURL: anthropicBaseURL });
}