import { fileURLToPath } from 'node:url';
import { App } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { describe, expect, it } from 'vitest';
import type { Stage } from './data-stack.js';
import { domainForStage } from './domains.js';
import { WebStack } from './web-stack.js';

const CERT_ARN =
  'arn:aws:acm:us-east-1:111111111111:certificate/11111111-2222-3333-4444-555555555555';
const MANAGED_ALL_VIEWER_EXCEPT_HOST = 'b689b0a8-53d0-40ab-baf2-68738e2966ac';
const MANAGED_CACHING_DISABLED = '4135ea2d-6df8-44a3-9df3-4b5a84be39ad';

function synth(stage: Stage, siteAssetPath?: string): Template {
  const app = new App();
  const stack = new WebStack(app, `WebStack-${stage}`, {
    stage,
    ...(siteAssetPath === undefined ? {} : { siteAssetPath }),
    certificateArn: CERT_ARN,
    apiUrl: 'https://abc123.execute-api.us-east-2.amazonaws.com',
    env: { account: '111111111111', region: 'us-east-2' },
  });
  return Template.fromStack(stack);
}

interface Distribution {
  Properties: {
    DistributionConfig: {
      Aliases: string[];
      ViewerCertificate: { AcmCertificateArn: string };
      CustomErrorResponses?: unknown[];
      DefaultCacheBehavior: { ViewerProtocolPolicy: string; FunctionAssociations?: unknown[] };
      CacheBehaviors: {
        PathPattern: string;
        CachePolicyId: unknown;
        OriginRequestPolicyId: unknown;
        AllowedMethods: string[];
        TargetOriginId: string;
        FunctionAssociations?: unknown[];
      }[];
      Origins: { Id: string; DomainName: unknown; OriginAccessControlId?: unknown }[];
    };
  };
}

function distribution(template: Template): Distribution {
  return Object.values(template.findResources('AWS::CloudFront::Distribution'))[0] as Distribution;
}

