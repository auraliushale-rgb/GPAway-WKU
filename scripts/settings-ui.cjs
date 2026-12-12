const fs = require('node:fs')
let page = fs.readFileSync('index.html','utf8')
function replace(from,to) {
  const next = page.replace(from,to)
  if(next===page) throw Error('Settings markup changed: '+from)
  page=next
}
replace(/<p class="callout">更换后会更新四年计划。[^<]*<\/p>\s*<p class="field-hint">验证码将发送到当前账号的电子邮件地址。<\/p>\s*/, '')
replace('<div hidden><input id="major-switch-code"', '<span class="major-code-wait">请先发送验证码</span><div hidden><input placeholder="6 位邮箱验证码" id="major-switch-code"')
replace('</head>', `<style id="settings-polish">
#major-switch-form .email-code-heading{margin-top:16px}
#major-switch-form .gp-email-pair{width:100%;align-items:center}
#major-switch-form .major-code-wait{
  display:flex;align-items:center;flex:1;min-width:0;height:44px;box-sizing:border-box;
  padding-inline:12px;border:1px solid rgb(128 128 128 / 20%);border-radius:12px;
  background:rgb(128 128 128 / 6%);font-size:clamp(12px,3vw,14px);color:var(--ink-muted,inherit)
}
#major-switch-form .gp-email-pair:has(>div:not([hidden])) .major-code-wait{display:none}
html body .tabbar>button[aria-current="page"]{
 box-shadow:inset 0 0 0 1px rgb(120 125 135 / 13%)!important;
 background-color:rgb(130 138 152 / 10%);
}
#toast[popover]{top:auto;right:auto;margin:0;border:0;width:max-content;height:auto}
#toast[popover]:has(.gpaway-toast){background:transparent;padding:0}
#toast[popover]::backdrop{background:transparent;pointer-events:none}
</style>
<script src="./assets/settings-notice.js" defer></script>
</head>`)
fs.writeFileSync('index.html',page)
fs.writeFileSync('assets/settings-notice.js','('+function settingsNotice(){
  const toast=document.getElementById('toast')
  if(!toast) return
  const home=toast.parentNode
  function update(){
    const modal=document.querySelector('dialog:modal')
    if(!toast.showPopover){
      const target=modal && toast.hasChildNodes() ? modal : home
      if(toast.parentNode!==target) target.append(toast)
      return
    }
    if(modal && toast.hasChildNodes()){
      toast.popover='manual'
      if(!toast.matches(':popover-open')) toast.showPopover()
    }else if(toast.hasAttribute('popover')){
      toast.hidePopover()
      toast.removeAttribute('popover')
    }
  }
  new MutationObserver(update).observe(toast,{childList:true})
  new MutationObserver(update).observe(document.body,{subtree:true,attributes:true,attributeFilter:['open']})
}+')();\n')
