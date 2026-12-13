import { CreateDateColumn, Entity, PrimaryColumn } from 'typeorm';

@Entity({ name: 'event_participants' })
export class EventParticipant {
  @PrimaryColumn({ name: 'event_id', type: 'uuid' })
  eventId: string;

  @PrimaryColumn({ name: 'user_id', type: 'uuid' })
  userId: string;

  @CreateDateColumn({ name: 'joined_at', type: 'timestamptz' })
  joinedAt: Date;
}
