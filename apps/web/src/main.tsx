import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { trackInputModality } from './input-modality';
import { trackPreferences } from './preferences/preferences';
import { trackMicrophoneChoice } from './voice/microphone-choice';
import { trackParticipantVolumes } from './voice/participant-volume';
import './styles/global.scss';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: false },
  },
});

trackInputModality();
trackPreferences();
trackMicrophoneChoice();
trackParticipantVolumes();

const root = document.getElementById('root');
if (!root) {
  throw new Error('Root element #root is missing');
}

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
);
