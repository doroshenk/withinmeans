/**
 * The Year in review on fixed data, for the browser test of Download PDF. Not part of the app: no
 * sign-in, no API. `pnpm e2e:local` builds and serves it.
 */
import '../src/jitless';
import '@fontsource/dm-sans/400.css';
import '@fontsource/dm-sans/500.css';
import '@fontsource/dm-sans/700.css';
import '@fontsource/fraunces/600.css';
import { createRoot } from 'react-dom/client';
import { YearReviewPage } from '../src/pages/YearReviewPage';
import { yearReview2026 } from '../src/pages/yearReviewFixture';
import '../src/styles.css';
import { startUnderCsp } from '../src/csp';

// H-02: as in main.tsx, so the CSP browser test sees what the site does.
startUnderCsp(document);

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

createRoot(root).render(
  <YearReviewPage client={{ yearReviewPage: { query: () => Promise.resolve(yearReview2026) } }} />,
);
