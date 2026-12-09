# 效果热度服务

热度记录成功复制效果提示词的次数。一个浏览器的匿名标识对同一效果每个 UTC 自然日最多计一次。「近七天」包含今天和前六个 UTC 自然日，下架立即隐藏统计，恢复上架后继续累计历史总数。清除浏览器站点数据或使用另一浏览器会获得新的匿名标识。浏览器禁用站点存储时依然可以复制提示词，该次复制不计入热度。

## 本机

使用 Node 24。在项目根目录运行 `npm run dev`，或构建后运行 `npm run preview`，即可使用内置统计接口。默认 SQLite 文件位于 Windows 的 `%LOCALAPPDATA%\GameDev-AI\effect-heat\development.sqlite`，Linux 的 `$XDG_STATE_HOME/GameDev-AI/effect-heat/development.sqlite`（默认 `~/.local/state`）。可用 `EFFECT_HEAT_DB` 指定其他持久化文件。运行 `node tools/check-effect-heat.mjs` 可用临时数据库验证统计。

## GitHub Pages 与独立服务

1. 在运行 Node 24 的服务端检出与网站相同的项目版本，从项目根目录运行 `npm run heat:serve`。服务默认监听 `127.0.0.1:4179`。把 `EFFECT_HEAT_DB` 设为可持久化的绝对路径，例如 `/var/lib/gamedev-ai/effect-heat.sqlite`，并授予服务账户该目录的读写权限。
2. 在现有 HTTPS 反向代理中，将接口和其子路径转发到该回环端口。例如 Nginx 可在目标域名的现有 server 块中加入以下 location。若启用 `EFFECT_HEAT_TRUST_PROXY=1`，服务会使用此代理设置的客户端地址按分钟限流。
3. 将仓库的 Actions 变量 `VITE_EFFECT_HEAT_URL` 设为完整的读取地址（例如 `https://stats.example.com/api/effect-heat`），重新构建发布 Pages。默认允许来源为 `https://csdjk.github.io`。自定义站点域名通过 `EFFECT_HEAT_ORIGINS` 配置，多项用逗号隔开；`EFFECT_HEAT_PORT` 可调整本地监听端口。
4. 网站更新时同步服务端的项目版本（包含 `website/content/gallery-curation.json`、Skills、Unity 和 URP 的效果清单），保留独立数据库路径。备份正在使用的 SQLite 数据库时可使用 SQLite 的备份工具，或在服务停止后复制文件。

```nginx
location /api/effect-heat {
    proxy_pass http://127.0.0.1:4179;
    proxy_set_header X-Real-IP $remote_addr;
    client_max_body_size 2k;
}
```

`GET /api/effect-heat` 返回 `{ "stats": { "skills:ink-slash": { "week": 2, "total": 5 } } }`。仅列出有记录且当前已上架的效果。浏览器使用 JSON 向 `POST /api/effect-heat/copy` 提交 `key`、`visitorId` 和可选的 `eventId`。响应包含 `counted`、`week`、`total`。相同事件的重试可在七个 UTC 自然日内去重。数据库保存汇总和短期匿名摘要，来源限流使用进程随机密钥计算地址的 HMAC 摘要，每分钟清空。
