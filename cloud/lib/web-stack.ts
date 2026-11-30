/**
 * The AEROSCOPE website: the Next.js standalone server on Lambda (Lambda Web
 * Adapter, response streaming through a function URL) behind CloudFront.
 * Static assets are cached at the edge; pages and API routes are not.
 *
 * The bundle is built by scripts/build-web.sh into infra/web/.build/app before
 * synthesis. The server reads AEROSCOPE_API_URL at runtime, so the dashboard
 * serves the AWS ingestion pipeline's data (GET /v1/air/live, /v1/air/history).
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { CfnOutput, Duration, RemovalPolicy, Stack, type StackProps } from "aws-cdk-lib";
import * as cloudfront from "aws-cdk-lib/aws-cloudfront";
import * as origins from "aws-cdk-lib/aws-cloudfront-origins";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as logs from "aws-cdk-lib/aws-logs";
import * as iam from "aws-cdk-lib/aws-iam";
import * as s3 from "aws-cdk-lib/aws-s3";
import type { Construct } from "constructs";
import type { StageConfig } from "./config";
import { REPO_ROOT } from "./function";

export const WEB_BUNDLE_DIR = path.join(REPO_ROOT, "infra", "web", ".build", "app");

/** Lambda Web Adapter (AWS-published layer), arm64. */
const ADAPTER_LAYER_VERSION = 30;

export interface WebStackProps extends StackProps {
  config: StageConfig;
  apiUrl: string;
}

/** Static-asset bucket name (deterministic, so the build can point assetPrefix at it before the stack exists). */
export const webAssetsBucketName = (stage: string, account: string) => `aeroscope-web-${stage}-${account}`;

export function webBundleExists(): boolean {
  return fs.existsSync(path.join(WEB_BUNDLE_DIR, "server.js"));
}

export class WebStack extends Stack {
  readonly url: string;

  constructor(scope: Construct, id: string, props: WebStackProps) {
    super(scope, id, props);
    const { config } = props;

    const logGroup = new logs.LogGroup(this, "WebLogs", { retention: logs.RetentionDays.TWO_WEEKS });
    const fn = new lambda.Function(this, "WebServer", {
      description: "AEROSCOPE website (Next.js standalone on the Lambda Web Adapter)",
      code: lambda.Code.fromAsset(WEB_BUNDLE_DIR),
      handler: "run.sh",
      runtime: lambda.Runtime.NODEJS_22_X,
      architecture: lambda.Architecture.ARM_64,
      memorySize: 1024,
      timeout: Duration.seconds(30),
      logGroup,
      layers: [
        lambda.LayerVersion.fromLayerVersionArn(this, "WebAdapter", `arn:${this.partition}:lambda:${this.region}:753240598075:layer:LambdaAdapterLayerArm64:${ADAPTER_LAYER_VERSION}`),
      ],
      environment: {
        AWS_LAMBDA_EXEC_WRAPPER: "/opt/bootstrap",
        AWS_LWA_INVOKE_MODE: "response_stream",
        PORT: "8080",
        HOSTNAME: "127.0.0.1",
        NODE_ENV: "production",
        AEROSCOPE_API_URL: props.apiUrl,
        AEROSCOPE_STAGE: config.stage,
      },
    });
    const fnUrl = fn.addFunctionUrl({ authType: lambda.FunctionUrlAuthType.NONE, invokeMode: lambda.InvokeMode.RESPONSE_STREAM });
    new CfnOutput(this, "WebFunctionUrl", { value: fnUrl.url, description: "Lambda function URL (the origin)" });
    if (!config.webCdn) {
      // Without CloudFront, hashed build assets (/_next/static/*) are served from S3 so a
      // page load costs one Lambda invocation instead of one per JS/CSS file.
      const assets = new s3.Bucket(this, "WebAssets", {
        bucketName: webAssetsBucketName(config.stage, this.account),
        blockPublicAccess: new s3.BlockPublicAccess({ blockPublicAcls: true, ignorePublicAcls: true, blockPublicPolicy: false, restrictPublicBuckets: false }),
        encryption: s3.BucketEncryption.S3_MANAGED,
        enforceSSL: true,
        cors: [{ allowedMethods: [s3.HttpMethods.GET, s3.HttpMethods.HEAD], allowedOrigins: ["*"], allowedHeaders: ["*"], maxAge: 86_400 }],
        removalPolicy: RemovalPolicy.RETAIN,
      });
      assets.addToResourcePolicy(
        new iam.PolicyStatement({ actions: ["s3:GetObject"], principals: [new iam.AnyPrincipal()], resources: [assets.arnForObjects("_next/static/*")] }),
      );
      new CfnOutput(this, "WebAssetsBucket", { value: assets.bucketName, description: "Static build assets (synced by scripts/deploy.sh)" });
      this.url = fnUrl.url.replace(/\/$/, "");
      new CfnOutput(this, "WebUrl", { value: this.url, description: "Public website (Lambda function URL; enable webCdn for CloudFront)" });
      return;
    }
    const origin = new origins.FunctionUrlOrigin(fnUrl, { readTimeout: Duration.seconds(30) });

    const distribution = new cloudfront.Distribution(this, "Distribution", {
      comment: `AEROSCOPE web (${config.stage})`,
      httpVersion: cloudfront.HttpVersion.HTTP2_AND_3,
      priceClass: cloudfront.PriceClass.PRICE_CLASS_200, // includes India edge locations
      defaultBehavior: {
        origin,
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL,
        compress: true,
        cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
        originRequestPolicy: cloudfront.OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
      },
      additionalBehaviors: {
        "/_next/static/*": { origin, viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS, compress: true, cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED },
        "/landing/*": { origin, viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS, compress: true, cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED },
      },
    });

    this.url = `https://${distribution.distributionDomainName}`;
    new CfnOutput(this, "WebUrl", { value: this.url, description: "Public website (CloudFront)" });
  }
}
