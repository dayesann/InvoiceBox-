import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';

const [command, argument, expected] = process.argv.slice(2);
const project = 'invoicebox-web';
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const output = (key, value) => writeFile(process.env.GITHUB_OUTPUT, `${key}=${value}\n`, { flag: 'a' });

async function request(suffix = '', method = 'GET') {
  const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token } = process.env;
  assert.match(account ?? '', /^[0-9a-f]{32}$/i, '配置 CLOUDFLARE_ACCOUNT_ID');
  assert(token, '配置 CLOUDFLARE_API_TOKEN');
  const base = `https://api.cloudflare.com/client/v4/accounts/${account}/pages/projects/${project}`;
  const response = await fetch(base + suffix, {
    method,
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(20000),
  });
  const body = await response.json();
  assert(response.ok && body.success, `Cloudflare Pages API failed (HTTP ${response.status})`);
  return body.result;
}

if (command === 'previous') {
  const info = await request();
  assert.equal(info.production_branch, 'main', '生产分支与工作流不一致');
  assert.equal(info.subdomain, 'invoicebox-web.pages.dev', '生产域名与工作流不一致');
  assert.match(info.canonical_deployment?.id ?? '', uuid, '无法识别当前生产部署');
  await output('id', info.canonical_deployment.id);
} else if (command === 'deployment') {
  const records = (await readFile(argument, 'utf8')).trim().split(/\r?\n/).map(line => JSON.parse(line));
  const result = records.filter(record => record.type === 'pages-deploy-detailed').at(-1);
  assert(result, 'Wrangler did not report a Pages deployment');
  assert.equal(result.pages_project, project);
  assert.equal(result.environment, expected);
  assert.equal(result.deployment_trigger?.metadata?.commit_hash, process.env.GITHUB_SHA);
  const url = new URL(result.url);
  assert.equal(url.protocol, 'https:');
  assert(url.hostname.endsWith('.invoicebox-web.pages.dev'), '部署 URL 与项目不一致');
  assert.match(result.deployment_id ?? '', uuid, 'Wrangler did not report a deployment ID');
  await output('url', url.origin);
  await output('id', result.deployment_id);
} else if (command === 'rollback') {
  const previousId = argument;
  const releaseId = expected;
  assert.match(previousId ?? '', uuid);
  assert.match(releaseId ?? '', uuid);
  const current = (await request()).canonical_deployment?.id;
  if (current === previousId) {
    console.log(`Cloudflare 仍指向上一条生产部署 ${previousId}`);
    process.exit(0);
  }
  if (current !== releaseId) {
    throw new Error('生产部署已变化或尚未切换，未执行自动回滚。请核对 Cloudflare 部署详情。');
  }
  await request(`/deployments/${previousId}/rollback`, 'POST');
  for (let attempt = 0; attempt < 8; attempt++) {
    if ((await request()).canonical_deployment?.id === previousId) {
      console.log(`已恢复 Cloudflare 生产部署 ${previousId}`);
      process.exit(0);
    }
    await delay(3000);
  }
  throw new Error('已请求回滚，未确认生产指针恢复');
} else {
  throw new Error('Expected previous, deployment or rollback');
}
