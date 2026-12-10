// src/services/agent.registry.ts
import { polyService } from './polymarket.service.js';

type ToolFunction = (args: unknown) => Promise<unknown>;

export const toolRegistry: Record<string, ToolFunction> = {
  get_market_price: async (args) => {
    if (
      typeof args !== 'object' ||
      args === null ||
      !('ticker' in args) ||
      typeof args.ticker !== 'string'
    ) {
      throw new Error('get_market_price requires a string ticker.');
    }

    console.log(`🤖 Agent calling market price for: ${args.ticker}`);
    return polyService.getMarketKline(args.ticker, '1h');
  },
};