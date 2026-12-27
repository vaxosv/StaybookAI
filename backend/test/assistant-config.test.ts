import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { AiConfigService } from '../src/assistant/assistant.config';

const keys = [
  'AI_OWNER_DAILY_LIMIT',
  'AI_SUBSCRIBER_DAILY_LIMIT',
  'AI_GLOBAL_DAILY_LIMIT',
  'AI_GLOBAL_MINUTE_LIMIT',
] as const;

function clearLimitEnv(t: TestContext) {
  const saved = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  for (const key of keys) delete process.env[key];
  t.after(() => {
    for (const key of keys) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  });
}

test('AI assistant limits default to the Groq Free plan split', (t) => {
  clearLimitEnv(t);
  const config = new AiConfigService();
  assert.equal(config.ownerDailyLimit, 5);
  assert.equal(config.subscriberDailyLimit, 20);
  assert.equal(config.globalDailyLimit, 100);
  assert.equal(config.globalMinuteLimit, 8);
  assert.deepEqual(config.limits, { ownerDaily: 5, subscriberDaily: 20, globalDaily: 100, globalMinute: 8 });
});

test('AI assistant limits remain overrideable through environment variables', (t) => {
  clearLimitEnv(t);
  process.env.AI_OWNER_DAILY_LIMIT = '3';
  process.env.AI_SUBSCRIBER_DAILY_LIMIT = '30';
  process.env.AI_GLOBAL_DAILY_LIMIT = '90';
  process.env.AI_GLOBAL_MINUTE_LIMIT = '6';
  const config = new AiConfigService();
  assert.deepEqual(config.limits, { ownerDaily: 3, subscriberDaily: 30, globalDaily: 90, globalMinute: 6 });
});
