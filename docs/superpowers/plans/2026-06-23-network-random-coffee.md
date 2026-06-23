# Random Coffee (нетворкинг участников) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Добавить в `chat-reception-bot` модуль Random Coffee: верифицированный участник просит подобрать собеседника, ИИ (OpenRouter) ранжирует пул анкет и предлагает анонимного кандидата; при взаимном согласии бот обменивает контакты и публикует анонс в общий чат.

**Architecture:** Новый изолированный модуль `src/modules/network/` владеет сущностями (`network_profiles`, `coffee_invitations`), `NetworkService` (пул/подбор/состояние приглашений), `OpenRouterService` (AI-клиент на глобальном `fetch`) и чистыми билдерами клавиатур и текстов. Telegram-роутинг остаётся в существующем `handleCallbackQuery` / `handleText` бота — добавляются case'ы с префиксом `coffee_*`, делегирующие в `NetworkService`. Состояние диалога живёт в `ctx.session`.

**Tech Stack:** NestJS 10, nestjs-telegraf / telegraf 4, TypeORM 0.3 + PostgreSQL, Jest. Node 22 (глобальный `fetch`, без HTTP-SDK).

## Global Constraints

- Идентификатор пользователя — `telegramId` (строка). Никогда не опираться на `username` для поиска/связей/callback-data (может отсутствовать или меняться).
- Все новые callback-data имеют префикс `coffee_`.
- Сообщения участникам — на русском, дружелюбный тон.
- В production `synchronize=false`: любые новые таблицы создаются миграцией; миграция регистрируется в `src/modules/database/database.module.ts` И в `src/modules/database/typeorm-data-source.ts`.
- `isVerified === 1` означает «верифицирован» (`-1` отклонён, `0` ожидает). Тип поля — `number`.
- Сущности подхватываются автоматически (`autoLoadEntities: true`) при регистрации через `TypeOrmModule.forFeature` в модуле графа приложения.
- Тесты сервисов используют in-memory репозитории (см. `src/modules/send/send.service.spec.ts`), а не реальную БД.
- Сообщения с упоминаниями отправляются с `parse_mode: 'HTML'`.

---

### Task 1: Конфиг OpenRouter

**Files:**
- Modify: `src/modules/config/config.ts`
- Modify: `src/modules/config/config.service.ts`
- Modify: `env.example`
- Test: `src/modules/config/config.service.spec.ts` (create)

**Interfaces:**
- Produces: `AppConfigService.openrouterApiKey: string`, `AppConfigService.openrouterModel: string`, `AppConfigService.openrouterBaseUrl: string` (последние два имеют дефолты).

- [ ] **Step 1: Write the failing test**

Create `src/modules/config/config.service.spec.ts`:

```ts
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- config.service`
Expected: FAIL — `openrouterApiKey`/`openrouterModel`/`openrouterBaseUrl` не существуют на `AppConfigService`.

- [ ] **Step 3: Add config keys**

In `src/modules/config/config.ts`, extend the returned object (after `adminsGroupId`):

```ts
  adminsGroupId: process.env.ADMINS_GROUP_ID,
  openrouterApiKey: process.env.OPENROUTER_API_KEY,
  openrouterModel: process.env.OPENROUTER_MODEL,
  openrouterBaseUrl: process.env.OPENROUTER_BASE_URL,
```

- [ ] **Step 4: Add getters**

In `src/modules/config/config.service.ts`, add after the `adminsGroupId` getter:

```ts
  get openrouterApiKey(): string {
    return this._configService.get<string>('config.openrouterApiKey') ?? '';
  }

  get openrouterModel(): string {
    return (
      this._configService.get<string>('config.openrouterModel') ||
      'openai/gpt-4o-mini'
    );
  }

  get openrouterBaseUrl(): string {
    return (
      this._configService.get<string>('config.openrouterBaseUrl') ||
      'https://openrouter.ai/api/v1'
    );
  }
```

- [ ] **Step 5: Update env.example**

Append to `env.example`:

```
OPENROUTER_API_KEY=""
OPENROUTER_MODEL="openai/gpt-4o-mini"
OPENROUTER_BASE_URL="https://openrouter.ai/api/v1"
```

- [ ] **Step 6: Run test to verify it passes**

Run: `npm test -- config.service`
Expected: PASS (2 tests).

- [ ] **Step 7: Commit**

```bash
git add src/modules/config/config.ts src/modules/config/config.service.ts src/modules/config/config.service.spec.ts env.example
git commit -m "feat: add OpenRouter config keys"
```

---

### Task 2: Сущности и миграция модуля network

**Files:**
- Create: `src/modules/network/entities/network-profile.entity.ts`
- Create: `src/modules/network/entities/coffee-invitation.entity.ts`
- Create: `src/modules/network/entities/index.ts`
- Create: `src/migrations/1760000000001-create-network-tables.ts`
- Modify: `src/modules/database/database.module.ts`
- Modify: `src/modules/database/typeorm-data-source.ts`
- Test: `src/migrations/create-network-tables.spec.ts` (create)

**Interfaces:**
- Produces: `NetworkProfileEntity { id, telegramId, about, optedIn, createdAt?, updatedAt? }`, `CoffeeInvitationEntity { id, requesterTgId, candidateTgId, status, createdAt?, updatedAt? }`, type `CoffeeInvitationStatus = 'pending' | 'accepted' | 'declined'`, migration class `CreateNetworkTables1760000000001`.

- [ ] **Step 1: Create the profile entity**

Create `src/modules/network/entities/network-profile.entity.ts`:

```ts
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('network_profiles')
export class NetworkProfileEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Index('idx_network_profiles_telegram_id_unique', { unique: true })
  @Column({ type: 'text' })
  telegramId: string;

  @Column({ type: 'text' })
  about: string;

  @Column({ type: 'bool', default: true })
  optedIn: boolean;

  @CreateDateColumn()
  createdAt?: Date;

  @UpdateDateColumn()
  updatedAt?: Date;
}
```

- [ ] **Step 2: Create the invitation entity**

Create `src/modules/network/entities/coffee-invitation.entity.ts`:

```ts
import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export type CoffeeInvitationStatus = 'pending' | 'accepted' | 'declined';

@Entity('coffee_invitations')
export class CoffeeInvitationEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'text' })
  requesterTgId: string;

  @Column({ type: 'text' })
  candidateTgId: string;

  @Column({ type: 'varchar', length: 20, default: 'pending' })
  status: CoffeeInvitationStatus;

  @CreateDateColumn()
  createdAt?: Date;

  @UpdateDateColumn()
  updatedAt?: Date;
}
```

- [ ] **Step 3: Create entities barrel**

