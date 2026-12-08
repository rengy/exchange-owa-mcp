# 发布说明

## 版本

当前版本：`0.1.0`。`package.json` 与 npm 发布 tag 必须一致（`v0.1.0`）。

## CI

`.github/workflows/ci.yml` 在 push / PR 到 `main` 时运行：

- Node `22.x`、`24.x` 矩阵
- `npm ci` → `lint` → `typecheck` → `test` → `build` → `npm pack --dry-run`

本地等价检查：

```bash
npm run check
npm run build
```

## npm 发布

发布由 `.github/workflows/publish.yml` 完成，触发方式：

1. 推送 `v*` tag（推荐）：`git tag v0.1.0 && git push origin v0.1.0`
2. GitHub Actions 手动触发 `Publish npm`，输入 tag

工作流会校验 tag 与 `package.json` 版本一致，然后执行
`npm publish --provenance --access public`。

### 前置配置

在 GitHub 仓库 Secrets 中配置：

| Secret | 说明 |
|:---|:---|
| `NPM_TOKEN` | npm Automation token，需有 `exchange-owa-mcp` 发布权限并绕过 2FA |

`publishConfig.access=public` 已写入 `package.json`；`repository` 字段用于 npm provenance。

### 发布步骤

```bash
# 1. 更新版本与 CHANGELOG
npm version 0.1.0 --no-git-tag-version
# 2. 提交
git add package.json package-lock.json CHANGELOG.md
git commit -m "feat(release): publish 0.1.0"
# 3. 打 tag 并推送（触发 npm 发布）
git tag v0.1.0
git push origin main --tags
git push github main --tags
```

发布后检查：

- npm：<https://www.npmjs.com/package/exchange-owa-mcp>
- GitHub Actions：`Publish npm` 运行成功
- `npx -y exchange-owa-mcp@0.1.0 --version`
