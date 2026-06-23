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

const PENDING_INVITATION_TTL_MS = 48 * 60 * 60 * 1000; // 48h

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
      if (invitation.status === 'declined') {
        continue;
      }
      if (invitation.status === 'pending') {
        const fresh =
          !invitation.createdAt ||
          Date.now() - new Date(invitation.createdAt).getTime() < PENDING_INVITATION_TTL_MS;
        if (!fresh) continue;
      }
      // status is 'accepted', or 'pending' and still fresh — block both directions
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

  async isCandidateEligible(telegramId: string): Promise<boolean> {
    const profile = await this.profileRepository.findOneBy({ telegramId });
    if (!profile || !profile.optedIn) return false;
    const user = await this.userService.findUserByTgId(telegramId);
    if (!user || user.isVerified !== 1) return false;
    return true;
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
