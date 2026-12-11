// FlClash 覆写脚本：国内软件直连 + 内嵌 Tailscale 回家
// 使用前只改下面这一行，把占位符换成你生成的 auth key
const TAILSCALE_AUTH_KEY = "替换这段";
// 家里局域网网段（子网路由宣告的网段），按你家实际改
const HOME_SUBNET = "192.168.1.0/24";
// 探活地址：家里一台常开设备的 HTTP 服务，在家直连能通、出门不通
const HOME_PROBE_URL = "http://192.168.1.10:8070/";

const main = (config) => {
  config["proxies"] = config["proxies"] || [];
  config["proxy-groups"] = config["proxy-groups"] || [];
  config["rule-providers"] = config["rule-providers"] || {};

  // 1. Loyalsoldier 外部规则集，每天自动更新
  const providers = {
    reject: "domain",
    direct: "domain",
    proxy: "domain",
    gfw: "domain",
    "tld-not-cn": "domain",
    cncidr: "ipcidr",
    lancidr: "ipcidr",
  };
  for (const [name, behavior] of Object.entries(providers)) {
    config["rule-providers"][name] = {
      type: "http",
      behavior,
      url: `https://fastly.jsdelivr.net/gh/Loyalsoldier/clash-rules@release/${name}.txt`,
      path: `./ruleset/${name}.yaml`,
      interval: 86400,
    };
  }

  // 1.1 MetaCubeX mrs 规则集：HTTPDNS 拦截、Telegram IP 段、国内 IP 兜底
  const mrsSets = {
    httpdns: ["geosite/category-httpdns-cn", "domain"],
    "telegram-ip": ["geoip/telegram", "ipcidr"],
    "cn-ip": ["geoip/cn", "ipcidr"],
  };
  for (const [name, [file, behavior]] of Object.entries(mrsSets)) {
    config["rule-providers"][name] = {
      type: "http", behavior, format: "mrs",
      url: `https://fastly.jsdelivr.net/gh/MetaCubeX/meta-rules-dat@meta/geo/${file}.mrs`,
      path: `./ruleset/${name}.mrs`, interval: 86400, proxy: "DIRECT",
    };
  }

  // 2. 内嵌 Tailscale 节点：只在本地脚本里，订阅刷新不丢
  if (!config["proxies"].some((p) => p.name === "TAILSCALE")) {
    config["proxies"].push({
      name: "TAILSCALE",
      type: "tailscale",
      hostname: "flclash-phone",
      "auth-key": TAILSCALE_AUTH_KEY,
      "state-dir": "./tailscale",
      ephemeral: false,
      udp: true,
      "accept-routes": true,
      "ip-version": "ipv4-prefer",
    });
  }

  // 3. 找手动选节点的策略组，代理流量跟随它
  let targetProxy = "DIRECT";
  const primary = config["proxy-groups"].find((g) =>
    /^(节点选择|PROXY|Proxy|手动选择|选择节点)$/i.test(g.name)
  );
  const manualGroup = config["proxy-groups"].find(
    (g) =>
      g.type === "select" &&
      !/(直连|广告|拦截|DIRECT|REJECT|自动|Auto|Fallback|Round-robin)/i.test(g.name)
  );
  if (primary) targetProxy = primary.name;
  else if (manualGroup) targetProxy = manualGroup.name;
  else if (config["proxy-groups"].length > 0) targetProxy = config["proxy-groups"][0].name;
  else if (config["proxies"].length > 1) targetProxy = config["proxies"][0].name;

  // 4. 家里内网主备组：在家优先局域网直连，探活失败自动切 Tailscale 穿透
  // 探活目标是 miniPC 的 VPS 面板 8070 端口，直连能通就说明人在家里
  config["proxy-groups"] = config["proxy-groups"].filter((g) => g.name !== "HOME");
  config["proxy-groups"].unshift({
    name: "HOME",
    type: "fallback",
    proxies: ["DIRECT", "TAILSCALE"],
    url: HOME_PROBE_URL,
    interval: 10,
    lazy: false,
  });

  // 5. 分流规则：家里内网最优先，其余保持原有国内直连逻辑
  config["rules"] = [
    // 家里内网走 HOME 主备组，必须排在局域网直连前面
    `IP-CIDR,${HOME_SUBNET},HOME,no-resolve`,
    "IP-CIDR,100.64.0.0/10,TAILSCALE,no-resolve",

    // 其他局域网与本地地址直连
    "DOMAIN-SUFFIX,local,DIRECT",
    "DOMAIN-SUFFIX,localhost,DIRECT",
    "IP-CIDR,127.0.0.0/8,DIRECT,no-resolve",
    "IP-CIDR,10.0.0.0/8,DIRECT,no-resolve",
    "IP-CIDR,172.16.0.0/12,DIRECT,no-resolve",
    "IP-CIDR,192.168.0.0/16,DIRECT,no-resolve",
    "RULE-SET,lancidr,DIRECT,no-resolve",

    // MagicDNS 域名走 Tailscale
    "DOMAIN-SUFFIX,ts.net,TAILSCALE",

    // 误伤放行：推送/APM/归因 SDK 与公共 CDN 排在广告规则前，避免国内 App 异常
    "DOMAIN-SUFFIX,jpush.io,DIRECT",
    "DOMAIN-SUFFIX,jpush.cn,DIRECT",
    "DOMAIN,msg.umeng.com,DIRECT",
    "DOMAIN,errlog.umeng.com,DIRECT",
    "DOMAIN,app.adjust.com,DIRECT",
    "DOMAIN,app.appsflyer.com,DIRECT",
    "DOMAIN-SUFFIX,baomitu.com,DIRECT",
    "DOMAIN-SUFFIX,bootcss.com,DIRECT",
    "DOMAIN-SUFFIX,staticfile.org,DIRECT",
    "DOMAIN-SUFFIX,upaiyun.com,DIRECT",
    "DOMAIN-SUFFIX,snssdk.com,DIRECT",
    "DOMAIN-SUFFIX,bytecdn.cn,DIRECT",

    // HTTPDNS 拦截：国内 App 用 HTTPDNS 拿真实 IP 会绕过域名分流
    "RULE-SET,httpdns,REJECT",

    // 广告拦截
    "RULE-SET,reject,REJECT",

    // QUIC 阻断：非国内站 UDP 443 拒绝，强制回落 TCP 走代理更稳
    "AND,((DST-PORT,443),(NETWORK,UDP),(NOT,((RULE-SET,direct)))),REJECT",

    // 微信全系直连
    "DOMAIN-SUFFIX,weixin.com,DIRECT",
    "DOMAIN-SUFFIX,wechat.com,DIRECT",
    "DOMAIN-SUFFIX,wx.qq.com,DIRECT",
    "DOMAIN-SUFFIX,weixinbridge.com,DIRECT",
    "DOMAIN-SUFFIX,servicewechat.com,DIRECT",
    "DOMAIN-SUFFIX,wechatpay.cn,DIRECT",
    "DOMAIN-SUFFIX,wxs.qq.com,DIRECT",

    // QQ 与腾讯全系直连
    "DOMAIN-SUFFIX,qq.com,DIRECT",
    "DOMAIN-SUFFIX,tencent.com,DIRECT",
    "DOMAIN-SUFFIX,tencent-cloud.net,DIRECT",
    "DOMAIN-SUFFIX,tencent-cloud.com,DIRECT",
    "DOMAIN-SUFFIX,qpic.cn,DIRECT",
    "DOMAIN-SUFFIX,qlogo.cn,DIRECT",
    "DOMAIN-SUFFIX,gtimg.com,DIRECT",
    "DOMAIN-SUFFIX,gtimg.cn,DIRECT",
    "DOMAIN-SUFFIX,idqqimg.com,DIRECT",
    "DOMAIN-SUFFIX,sgroup.qq.com,DIRECT",
    "DOMAIN-SUFFIX,myapp.com,DIRECT",
    "DOMAIN-SUFFIX,tenpay.com,DIRECT",
    "DOMAIN-SUFFIX,qqmail.com,DIRECT",
    "DOMAIN-SUFFIX,tencentyun.com,DIRECT",

    // 支付宝与蚂蚁全系直连
    "DOMAIN-SUFFIX,alipay.com,DIRECT",
    "DOMAIN-SUFFIX,alipayobjects.com,DIRECT",
    "DOMAIN-SUFFIX,alipayplus.com,DIRECT",
    "DOMAIN-SUFFIX,alipay-eco.com,DIRECT",
    "DOMAIN-SUFFIX,antgroup.com,DIRECT",
    "DOMAIN-SUFFIX,antfin.com,DIRECT",
    "DOMAIN-SUFFIX,antfortune.com,DIRECT",
    "DOMAIN-SUFFIX,mybank.cn,DIRECT",

    // 银行与 12306 直连，防风控
    "DOMAIN-SUFFIX,unionpay.com,DIRECT",
    "DOMAIN-SUFFIX,95516.com,DIRECT",
    "DOMAIN-SUFFIX,icbc.com.cn,DIRECT",
    "DOMAIN-SUFFIX,ccb.com,DIRECT",
    "DOMAIN-SUFFIX,abchina.com,DIRECT",
    "DOMAIN-SUFFIX,boc.cn,DIRECT",
    "DOMAIN-SUFFIX,bankcomm.com,DIRECT",
    "DOMAIN-SUFFIX,cmbchina.com,DIRECT",
    "DOMAIN-SUFFIX,psbc.com,DIRECT",
    "DOMAIN-SUFFIX,cebbank.com,DIRECT",
    "DOMAIN-SUFFIX,cmbc.com.cn,DIRECT",
    "DOMAIN-SUFFIX,cib.com.cn,DIRECT",
    "DOMAIN-SUFFIX,spdb.com.cn,DIRECT",
    "DOMAIN-SUFFIX,pingan.com,DIRECT",
    "DOMAIN-SUFFIX,12306.cn,DIRECT",
    "DOMAIN-SUFFIX,95306.cn,DIRECT",

    // 规则集兜底：国内直连，国外走代理
    "RULE-SET,direct,DIRECT",
    `RULE-SET,proxy,${targetProxy}`,
    `RULE-SET,gfw,${targetProxy}`,
    `RULE-SET,tld-not-cn,${targetProxy}`,
    "RULE-SET,cncidr,DIRECT,no-resolve",
    // Telegram 大量纯 IP 直连无 SNI，靠 IP 段规则走代理
    `RULE-SET,telegram-ip,${targetProxy},no-resolve`,
    // 国内 IP 兜底直连，避免未收录的国内服务绕代理
    "RULE-SET,cn-ip,DIRECT,no-resolve",
    `MATCH,${targetProxy}`,
  ];

  // 6. Tailscale 节点不许混进其他策略组，避免被自动测速选中（HOME 主备组除外）
  for (const group of config["proxy-groups"]) {
    if (group.name === "HOME") continue;
    if (Array.isArray(group.proxies)) {
      group.proxies = group.proxies.filter((name) => name !== "TAILSCALE");
    }
    if (group["include-all"] || group["include-all-proxies"]) {
      const old = group["exclude-filter"];
      group["exclude-filter"] = old ? `(?:${old})|TAILSCALE` : "TAILSCALE";
    }
  }

  // 7. 开了嗅探时跳过内网网段，避免纯 IP 访问被改写目标
  if (config["sniffer"] && config["sniffer"]["enable"]) {
    const skip = config["sniffer"]["skip-dst-address"] || [];
    for (const cidr of [HOME_SUBNET, "100.64.0.0/10"]) {
      if (!skip.includes(cidr)) skip.push(cidr);
    }
    config["sniffer"]["skip-dst-address"] = skip;
  }

  // 8. fake-ip 豁免 MagicDNS 与微信全家桶，避免登录/通话对 DNS 结果敏感的问题
  if (config["dns"]) {
    const filter = config["dns"]["fake-ip-filter"] || [];
    for (const d of ["+.ts.net", "+.tailscale.com", "+.weixin.com", "+.qq.com"]) {
      if (!filter.includes(d)) filter.push(d);
    }
    config["dns"]["fake-ip-filter"] = filter;
  }

  return config;
};
