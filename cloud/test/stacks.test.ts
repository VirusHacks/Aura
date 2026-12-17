import { App, Stack } from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import { describe, expect, it } from "vitest";
import type { StageConfig } from "../lib/config";
import { DataStack } from "../lib/data-stack";

const config: StageConfig = {
  stage: "test",
  region: "ap-south-1",
  webUrl: "https://example.test",
  devOrigins: [],
  zonesTableName: "zones",
  scenariosTableName: "scenarios",
  baselineProvenance: "demo",
  routing: "demo-zone-graph",
  apnsPlatformArnSandbox: "",
  apnsPlatformArnProduction: "",
  fcmPlatformArn: "",
  alarmEmail: "",
  assetsBucket: "assets",
  logRetentionDays: 7,
  locationRetentionDays: 30,
  webCdn: false,
};

describe("data stack", () => {
  const app = new App();
  const data = new DataStack(app, "Data", { env: { region: "ap-south-1" }, config });
  const template = Template.fromStack(data);

  it("has a Cognito app client for the Android app: email + password, no secret", () => {
    template.hasResourceProperties("AWS::Cognito::UserPoolClient", {
      ClientName: "aeroscope-test-android",
      GenerateSecret: false,
      ExplicitAuthFlows: Match.arrayWith(["ALLOW_USER_PASSWORD_AUTH", "ALLOW_REFRESH_TOKEN_AUTH"]),
    });
  });

  it("lets the API accept tokens from every app client, the Android one included", () => {
    const resolve = (v: string) => Stack.of(data).resolve(v);
    const audience = data.apiAudience.map(resolve);
    for (const c of [data.webClient, data.iosClient, data.watchClient, data.androidClient]) expect(audience).toContainEqual(resolve(c.userPoolClientId));
  });
});
