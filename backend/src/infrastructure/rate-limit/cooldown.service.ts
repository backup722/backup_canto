import { redis } from "../redis/redis.client.js";
import type { CooldownConfig } from "./rate-limit.types.js";

const cooldownScript = `
local raw = redis.call('GET', KEYS[1])
local state = {}
if raw then
  local ok, decoded = pcall(cjson.decode, raw)
  if ok and type(decoded) == 'table' then state = decoded end
end
local function validNumber(value)
  return type(value) == 'number' and value >= 0 and value <= 9007199254740991
end
local blockedUntil = validNumber(state.blockedUntil) and state.blockedUntil or 0
local time = redis.call('TIME')
local now = tonumber(time[1]) * 1000 + math.floor(tonumber(time[2]) / 1000)
if #ARGV == 0 then
  return math.max(0, math.ceil((blockedUntil - now) / 1000))
end
local strike = validNumber(state.strike) and math.floor(state.strike) or 0
strike = strike + 1
local terminal = tonumber(ARGV[1])
local delay = math.max(tonumber(ARGV[strike + 2]) or terminal, tonumber(ARGV[2]))
blockedUntil = math.max(blockedUntil, now + delay * 1000)
local remaining = math.ceil((blockedUntil - now) / 1000)
redis.call('SET', KEYS[1], cjson.encode({strike = strike, blockedUntil = blockedUntil}),
  'EX', math.max(remaining, terminal))
return remaining
`;

export class CooldownService {
  async getRetryAfterSeconds(key: string): Promise<number> {
    return Number(await redis.eval(cooldownScript, 1, key));
  }

  async registerViolation(key: string, config: CooldownConfig, minimumRetryAfterSeconds = 0): Promise<number> {
    return Number(await redis.eval(
      cooldownScript, 1, key, config.terminalBlockSeconds, minimumRetryAfterSeconds, ...config.delaysSeconds,
    ));
  }
}

export const cooldownService = new CooldownService();
