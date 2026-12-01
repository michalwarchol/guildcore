import { Column, Entity, PrimaryColumn } from 'typeorm';

@Entity({ name: 'game_tags' })
export class GameTag {
  @PrimaryColumn({ type: 'varchar', length: 64 })
  slug: string;

  @Column({ type: 'varchar', length: 100 })
  name: string;

  @Column({ type: 'int' })
  position: number;
}