Create `src/modules/network/entities/index.ts`:

```ts
export * from './network-profile.entity';
export * from './coffee-invitation.entity';
```

- [ ] **Step 4: Write the failing migration test**

Create `src/migrations/create-network-tables.spec.ts`:

```ts
import { CreateNetworkTables1760000000001 } from './1760000000001-create-network-tables';

describe('CreateNetworkTables1760000000001', () => {
  const createQueryRunner = () => {
    const queries: string[] = [];
    return {
      queries,
      query: jest.fn(async (sql: string) => {
        queries.push(sql.replace(/\s+/g, ' ').trim());
      }),
    };
  };

  it('creates network tables and unique index', async () => {
    const migration = new CreateNetworkTables1760000000001();
    const queryRunner = createQueryRunner();

    await migration.up(queryRunner as any);

    const joined = queryRunner.queries.join('\n');
    expect(joined).toContain('CREATE TABLE IF NOT EXISTS "network_profiles"');
    expect(joined).toContain('CREATE TABLE IF NOT EXISTS "coffee_invitations"');
    expect(joined).toContain('idx_network_profiles_telegram_id_unique');
  });

  it('drops created tables and index', async () => {
    const migration = new CreateNetworkTables1760000000001();
    const queryRunner = createQueryRunner();

    await migration.down(queryRunner as any);

    expect(queryRunner.queries).toEqual([
      'DROP INDEX IF EXISTS "idx_network_profiles_telegram_id_unique"',
      'DROP TABLE IF EXISTS "coffee_invitations"',
      'DROP TABLE IF EXISTS "network_profiles"',
    ]);
  });
});
```

- [ ] **Step 5: Run test to verify it fails**

Run: `npm test -- create-network-tables`
Expected: FAIL — модуль миграции не найден.

- [ ] **Step 6: Create the migration**

Create `src/migrations/1760000000001-create-network-tables.ts`:

```ts
import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateNetworkTables1760000000001 implements MigrationInterface {
  name = 'CreateNetworkTables1760000000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "network_profiles" (
        "id" SERIAL NOT NULL,
        "telegramId" text NOT NULL,
        "about" text NOT NULL,
        "optedIn" boolean NOT NULL DEFAULT true,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_network_profiles_id" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "idx_network_profiles_telegram_id_unique"
      ON "network_profiles" ("telegramId")
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "coffee_invitations" (
        "id" SERIAL NOT NULL,
        "requesterTgId" text NOT NULL,
        "candidateTgId" text NOT NULL,
        "status" character varying(20) NOT NULL DEFAULT 'pending',
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_coffee_invitations_id" PRIMARY KEY ("id")
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX IF EXISTS "idx_network_profiles_telegram_id_unique"');
    await queryRunner.query('DROP TABLE IF EXISTS "coffee_invitations"');
    await queryRunner.query('DROP TABLE IF EXISTS "network_profiles"');
  }
}
```

- [ ] **Step 7: Register migration in both data sources**

In `src/modules/database/database.module.ts`:
- Add import after the existing migration import:
```ts
import { CreateNetworkTables1760000000001 } from '../../migrations/1760000000001-create-network-tables';
```
- Change the `migrations` array:
```ts
        migrations: [
          CreateSendEventTables1760000000000,
          CreateNetworkTables1760000000001,
        ],
```

In `src/modules/database/typeorm-data-source.ts`:
- Add import after the existing migration import:
```ts
import { CreateNetworkTables1760000000001 } from '../../migrations/1760000000001-create-network-tables';
```
- Change the `migrations` array:
```ts
  migrations: [
    CreateSendEventTables1760000000000,
    CreateNetworkTables1760000000001,
  ],
```

- [ ] **Step 8: Run test to verify it passes**

Run: `npm test -- create-network-tables`
Expected: PASS (2 tests).

- [ ] **Step 9: Commit**

```bash
git add src/modules/network/entities src/migrations/1760000000001-create-network-tables.ts src/migrations/create-network-tables.spec.ts src/modules/database/database.module.ts src/modules/database/typeorm-data-source.ts
git commit -m "feat: add network profile and coffee invitation tables"
```

---

### Task 3: Клавиатуры Random Coffee

**Files:**
- Create: `src/modules/network/coffee-keyboard.ts`
- Test: `src/modules/network/coffee-keyboard.spec.ts`

**Interfaces:**
- Produces: `buildCoffeeMenuKeyboard()`, `buildCandidateKeyboard(candidateTgId: string)`, `buildInvitationKeyboard(invitationId: number)`, `buildRetryKeyboard()` — все возвращают `InlineKeyboardMarkup`.

- [ ] **Step 1: Write the failing test**

Create `src/modules/network/coffee-keyboard.spec.ts`:

```ts
import {
  buildCandidateKeyboard,
  buildCoffeeMenuKeyboard,
  buildInvitationKeyboard,
  buildRetryKeyboard,
} from './coffee-keyboard';

describe('coffee keyboards', () => {
  it('builds the menu entry button', () => {
    expect(buildCoffeeMenuKeyboard().inline_keyboard).toEqual([
      [{ text: '☕ Random coffee', callback_data: 'coffee_start' }],
    ]);
  });

  it('builds candidate buttons with the candidate id in skip data', () => {
    expect(buildCandidateKeyboard('777').inline_keyboard).toEqual([
      [
        { text: '☕ Coffee', callback_data: 'coffee_invite:777' },
        { text: '➡️ Дальше', callback_data: 'coffee_skip:777' },
      ],
    ]);
  });

  it('builds invitation accept/decline buttons with the invitation id', () => {
    expect(buildInvitationKeyboard(42).inline_keyboard).toEqual([
      [
        { text: '✅ Согласиться', callback_data: 'coffee_accept:42' },
        { text: '❌ Отказаться', callback_data: 'coffee_decline:42' },
      ],
    ]);
  });

  it('builds the retry button', () => {
    expect(buildRetryKeyboard().inline_keyboard).toEqual([
      [{ text: '🔄 Подобрать другого', callback_data: 'coffee_start' }],
    ]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- coffee-keyboard`
Expected: FAIL — модуль `coffee-keyboard` не найден.

- [ ] **Step 3: Implement keyboards**

Create `src/modules/network/coffee-keyboard.ts`:

