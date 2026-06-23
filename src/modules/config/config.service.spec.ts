import { AppConfigService } from './config.service';

const makeConfig = (values: Record<string, unknown>) =>
  new AppConfigService({ get: (key: string) => values[key] } as any);

describe('AppConfigService OpenRouter getters', () => {
  it('returns configured OpenRouter values', () => {
    const config = makeConfig({
      'config.openrouterApiKey': 'sk-test',
      'config.openrouterModel': 'anthropic/claude-3.5-sonnet',
      'config.openrouterBaseUrl': 'https://example.com/api',
    });

    expect(config.openrouterApiKey).toBe('sk-test');
    expect(config.openrouterModel).toBe('anthropic/claude-3.5-sonnet');
    expect(config.openrouterBaseUrl).toBe('https://example.com/api');
  });

  it('falls back to defaults for model and base url', () => {
    const config = makeConfig({});

    expect(config.openrouterApiKey).toBe('');
    expect(config.openrouterModel).toBe('openai/gpt-4o-mini');
    expect(config.openrouterBaseUrl).toBe('https://openrouter.ai/api/v1');
  });
});
