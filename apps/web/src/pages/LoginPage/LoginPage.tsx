import { zodResolver } from '@hookform/resolvers/zod';
import { useId, useState } from 'react';
import { useForm, type FieldErrors } from 'react-hook-form';
import { useNavigate, useSearchParams } from 'react-router';
import { useLogin } from '../../api/auth';
import {
  STEAM_LOGIN_OUTCOMES,
  readSteamOutcome,
  steamOutcomeParam,
  useStartSteamLogin,
  type SteamLoginOutcome,
} from '../../api/steam';
import { inviteTokenParam, withInviteToken } from '../../api/invitations';
import { ApiError, FORM_MESSAGES } from '../../api/errors';
import { Button } from '../../components/Button/Button';
import { TextInput } from '../../components/TextInput/TextInput';
import { desktopBridge } from '../../desktop';
import { applyApiError } from '../../forms/apply-api-error';
import { loginSchema, type LoginValues } from '../../forms/schemas';
import { routes } from '../../routes';
import { AuthLayout } from '../../components/AuthLayout/AuthLayout';
import styles from './LoginPage.module.scss';
import { FormAlert } from '../../components/FormAlert/FormAlert';
import { SteamSignInButton } from '../../components/SteamSignInButton/SteamSignInButton';

const fieldOrder = ['email', 'password'] as const;

const STEAM_OUTCOME_MESSAGES: Record<SteamLoginOutcome, string> = {
  not_linked:
    'No Guildcore account is connected to this Steam account. Sign in with your email, then connect Steam in Settings → Account.',
  failed: 'Signing in with Steam failed. Try again.',
  cancelled: 'Signing in with Steam was cancelled.',
};

export function LoginPage(): React.JSX.Element {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const inviteToken = searchParams.get(inviteTokenParam);
  const titleId = useId();
  const {
    register,
    handleSubmit,
    setError,
    setFocus,
    formState: { errors },
  } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const login = useLogin();
  const steamLogin = useStartSteamLogin();
  const steamOutcome = readSteamOutcome(
    searchParams.get(steamOutcomeParam),
    STEAM_LOGIN_OUTCOMES,
  );
  // The desktop app stays usable meanwhile, in case the browser tab was closed.
  const waitingForBrowser =
    steamLogin.isPending && desktopBridge() !== undefined;
  const [steamError, setSteamError] = useState<string | null>(null);
  const steamMessage =
    steamError ?? (steamOutcome ? STEAM_OUTCOME_MESSAGES[steamOutcome] : null);

  const startSteamLogin = (): void => {
    setSteamError(null);
    steamLogin.mutate(inviteToken, {
      onSuccess: (outcome) => {
        if (outcome === 'signed_in') {
          void navigate(withInviteToken(routes.app, inviteToken));
        } else if (outcome && outcome !== 'superseded') {
          setSearchParams(
            (current) => {
              const next = new URLSearchParams(current);
              next.set(steamOutcomeParam, outcome);
              return next;
            },
            { replace: true },
          );
        }
      },
      onError: (error) =>
        setSteamError(
          error instanceof ApiError && error.status === 429
            ? FORM_MESSAGES.throttled
            : 'Steam could not be opened. Try again.',
        ),
    });
  };

  const onInvalid = (formErrors: FieldErrors<LoginValues>): void => {
    const first = fieldOrder.find((name) => formErrors[name]);
    if (first) {
      setFocus(first);
    }
  };

  const onSubmit = async (values: LoginValues): Promise<void> => {
    try {
      await login.mutateAsync(values);
      void navigate(withInviteToken(routes.app, inviteToken));
    } catch (error) {
      if (error instanceof ApiError) {
        applyApiError(error, setError, setFocus, fieldOrder);
        return;
      }
      setError('root', { message: FORM_MESSAGES.unreachable });
    }
  };

  return (
    <AuthLayout
      title="Sign in"
      titleId={titleId}
      switchPrompt="New here?"
      switchHref={withInviteToken(routes.signup, inviteToken)}
      switchLabel="Create account"
    >
      <form
        className={styles.form}
        aria-labelledby={titleId}
        noValidate
        onSubmit={(event) => {
          void handleSubmit(onSubmit, onInvalid)(event);
        }}
      >
        {errors.root?.message ? (
          <FormAlert
            message={errors.root.message}
            focus={!fieldOrder.some((name) => errors[name])}
          />
        ) : steamMessage && !waitingForBrowser ? (
          <FormAlert message={steamMessage} />
        ) : null}
        <TextInput
          id="login-email"
          label="Email"
          type="email"
          autoComplete="email"
          error={errors.email?.message}
          {...register('email')}
        />
        <TextInput
          id="login-password"
          label="Password"
          type="password"
          autoComplete="current-password"
          error={errors.password?.message}
          {...register('password')}
        />
        <Button
          type="submit"
          loading={login.isPending}
          loadingLabel="Signing in"
        >
          Sign in
        </Button>
      </form>
      <div className={styles.divider} role="separator">
        or
      </div>
      <div className={styles.steam}>
        <SteamSignInButton
          loading={
            desktopBridge() === undefined &&
            (steamLogin.isPending || steamLogin.isSuccess)
          }
          onClick={startSteamLogin}
        />
      </div>
      {waitingForBrowser ? (
        <p className={styles.waiting} role="status">
          Finish signing in to Steam in your browser.
        </p>
      ) : null}
    </AuthLayout>
  );
}
