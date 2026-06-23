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
