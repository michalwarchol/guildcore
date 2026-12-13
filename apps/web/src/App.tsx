import { BrowserRouter, Route, Routes } from 'react-router';
import { AppHomePage } from './pages/AppHomePage/AppHomePage';
import { GuildSettingsPage } from './pages/GuildSettingsPage/GuildSettingsPage';
import { HomePage } from './pages/HomePage/HomePage';
import { LoginPage } from './pages/LoginPage/LoginPage';
import { SignupPage } from './pages/SignupPage/SignupPage';
import { UserSettingsPage } from './pages/UserSettingsPage/UserSettingsPage';
import { routes } from './routes';

export function App(): React.JSX.Element {
  return (
    <BrowserRouter>
      <Routes>
        <Route path={routes.home} element={<HomePage />} />
        <Route path={routes.login} element={<LoginPage />} />
        <Route path={routes.signup} element={<SignupPage />} />
        <Route path={routes.app} element={<AppHomePage />} />
        <Route path={routes.guildSettings} element={<GuildSettingsPage />} />
        <Route path={routes.userSettings} element={<UserSettingsPage />} />
      </Routes>
    </BrowserRouter>
  );
}
