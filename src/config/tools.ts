// src/config/tools.ts
import type { ChatCompletionTool } from 'openai/resources/chat/completions';
import type Anthropic from '@anthropic-ai/sdk';

const marketPriceParameters: Anthropic.Messages.Tool.InputSchema = {
  type: 'object',
  properties: {
    ticker: {
      type: 'string',
      description: "The market slug (e.g., 'trump-presidency') or Condition ID.",
    },
  },
  required: ['ticker'],
};

export const agentTools: ChatCompletionTool[] = [
  {
    type: 'function',
    function: {
      name: 'get_market_price',
      description: 'Fetch the current price, volume, and spread of a specific Polymarket ticker or condition ID.',
      parameters: marketPriceParameters,
    },
  },
];

export const anthropicAgentTools: Anthropic.Messages.Tool[] = [
  {
    name: 'get_market_price',
    description: 'Fetch the current price, volume, and spread of a specific Polymarket ticker or condition ID.',
    input_schema: marketPriceParameters,
  },
];