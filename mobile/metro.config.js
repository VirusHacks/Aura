/**
 * The app imports the website's pure TypeScript (lib/, data/, types/) from the
 * repo root as `@aura/...`. Metro watches only those folders and resolves
 * every package from the app's own node_modules.
 */
const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");

const projectRoot = __dirname;
const repoRoot = path.resolve(projectRoot, "..");
const SHARED = ["lib", "data", "types"];

const config = getDefaultConfig(projectRoot);
config.watchFolders = [...(config.watchFolders ?? []), ...SHARED.map((d) => path.join(repoRoot, d))];
config.resolver.nodeModulesPaths = [path.join(projectRoot, "node_modules")];

const upstream = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const resolve = upstream ?? context.resolveRequest;
  if (moduleName.startsWith("@aura/")) {
    return resolve(context, path.join(repoRoot, moduleName.slice("@aura/".length)), platform);
  }
  return resolve(context, moduleName, platform);
};

module.exports = config;
