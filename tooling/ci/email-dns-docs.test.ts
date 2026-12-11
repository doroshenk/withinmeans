import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('../..', import.meta.url));

function read(path: string): string {
  const full = `${root}/${path}`;
  expect(existsSync(full), `${path} must exist`).toBe(true);
  return readFileSync(full, 'utf8');
}

/** The runbook's "DNS records at Network Solutions" section. */
const section = (): string =>
  read('docs/runbooks/aws-account.md')
    .split('### DNS records at Network Solutions')[1]
    ?.split('\n## ')[0] ?? '';

describe('H-08: docs/runbooks/aws-account.md lists the mail DNS records', () => {
  it.each([
    ['the three DKIM CNAMEs', /DkimName/],
    ['the DMARC record', /_dmarc\.within/],
    ['the MAIL FROM MX record', /mail\.within[\s\S]*feedback-smtp\.us-east-2\.amazonses\.com/],
    ['the MAIL FROM SPF record', /v=spf1 include:amazonses\.com ~all/],
  ])('H-08: lists %s', (_, pattern) => {
    expect(section()).toMatch(pattern);
  });

  it('H-08: DMARC asks for aggregate reports, at an address on doroshenk.com', () => {
    // Google and Microsoft send reports to another domain only if it authorizes them; gmail.com does not.
    expect(section()).toMatch(/rua=mailto:<[^>]*doroshenk\.com>/);
    expect(read('docs/runbooks/aws-account.md')).not.toMatch(/rua=mailto:<your Gmail address>/);
  });

  it('H-08: moves from p=none through p=quarantine to p=reject, reading the reports in between', () => {
    const text = section();
    const none = text.indexOf('p=none');
    const quarantine = text.indexOf('p=quarantine');
    const reject = text.indexOf('p=reject');
    expect(none).toBeGreaterThan(-1);
    expect(quarantine).toBeGreaterThan(none);
    expect(reject).toBeGreaterThan(quarantine);
    expect(text).toMatch(/report/i);
  });

  it('H-08: never touches the root domain, whose mail is Gmail', () => {
    expect(section()).toMatch(/root domain/);
  });
});
