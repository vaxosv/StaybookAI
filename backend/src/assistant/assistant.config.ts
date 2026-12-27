import { Injectable } from '@nestjs/common';
import type { UsageLimits } from './usage/usage-store';

@Injectable()
export class AiConfigService {
  get groqApiKey(): string {
    return process.env.GROQ_API_KEY || '';
  }

  get userSalt(): string {
    return process.env.SESSION_SECRET || '';
  }

  get ownerDailyLimit(): number {
    return Number(process.env.AI_OWNER_DAILY_LIMIT || 10);
  }

  get subscriberDailyLimit(): number {
    return Number(process.env.AI_SUBSCRIBER_DAILY_LIMIT || 1000);
  }

  get globalDailyLimit(): number {
    return Number(process.env.AI_GLOBAL_DAILY_LIMIT || 10000);
  }

  get globalMinuteLimit(): number {
    return Number(process.env.AI_GLOBAL_MINUTE_LIMIT || 10);
  }

  get limits(): UsageLimits {
    return {
      ownerDaily: this.ownerDailyLimit,
      subscriberDaily: this.subscriberDailyLimit,
      globalDaily: this.globalDailyLimit,
      globalMinute: this.globalMinuteLimit,
    };
  }
}
