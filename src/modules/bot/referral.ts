/**
 * Referral links: https://t.me/<bot>?start=ref_<referrer telegram id>.
 *
 * Kept free of Nest/TypeORM imports so the rules can be unit-tested directly.
 */

export const REFERRAL_PAYLOAD_PREFIX = 'ref_';

// Telegram limits a single message to 4096 characters.
const MAX_MESSAGE_LENGTH = 4000;

export interface ReferralUser {
  telegramId?: string;
  username?: string;
  firstName?: string;
  lastName?: string;
  isVerified?: number;
  referrerTelegramId?: string;
}

export function buildReferralLink(
  botUsername: string,
  telegramId: string | number,
): string {
  return `https://t.me/${botUsername}?start=${REFERRAL_PAYLOAD_PREFIX}${telegramId}`;
}

/** Returns the referrer's telegram id, or null if the payload is not a referral. */
export function parseReferralPayload(payload?: string | null): string | null {
  if (!payload) return null;
  const match = new RegExp(`^${REFERRAL_PAYLOAD_PREFIX}(\\d{1,20})$`).exec(
    payload.trim(),
  );
  return match ? match[1] : null;
}

/**
 * A referrer is recorded once, only for someone who is not yet a club member,
 * and never pointing at themselves.
 */
export function canAssignReferrer(
  user: ReferralUser | null,
  userTelegramId: string,
  referrerTelegramId: string,
): boolean {
  if (referrerTelegramId === userTelegramId) return false;
  if (user === null) return true;
  if (user.referrerTelegramId) return false;
  return user.isVerified !== 1;
}

export function formatReferralUser(user: ReferralUser): string {
  const name = [user.lastName, user.firstName].filter(Boolean).join(' ');
  const handle = user.username ? `@${user.username}` : `id ${user.telegramId}`;
  return name ? `${handle} (${name})` : handle;
}

/** Line for the admins' form message; empty when the user came on their own. */
export function formatInvitedByLine(
  user: ReferralUser,
  referrer: ReferralUser | null,
): string {
  if (!user.referrerTelegramId) return '';
  const who = referrer
    ? formatReferralUser(referrer)
    : `id ${user.referrerTelegramId}`;
  return `\nПришёл по приглашению: ${who}`;
}

export function formatReferralApprovedNotice(
  referral: ReferralUser,
  referralsInClub: number,
): string {
  return (
    `Ваш друг ${formatReferralUser(referral)} принят в клуб выпускников ИТМО по вашему приглашению. Спасибо!` +
    `\nВсего приглашённых вами в клубе: ${referralsInClub}. Подробнее — /ref`
  );
}

function formatStatus(user: ReferralUser): string {
  if (user.isVerified === 1) return '✅ в клубе';
  if (user.isVerified === -1) return '❌ отклонён';
  if (!user.lastName && !user.firstName) return '📝 анкета не заполнена';
  return '⏳ на проверке';
}

export function formatReferralReport(params: {
  user: ReferralUser;
  referralLink: string | null;
  referrer: ReferralUser | null;
  referrals: ReferralUser[];
}): string {
  const { user, referralLink, referrer, referrals } = params;
  const lines: string[] = [];

  if (referralLink) {
    lines.push(
      'Ваша реферальная ссылка — отправьте её друзьям-выпускникам ИТМО:',
      referralLink,
    );
  } else {
    lines.push(
      'Личная реферальная ссылка появится после подтверждения вашего статуса выпускника.',
    );
  }

  lines.push('');
  if (referrer) {
    lines.push(`Вас пригласил: ${formatReferralUser(referrer)}`);
  } else if (user.referrerTelegramId) {
    lines.push(`Вас пригласил: id ${user.referrerTelegramId}`);
  } else {
    lines.push('Вы пришли без приглашения.');
  }

  lines.push('');
  if (!referrals.length) {
    lines.push('Пока по вашей ссылке никто не пришёл.');
    return lines.join('\n');
  }

  const verified = referrals.filter((r) => r.isVerified === 1).length;
  lines.push(`Ваши рефералы: ${referrals.length} (в клубе: ${verified})`);

  const header = lines.join('\n');
  const items = referrals.map(
    (r, i) => `${i + 1}. ${formatReferralUser(r)} — ${formatStatus(r)}`,
  );

  let body = '';
  for (let i = 0; i < items.length; i++) {
    const rest = items.length - i;
    const tail = `\n…и ещё ${rest}`;
    if (
      header.length + body.length + items[i].length + 1 + tail.length >
      MAX_MESSAGE_LENGTH
    ) {
      body += tail;
      break;
    }
    body += `\n${items[i]}`;
  }
  return header + body;
}