```ts
import { InlineKeyboardMarkup } from 'telegraf/typings/core/types/typegram';

export const buildCoffeeMenuKeyboard = (): InlineKeyboardMarkup => ({
  inline_keyboard: [
    [{ text: '☕ Random coffee', callback_data: 'coffee_start' }],
  ],
});

export const buildCandidateKeyboard = (
  candidateTgId: string,
): InlineKeyboardMarkup => ({
  inline_keyboard: [
    [
      { text: '☕ Coffee', callback_data: `coffee_invite:${candidateTgId}` },
      { text: '➡️ Дальше', callback_data: `coffee_skip:${candidateTgId}` },
    ],
  ],
});

export const buildInvitationKeyboard = (
  invitationId: number,
): InlineKeyboardMarkup => ({
  inline_keyboard: [
    [
      { text: '✅ Согласиться', callback_data: `coffee_accept:${invitationId}` },
      { text: '❌ Отказаться', callback_data: `coffee_decline:${invitationId}` },
    ],
  ],
});

export const buildRetryKeyboard = (): InlineKeyboardMarkup => ({
  inline_keyboard: [
    [{ text: '🔄 Подобрать другого', callback_data: 'coffee_start' }],
  ],
});
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- coffee-keyboard`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add src/modules/network/coffee-keyboard.ts src/modules/network/coffee-keyboard.spec.ts
git commit -m "feat: add Random Coffee inline keyboards"
```

---

### Task 4: Текстовые билдеры и упоминания

**Files:**
- Create: `src/modules/network/coffee-messages.ts`
- Test: `src/modules/network/coffee-messages.spec.ts`

**Interfaces:**
- Produces: `interface UserLike { telegramId?: string; firstName?: string; lastName?: string; username?: string }`, `escapeHtml(text)`, `formatUserDisplayName(user)`, `formatUserMention(user)`, `buildMatchText(description, reason)`, `buildInviteNoticeText(requesterAbout)`, `buildContactText(other)`, `buildRequesterAcceptedText(other)`, `buildDeclinedText()`, `buildAnnouncementText(a, b)`. Все билдеры возвращают HTML-строки (отправляются с `parse_mode: 'HTML'`).

- [ ] **Step 1: Write the failing test**

Create `src/modules/network/coffee-messages.spec.ts`:

```ts
import {
  buildAnnouncementText,
  buildContactText,
  buildMatchText,
  formatUserDisplayName,
  formatUserMention,
} from './coffee-messages';

