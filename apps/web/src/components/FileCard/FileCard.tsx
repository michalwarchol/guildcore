import { formatBytes } from '../../format-bytes';
import { Icon } from '../Icons/Icon';
import { Icons } from '../Icons/Icons';
import { IconButton } from '../IconButton/IconButton';
import styles from './FileCard.module.scss';

export type FileCardProps = {
  name: string;
  size: number;
  contentType: string;
  previewUrl?: string | null;
  href?: string;
  onRemove?: () => void;
  disabled?: boolean;
};

export function FileCard({
  name,
  size,
  contentType,
  previewUrl,
  href,
  onRemove,
  disabled = false,
}: FileCardProps): React.JSX.Element {
  const details = [formatBytes(size), contentType || 'Unknown type'].join(
    ' · ',
  );

  return (
    <div className={styles.card}>
      <div className={styles.thumbnail}>
        {previewUrl ? (
          <img className={styles.preview} src={previewUrl} alt="" />
        ) : (
          <Icon name={Icons.File} />
        )}
      </div>
      <div className={styles.info}>
        {href ? (
          <a
            className={styles.name}
            href={href}
            download={name}
            rel="noopener noreferrer"
            title={name}
          >
            {name}
          </a>
        ) : (
          <span className={styles.name} title={name}>
            {name}
          </span>
        )}
        <span className={styles.details}>{details}</span>
      </div>
      {onRemove ? (
        <IconButton
          icon={Icons.Close}
          variant="outline"
          className={styles.remove}
          aria-label={`Remove ${name}`}
          disabled={disabled}
          onClick={onRemove}
        />
      ) : null}
    </div>
  );
}
