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
