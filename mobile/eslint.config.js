// The app's own lint (the website's config at the repo root ignores mobile/).
const { defineConfig } = require("eslint/config");
const expoConfig = require("eslint-config-expo/flat");

module.exports = defineConfig([expoConfig, { ignores: ["dist/*", "android/*", "ios/*", ".expo/*"] }]);
