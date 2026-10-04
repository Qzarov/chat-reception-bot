import {
  buildReferralLink,
  canAssignReferrer,
  formatInvitedByLine,
  formatReferralApprovedNotice,
  formatReferralReport,
  parseReferralPayload,
} from './referral';

describe('referral', () => {
  describe('buildReferralLink / parseReferralPayload', () => {
    it('round-trips the referrer id through the /start payload', () => {
      const link = buildReferralLink('alumni_reception_bot', '726356323');
      expect(link).toBe(
        'https://t.me/alumni_reception_bot?start=ref_726356323',
      );
      expect(
        parseReferralPayload(new URL(link).searchParams.get('start')),
      ).toBe('726356323');
    });

    it.each([
      undefined,
      null,
      '',
      'ref_',
      'ref_abc',
      'ref_12x',
      'promo_123',
      'ref_1 2',
    ])('ignores non-referral payload %p', (payload) => {
      expect(parseReferralPayload(payload)).toBeNull();
    });
  });

  describe('canAssignReferrer', () => {
    it('allows a brand-new user', () => {
      expect(canAssignReferrer(null, '2', '1')).toBe(true);
    });

    it('rejects self-referral', () => {
      expect(canAssignReferrer(null, '1', '1')).toBe(false);
    });

    it('allows a known user who is not a member yet', () => {
      expect(canAssignReferrer({ isVerified: 0 }, '2', '1')).toBe(true);
      expect(canAssignReferrer({ isVerified: -1 }, '2', '1')).toBe(true);
    });

    it('never overrides an existing referrer', () => {
      expect(
        canAssignReferrer({ isVerified: 0, referrerTelegramId: '3' }, '2', '1'),
      ).toBe(false);
    });

    it('does not count club members as referrals', () => {
      expect(canAssignReferrer({ isVerified: 1 }, '2', '1')).toBe(false);
    });
  });

  describe('formatReferralReport', () => {
    const user = { telegramId: '1', isVerified: 1 };

    it('shows link, referrer and referral list with statuses', () => {
      const text = formatReferralReport({
        user: { ...user, referrerTelegramId: '9' },
        referralLink: 'https://t.me/bot?start=ref_1',
        referrer: {
          telegramId: '9',
          username: 'boss',
          lastName: 'Иванов',
          firstName: 'Иван',
        },
        referrals: [
          {
            telegramId: '2',
            username: 'a',
            lastName: 'Петров',
            firstName: 'Пётр',
            isVerified: 1,
          },
          {
            telegramId: '3',
            lastName: 'Сидоров',
            firstName: 'Сидр',
            isVerified: 0,
          },
          { telegramId: '4', username: 'c', isVerified: 0 },
          { telegramId: '5', username: 'd', lastName: 'Нет', isVerified: -1 },
        ],
      });

      expect(text).toContain('https://t.me/bot?start=ref_1');
      expect(text).toContain('Вас пригласил: @boss (Иванов Иван)');
      expect(text).toContain('Ваши рефералы: 4 (в клубе: 1)');
      expect(text).toContain('1. @a (Петров Пётр) — ✅ в клубе');
      expect(text).toContain('2. id 3 (Сидоров Сидр) — ⏳ на проверке');
      expect(text).toContain('3. @c — 📝 анкета не заполнена');
      expect(text).toContain('4. @d (Нет) — ❌ отклонён');
    });

    it('explains missing link and referrer', () => {
      const text = formatReferralReport({
        user: { telegramId: '1', isVerified: 0 },
        referralLink: null,
        referrer: null,
        referrals: [],
      });

      expect(text).toContain('появится после подтверждения');
      expect(text).toContain('Вы пришли без приглашения.');
      expect(text).toContain('Пока по вашей ссылке никто не пришёл.');
    });

    it('stays within the Telegram message limit for long lists', () => {
      const referrals = Array.from({ length: 500 }, (_, i) => ({
        telegramId: String(i),
        username: `user_with_a_long_name_${i}`,
        lastName: 'Константинопольский',
        firstName: 'Владислав',
        isVerified: 1,
      }));
      const text = formatReferralReport({
        user,
        referralLink: 'https://t.me/bot?start=ref_1',
        referrer: null,
        referrals,
      });

      expect(text.length).toBeLessThanOrEqual(4096);
      expect(text).toContain('Ваши рефералы: 500 (в клубе: 500)');
      expect(text).toMatch(/…и ещё \d+$/);
    });
  });

  describe('formatInvitedByLine', () => {
    it('is empty for users who came on their own', () => {
      expect(formatInvitedByLine({ telegramId: '2' }, null)).toBe('');
    });

    it('names the referrer for admins', () => {
      expect(
        formatInvitedByLine(
          { telegramId: '2', referrerTelegramId: '1' },
          {
            telegramId: '1',
            username: 'boss',
            lastName: 'Иванов',
            firstName: 'Иван',
          },
        ),
      ).toBe('\nПришёл по приглашению: @boss (Иванов Иван)');
    });

    it('falls back to the id when the referrer row is gone', () => {
      expect(
        formatInvitedByLine({ telegramId: '2', referrerTelegramId: '1' }, null),
      ).toBe('\nПришёл по приглашению: id 1');
    });
  });

  describe('formatReferralApprovedNotice', () => {
    it('tells the referrer who joined and the running total', () => {
      const text = formatReferralApprovedNotice(
        {
          telegramId: '2',
          username: 'friend',
          lastName: 'Петров',
          firstName: 'Пётр',
        },
        3,
      );
      expect(text).toContain('Ваш друг @friend (Петров Пётр) принят в клуб');
      expect(text).toContain('Всего приглашённых вами в клубе: 3');
    });
  });
});
