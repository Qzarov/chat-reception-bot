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
  const lines = ['Нашёл для вас собеседника на Random Coffee ☕', '', escapeHtml(description)];
  if (reason) lines.push('', `💡 ${escapeHtml(reason)}`);
  lines.push('', 'Хотите выпить кофе с этим участником?');
  return lines.join('\n');
};

export const buildInviteNoticeText = (requesterAbout: string): string =>
  [
    'Вас выбрали для Random Coffee ☕',
    '',
    'Немного о собеседнике:',
    escapeHtml(requesterAbout),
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
