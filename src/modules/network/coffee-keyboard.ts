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
