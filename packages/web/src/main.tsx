import './jitless';
import '@fontsource/dm-sans/400.css';
import '@fontsource/dm-sans/500.css';
import '@fontsource/dm-sans/700.css';
import '@fontsource/fraunces/600.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { createCognitoAuth } from './auth/cognito';
import { loadConfig } from './config';
import { ConfigMissing } from './pages/ConfigMissing';
import './styles.css';
import { startUnderCsp } from './csp';
import { createApiClient } from './trpc';

// H-02: no inline <style>, and no Zod eval probe, under the site's Content-Security-Policy.
startUnderCsp(document);

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

// Set at build time (see packages/web/README.md). These identify the pool; they are not secrets.
const config = loadConfig(import.meta.env);

createRoot(root).render(
  <StrictMode>
    {config.ok ? (
      <App
        auth={createCognitoAuth({
          userPoolId: config.config.userPoolId,
          clientId: config.config.clientId,
        })}
        createClient={createApiClient}
      />
    ) : (
      <ConfigMissing missing={config.missing} />
    )}
  </StrictMode>,
);
