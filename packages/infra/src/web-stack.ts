import { CfnOutput, Duration, Fn, RemovalPolicy, Stack, Tags, type StackProps } from 'aws-cdk-lib';
import { Certificate } from 'aws-cdk-lib/aws-certificatemanager';
import {
  AllowedMethods,
  CachePolicy,
  Distribution,
  Function as CloudFrontFunction,
  FunctionCode,
  FunctionEventType,
  FunctionRuntime,
  HeadersFrameOption,
  HeadersReferrerPolicy,
  OriginRequestPolicy,
  ResponseHeadersPolicy,
  ViewerProtocolPolicy,
} from 'aws-cdk-lib/aws-cloudfront';
import { HttpOrigin, S3BucketOrigin } from 'aws-cdk-lib/aws-cloudfront-origins';
import { BucketDeployment, CacheControl, Source } from 'aws-cdk-lib/aws-s3-deployment';
import { BlockPublicAccess, Bucket, BucketEncryption, type IBucket } from 'aws-cdk-lib/aws-s3';
import type { Construct } from 'constructs';
import type { Stage } from './data-stack.js';
import { domainForStage } from './domains.js';
import { contentSecurityPolicy, PERMISSIONS_POLICY } from './securityHeaders.js';

/** H-14: hashed build files never change, so browsers keep them a year without re-checking. */
export const ASSETS_CACHE_CONTROL = 'public, max-age=31536000, immutable';
/** H-14: files that keep their name across builds are re-checked on every load. */
export const PAGES_CACHE_CONTROL = 'no-cache';
export interface WebStackProps extends StackProps {
  readonly stage: Stage;
  /** ARN of the stage's ACM certificate in us-east-1. */
  readonly certificateArn: string;
  /** The HTTP API's endpoint URL, e.g. https://abc.execute-api.us-east-2.amazonaws.com */
  readonly apiUrl: string;
  /** Folder with the built web app to upload (P0-13). */
  readonly siteAssetPath?: string;
}

/**
 * The website for one stage: a private S3 bucket holding the built web app, and a CloudFront
 * distribution in front of it. Console: S3 → Buckets (Permissions → Block public access),
 * CloudFront → Distributions (Origins and Behaviors tabs).
 */
