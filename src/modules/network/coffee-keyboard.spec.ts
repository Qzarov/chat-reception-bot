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
