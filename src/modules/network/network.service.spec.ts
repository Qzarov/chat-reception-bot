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

  it('does not block a pair whose pending invitation is older than the TTL', async () => {
    const { service, invitationRepo } = makeService();
    await service.saveProfile('1', 'A');
    await service.saveProfile('2', 'B');
    await service.createInvitation('1', '2');
    // Back-date the invitation to 72 hours ago (past the 48h TTL)
    invitationRepo.rows[0].createdAt = new Date(Date.now() - 72 * 60 * 60 * 1000);

    const pool = await service.buildPool('1', []);
    expect(pool).toEqual([{ telegramId: '2', about: 'B' }]);
  });

  it('still blocks a pair with an accepted invitation even if it is older than the TTL', async () => {
    const { service, invitationRepo } = makeService();
    await service.saveProfile('1', 'A');
    await service.saveProfile('2', 'B');
    const invitation = await service.createInvitation('1', '2');
    await service.setInvitationStatus(invitation.id, 'accepted');
    // Back-date the invitation to 72 hours ago
    invitationRepo.rows[0].createdAt = new Date(Date.now() - 72 * 60 * 60 * 1000);

    const pool = await service.buildPool('1', []);
    expect(pool).toEqual([]);
  });

  describe('isCandidateEligible', () => {
    it('returns true for a verified, opted-in user with a profile', async () => {
      const { service } = makeService();
      await service.saveProfile('2', 'B');
      expect(await service.isCandidateEligible('2')).toBe(true);
    });

    it('returns false when the user is not verified', async () => {
      const { service } = makeService();
      await service.saveProfile('3', 'C'); // user '3' has isVerified: 0
      expect(await service.isCandidateEligible('3')).toBe(false);
    });

    it('returns false when the profile is opted out', async () => {
      const { service, profileRepo } = makeService();
      await service.saveProfile('2', 'B');
      profileRepo.rows[0].optedIn = false;
      expect(await service.isCandidateEligible('2')).toBe(false);
    });

    it('returns false when no profile exists', async () => {
      const { service } = makeService();
      expect(await service.isCandidateEligible('2')).toBe(false);
    });
  });
});
