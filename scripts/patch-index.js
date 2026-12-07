const fs = require('node:fs');
const path = require('node:path');

const rootDir = path.join(__dirname, '..');
const indexPath = path.join(rootDir, 'index.html');
const termsPath = path.join(rootDir, 'terms.html');
const ASSET_VER = '20261207-v17';

const NOTO_SERIF_HEAD_LINKS = `  <link rel="preconnect" href="https://fonts.loli.net" crossorigin>
  <link rel="preconnect" href="https://gstatic.loli.net" crossorigin>
  <link rel="stylesheet" href="https://fonts.loli.net/css2?family=Noto+Serif+SC:wght@400;600;700&display=swap" media="print" onload="this.media='all'">
  <noscript><link rel="stylesheet" href="https://fonts.loli.net/css2?family=Noto+Serif+SC:wght@400;600;700&display=swap"></noscript>`;

function injectFullSongtiLink(doc) {
  if (doc.includes('fonts.loli.net/css2?family=Noto+Serif+SC')) return doc;
  return doc.replace('</head>', `${NOTO_SERIF_HEAD_LINKS}\n</head>`);
}

let html = fs.readFileSync(indexPath, 'utf8');
const termsHtml = fs.readFileSync(termsPath, 'utf8');

function extractArticleInner(source, articleId) {
  const openRe = new RegExp(`<article[^>]*id="${articleId}"[^>]*>`, 'i');
  const match = openRe.exec(source);
  if (!match) throw new Error('Could not find article #' + articleId + ' in terms.html');
  const start = match.index + match[0].length;
  const end = source.indexOf('</article>', start);
  if (end < 0) throw new Error('Unclosed article #' + articleId);
  return source.slice(start, end)
    .replace(/<span[^>]*class="terms-anchor"[^>]*><\/span>/g, '')
    .replace(/<header class="terms-doc-header">[\s\S]*?<\/header>/g, '')
    .replace(/\sid="[^"]*"/g, '');
}

const fullTermsContent = extractArticleInner(termsHtml, 'panel-terms');
const fullPrivacyContent = extractArticleInner(termsHtml, 'panel-privacy');

/* Ensure <base href="/"> so deep paths like /courses/us/registered or /settings/profile load ./assets/* cleanly */
if (!html.includes('<base href="/">')) {
  html = html.replace('<head>', '<head>\n  <base href="/">');
}

/* Preload Tinos Bold alongside Regular and avoid blocking on subsetted Noto Serif SC */
html = html.replace(
  /<link rel="preload" href="\.?\/assets\/fonts\/noto-serif-sc-Regular\.woff2[^"]*" as="font" type="font\/woff2" crossorigin>/g,
  '<link rel="preload" href="./assets/fonts/tinos-Bold.woff2" as="font" type="font/woff2" crossorigin>'
);
html = injectFullSongtiLink(html);

