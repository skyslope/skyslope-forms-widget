import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import semver from 'semver';

const registry = 'https://registry.npmjs.org';

function npm(args, { cwd, env }) {
  execFileSync('npm', [...args, '--registry', registry], { cwd, env, stdio: 'inherit' });
}

export function verifyConditions(_config, context) {
  npm(['whoami'], context);
}

export function prepare(_config, context) {
  // Check the tag before the release commit and git tag are created.
  distTag(context.nextRelease.channel);
  npm(['version', context.nextRelease.version, '--no-git-tag-version'], context);
}

export function distTag(channel) {
  const tag = channel || 'latest';
  // npm rejects dist-tags that are also valid semver ranges.
  const distTag = semver.validRange(tag) ? `release-${tag}` : tag;
  // npm also rejects tags that need URL encoding, such as `>=1 <2`.
  if (encodeURIComponent(distTag) !== distTag) {
    throw new Error(`Release channel "${channel}" does not map to a valid npm dist-tag.`);
  }
  return distTag;
}

export function publish(_config, context) {
  npm(['publish', '--tag', distTag(context.nextRelease.channel)], context);
  const { name } = JSON.parse(readFileSync(join(context.cwd, 'package.json'), 'utf8'));
  return { name: 'npm package', url: `https://www.npmjs.com/package/${name}` };
}
