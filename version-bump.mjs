import { readFileSync, writeFileSync } from "fs";

const targetVersion = process.env.npm_package_version;
if (!targetVersion) {
  console.error("[version-bump] Missing npm_package_version environment variable.");
  process.exit(1);
}

const isPrerelease = targetVersion.includes("-");

const manifest = JSON.parse(readFileSync("manifest.json", "utf8"));
const { minAppVersion } = manifest;
manifest.version = targetVersion;
writeFileSync("manifest.json", JSON.stringify(manifest, null, 2) + "\n");

if (isPrerelease) {
  console.log(
    `[version-bump] ${targetVersion} is a prerelease — skipping versions.json update.`
  );
} else {
  const versions = JSON.parse(readFileSync("versions.json", "utf8"));
  if (!(targetVersion in versions)) {
    versions[targetVersion] = minAppVersion;
    writeFileSync("versions.json", JSON.stringify(versions, null, 2) + "\n");
  }
}
