// 选项页、内容脚本和后台共用的默认设置与网站匹配规则。
(function() {
  const defaultSettings = {
    lineColor: '#0066FF',
    lineWidth: 3,
    excludedSites: [],
    gestures: {
      'up': 'scrollTop',
      'down': 'scrollBottom',
      'down-right': 'closeTab',
      'left': 'back',
      'right': 'forward',
      'up-down': 'refresh',
      'down-up': 'newTab',
      'left-right': 'rightTab',
      'right-left': 'leftTab',
      'down-left': 'reopenTab'
    }
  };

  function normalizeSite(value) {
    const input = typeof value === 'string' ? value.trim() : '';
    if (!input || /\s/.test(input) || /^[/?#]/.test(input)) {
      throw new Error('请输入有效的域名或 HTTP/HTTPS 网址');
    }

    const address = input.startsWith('*.') ? input.slice(2) : input;
    const url = new URL(address.includes('://') ? address : `https://${address}`);
    const hostname = url.hostname.toLowerCase().replace(/\.$/, '');
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
      throw new Error('请输入不含账号密码的 HTTP/HTTPS 网址或域名');
    }

    // URL 已校验 IPv6；其他主机名按域名标签校验，也允许 localhost。
    const isIPv6 = hostname.startsWith('[') && hostname.endsWith(']');
    const validDomain = hostname.length <= 253 && hostname.split('.').every(label =>
      /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)
    );
    if (!isIPv6 && !validDomain) {
      throw new Error('请输入有效的域名或 IP 地址');
    }
    return hostname;
  }

  function parseExcludedSites(text) {
    const sites = new Set();
    String(text).split(/\r?\n/).forEach((line, index) => {
      if (!line.trim()) return;
      try {
        sites.add(normalizeSite(line));
      } catch (_) {
        throw new Error(`第 ${index + 1} 行格式不正确，请填写域名或 HTTP/HTTPS 网址。`);
      }
    });
    return [...sites];
  }

  function withDefaults(stored) {
    const saved = stored && typeof stored === 'object' ? stored : {};
    const sites = [];
    if (Array.isArray(saved.excludedSites)) {
      saved.excludedSites.forEach(site => {
        try {
          sites.push(normalizeSite(site));
        } catch (_) {
          // 忽略旧数据中的无效条目，不影响其他网站和设置。
        }
      });
    }
    return {
      ...defaultSettings,
      ...saved,
      gestures: { ...(saved.gestures || defaultSettings.gestures) },
      excludedSites: [...new Set(sites)]
    };
  }

  function isUrlExcluded(address, excludedSites) {
    let hostname;
    try {
      hostname = normalizeSite(address);
    } catch (_) {
      return false;
    }
    return excludedSites.some(site => {
      if (hostname === site) return true;
      // IP 地址只匹配自身；域名同时匹配子域名，避免误匹配 example.com.evil.test。
      const isAddress = site.startsWith('[') || /^\d+\.\d+\.\d+\.\d+$/.test(site);
      return !isAddress && hostname.endsWith(`.${site}`);
    });
  }

  const helpers = { withDefaults, normalizeSite, parseExcludedSites, isUrlExcluded };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = helpers;
  } else {
    globalThis.GestureFlowSettings = helpers;
  }
})();
