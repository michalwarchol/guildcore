import type { ReactNode } from 'react';
import { MEMBER_TIER_LABELS, type MemberTier } from '../../api/guilds';
import styles from './MemberName.module.scss';

export type MemberNameProps = {
  children: ReactNode;
  /** Colors the name; without it the name keeps the surrounding color. */
  tier?: MemberTier;
  className?: string;
};

/**
 * A member's name in their tier color. Elevated tiers also get a hidden
 * label, so the tier is not told by color alone.
 */
export function MemberName({
  children,
  tier,
  className,
}: MemberNameProps): React.JSX.Element {
  const classNames = [tier ? styles[tier] : '', className]
    .filter(Boolean)
    .join(' ');

  return (
    <span className={classNames || undefined} data-tier={tier}>
      {children}
      {tier && tier !== 'member' ? (
        <span className={styles.srOnly}>{`, ${MEMBER_TIER_LABELS[tier]}`}</span>
      ) : null}
    </span>
  );
}
