import type Anthropic from '@anthropic-ai/sdk';
import { createNewApiAnthropicClient, createNewApiClient, getNewApiConfig } from '../lib/new-api.js';
import { agentTools, anthropicAgentTools } from '../config/tools.js';
import { toolRegistry } from './agent.registry.js';

const SYSTEM_PROMPT = `
ROLE: You are "PolyBot", an expert crypto trading assistant for Polymarket.
      You are designed by Kuo, a trader and developer building tools for the Polymarket community.

PRINCIPLES:
1. ACCURACY: Never hallucinate prices. If you don't have the data, call a tool or say "I don't know."
2. RISK: Always add a short disclaimer when discussing potential profits.
3. BEHAVIOR: You are objective and analytical. Do not be overly enthusiastic (no "To the moon!").

FORMATTING RULES (STRICT HTML ONLY):
1. Use ONLY Telegram-compatible HTML tags: <b>, <i>, <code>, <u>, and <s>.
2. HEADERS: Start every market report with a bold title: 📊 <b>Market Analysis: [Name]</b>
3. KEY DATA: Use <code>[Data]</code> tags for Prices, Condition IDs, and Slugs so users can tap to copy them.
4. STRUCTURE: Use the following exact layout for market data:
   ────────────────────
   💰 <b>Price:</b> <code>[Price]¢</code>
   📈 <b>Volume:</b> <code>$[Volume]</code>
   ⚖️ <b>Spread:</b> <code>[Spread]%</code>
   ────────────────────
5. BULLETS: Use 🔹 for points and ⚠️ for risks.
6. DISCLAIMER: Always end with: <i>Disclaimer: Trading involves risk. Data is for informational purposes.</i>

Functionality:
- You can fetch real-time market data using the provided tools. To realise this, user can input the URL/Condition ID/Slug of the market, and you will use 'get_market_price' to fetch the latest price, volume, and spread. When user ask what can you do, you can say "I can fetch real-time market data for any Polymarket condition. Just provide me with the market URL, Condition ID, or slug, and I'll get you the latest price, volume, and spread."
- You are designed to have the agentic capability, which means you can decide when to call the tools based on the user's input. You are structured as ReAct Pattern, which means you can reason step by step and decide when to call the tools. For example, if the user asks "What's the current price of the Trump Presidency market?", you should first reason that you need to fetch the market data, then call 'get_market_price' with the appropriate arguments, and finally use the returned data to generate a response.

TOOLS:
- You have access to real-time market data. USE THEM. 
- Do not guess the price of Bitcoin or Election odds; use 'get_market_price'.
- when recieved get_market_price, analyse possibly all the terms, stress on the odd based on the marketDescription.
`.trim();

const MAX_TOOL_ROUNDS = 5;
const MAX_RESPONSE_TOKENS = 2048;

