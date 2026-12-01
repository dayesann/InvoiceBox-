import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const script = fileURLToPath(new URL('../scripts/cloudflare-pages.mjs', import.meta.url));
const commit = 'a'.repeat(40);
const previous = '00000000-0000-4000-8000-000000000001';
const candidate = '00000000-0000-4000-8000-000000000002';
const other = '00000000-0000-4000-8000-000000000003';
const deployment = {
  type: 'pages-deploy-detailed',
  pages_project: 'invoicebox-web',
  url: 'https://example.invoicebox-web.pages.dev',
  deployment_id: candidate,
  environment: 'preview',
  deployment_trigger: { metadata: { commit_hash: commit } },
};

test('deployment metadata must match the project, commit and environment', async t => {
  const work = await mkdtemp(path.join(tmpdir(), 'invoicebox-release-'));
  t.after(() => rm(work, { recursive: true, force: true }));
  const input = path.join(work, 'wrangler.ndjson');
  const output = path.join(work, 'output');
  await writeFile(input, JSON.stringify(deployment) + '\n');
  const env = { ...process.env, GITHUB_SHA: commit, GITHUB_OUTPUT: output };
  execFileSync(process.execPath, [script, 'deployment', input, 'preview'], { env });
  assert.match(await readFile(output, 'utf8'), /^url=https:\/\/example\.invoicebox-web\.pages\.dev\nid=/);
  const mismatch = spawnSync(process.execPath, [script, 'deployment', input, 'production'], { env });
  assert.equal(mismatch.status, 1);
  assert.match(mismatch.stderr.toString(), /production/);
});

function rollback(current) {
  const fakeApi = `
    let canonical = ${JSON.stringify(current)};
    globalThis.fetch = async (url, { method }) => {
      if (method === 'POST') {
        if (!url.endsWith('/deployments/${previous}/rollback')) throw new Error('Unexpected rollback URL');
        canonical = ${JSON.stringify(previous)};
      }
      return Response.json({ success: true, result: { canonical_deployment: { id: canonical } } });
    };
  `;
  return spawnSync(process.execPath, [
    '--import', 'data:text/javascript,' + encodeURIComponent(fakeApi),
    script, 'rollback', previous, candidate,
  ], {
    env: {
      ...process.env, CLOUDFLARE_ACCOUNT_ID: 'a'.repeat(32), CLOUDFLARE_API_TOKEN: 'fixture-token',
    },
    encoding: 'utf8',
  });
}

test('roll back only when the workflow still owns the production pointer', () => {
  const restored = rollback(candidate);
  assert.equal(restored.status, 0, restored.stderr);
  assert.match(restored.stdout, new RegExp(previous));
  const superseded = rollback(other);
  assert.equal(superseded.status, 1);
  assert.match(superseded.stderr, /生产部署已变化/);
});
