/**
 * H-02: the website's security headers, in one place: the web stack sends them, and the browser
 * test (`e2e/local/content-security-policy.spec.ts`) serves the built app with the same policy.
 */

/**
 * What the page may load: only the site itself, plus the Cognito API it signs in with. No inline
 * scripts or styles (the theme tokens are a constructed stylesheet), no plugins, no framing.
 * `data:` and `blob:` images and fonts cover small inlined assets and the PDF export.
 */
export function contentSecurityPolicy(region: string): string {
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self' https://cognito-idp.${region}.amazonaws.com`,
    "manifest-src 'self'",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    'upgrade-insecure-requests',
  ].join('; ');
}

/** Browser features the app never uses, turned off. */
export const PERMISSIONS_POLICY = 'camera=(), microphone=(), geolocation=(), payment=(), usb=()';
