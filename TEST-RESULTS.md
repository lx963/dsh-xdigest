# DSH 实际测试记录

## 结论

**端到端测试被依赖下载阻断，未通过验收。** 没有启动 DSH Desktop，也没有读取或滚动真实网页；下面的检查不能替代这一验收。

## 实际执行

- 已克隆官方 `deepseek-ai/deepseek-harness`，源码提交 `9e7a0955611d0ce6ad198b8b750cbb90ee1d120b`，版本 `0.3.0-rc.4`。
- 执行官方安装步骤 `pnpm install --frozen-lockfile`；将 pnpm 数据、缓存和 store 放在可写的工作区。
- 沙箱内安装遇到网络限制后，在获准的沙箱外重试；下载进度达到 1511 个包中的 1503 个，安装最终失败。
- 阻塞依赖是官方 `ui-sidebar-documentpreview` 的 `https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`。对同一 URL 单独执行 curl，返回 `CONNECT tunnel failed, response 403`。
- 已请求在保留 package_managers 的前提下，仅添加 `cdn.sheetjs.com`。工具返回 `The confirmation did not complete. No settings changed.`。
- 未改锁文件、替换依赖或禁用网络保护。

完整安装日志位于本次 Cloud 工作区 `/workspace/dsh-install.log`，未作为源码提交。

## 发现并修复的问题

插件最初将普通 ESM 源文件作为 Client 导出。但 DSH Client module loader 要求浏览器脚本调用 `window.__ModuleLoader__.load({id, factory})`。新增 esbuild 构建脚本，将 Client 及页面读取脚本打成自包含的 CJS factory；Client 导出改为预构建的 `lib/client.js`。

通过 VM 执行实际生成的发布入口，验证它注册 `dsh-xdigest` 工厂，工厂能返回插件的 `apply`，且无需外部模块。此项仅验证注册格式，不表示已通过真实 DSH 插件装载。

## 已通过的检查

- `npm run build`
- `npm run check`
- `node --test --test-isolation=none --test-reporter=spec test/*.test.js`：9 项通过。
- `git diff --check`

## 待完成

放行 `cdn.sheetjs.com` 后重新安装，按官方步骤构建并启动 DSH Desktop，将插件装入 profile，再打开公开网页验证：插件加载、连接按钮、读取内容和链接、滚动位置、断开连接、会话隔离。模型自主调用工具的测试还需配置可用模型；当前环境状态未提供模型凭据，尚未执行该环节。
