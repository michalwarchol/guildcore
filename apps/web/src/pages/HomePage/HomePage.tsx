import { useNavigate } from 'react-router';
import { Button } from '../../components/Button/Button';
import { routes } from '../../routes';
import styles from './HomePage.module.scss';

export function HomePage(): React.JSX.Element {
  const navigate = useNavigate();

  return (
    <main className={styles.page}>
      <Button onClick={() => void navigate(routes.login)}>Sign in</Button>
    </main>
  );
}
