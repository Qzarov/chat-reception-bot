import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('network_profiles')
export class NetworkProfileEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Index('idx_network_profiles_telegram_id_unique', { unique: true })
  @Column({ type: 'text' })
  telegramId: string;

  @Column({ type: 'text' })
  about: string;

  @Column({ type: 'bool', default: true })
  optedIn: boolean;

  @CreateDateColumn()
  createdAt?: Date;

  @UpdateDateColumn()
  updatedAt?: Date;
}
