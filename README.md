# FlClash + Tailscale 回家：内嵌穿透与在家/出门自动切换

FlClash 和 Tailscale 不能双开怎么办？Android 同一时间只允许一个 App 占用 VPN 通道，代理客户端和官方 Tailscale App 必然打架。

本项目是一个 FlClash（Mihomo 内核）覆写脚本，用 Mihomo 原生的 `type: tailscale` 出站（tsnet）把手机直接接入你的 Tailnet，免双开官方 App；同时用 fallback 主备组实现位置感知回家：**在家优先局域网直连，出门自动切 Tailscale 子网路由穿透**，访问家里 NAS、小主机、路由器管理页全程无感切换。国内软件直连、国外走代理的分流规则一并包含。

## 特性

- 内嵌 Tailscale 出站，解决 VPN 槽冲突，订阅刷新不丢配置
- HOME 主备组：探活家里设备，在家走 DIRECT 直连，出门自动切 TAILSCALE 穿透
- 支持子网路由（subnet router），出门也能用局域网 IP 访问家里整段内网
- 国内软件直连（微信、QQ、支付宝、银行、12306 防风控），国外走代理
- Loyalsoldier + MetaCubeX mrs 规则集每日自动更新，广告拦截
- HTTPDNS 拦截，防止国内 App 绕过域名分流
- QUIC 阻断，非国内站强制回落 TCP 走代理
- 误伤放行前置，推送/APM SDK 与公共 CDN 不受广告规则波及
- Telegram IP 段走代理，国内 IP 兜底直连
- fake-ip 豁免 MagicDNS 与微信全家桶
- Tailscale 节点自动从其他策略组剔除，不会被自动测速误选
- sniffer 跳过内网网段，纯 IP 访问不被改写目标

## 前置条件

- FlClash ≥ 0.8.93（Mihomo 内核需支持 tailscale 出站）
- 家里有一台设备宣告子网路由并在 Tailscale 后台批准（如路由器、NAS、常开小主机或电视盒子）
- Tailscale 后台生成一个 auth key

## 使用

1. 打开 `flclash-tailscale-home.js`，只改顶部三项：
   - `TAILSCALE_AUTH_KEY`：你的 auth key
   - `HOME_SUBNET`：家里局域网网段
   - `HOME_PROBE_URL`：家里常开设备的 HTTP 地址（探活判断在不在家）
2. FlClash「工具 → 进阶配置 → 覆写脚本」新建脚本，粘贴内容
3. 订阅卡片「更多 → 覆写」，模式选「脚本」并选中该脚本
4. 关闭 FlClash「绕过私有路由地址」选项，否则内网流量不进内核
5. 刷新订阅后访问家里设备 IP 验证；出门关 WiFi 再验一次自动切换

## 安全提醒

auth key 明文存在脚本里，不要截图外传，不要把填好 key 的脚本提交到公开仓库。设备连上后建议在 Tailscale 后台对该设备 Disable key expiry。

## 关键词

FlClash, Mihomo, Clash, Tailscale, tsnet, 内网穿透, 子网路由, subnet router, NAS 远程访问, 回家, VPN 槽冲突, 覆写脚本, override script, home network fallback
