/**
 * The Year in review on fixed data, for the browser test of Download PDF. Not part of the app: no
 * sign-in, no API. `pnpm e2e:local` builds and serves it.
 */
import '@fontsource/dm-sans/400.css';
import '@fontsource/dm-sans/500.css';
import '@fontsource/dm-sans/700.css';
import '@fontsource/fraunces/600.css';
import { createRoot } from 'react-dom/client';
import { YearReviewPage } from '../src/pages/YearReviewPage';
import { yearReview2026 } from '../src/pages/yearReviewFixture';
import '../src/styles.css';
import { tokensToCss } from '../src/theme/tokens';

const tokenStyle = document.createElement('style');
tokenStyle.textContent = `:root {\n${tokensToCss()}\n}`;
document.head.appendChild(tokenStyle);

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

createRoot(root).render(
  <YearReviewPage client={{ yearReviewPage: { query: () => Promise.resolve(yearReview2026) } }} />,
);