describe('coffee messages', () => {
  it('formats display name from first and last name', () => {
    expect(
      formatUserDisplayName({ firstName: 'Иван', lastName: 'Петров' }),
    ).toBe('Иван Петров');
  });

  it('uses @username as a plain mention when username exists', () => {
    expect(formatUserMention({ username: 'ivan', telegramId: '1' })).toBe(
      '@ivan',
    );
  });

  it('uses an HTML tg link when username is missing', () => {
    expect(
      formatUserMention({ telegramId: '55', firstName: 'Иван' }),
    ).toBe('<a href="tg://user?id=55">Иван</a>');
  });

  it('escapes HTML in the linked display name', () => {
    expect(
      formatUserMention({ telegramId: '55', firstName: 'A<b>&' }),
    ).toBe('<a href="tg://user?id=55">A&lt;b&gt;&amp;</a>');
  });

  it('includes description and reason in the match text', () => {
    const text = buildMatchText('Любит горы', 'Общий интерес — туризм');
    expect(text).toContain('Любит горы');
    expect(text).toContain('Общий интерес — туризм');
  });

  it('omits the reason line when reason is empty', () => {
    expect(buildMatchText('Любит горы', '')).not.toContain('💡');
  });

  it('puts the other contact into the contact text', () => {
    expect(buildContactText({ username: 'bob', telegramId: '2' })).toContain(
      '@bob',
    );
  });

  it('names both participants in the announcement', () => {
    const text = buildAnnouncementText(
      { username: 'a', telegramId: '1' },
      { username: 'b', telegramId: '2' },
    );
    expect(text).toContain('@a');
    expect(text).toContain('@b');
    expect(text).toContain('Random Coffee');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- coffee-messages`
Expected: FAIL — модуль `coffee-messages` не найден.

- [ ] **Step 3: Implement message builders**

Create `src/modules/network/coffee-messages.ts`:

```ts
export interface UserLike {
  telegramId?: string;
  firstName?: string;
  lastName?: string;
  username?: string;
}

export const escapeHtml = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export const formatUserDisplayName = (user: UserLike): string => {
  const name = [user.firstName, user.lastName].filter(Boolean).join(' ').trim();
  if (name) return name;
  if (user.username) return `@${user.username}`;
  return 'участник';
};

export const formatUserMention = (user: UserLike): string => {
  if (user.username) return `@${user.username}`;
  return `<a href="tg://user?id=${user.telegramId}">${escapeHtml(
    formatUserDisplayName(user),
  )}</a>`;
};

export const buildMatchText = (description: string, reason: string): string => {
  const lines = ['Нашёл для вас собеседника на Random Coffee ☕', '', description];
  if (reason) lines.push('', `💡 ${reason}`);
  lines.push('', 'Хотите выпить кофе с этим участником?');
  return lines.join('\n');
};

export const buildInviteNoticeText = (requesterAbout: string): string =>
  [
    'Вас выбрали для Random Coffee ☕',
    '',
    'Немного о собеседнике:',
    requesterAbout,
    '',
    'Готовы познакомиться?',
  ].join('\n');

export const buildContactText = (other: UserLike): string =>
  `Отлично, взаимно! Вот контакт собеседника: ${formatUserMention(other)}.\n` +
  'Напишите первым — и хорошего вам кофе ☕';

export const buildRequesterAcceptedText = (other: UserLike): string =>
  `Ваше приглашение на Random Coffee приняли! Контакт собеседника: ${formatUserMention(
    other,
  )}.\nНапишите первым — и хорошего вам кофе ☕`;

export const buildDeclinedText = (): string =>
  'В этот раз собеседник не готов встретиться. Не беда — подберём кого-нибудь ещё!';

export const buildAnnouncementText = (a: UserLike, b: UserLike): string =>
  `☕ ${formatUserMention(a)} и ${formatUserMention(b)} договорились выпить ` +
  'кофе в рамках Random Coffee. Отличный повод познакомиться поближе!';
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- coffee-messages`
Expected: PASS (8 tests).

- [ ] **Step 5: Commit**

```bash
git add src/modules/network/coffee-messages.ts src/modules/network/coffee-messages.spec.ts
git commit -m "feat: add Random Coffee message and mention builders"
```

---

### Task 5: OpenRouterService

**Files:**
- Create: `src/modules/network/openrouter.service.ts`
- Test: `src/modules/network/openrouter.service.spec.ts`

**Interfaces:**
- Consumes: `AppConfigService` (`openrouterApiKey`, `openrouterModel`, `openrouterBaseUrl`).
- Produces: `interface CandidateInput { telegramId: string; about: string }`, `interface MatchResult { candidateTelegramId: string; description: string; reason: string }`, `OpenRouterService.rankMatch(requesterAbout: string, candidates: CandidateInput[]): Promise<MatchResult>` — бросает `Error` при HTTP-ошибке, невалидном JSON или если выбранный `candidateTelegramId` не из переданного списка.

- [ ] **Step 1: Write the failing test**

Create `src/modules/network/openrouter.service.spec.ts`:

```ts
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- openrouter.service`
Expected: FAIL — модуль `openrouter.service` не найден.

- [ ] **Step 3: Implement the service**

Create `src/modules/network/openrouter.service.ts`:

```ts
import { Injectable, Logger } from '@nestjs/common';
import { AppConfigService } from '@modules/config';

export interface CandidateInput {
  telegramId: string;
  about: string;
}

export interface MatchResult {
  candidateTelegramId: string;
  description: string;
  reason: string;
}

const SYSTEM_PROMPT =
  'Ты подбираешь собеседника для Random Coffee в сообществе выпускников. ' +
  'На основе анкеты инициатора выбери одного наиболее подходящего по интересам ' +
  'кандидата из списка. Верни строго JSON-объект с полями: ' +
  'candidateTelegramId (id выбранного кандидата строго из списка), ' +
  'description (краткое анонимное описание кандидата на русском, 1-3 предложения, ' +
  'без имени и без username), reason (одно предложение, почему вы подходите друг другу).';

@Injectable()
export class OpenRouterService {
  private readonly logger = new Logger(OpenRouterService.name);

  constructor(private readonly config: AppConfigService) {}

  async rankMatch(
    requesterAbout: string,
    candidates: CandidateInput[],
  ): Promise<MatchResult> {
    const userPrompt = this.buildUserPrompt(requesterAbout, candidates);

    const response = await fetch(
      `${this.config.openrouterBaseUrl}/chat/completions`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.config.openrouterApiKey}`,
        },
        body: JSON.stringify({
          model: this.config.openrouterModel,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            { role: 'user', content: userPrompt },
          ],
        }),
      },
    );

    if (!response.ok) {
      throw new Error(`OpenRouter HTTP ${response.status}`);
    }

    const data = await response.json();
    const content = data?.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error('OpenRouter returned empty content');
    }

    const parsed = JSON.parse(content);
    const candidateTelegramId = String(parsed.candidateTelegramId);
    if (!candidates.some((c) => c.telegramId === candidateTelegramId)) {
      throw new Error('OpenRouter chose an id outside the candidate list');
    }

    return {
      candidateTelegramId,
      description: String(parsed.description ?? ''),
      reason: String(parsed.reason ?? ''),
    };
  }

  private buildUserPrompt(
    requesterAbout: string,
    candidates: CandidateInput[],
  ): string {
    const list = candidates
      .map((c) => `- id=${c.telegramId}: ${c.about}`)
      .join('\n');
    return `Анкета инициатора:\n${requesterAbout}\n\nКандидаты:\n${list}`;
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- openrouter.service`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add src/modules/network/openrouter.service.ts src/modules/network/openrouter.service.spec.ts
git commit -m "feat: add OpenRouter match-ranking client"
```

---

### Task 6: NetworkService

**Files:**
- Create: `src/modules/network/network.service.ts`
- Test: `src/modules/network/network.service.spec.ts`

**Interfaces:**
- Consumes: `Repository<NetworkProfileEntity>`, `Repository<CoffeeInvitationEntity>`, `UserService` (`findUserByTgId`), `OpenRouterService` (`rankMatch`), types `CandidateInput`/`MatchResult` from Task 5, `CoffeeInvitationStatus` from Task 2.
- Produces:
  - `getProfile(telegramId: string): Promise<NetworkProfileEntity | null>`
  - `saveProfile(telegramId: string, about: string): Promise<NetworkProfileEntity>`
  - `buildPool(requesterTgId: string, excludeTgIds: string[]): Promise<CandidateInput[]>`
  - `findMatch(requesterAbout: string, pool: CandidateInput[]): Promise<MatchResult>` (фолбэк на случайного кандидата при ошибке OpenRouter; вызывать только для непустого `pool`)
  - `createInvitation(requesterTgId: string, candidateTgId: string): Promise<CoffeeInvitationEntity>`
  - `getInvitation(id: number): Promise<CoffeeInvitationEntity | null>`
  - `setInvitationStatus(id: number, status: CoffeeInvitationStatus): Promise<CoffeeInvitationEntity | null>`

- [ ] **Step 1: Write the failing test**

Create `src/modules/network/network.service.spec.ts`:

```ts
import { NetworkService } from './network.service';
import { NetworkProfileEntity, CoffeeInvitationEntity } from './entities';

class MemoryRepository<T extends { id?: number }> {
  rows: T[] = [];
  private nextId = 1;
  create(data: Partial<T>): T {
    return { ...(data as T) };
  }
  async save(data: T): Promise<T> {
    if (!data.id) data.id = this.nextId++;
    const index = this.rows.findIndex((row) => row.id === data.id);
    if (index >= 0) this.rows[index] = data;
    else this.rows.push(data);
    return data;
  }
  async findOneBy(where: Partial<T>): Promise<T | null> {
    return this.rows.find((row) => this.matches(row, where)) || null;
  }
  async find(query?: { where?: Partial<T> }): Promise<T[]> {
    return query?.where
      ? this.rows.filter((row) => this.matches(row, query.where))
      : [...this.rows];
  }
  private matches(row: T, where: Partial<T>): boolean {
    return Object.entries(where).every(([key, value]) => row[key] === value);
  }
}

const makeService = (opts?: { rankMatch?: jest.Mock }) => {
  const profileRepo = new MemoryRepository<NetworkProfileEntity>();
  const invitationRepo = new MemoryRepository<CoffeeInvitationEntity>();
  const users: Record<string, { telegramId: string; isVerified: number }> = {
    '1': { telegramId: '1', isVerified: 1 },
    '2': { telegramId: '2', isVerified: 1 },
    '3': { telegramId: '3', isVerified: 0 },
  };
  const userService = {
    findUserByTgId: jest.fn(async (id: string | number) => users[String(id)] || null),
  };
  const openRouter = {
    rankMatch: opts?.rankMatch ?? jest.fn(),
  };
  const service = new NetworkService(
    profileRepo as any,
    invitationRepo as any,
    userService as any,
    openRouter as any,
  );
  return { service, profileRepo, invitationRepo, userService, openRouter };
};

describe('NetworkService', () => {
  it('upserts a profile and keeps it opted in', async () => {
    const { service, profileRepo } = makeService();
    await service.saveProfile('1', 'Первый текст');
    await service.saveProfile('1', 'Обновлённый текст');
    expect(profileRepo.rows).toHaveLength(1);
    expect(profileRepo.rows[0].about).toBe('Обновлённый текст');
    expect(profileRepo.rows[0].optedIn).toBe(true);
  });

  it('builds a pool of verified, opted-in profiles excluding the requester and excluded ids', async () => {
    const { service } = makeService();
    await service.saveProfile('1', 'A'); // requester
    await service.saveProfile('2', 'B'); // valid candidate
    await service.saveProfile('3', 'C'); // not verified -> excluded

    const pool = await service.buildPool('1', []);
    expect(pool).toEqual([{ telegramId: '2', about: 'B' }]);
  });

  it('excludes candidates with a pending or accepted invitation in either direction', async () => {
    const { service } = makeService();
    await service.saveProfile('1', 'A');
    await service.saveProfile('2', 'B');
    await service.createInvitation('1', '2');

    const pool = await service.buildPool('1', []);
    expect(pool).toEqual([]);
  });

  it('excludes explicitly passed shown ids', async () => {
    const { service } = makeService();
    await service.saveProfile('1', 'A');
    await service.saveProfile('2', 'B');

    const pool = await service.buildPool('1', ['2']);
    expect(pool).toEqual([]);
  });

  it('returns the OpenRouter match when ranking succeeds', async () => {
    const rankMatch = jest.fn(async () => ({
      candidateTelegramId: '2',
      description: 'desc',
      reason: 'why',
    }));
    const { service } = makeService({ rankMatch });
    const result = await service.findMatch('A', [{ telegramId: '2', about: 'B' }]);
    expect(result.candidateTelegramId).toBe('2');
  });

  it('falls back to a pool candidate when OpenRouter throws', async () => {
    const rankMatch = jest.fn(async () => {
      throw new Error('network down');
    });
    const { service } = makeService({ rankMatch });
    const pool = [{ telegramId: '2', about: 'B' }];
    const result = await service.findMatch('A', pool);
    expect(result.candidateTelegramId).toBe('2');
    expect(result.description.length).toBeGreaterThan(0);
  });

  it('transitions an invitation status and reports missing invitations', async () => {
    const { service } = makeService();
    const invitation = await service.createInvitation('1', '2');
    expect(invitation.status).toBe('pending');

    const accepted = await service.setInvitationStatus(invitation.id, 'accepted');
    expect(accepted?.status).toBe('accepted');

    const missing = await service.setInvitationStatus(9999, 'declined');
    expect(missing).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- network.service`
Expected: FAIL — модуль `network.service` не найден.

- [ ] **Step 3: Implement the service**

Create `src/modules/network/network.service.ts`:

```ts
import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UserService } from '@modules/user';
import {
  CoffeeInvitationEntity,
  CoffeeInvitationStatus,
  NetworkProfileEntity,
} from './entities';
import {
  CandidateInput,
  MatchResult,
  OpenRouterService,
} from './openrouter.service';

@Injectable()
export class NetworkService {
  private readonly logger = new Logger(NetworkService.name);

  constructor(
    @InjectRepository(NetworkProfileEntity)
    private readonly profileRepository: Repository<NetworkProfileEntity>,
    @InjectRepository(CoffeeInvitationEntity)
    private readonly invitationRepository: Repository<CoffeeInvitationEntity>,
    private readonly userService: UserService,
    private readonly openRouter: OpenRouterService,
  ) {}

  async getProfile(telegramId: string): Promise<NetworkProfileEntity | null> {
    return this.profileRepository.findOneBy({ telegramId });
  }

  async saveProfile(
    telegramId: string,
    about: string,
  ): Promise<NetworkProfileEntity> {
    const existing = await this.profileRepository.findOneBy({ telegramId });
    const profile =
      existing || this.profileRepository.create({ telegramId, optedIn: true });
    profile.about = about;
    profile.optedIn = true;
    return this.profileRepository.save(profile);
  }

  async buildPool(
    requesterTgId: string,
    excludeTgIds: string[],
  ): Promise<CandidateInput[]> {
    const profiles = await this.profileRepository.find({
      where: { optedIn: true },
    });
    const blocked = new Set<string>([requesterTgId, ...excludeTgIds]);

    const invitations = await this.invitationRepository.find();
    for (const invitation of invitations) {
      if (invitation.status !== 'pending' && invitation.status !== 'accepted') {
        continue;
      }
      if (invitation.requesterTgId === requesterTgId) {
        blocked.add(invitation.candidateTgId);
      }
      if (invitation.candidateTgId === requesterTgId) {
        blocked.add(invitation.requesterTgId);
      }
    }

    const pool: CandidateInput[] = [];
    for (const profile of profiles) {
      if (blocked.has(profile.telegramId)) continue;
      const user = await this.userService.findUserByTgId(profile.telegramId);
      if (!user || user.isVerified !== 1) continue;
      pool.push({ telegramId: profile.telegramId, about: profile.about });
    }
    return pool;
  }

  async findMatch(
    requesterAbout: string,
    pool: CandidateInput[],
  ): Promise<MatchResult> {
    try {
      return await this.openRouter.rankMatch(requesterAbout, pool);
    } catch (error) {
      this.logger.error(`OpenRouter rankMatch failed: ${error?.message}`);
      const candidate = pool[Math.floor(Math.random() * pool.length)];
      return {
        candidateTelegramId: candidate.telegramId,
        description: 'Участник нашего сообщества с близкими интересами.',
        reason: '',
      };
    }
  }

  async createInvitation(
    requesterTgId: string,
    candidateTgId: string,
  ): Promise<CoffeeInvitationEntity> {
    return this.invitationRepository.save(
      this.invitationRepository.create({
        requesterTgId,
        candidateTgId,
        status: 'pending',
      }),
    );
  }

  async getInvitation(id: number): Promise<CoffeeInvitationEntity | null> {
    return this.invitationRepository.findOneBy({ id });
  }

  async setInvitationStatus(
    id: number,
    status: CoffeeInvitationStatus,
  ): Promise<CoffeeInvitationEntity | null> {
    const invitation = await this.invitationRepository.findOneBy({ id });
    if (!invitation) return null;
    invitation.status = status;
    return this.invitationRepository.save(invitation);
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- network.service`
Expected: PASS (7 tests).

- [ ] **Step 5: Commit**

```bash
git add src/modules/network/network.service.ts src/modules/network/network.service.spec.ts
git commit -m "feat: add NetworkService pool, matching and invitation logic"
```

---

### Task 7: NetworkModule и подключение к приложению

**Files:**
- Create: `src/modules/network/network.module.ts`
- Create: `src/modules/network/index.ts`
- Modify: `src/modules/app/app.module.ts`
- Modify: `src/modules/bot/tg-bot.module.ts`

**Interfaces:**
- Consumes: `NetworkService`, `OpenRouterService`, entities (Tasks 2/5/6), `UserModule`, `AppConfigModule`.
- Produces: `NetworkModule` (exports `NetworkService`, `OpenRouterService`), barrel `@modules/network`.

- [ ] **Step 1: Create the module**

Create `src/modules/network/network.module.ts`:

```ts
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppConfigModule } from '@modules/config';
import { UserModule } from '@modules/user';
import { CoffeeInvitationEntity, NetworkProfileEntity } from './entities';
import { NetworkService } from './network.service';
import { OpenRouterService } from './openrouter.service';

@Module({
  imports: [
    AppConfigModule,
    UserModule,
    TypeOrmModule.forFeature([NetworkProfileEntity, CoffeeInvitationEntity]),
  ],
  providers: [NetworkService, OpenRouterService],
  exports: [NetworkService, OpenRouterService],
})
export class NetworkModule {}
```

- [ ] **Step 2: Create the barrel**

Create `src/modules/network/index.ts`:

```ts
export * from './network.module';
export * from './network.service';
export * from './openrouter.service';
export * from './coffee-keyboard';
export * from './coffee-messages';
export * from './entities';
```

- [ ] **Step 3: Register NetworkModule in AppModule**

In `src/modules/app/app.module.ts`:
- Add import:
```ts
import { NetworkModule } from '@modules/network';
```
- Add `NetworkModule` to the `imports` array:
```ts
  imports: [AppConfigModule, TelegramBotModule, UserModule, SendModule, NetworkModule],
```

- [ ] **Step 4: Import NetworkModule into the bot module**

In `src/modules/bot/tg-bot.module.ts`:
- Add import:
```ts
import { NetworkModule } from '@modules/network';
```
- Add `NetworkModule` to the `imports` array (after `SendModule`):
```ts
    UserModule,
    RatingModule,
    SendModule,
    NetworkModule,
```

- [ ] **Step 5: Verify the project builds and all tests pass**

Run: `npm run build`
Expected: build succeeds, no TypeScript errors.

Run: `npm test`
Expected: all suites pass (existing + new from Tasks 1-6).

- [ ] **Step 6: Commit**

```bash
git add src/modules/network/network.module.ts src/modules/network/index.ts src/modules/app/app.module.ts src/modules/bot/tg-bot.module.ts
git commit -m "feat: wire NetworkModule into app and bot modules"
```

---

### Task 8: Точка входа в меню и сбор анкеты «О себе»

**Files:**
- Modify: `src/modules/bot/types/registering-user.context.ts`
- Modify: `src/modules/bot/tg-bot.service.ts`

**Interfaces:**
- Consumes: `NetworkService` (`getProfile`, `saveProfile`, `buildPool`, `findMatch`), `buildCoffeeMenuKeyboard`, `buildCandidateKeyboard`, `buildMatchText` (Tasks 3/4/6).
- Produces: session fields `coffeeShownIds?: string[]`, `coffeeLastCandidateTgId?: string`; private method `_runCoffeeMatch(ctx)`; coffee menu button attached to verified-user replies; handling of `state === 'coffee_awaiting_about'`.

This task wires Telegram handlers. The bot service has no unit tests in this codebase (handlers are verified by build + manual run), so verification is `npm run build` + a manual smoke test.

- [ ] **Step 1: Add session fields**

In `src/modules/bot/types/registering-user.context.ts`, add to `SessionData` (after `sendSettings?`):

```ts
  sendSettings?: SendSettings;
  coffeeShownIds?: string[];
  coffeeLastCandidateTgId?: string;
```

- [ ] **Step 2: Import network helpers into the bot service**

In `src/modules/bot/tg-bot.service.ts`, add imports near the other module imports. Import ONLY what Task 8 uses (the invitation-flow helpers are added in Task 9, when they are first used, to avoid unused-import build errors):

```ts
import {
  NetworkService,
  buildCandidateKeyboard,
  buildCoffeeMenuKeyboard,
  buildMatchText,
} from '@modules/network';
```

- [ ] **Step 3: Inject NetworkService**

In the constructor of `TelegramBotUpdateService`, add the parameter (after `_sendService`):

```ts
    private readonly _sendService: SendService,
    private readonly _networkService: NetworkService,
    @InjectBot() private readonly bot: Telegraf,
```

- [ ] **Step 4: Attach the coffee menu button to verified-user replies**

In `handleStart`, the two verified branches currently call `ctx.reply(...)` with only text. Add the menu keyboard to both verified replies:

Replace:
```ts
      if (isChatMember) {
        // Answer user verified and subscribed
        await ctx.reply(
          'Привет! Вы уже верифицированы как член сообщества и состоите в чате выпускников ИТМО',
        );
        return;
      } else {
        // Answer join group
        await ctx.reply(
          `Привет! Вы уже верифицированы как член сообщества, но не состоите в чате. Приглашаем присоединиться по ссылке: ${await this._generateInviteLink(ctx, this._config.groupId)}`,
        );
        return;
      }
```
with:
```ts
      if (isChatMember) {
        // Answer user verified and subscribed
        await ctx.reply(
          'Привет! Вы уже верифицированы как член сообщества и состоите в чате выпускников ИТМО.\n\nХотите познакомиться с кем-то из участников? Нажмите кнопку ниже.',
          { reply_markup: buildCoffeeMenuKeyboard() },
        );
        return;
      } else {
        // Answer join group
        await ctx.reply(
          `Привет! Вы уже верифицированы как член сообщества, но не состоите в чате. Приглашаем присоединиться по ссылке: ${await this._generateInviteLink(ctx, this._config.groupId)}`,
          { reply_markup: buildCoffeeMenuKeyboard() },
        );
        return;
      }
```

- [ ] **Step 5: Handle the "about" answer in handleText**

In `handleText`, immediately after the `if (ctx.session.state === 'awaiting_message') { ... }` block (and before the `if ('text' in ctx.message)` block), add:

```ts
    if (ctx.session.state === 'coffee_awaiting_about') {
      const about = ctx.message.text?.trim();
      if (!about) {
        await ctx.reply('Пожалуйста, пришлите пару предложений о себе текстом.');
        return;
      }
      await this._networkService.saveProfile(String(ctx.from.id), about);
      ctx.session.state = null;
      ctx.session.coffeeShownIds = [];
      await ctx.reply('Спасибо! Подбираю собеседника…');
      await this._runCoffeeMatch(ctx);
      return;
    }
```

- [ ] **Step 6: Add the `_runCoffeeMatch` helper**

Add this private method to `TelegramBotUpdateService` (near the other private helpers):

```ts
  private async _runCoffeeMatch(@Ctx() ctx: UserContext): Promise<void> {
    const requesterTgId = String(ctx.from.id);
    const profile = await this._networkService.getProfile(requesterTgId);
    if (!profile) {
      ctx.session.state = 'coffee_awaiting_about';
      ctx.session.coffeeShownIds = [];
      await ctx.reply(
        'Чтобы подобрать собеседника, расскажите пару предложений о себе: ' +
          'чем занимаетесь, какие интересы, чем можете быть полезны и что вам интересно обсудить.',
      );
      return;
    }

    const shown = ctx.session.coffeeShownIds ?? [];
    const pool = await this._networkService.buildPool(requesterTgId, shown);
    if (!pool.length) {
      await ctx.reply('Пока некого предложить. Попробуйте позже!');
      return;
    }

    const match = await this._networkService.findMatch(profile.about, pool);
    ctx.session.coffeeLastCandidateTgId = match.candidateTelegramId;
    await ctx.reply(buildMatchText(match.description, match.reason), {
      reply_markup: buildCandidateKeyboard(match.candidateTelegramId),
    });
  }
```

- [ ] **Step 7: Verify the project builds and tests pass**

Run: `npm run build`
Expected: build succeeds. (The `coffee_start` / invite / skip / accept / decline callback handlers are added in Task 9; only the menu entry, the `about` collection and `_runCoffeeMatch` exist after this task.)

Run: `npm test`
Expected: all existing suites still pass.

- [ ] **Step 8: Commit**

```bash
git add src/modules/bot/types/registering-user.context.ts src/modules/bot/tg-bot.service.ts
git commit -m "feat: add Random Coffee menu entry and about-profile collection"
```

---

### Task 9: Подбор, цикл «Дальше», приглашение, согласие, обмен контактами и анонс

**Files:**
- Modify: `src/modules/bot/tg-bot.service.ts`

**Interfaces:**
- Consumes: `NetworkService` (`getProfile`, `createInvitation`, `getInvitation`, `setInvitationStatus`), `UserService` (`findUserByTgId`), keyboards and message builders from Tasks 3/4, `_runCoffeeMatch` from Task 8.
- Produces: callback handlers for `coffee_start`, `coffee_skip:<id>`, `coffee_invite:<candidateTgId>`, `coffee_accept:<invitationId>`, `coffee_decline:<invitationId>`.

This task wires Telegram callbacks; verification is `npm run build` + manual smoke test.

- [ ] **Step 1: Add the remaining imports**

In `src/modules/bot/tg-bot.service.ts`, extend the network imports to include the invitation flow helpers:

```ts
import {
  buildCandidateKeyboard,
  buildCoffeeMenuKeyboard,
  buildInvitationKeyboard,
  buildRetryKeyboard,
} from '@modules/network';
import {
  buildAnnouncementText,
  buildContactText,
  buildDeclinedText,
  buildInviteNoticeText,
  buildMatchText,
  buildRequesterAcceptedText,
} from '@modules/network';
```

- [ ] **Step 2: Handle `coffee_start` and `coffee_skip`**

In `handleCallbackQuery`, add these blocks near the other `data.startsWith(...)` checks (after the `event_join:` block):

```ts
    if (data === 'coffee_start') {
      await ctx.answerCbQuery();
      const user = await this._userService.findUserByTgId(ctx.from.id);
      if (!user || user.isVerified !== 1) {
        await ctx.reply(
          'Random Coffee доступен только верифицированным участникам клуба.',
        );
        return;
      }
      ctx.session.coffeeShownIds = [];
      await this._runCoffeeMatch(ctx);
      return;
    }

    if (data.startsWith('coffee_skip:')) {
      await ctx.answerCbQuery();
      const skippedId = data.slice('coffee_skip:'.length);
      const shown = ctx.session.coffeeShownIds ?? [];
      if (!shown.includes(skippedId)) shown.push(skippedId);
      ctx.session.coffeeShownIds = shown;
      await this._runCoffeeMatch(ctx);
      return;
    }
```

- [ ] **Step 3: Handle `coffee_invite`**

Add after the `coffee_skip:` block:

```ts
    if (data.startsWith('coffee_invite:')) {
      await ctx.answerCbQuery();
      const candidateTgId = data.slice('coffee_invite:'.length);
      const requesterTgId = String(ctx.from.id);
      const requesterProfile = await this._networkService.getProfile(requesterTgId);
      if (!requesterProfile) {
        await ctx.reply('Сначала заполните анкету «О себе».');
        return;
      }

      const invitation = await this._networkService.createInvitation(
        requesterTgId,
        candidateTgId,
      );

      try {
        await this.bot.telegram.sendMessage(
          candidateTgId,
          buildInviteNoticeText(requesterProfile.about),
          {
            parse_mode: 'HTML',
            reply_markup: buildInvitationKeyboard(invitation.id),
          },
        );
        await ctx.reply(
          'Отправил приглашение! Сообщу, как только участник ответит.',
        );
      } catch (error) {
        this._logger.error(`Failed to send coffee invite: ${error?.message}`);
        await this._networkService.setInvitationStatus(invitation.id, 'declined');
        await ctx.reply(
          'Не удалось связаться с участником (возможно, он не начинал диалог с ботом). Попробуем кого-то ещё.',
          { reply_markup: buildRetryKeyboard() },
        );
      }
      return;
    }
```

- [ ] **Step 4: Handle `coffee_accept`**

Add after the `coffee_invite:` block:

```ts
    if (data.startsWith('coffee_accept:')) {
      await ctx.answerCbQuery();
      const invitationId = Number(data.slice('coffee_accept:'.length));
      const invitation = await this._networkService.getInvitation(invitationId);
      if (!invitation || invitation.status !== 'pending') {
        await ctx.reply('Это приглашение уже неактуально.');
        return;
      }

      await this._networkService.setInvitationStatus(invitationId, 'accepted');

      const requester = await this._userService.findUserByTgId(invitation.requesterTgId);
      const candidate = await this._userService.findUserByTgId(invitation.candidateTgId);

      // candidate (B) is the one tapping accept now
      await ctx.reply(buildContactText(requester || { telegramId: invitation.requesterTgId }), {
        parse_mode: 'HTML',
      });

      try {
        await this.bot.telegram.sendMessage(
          invitation.requesterTgId,
          buildRequesterAcceptedText(candidate || { telegramId: invitation.candidateTgId }),
          { parse_mode: 'HTML' },
        );
      } catch (error) {
        this._logger.error(`Failed to notify requester: ${error?.message}`);
      }

      try {
        await this.bot.telegram.sendMessage(
          this._config.groupId,
          buildAnnouncementText(
            requester || { telegramId: invitation.requesterTgId },
            candidate || { telegramId: invitation.candidateTgId },
          ),
          { parse_mode: 'HTML' },
        );
      } catch (error) {
        this._logger.error(`Failed to post coffee announcement: ${error?.message}`);
      }
      return;
    }
```

- [ ] **Step 5: Handle `coffee_decline`**

Add after the `coffee_accept:` block:

```ts
    if (data.startsWith('coffee_decline:')) {
      await ctx.answerCbQuery();
      const invitationId = Number(data.slice('coffee_decline:'.length));
      const invitation = await this._networkService.getInvitation(invitationId);
      if (!invitation || invitation.status !== 'pending') {
        await ctx.reply('Это приглашение уже неактуально.');
        return;
      }

      await this._networkService.setInvitationStatus(invitationId, 'declined');
      await ctx.reply('Хорошо, передавать контакты не будем.');

      try {
        await this.bot.telegram.sendMessage(
          invitation.requesterTgId,
          buildDeclinedText(),
          { reply_markup: buildRetryKeyboard() },
        );
      } catch (error) {
        this._logger.error(`Failed to notify requester of decline: ${error?.message}`);
      }
      return;
    }
```

- [ ] **Step 6: Verify the project builds and tests pass**

Run: `npm run build`
Expected: build succeeds.

Run: `npm test`
Expected: all suites pass.

- [ ] **Step 7: Manual smoke test (document, do not skip reasoning)**

With two test Telegram accounts (both verified, both having started the bot):
1. Account A: `/start` → tap «☕ Random coffee» → bot asks for "О себе" → send text → bot shows an anonymized candidate (B) with «☕ Coffee» / «➡️ Дальше».
2. Tap «➡️ Дальше» → a different candidate appears (or "Пока некого предложить").
3. Tap «☕ Coffee» → Account B receives «Вас выбрали для Random Coffee» + A's about + «Согласиться»/«Отказаться».
4. B taps «Согласиться» → both A and B receive each other's contact; the group chat (`GROUP_ID`) gets the named announcement.
5. Repeat and have B tap «Отказаться» → A gets a soft notice with «🔄 Подобрать другого».

- [ ] **Step 8: Commit**

```bash
git add src/modules/bot/tg-bot.service.ts
git commit -m "feat: handle Random Coffee match, invite, approve and announcement"
```

---

### Task 10: Документация

**Files:**
- Modify: `README.md`

**Interfaces:** none (docs only).

- [ ] **Step 1: Document the feature and env vars**

In `README.md`:
- Under `## Environment`, add the three OpenRouter variables to the variable list:
```
- `OPENROUTER_API_KEY` - ключ OpenRouter для подбора собеседника в Random Coffee.
- `OPENROUTER_MODEL` - модель OpenRouter (по умолчанию `openai/gpt-4o-mini`).
- `OPENROUTER_BASE_URL` - базовый URL OpenRouter (по умолчанию `https://openrouter.ai/api/v1`).
```
- Add a new section after `### \`/send\` flow`:

```markdown
## Random Coffee

Верифицированные участники могут найти собеседника по интересам.

1. В личке у бота (`/start`) появляется кнопка «☕ Random coffee».
2. При первом запуске бот просит заполнить анкету «О себе» (свободный текст про интересы и чем можете быть полезны). Анкета сохраняется и переиспользуется.
3. Бот через OpenRouter ранжирует пул анкет и предлагает анонимного кандидата (без username) с кратким описанием. Можно нажать «☕ Coffee» или «➡️ Дальше».
4. «☕ Coffee» отправляет выбранному участнику уведомление «Вас выбрали для Random Coffee» с анонимным описанием инициатора и кнопками «Согласиться» / «Отказаться».
5. При согласии бот присылает обоим контакты друг друга и публикует в `GROUP_ID` анонс, что участники договорились выпить кофе.

Если OpenRouter недоступен, бот выбирает кандидата случайно из пула, чтобы функция не падала. Кандидаты, которых уже показали в текущей сессии или с кем есть активное приглашение, исключаются.
```

- [ ] **Step 2: Commit**

```bash
git add README.md
git commit -m "docs: document Random Coffee feature and OpenRouter config"
```

---

## Self-Review

**Spec coverage:**
- Источник интересов — анкета «О себе» → Tasks 2 (entity), 8 (collection). ✓
- Точка входа — кнопка в меню для верифицированных → Tasks 3, 8 (button on verified replies), 9 (`coffee_start` verifies `isVerified === 1`). ✓
- ИИ ранжирует + описывает → Tasks 5 (OpenRouterService), 6 (findMatch). ✓
- B видит анонимное описание A → Task 9 (`buildInviteNoticeText(requesterProfile.about)`; A's about is self-written, без username). ✓
- Анонс в чате с именами → Tasks 4 (`buildAnnouncementText`), 9 (post to `GROUP_ID`). ✓
- Пул: верифицированные + профиль + optedIn, исключая self/показанных/активные приглашения → Task 6 (`buildPool`) + tests. ✓
- Фолбэк при сбое OpenRouter → Task 6 (`findMatch`) + test. ✓
- Контакт без username → Task 4 (`formatUserMention` HTML tg-link) + test. ✓
- Цикл «Дальше» и состояние в сессии → Tasks 8 (`coffeeShownIds`), 9 (`coffee_skip`). ✓
- Повторная обработка приглашения → Task 9 (status !== 'pending' guards). ✓
- Миграция в production → Task 2 (registered in both data sources). ✓

**Placeholder scan:** Каждый шаг содержит конкретный код/команды. Нет TBD/TODO. ✓ (Note: Task 8 Step 2 imports are corrected in Step 7 to avoid unused-import build errors — the final import set lives in Task 9 Step 1.)

**Type consistency:** `MatchResult` / `CandidateInput` определены в Task 5 и используются неизменно в Task 6. `CoffeeInvitationStatus` из Task 2 используется в Task 6. Имена методов `getProfile`/`saveProfile`/`buildPool`/`findMatch`/`createInvitation`/`getInvitation`/`setInvitationStatus` совпадают между Task 6 и потребителями в Tasks 8-9. Callback-data префиксы (`coffee_start`, `coffee_invite:`, `coffee_skip:`, `coffee_accept:`, `coffee_decline:`) согласованы между клавиатурами (Task 3) и обработчиками (Task 9). ✓