html = html.replace(/\s*<link rel="stylesheet" href="\.\/assets\/account-support\.css">/g, '');
if (!html.includes('compliance-overrides.css')) {
  html = html.replace(
    '</head>',
    `  <link rel="stylesheet" href="./assets/compliance-overrides.css?v=${ASSET_VER}">\n</head>`
  );
} else {
  html = html.replace(/compliance-overrides\.css\?v=[^"]+/g, `compliance-overrides.css?v=${ASSET_VER}`);
}

if (!html.includes('id="auth-boot-overlay"')) {
  html = html.replace(
    '<section id="auth-page" class="auth-page" aria-labelledby="auth-heading" hidden>',
    `<div id="auth-boot-overlay" class="auth-boot-overlay" role="status" aria-live="polite" hidden>
    <div class="auth-boot-card">
      <img src="./assets/gpaway-logo.svg" alt="GPAway" class="auth-boot-logo">
      <span class="auth-boot-spinner" aria-hidden="true"></span>
      <p id="auth-boot-label" class="auth-boot-label">正在核验登录状态…</p>
    </div>
  </div>

  <section id="auth-page" class="auth-page" aria-labelledby="auth-heading" hidden>`
  );
}

html = html.replace(/\s*<p class="auth-independent-notice">[\s\S]*?<\/p>/g, '');
const disclaimerHtml = '<p class="auth-bottom-disclaimer">GPAway 是面向温州肯恩大学学生的独立学业规划平台，非学校官方系统。如您无法访问账号，可前往 <a href="https://privacy.gpaway.cn/">隐私门户</a> 管理您的个人数据。</p>';
if (html.includes('auth-bottom-disclaimer')) {
  html = html.replace(/<p class="auth-bottom-disclaimer">[\s\S]*?<\/p>/, disclaimerHtml);
} else {
  html = html.replace(
    '      </form>\n    </div>\n  </section>',
    `      </form>\n    </div>\n    ${disclaimerHtml}\n  </section>`
  );
}

html = html.replaceAll(
  '<a id="m-open-terms" class="auth-terms-link" href="https://terms.gpaway.cn/terms.html">《用户服务协议与免责声明》</a>',
  '<a id="m-open-terms" class="auth-terms-link" href="/legal/terms">《服务条款》</a>和<a class="auth-terms-link" href="/legal/privacy">《隐私权政策》</a>'
);
html = html.replaceAll(
  '<a class="auth-terms-link" href="https://terms.gpaway.cn/terms.html">《用户服务协议与免责声明》</a>',
  '<a class="auth-terms-link" href="/legal/terms">《服务条款》</a>和<a class="auth-terms-link" href="/legal/privacy">《隐私权政策》</a>'
);

const startMarker = '<dialog id="agreement-dialog" aria-labelledby="agreement-title">';
const endMarker = '</dialog>';
const startIdx = html.indexOf(startMarker);
const endIdx = startIdx >= 0 ? html.indexOf(endMarker, startIdx) : -1;
if (startIdx >= 0 && endIdx > startIdx) {
  const newDialog = `<dialog id="agreement-dialog" aria-labelledby="agreement-title">
    <form id="agreement-form" novalidate>
      <header class="dialog-head">
        <div><p class="kicker">最后更新：2026年12月7日</p><h2 id="agreement-title">服务条款与隐私权政策</h2></div>
      </header>
      <div class="dialog-body agreement-body">
        <p class="agreement-meta"><strong>请完整滚动阅读以下全部《服务条款》与《隐私权政策》内容</strong> · <a href="/legal/terms" target="_blank" rel="noopener noreferrer">在独立协议中心打开</a></p>
        <h3 class="agreement-doc-heading">第一部分：GPAway 服务条款</h3>
        <div class="agreement-full-doc">${fullTermsContent}</div>
        <hr class="agreement-divider">
        <h3 class="agreement-doc-heading">第二部分：GPAway 隐私权政策</h3>
        <div class="agreement-full-doc">${fullPrivacyContent}</div>
      </div>
      <div class="agreement-modal-consent-row" id="agreement-modal-consent-row">
        <label class="agreement-modal-check-label">
          <input type="checkbox" id="agreement-modal-check" disabled>
          <span>我已完整阅读并主动同意《GPAway 服务条款》和《GPAway 隐私权政策》</span>
        </label>
      </div>
      <div class="dialog-actions" id="agreement-register-actions">
        <button type="button" class="button secondary" data-close>暂不同意</button>
        <button type="submit" id="agreement-confirm-btn" class="button primary" disabled>请先阅读协议（剩余 15 秒）</button>
      </div>
      <div class="dialog-actions" id="agreement-review-actions" hidden>
        <button type="button" id="agreement-object-delete" class="button danger-soft">对此协议有异议并删除账号</button>
        <button type="button" class="button primary" data-close>关闭</button>
      </div>
    </form>
  </dialog>`;
  html = html.slice(0, startIdx) + newDialog + html.slice(endIdx + endMarker.length);
}

html = html.replace(
  `<script>
  if (!window.__gpawayActiveAccount) {
    document.getElementById('auth-page').hidden = false;
  }
  </script>`,
  `<script>
  (function () {
    var hasOAuth = /[?&]state=gpaway-google-|access_token=/.test(location.search + location.hash);
    var hasSbSession = false;
    try {
      for (var i = 0; i < sessionStorage.length; i++) {
        var k = sessionStorage.key(i);
        if (k && /^sb-.*-auth-token$/.test(k) && sessionStorage.getItem(k)) { hasSbSession = true; break; }
      }
    } catch (e) {}
    if (hasOAuth || hasSbSession) {
      var overlay = document.getElementById('auth-boot-overlay');
      if (overlay) overlay.hidden = false;
      var label = document.getElementById('auth-boot-label');
      if (label && hasOAuth) label.textContent = '正在完成第三方登录验证…';
    } else if (!window.__gpawayActiveAccount) {
      document.getElementById('auth-page').hidden = false;
    }
  })();
  </script>`
);

if (!html.includes('compliance-auth-patch.js')) {
  html = html.replace(
    /<script src="\.\/assets\/cloud-account\.js(?:\?v=[^"]+)?" defer><\/script>/,
    `<script src="./assets/compliance-auth-patch.js?v=${ASSET_VER}" defer></script>\n  <script src="./assets/cloud-account.js?v=${ASSET_VER}" defer></script>`
  );
} else {
  html = html.replace(/compliance-auth-patch\.js\?v=[^"]+/g, `compliance-auth-patch.js?v=${ASSET_VER}`);
  html = html.replace(/cloud-account\.js\?v=[^"]+/g, `cloud-account.js?v=${ASSET_VER}`);
}

fs.writeFileSync(indexPath, html, 'utf8');

/* Propagate non-blocking Noto Serif SC + Tinos Bold preload + ASSET_VER across all subpages */
for (const fileName of ['admin.html', 'privacy.html', 'terms.html', 'appeal.html', 'suspended.html']) {
  const p = path.join(rootDir, fileName);
  if (!fs.existsSync(p)) continue;
  let content = fs.readFileSync(p, 'utf8');
  content = content
    .replace(
      /<link rel="preload" href="\/assets\/fonts\/noto-serif-sc-Regular\.woff2[^"]*" as="font" type="font\/woff2" crossorigin>/g,
      '<link rel="preload" href="/assets/fonts/tinos-Bold.woff2" as="font" type="font/woff2" crossorigin>'
    )
    .replace(/\?v=20261207-v(?:12|13|14|15|16)/g, `?v=${ASSET_VER}`);
  content = injectFullSongtiLink(content);
  fs.writeFileSync(p, content, 'utf8');
}

console.log('Patched all HTML pages successfully (v=' + ASSET_VER + ').');
