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

export function publish(_config, context) {
  const channel = context.nextRelease.channel || 'latest';
  // npm rejects dist-tags that are also valid semver ranges.
  const tag = semver.validRange(channel) ? `release-${channel}` : channel;
  npm(['publish', '--tag', tag], context);
  const { name } = JSON.parse(readFileSync(join(context.cwd, 'package.json'), 'utf8'));
  return { name: 'npm package', url: `https://www.npmjs.com/package/${name}` };
}
