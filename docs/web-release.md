# 网页版开发、测试和发布

## 开发与合并

1. 从 `main` 开分支，提交代码和相关测试。下一个用户可见版本记录在 `web/VERSION` 和 `web/CHANGELOG.md`，每个正式发布使用新的版本号。
2. 提交 PR，核对测试输出并评审改动。GitHub 中将 `Web checks / web-checks` 设为 `main` 的必需检查，按团队人数设置评审规则。只有一位维护者时可以先启用必需检查，待有其他维护者再要求独立审批。
3. `Web checks` 运行 Node.js 单元测试、构建和产物语法检查，再用 Chromium 测试合成 PDF、OFD、PNG 的导入、重复提示、清空重导、拼版和 PDF 下载。此流程还会模拟拒绝浏览器数据库访问和识别进程无响应。

本地可在 `web` 中运行以下命令。

```sh
npm ci --ignore-scripts
npm test
npm run build
npx playwright install chromium
npm run test:smoke
```

## 一次性配置

在 GitHub 仓库的 Settings → Environments 创建 `invoicebox-web`，仅允许 `main` 使用此环境。

- 添加环境变量 `CLOUDFLARE_ACCOUNT_ID`，值为现有 Pages 项目的账户 ID。
- 添加环境 Secret `CLOUDFLARE_API_TOKEN`。Cloudflare Token 仅授权现有账户的 **Account → Cloudflare Pages → Edit**。直接粘贴到 GitHub Secret 界面。
- Cloudflare 项目继续使用 `invoicebox-web`，生产分支为 `main`。工作流会核对该设置，预览使用 `ci-preview`。同一时间通过一个发布入口操作，避免手动部署竞争。

## 上线与验证

在 GitHub Actions → **Release website** 从 `main` 运行。第一次选 `preview` 验证凭据与预览链路。选 `production` 时仍先验证预览，通过后才部署生产。

同一次运行只构建一次。GitHub 构建产物保存 `dist` 和该版本的更新说明。预览地址和正式域名都核对 `release.json` 的版本及 Git 提交，并下载 `assets/app.js` 比对 SHA-256。浏览器随后重新执行导入、去重、清空后重导、拼版和 PDF 下载。

生产验证失败会尝试将 Cloudflare 指向本次发布前的部署，并确认指针恢复。如果生产指针已被其他发布改动，工作流会提示人工核对，避免覆盖其他部署。部署失败或回滚后，在 Actions 的运行日志和 Cloudflare 的 Deployments 中查看结果。

生产验证通过后才创建 `web-v<版本>` 标签和 GitHub Release，附上构建 ZIP、版本清单、变更与验证记录。若站点已验证通过但 GitHub Release 作业出错，先核对是否已创建标签或 Release，再单独重跑该作业或补发记录。旧版手动发布的信息见网页版更新日志。
