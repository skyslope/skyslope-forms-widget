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
  npm(['version', context.nextRelease.version, '--no-git-tag-version'], context);
}

export function distTag(channel) {
  const tag = channel || 'latest';
  // npm rejects dist-tags that are also valid semver ranges.
  return semver.validRange(tag) ? `release-${tag}` : tag;
}

export function publish(_config, context) {
  npm(['publish', '--tag', distTag(context.nextRelease.channel)], context);
  const { name } = JSON.parse(readFileSync(join(context.cwd, 'package.json'), 'utf8'));
  return { name: 'npm package', url: `https://www.npmjs.com/package/${name}` };
}