export class WebStack extends Stack {
  constructor(scope: Construct, id: string, props: WebStackProps) {
    super(scope, id, props);
    const isProd = props.stage === 'prod';
    const domain = domainForStage(props.stage);

    // The files of the web app. Nothing is public: only CloudFront can read them.
    const bucket = new Bucket(this, 'SiteBucket', {
      blockPublicAccess: BlockPublicAccess.BLOCK_ALL,
      encryption: BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      removalPolicy: isProd ? RemovalPolicy.RETAIN : RemovalPolicy.DESTROY,
    });

    // The API host is the URL without "https://" and any path.
    const apiHost = Fn.select(2, Fn.split('/', props.apiUrl));

    const spaRewrite = new CloudFrontFunction(this, 'SpaRewrite', {
      runtime: FunctionRuntime.JS_2_0,
      code: FunctionCode.fromInline(
        [
          'function handler(event) {',
          '  var request = event.request;',
          "  if (request.uri.split('/').pop().indexOf('.') === -1) request.uri = '/index.html';",
          '  return request;',
          '}',
        ].join('\n'),
      ),
    });

    // H-02: sent with every answer, the site's files and the API's alike. Console: CloudFront →
    // Policies → Response headers (custom), and each behavior's "Response headers policy".
    const securityHeaders = new ResponseHeadersPolicy(this, 'SecurityHeaders', {
      comment: 'Within Means: CSP, HSTS, no framing, nosniff, referrer, permissions',
      securityHeadersBehavior: {
        contentSecurityPolicy: {
          contentSecurityPolicy: contentSecurityPolicy(this.region),
          override: true,
        },
        strictTransportSecurity: {
          accessControlMaxAge: Duration.days(730),
          includeSubdomains: true,
          override: true,
        },
        contentTypeOptions: { override: true },
        frameOptions: { frameOption: HeadersFrameOption.DENY, override: true },
        referrerPolicy: {
          referrerPolicy: HeadersReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN,
          override: true,
        },
      },
      customHeadersBehavior: {
        customHeaders: [
          { header: 'Permissions-Policy', value: PERMISSIONS_POLICY, override: true },
        ],
      },
    });

    const distribution = new Distribution(this, 'Distribution', {
      domainNames: [domain],
      certificate: Certificate.fromCertificateArn(this, 'Certificate', props.certificateArn),
      defaultRootObject: 'index.html',
      // Origin Access Control: CloudFront signs its requests, and the bucket policy trusts
      // only this distribution.
      defaultBehavior: {
        origin: S3BucketOrigin.withOriginAccessControl(bucket as IBucket),
        // Single-page app: paths without a file extension load index.html. This is a function on
        // this behavior only, not a distribution-wide error page, so /api/* 403 and 404 answers
        // reach the browser as JSON.
        functionAssociations: [
          { function: spaRewrite, eventType: FunctionEventType.VIEWER_REQUEST },
        ],
        viewerProtocolPolicy: ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        responseHeadersPolicy: securityHeaders,
      },
      additionalBehaviors: {
        '/api/*': {
          origin: new HttpOrigin(apiHost),
          viewerProtocolPolicy: ViewerProtocolPolicy.HTTPS_ONLY,
          allowedMethods: AllowedMethods.ALLOW_ALL,
          // API answers are per user: never cache them.
          cachePolicy: CachePolicy.CACHING_DISABLED,
          // Forward every viewer header except Host, which includes the Cognito token in
          // Authorization (CloudFront rejects naming Authorization in a custom policy), and the
          // query string. API Gateway then sees its own host name.
          originRequestPolicy: OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
          responseHeadersPolicy: securityHeaders,
        },
      },
    });
    // Uploads the built web app (packages/web/dist) and tells CloudFront to drop its cached copy.
    // Console: each upload runs as a Lambda-backed custom resource; the files appear in the S3
    // bucket, and each file's Cache-Control is under its Properties → Metadata.
    // H-14: two uploads of the same build, one per cache rule. Each skips what the other uploads,
    // so the pages' pruning never deletes assets.
    if (props.siteAssetPath !== undefined) {
      // Vite puts a hash of the content in every file name under assets/, so a file never changes:
      // browsers keep it for a year without asking again.
      const assets = new BucketDeployment(this, 'SiteAssets', {
        sources: [Source.asset(props.siteAssetPath)],
        destinationBucket: bucket as IBucket,
        exclude: ['*'],
        include: ['assets/*'],
        cacheControl: [CacheControl.fromString(ASSETS_CACHE_CONTROL)],
        // Never deleted: a page opened before a deploy still names the old build's files (the PDF
        // download loads one only when asked). Hashed names never clash, and they are small.
        prune: false,
      });
      // index.html (which names this build's assets), the manifest and the icons keep their names:
      // browsers check for a new version on every load. They go up after the assets, so a new
      // index.html never names a file that is not there yet.
      const pages = new BucketDeployment(this, 'SiteFiles', {
        sources: [Source.asset(props.siteAssetPath)],
        destinationBucket: bucket as IBucket,
        exclude: ['assets/*'],
        cacheControl: [CacheControl.fromString(PAGES_CACHE_CONTROL)],
        distribution,
        distributionPaths: ['/*'],
        prune: true,
      });
      pages.node.addDependency(assets);
    }
    Tags.of(this).add('Stage', props.stage);

    // Values for Network Solutions: CNAME <SiteDomain> → <DistributionDomain>.
    new CfnOutput(this, 'SiteDomain', { value: domain });
    new CfnOutput(this, 'DistributionDomain', { value: distribution.distributionDomainName });
    new CfnOutput(this, 'BucketName', { value: bucket.bucketName });
  }
}
