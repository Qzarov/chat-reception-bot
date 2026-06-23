import {
  buildAnnouncementText,
  buildContactText,
  buildInviteNoticeText,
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

  it('escapes HTML special chars in the description', () => {
    expect(buildMatchText('R&D <lab>', '')).toContain('R&amp;D &lt;lab&gt;');
  });

  it('escapes HTML special chars in the about', () => {
    expect(buildInviteNoticeText('A & B <x>')).toContain('A &amp; B &lt;x&gt;');
  });
});
