import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // The R3F render layer mutates Three.js objects (matrices, uniforms,
    // materials) inside useFrame by design — per-frame animation must not go
    // through React state. The React Compiler immutability rule cannot model
    // that imperative frame loop, so it is disabled for this directory only.
    files: ["components/world/**/*.tsx"],
    rules: {
      "react-hooks/immutability": "off",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Generated build output (CDK synthesis, Lambda web bundle).
    "cloud/cdk.out/**",
    "infra/web/.build/**",
    // The Android app has its own lint (expo lint) and type check.
    "mobile/**",
  ]),
]);

export default eslintConfig;
