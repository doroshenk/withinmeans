import { tokensToCss } from './tokens';

/**
 * H-02: puts the theme colours on `:root`. A constructed stylesheet is not an inline `<style>`,
 * so the site's Content-Security-Policy (`style-src 'self'`) allows it. Browsers without
 * constructed stylesheets (Safari before 16.4) get a `<style>` element instead.
 */
export function applyTokens(doc: Document): void {
  const css = `:root {\n${tokensToCss()}\n}`;
  if ('adoptedStyleSheets' in doc && typeof CSSStyleSheet === 'function') {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, sheet];
    return;
  }
  const style = doc.createElement('style');
  style.textContent = css;
  doc.head.appendChild(style);
}
