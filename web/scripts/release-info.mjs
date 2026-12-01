import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import path from 'node:path';

const [command, directory = 'dist', address] = process.argv.slice(2);
const sha256 = data => createHash('sha256').update(data).digest('hex');
const manifestPath = path.join(directory, 'release.json');

if (command === 'prepare') {
  const version = (await readFile(new URL('../VERSION', import.meta.url), 'utf8')).trim();
  const commit = process.env.GITHUB_SHA;
  assert.match(version, /^\d{4}\.\d{2}\.\d{2}\.\d+$/);
  assert.match(commit ?? '', /^[0-9a-f]{40}$/);
  const changelog = await readFile(new URL('../CHANGELOG.md', import.meta.url), 'utf8');
  const notes = changelog.split(/^## /m).find(section => section.split(/\r?\n/, 1)[0] === version);
  assert(notes?.split(/\r?\n/).slice(1).join('\n').trim(), `缺少 ${version} 的更新日志`);
  const bundle = await readFile(path.join(directory, 'assets', 'app.js'));
  const manifest = { version, commit, appSha256: sha256(bundle) };
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  await writeFile('release-notes.md', notes.slice(version.length).trim() + '\n');
  if (process.env.GITHUB_OUTPUT) {
    await writeFile(process.env.GITHUB_OUTPUT, `version=${version}\ntag=web-v${version}\n`, { flag: 'a' });
  }
  console.log(JSON.stringify(manifest));
} else if (command === 'verify') {
  const expected = JSON.parse(await readFile(manifestPath, 'utf8'));
  const site = new URL(address);
  assert.equal(site.protocol, 'https:');
  let failure;
  for (let attempt = 0; attempt < 12; attempt++) {
    try {
      const fetchAsset = async file => {
        const url = new URL(file, site);
        url.searchParams.set('release-check', `${expected.commit}-${Date.now()}`);
        const response = await fetch(url, {
          cache: 'no-store',
          signal: AbortSignal.timeout(15000),
        });
        assert(response.ok, `${file} returned HTTP ${response.status}`);
        return response;
      };
      assert.deepEqual(await (await fetchAsset('/release.json')).json(), expected);
      const bytes = Buffer.from(await (await fetchAsset('/assets/app.js')).arrayBuffer());
      assert.equal(sha256(bytes), expected.appSha256);
      console.log(`${site.origin} serves ${expected.version}, commit ${expected.commit}`);
      break;
    } catch (error) {
      failure = error;
      if (attempt === 11) throw new Error(`部署内容核对失败：${site.origin}`, { cause: failure });
      await delay(5000);
    }
  }
} else {
  throw new Error('Usage: node scripts/release-info.mjs prepare <dist> | verify <dist> <https-url>');
}
