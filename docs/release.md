# 发布说明

## 版本

当前版本：`0.1.3`。`package.json` 与发布 tag 必须一致（`v0.1.3`）。

> `0.1.0` / `0.1.1` 已从 npm 撤下，`0.1.2` 是当前唯一公开版本；对应 tag 已从 GitHub/GitLab 删除。

## CI

`.github/workflows/ci.yml` 在 push / PR 到 `main` 时运行：

- Node `22.x`、`24.x` 矩阵
- `npm ci` → `lint` → `typecheck` → `test` → `build` → `npm pack --dry-run`

本地等价检查：

```bash
npm run check
npm run build
```

## npm 发布：Trusted Publishing（推荐）

发布工作流 `.github/workflows/publish.yml` 使用 **npm Trusted Publishing（OIDC）**，不在 GitHub 保存 npm token。

### 限制：首次发布必须先手动完成

npm 的 Trusted Publisher 配置入口在**包自己的 Settings 页**上，包不存在时无法预配，
所以 `0.1.0` 的首次发布需要先手动执行（二选一）：

**方式 A：本地手动发布（推荐）**

```bash
npm login
npm whoami                      # 确认是 rengy
npm ci
npm run check
npm publish --access public     # 会自动构建、跑测试；按提示完成 2FA
```

**方式 B：临时 NPM_TOKEN**

在 GitHub 配置 `NPM_TOKEN` secret，然后临时在 publish 步骤加入：

```yaml
env:
  NODE_AUTH_TOKEN: ${{ secrets.NPM_TOKEN }}
```

首次发布成功后删除该 secret 与 env。

### 配置 Trusted Publisher

1. 打开 `https://www.npmjs.com/package/exchange-owa-mcp/access`
2. 找到 **Trusted Publisher** → **GitHub Actions**，填写：

| 字段 | 值 |
|:---|:---|
| Publisher | GitHub Actions |
| Organization or user | `rengy` |
| Repository | `exchange-owa-mcp` |
| Workflow filename | `publish.yml`（必须逐字一致） |
| Environment | 留空 |

3. 在 **Allowed actions** 中至少勾选 **Allow npm publish**；若页面提供 **Allow npm dist-tag**，也一并勾选。
4. 保存后，后续版本即可由 tag 触发 OIDC 发布，无需 token。

> 要求：npm CLI ≥ 11.5.1、Node ≥ 22.14、GitHub 托管 runner。工作流已自动升级 npm。
>
> `0.1.0` 为手动发布；`0.1.1` 已通过 OIDC 成功发布并生成 provenance（SLSA v1），
> 验证了 Trusted Publisher 配置正确。后续版本无需任何 npm token。

## 发布新版本

```bash
# 1. 更新版本与 CHANGELOG（示例 0.1.1）
npm version 0.1.1 --no-git-tag-version
# 2. 提交
git add package.json package-lock.json CHANGELOG.md
git commit -m "feat(release): publish 0.1.1"
# 3. 打 tag 并推送（触发 OIDC 发布）
git tag v0.1.1
git push origin main --tags
git push github main --tags
```

## 发布后检查

- npm：<https://www.npmjs.com/package/exchange-owa-mcp>
- GitHub Actions：`Publish npm` 成功，日志显示 OIDC/provenance
- `npx -y exchange-owa-mcp@0.1.0 --version`