describe('P0-10: WebStack', () => {
  it('P0-10: the bucket blocks all public access and is readable only by the distribution', () => {
    const template = synth('dev');
    template.resourceCountIs('AWS::S3::Bucket', 1);
    template.hasResourceProperties('AWS::S3::Bucket', {
      PublicAccessBlockConfiguration: {
        BlockPublicAcls: true,
        BlockPublicPolicy: true,
        IgnorePublicAcls: true,
        RestrictPublicBuckets: true,
      },
    });
    const policies = Object.values(template.findResources('AWS::S3::BucketPolicy'));
    expect(policies).toHaveLength(1);
    const statements = (
      policies[0]?.Properties as { PolicyDocument: { Statement: Record<string, unknown>[] } }
    ).PolicyDocument.Statement;
    const allows = statements.filter((s) => s.Effect === 'Allow');
    expect(allows).toHaveLength(1);
    expect(allows[0]).toMatchObject({
      Action: 's3:GetObject',
      Principal: { Service: 'cloudfront.amazonaws.com' },
    });
    // The condition names this stack's distribution, not "any distribution".
    const condition = JSON.stringify(allows[0]?.Condition);
    expect(condition).toContain('AWS:SourceArn');
    expect(condition).toContain(':distribution/');
    expect(condition).toContain('"Ref":"Distribution');
  });

  it('P0-10: the bucket uses Origin Access Control, not the legacy identity', () => {
    const template = synth('dev');
    template.resourceCountIs('AWS::CloudFront::OriginAccessControl', 1);
    template.resourceCountIs('AWS::CloudFront::CloudFrontOriginAccessIdentity', 0);
  });

  it('P0-10: the /api/* behavior has caching disabled and forwards Authorization', () => {
    const template = synth('dev');
    const behavior = distribution(template).Properties.DistributionConfig.CacheBehaviors.find(
      (b) => b.PathPattern === '/api/*',
    );
    expect(behavior).toBeDefined();
    expect(behavior?.AllowedMethods).toEqual(
      expect.arrayContaining(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']),
    );
    // Caching disabled: the managed CachingDisabled policy.
    expect(JSON.stringify(behavior?.CachePolicyId)).toContain(MANAGED_CACHING_DISABLED);
    // Authorization is forwarded: the managed AllViewerExceptHostHeader origin request policy
    // sends every viewer header except Host (CloudFront rejects naming Authorization itself).
    expect(JSON.stringify(behavior?.OriginRequestPolicyId)).toContain(
      MANAGED_ALL_VIEWER_EXCEPT_HOST,
    );
  });

  it('P0-10: /api/* goes to the HTTP API host, everything else to the bucket', () => {
    const config = distribution(synth('dev')).Properties.DistributionConfig;
    expect(config.Origins).toHaveLength(2);
    const api = config.CacheBehaviors.find((b) => b.PathPattern === '/api/*');
    const apiOrigin = config.Origins.find((o) => o.Id === api?.TargetOriginId);
    expect(JSON.stringify(apiOrigin?.DomainName)).toContain('execute-api');
    expect(apiOrigin?.OriginAccessControlId).toBeUndefined();
  });

  it.each(['dev', 'prod'] as const)(
    'P0-10: %s alternate domain matches the stage and uses the certificate',
    (s) => {
      const config = distribution(synth(s)).Properties.DistributionConfig;
      expect(config.Aliases).toEqual([domainForStage(s)]);
      expect(config.ViewerCertificate.AcmCertificateArn).toBe(CERT_ARN);
    },
  );

  it('P0-10: unknown paths fall back to index.html for the app only, not for /api/*', () => {
    const template = synth('dev');
    const config = distribution(template).Properties.DistributionConfig;
    // A distribution-wide error page would turn API 403/404 JSON into HTML.
    expect(config.CustomErrorResponses).toBeUndefined();
    expect(config.DefaultCacheBehavior.FunctionAssociations).toEqual([
      expect.objectContaining({ EventType: 'viewer-request' }),
    ]);
    const api = config.CacheBehaviors.find((b) => b.PathPattern === '/api/*');
    expect(api?.FunctionAssociations).toBeUndefined();
    template.hasResourceProperties('AWS::CloudFront::Function', {
      FunctionCode: Match.stringLikeRegexp('/index\.html'),
    });
  });

  it('P0-10: viewers are redirected from HTTP to HTTPS', () => {
    expect(
      distribution(synth('dev')).Properties.DistributionConfig.DefaultCacheBehavior
        .ViewerProtocolPolicy,
    ).toBe('redirect-to-https');
  });

  it('P0-10: the stack prints the distribution domain to point the CNAME at', () => {
    const outputs = Object.keys(synth('dev').toJSON().Outputs as object);
    expect(outputs).toContain('DistributionDomain');
    expect(outputs).toContain('SiteDomain');
  });

  it('P0-10: prod keeps its bucket when the stack is removed; dev does not', () => {
    const prod = Object.values(synth('prod').findResources('AWS::S3::Bucket'))[0];
    const dev = Object.values(synth('dev').findResources('AWS::S3::Bucket'))[0];
    expect(prod?.DeletionPolicy).toBe('Retain');
    expect(dev?.DeletionPolicy).toBe('Delete');
  });
});

describe('P0-13: WebStack uploads the built web app', () => {
  const dist = fileURLToPath(new URL('.', import.meta.url));

  it('P0-13: with a build folder, deploys it to the site bucket and invalidates CloudFront', () => {
    const template = synth('dev', dist);
    // H-14: two uploads of the same build, one per cache rule.
    template.resourceCountIs('Custom::CDKBucketDeployment', 2);
    template.hasResourceProperties('Custom::CDKBucketDeployment', {
      DestinationBucketName: { Ref: Match.stringLikeRegexp('SiteBucket') },
      DistributionId: { Ref: Match.stringLikeRegexp('Distribution') },
      DistributionPaths: ['/*'],
      Prune: true,
    });
  });

  type Upload = { Properties: Record<string, unknown>; DependsOn?: string[] };
  const uploads = (): [string, Upload][] =>
    Object.entries(
      synth('dev', dist).findResources('Custom::CDKBucketDeployment') as Record<string, Upload>,
    );
  const assetsUpload = () => uploads().find(([, u]) => u.Properties['Include'] !== undefined);
  const pagesUpload = () => uploads().find(([, u]) => u.Properties['Include'] === undefined);

  it('H-14: the hashed files under /assets are cached for a year and never re-checked', () => {
    const [, upload] = assetsUpload() ?? [];
    expect(upload?.Properties).toMatchObject({
      Exclude: ['*'],
      Include: ['assets/*'],
      SystemMetadata: { 'cache-control': 'public, max-age=31536000, immutable' },
      // Old builds' files stay: a page opened before a deploy can still load its lazy chunks.
      Prune: false,
    });
  });

  it('H-14: index.html, the manifest and the icons are re-checked on every load', () => {
    const [, upload] = pagesUpload() ?? [];
    expect(upload?.Properties).toMatchObject({
      Exclude: ['assets/*'],
      SystemMetadata: { 'cache-control': 'no-cache' },
      Prune: true,
    });
  });

  it('H-14: a deploy shows the new version on the next load: the pages go up after their assets, then CloudFront drops its copy', () => {
    const [assetsId] = assetsUpload() ?? [];
    const [, pages] = pagesUpload() ?? [];
    expect(pages?.DependsOn).toContain(assetsId);
    expect(pages?.Properties).toMatchObject({
      DistributionId: { Ref: expect.stringMatching(/^Distribution/) },
      DistributionPaths: ['/*'],
    });
    // Only the pages' upload invalidates, once, after everything is in place.
    expect(assetsUpload()?.[1].Properties['DistributionId']).toBeUndefined();
  });

  it('P0-13: without a build folder, creates no deployment', () => {
    synth('prod').resourceCountIs('Custom::CDKBucketDeployment', 0);
  });
});

describe('H-02: security headers on every response', () => {
  const policy = () => {
    const policies = synth('dev').findResources('AWS::CloudFront::ResponseHeadersPolicy');
    expect(Object.keys(policies)).toHaveLength(1);
    const [entry] = Object.entries(policies) as [
      string,
      { Properties: { ResponseHeadersPolicyConfig: Record<string, unknown> } },
    ][];
    if (entry === undefined) throw new Error('no response headers policy');
    const [id, resource] = entry;
    return { id, config: resource.Properties.ResponseHeadersPolicyConfig };
  };

  it('both behaviors use the one response headers policy', () => {
    const { id } = policy();
    const distribution = Object.values(
      synth('dev').findResources('AWS::CloudFront::Distribution'),
    )[0] as {
      Properties: {
        DistributionConfig: {
          DefaultCacheBehavior: { ResponseHeadersPolicyId: unknown };
          CacheBehaviors: { PathPattern: string; ResponseHeadersPolicyId: unknown }[];
        };
      };
    };
    const config = distribution.Properties.DistributionConfig;

    expect(config.DefaultCacheBehavior.ResponseHeadersPolicyId).toEqual({ Ref: id });
    expect(
      config.CacheBehaviors.find((b) => b.PathPattern === '/api/*')?.ResponseHeadersPolicyId,
    ).toEqual({ Ref: id });
  });

  it('sends HSTS for two years, nosniff, no framing and a strict referrer', () => {
    expect(policy().config['SecurityHeadersConfig']).toMatchObject({
      StrictTransportSecurity: {
        AccessControlMaxAgeSec: 63_072_000,
        IncludeSubdomains: true,
        Override: true,
      },
      ContentTypeOptions: { Override: true },
      FrameOptions: { FrameOption: 'DENY', Override: true },
      ReferrerPolicy: { ReferrerPolicy: 'strict-origin-when-cross-origin', Override: true },
      ContentSecurityPolicy: { Override: true },
    });
  });

  it('allows only the site itself and the Cognito endpoint in us-east-2', () => {
    const csp = (
      policy().config['SecurityHeadersConfig'] as {
        ContentSecurityPolicy: { ContentSecurityPolicy: string };
      }
    ).ContentSecurityPolicy.ContentSecurityPolicy;

    for (const directive of [
      "default-src 'self'",
      // Whole directives, so loosening either one needs a change here.
      "script-src 'self' 'wasm-unsafe-eval';",
      "style-src 'self'",
      "connect-src 'self' https://cognito-idp.us-east-2.amazonaws.com data:;",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ]) {
      expect(csp).toContain(directive);
    }
    expect(csp).not.toContain("'unsafe-inline'");
    // 'wasm-unsafe-eval' (the PDF export's WebAssembly) is allowed; JavaScript eval is not.
    expect(csp).not.toContain("'unsafe-eval'");
  });

  it('turns off the camera, microphone, location and payment features', () => {
    expect(policy().config['CustomHeadersConfig']).toEqual({
      Items: [
        {
          Header: 'Permissions-Policy',
          Value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
          Override: true,
        },
      ],
    });
  });
});
