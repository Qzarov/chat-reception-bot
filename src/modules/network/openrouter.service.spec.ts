import { OpenRouterService } from './openrouter.service';

const config = {
  openrouterApiKey: 'sk-test',
  openrouterModel: 'test/model',
  openrouterBaseUrl: 'https://router.test/api',
} as any;

const mockFetchOnce = (impl: () => Promise<any>) => {
  (global as any).fetch = jest.fn(impl);
};

describe('OpenRouterService.rankMatch', () => {
  const candidates = [
    { telegramId: '1', about: 'Любит горы' },
    { telegramId: '2', about: 'Любит код' },
  ];

  afterEach(() => {
    delete (global as any).fetch;
  });

  it('posts to the chat completions endpoint and parses the JSON answer', async () => {
    mockFetchOnce(async () => ({
      ok: true,
      json: async () => ({
        choices: [
          {
            message: {
              content: JSON.stringify({
                candidateTelegramId: '2',
                description: 'Разработчик',
                reason: 'Общий интерес — код',
              }),
            },
          },
        ],
      }),
    }));

    const service = new OpenRouterService(config);
    const result = await service.rankMatch('Тоже люблю код', candidates);

    expect(result).toEqual({
      candidateTelegramId: '2',
      description: 'Разработчик',
      reason: 'Общий интерес — код',
    });
    const [url, options] = (global as any).fetch.mock.calls[0];
    expect(url).toBe('https://router.test/api/chat/completions');
    expect(options.headers.Authorization).toBe('Bearer sk-test');
    expect(JSON.parse(options.body).model).toBe('test/model');
  });

  it('throws when the response is not ok', async () => {
    mockFetchOnce(async () => ({ ok: false, status: 500, json: async () => ({}) }));
    const service = new OpenRouterService(config);
    await expect(service.rankMatch('x', candidates)).rejects.toThrow();
  });

  it('throws when the chosen id is not in the candidate list', async () => {
    mockFetchOnce(async () => ({
      ok: true,
      json: async () => ({
        choices: [
          { message: { content: JSON.stringify({ candidateTelegramId: '999', description: 'd', reason: 'r' }) } },
        ],
      }),
    }));
    const service = new OpenRouterService(config);
    await expect(service.rankMatch('x', candidates)).rejects.toThrow();
  });
});