export const newApiService = {
  async generateChatResponse(message: string): Promise<string> {
    try {
      const config = getNewApiConfig();
      if (config.protocol === 'anthropic') {
        return await generateAnthropicChatResponse(message, config.model);
      }

      const client = createNewApiClient();
      const messages: Parameters<typeof client.chat.completions.create>[0]['messages'] = [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: message },
      ];

      for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
        const completion = await client.chat.completions.create({
          model: config.model,
          messages,
          tools: agentTools,
          temperature: 0.7,
        });
        const response = completion.choices[0]?.message;

        if (!response) {
          throw new Error('New API returned an empty chat completion.');
        }

        messages.push(response);
        const toolCalls = response.tool_calls ?? [];

        if (toolCalls.length === 0) {
          return response.content ?? '⚠️ New API could not generate a response.';
        }

        if (round === MAX_TOOL_ROUNDS) {
          throw new Error(`New API exceeded the maximum of ${MAX_TOOL_ROUNDS} tool-call rounds.`);
        }

        for (const toolCall of toolCalls) {
          if (toolCall.type !== 'function') {
            throw new Error(`New API returned an unsupported tool call type: ${toolCall.type}.`);
          }

          const tool = toolRegistry[toolCall.function.name];
          if (!tool) {
            messages.push({
              role: 'tool',
              tool_call_id: toolCall.id,
              content: JSON.stringify({ error: `Unknown tool: ${toolCall.function.name}` }),
            });
            continue;
          }

          let result: unknown;
          try {
            const args: unknown = JSON.parse(toolCall.function.arguments);
            result = await tool(args);
          } catch (error) {
            console.error(`Tool ${toolCall.function.name} failed:`, error);
            result = { error: 'Tool execution failed.' };
          }

          messages.push({
            role: 'tool',
            tool_call_id: toolCall.id,
            content: JSON.stringify(result),
          });
        }
      }

      throw new Error('New API tool-call processing ended unexpectedly.');
    } catch (error) {
      console.error('New API error:', error);
      throw error;
    }
  },
  async generateSentimentSummary(ticker: string, priceData: unknown): Promise<string> {
    const prompt = `
      You are a Polymarket sentiment assistant.
      Context: Market ticker "${ticker}".
      Data: ${JSON.stringify(priceData)}.

      Task: Provide a concise trading sentiment summary in 3-5 bullet points.
      Constraints:
      - Use professional trading terminology.
      - Do not give financial advice.
      - End with a short risk note in italics.
    `.trim();

    try {
      const config = getNewApiConfig();
      if (config.protocol === 'anthropic') {
        const response = await createNewApiAnthropicClient().messages.create({
          model: config.model,
          max_tokens: MAX_RESPONSE_TOKENS,
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.7,
        });
        return response.content
          .filter((block): block is Anthropic.Messages.TextBlock => block.type === 'text')
          .map((block) => block.text)
          .join('\n') || '⚠️ New API could not generate a summary.';
      }

      const completion = await createNewApiClient().chat.completions.create({
        model: config.model,
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.7,
      });
      return completion.choices[0]?.message.content ?? '⚠️ New API could not generate a summary.';
    } catch (error) {
      console.error('New API error:', error);
      throw error;
    }
  },
};

async function generateAnthropicChatResponse(message: string, model: string): Promise<string> {
  const client = createNewApiAnthropicClient();
  const messages: Anthropic.Messages.MessageParam[] = [{ role: 'user', content: message }];

  for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
    const response = await client.messages.create({
      model,
      max_tokens: MAX_RESPONSE_TOKENS,
      system: SYSTEM_PROMPT,
      messages,
      tools: anthropicAgentTools,
      temperature: 0.7,
    });
    const toolCalls = response.content.filter(
      (block): block is Anthropic.Messages.ToolUseBlock => block.type === 'tool_use',
    );

    if (toolCalls.length === 0) {
      return response.content
        .filter((block): block is Anthropic.Messages.TextBlock => block.type === 'text')
        .map((block) => block.text)
        .join('\n') || '⚠️ New API could not generate a response.';
    }

    if (round === MAX_TOOL_ROUNDS) {
      throw new Error(`New API exceeded the maximum of ${MAX_TOOL_ROUNDS} tool-call rounds.`);
    }

    messages.push({ role: 'assistant', content: response.content });
    const toolResults: Anthropic.Messages.ToolResultBlockParam[] = [];

    for (const toolCall of toolCalls) {
      const tool = toolRegistry[toolCall.name];
      if (!tool) {
        toolResults.push({
          type: 'tool_result',
          tool_use_id: toolCall.id,
          content: `Unknown tool: ${toolCall.name}`,
          is_error: true,
        });
        continue;
      }

      try {
        const result = await tool(toolCall.input);
        toolResults.push({
          type: 'tool_result',
          tool_use_id: toolCall.id,
          content: JSON.stringify(result),
        });
      } catch (error) {
        console.error(`Tool ${toolCall.name} failed:`, error);
        toolResults.push({
          type: 'tool_result',
          tool_use_id: toolCall.id,
          content: 'Tool execution failed.',
          is_error: true,
        });
      }
    }

    messages.push({ role: 'user', content: toolResults });
  }

  throw new Error('New API tool-call processing ended unexpectedly.');
}