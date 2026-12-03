const GPAwayMotion = (() => {
  'use strict'
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const phone = matchMedia('(max-width: 760px)')
  const ease = 'cubic-bezier(.18,.78,.24,1)'
  const rowAnimations = new WeakMap()

  function stagger(container, selector) {
    if (reduced.matches || !container) return
    const rows = Array.from(container.querySelectorAll(selector)).slice(0, phone.matches ? 4 : 6)
    rows.forEach((row, index) => {
      rowAnimations.get(row)?.cancel()
      rowAnimations.set(row, row.animate([
        { opacity: .32, transform: 'translateY(7px)' }, { opacity: 1, transform: 'none' }
      ], { duration: phone.matches ? 180 : 215, delay: index * 23, easing: ease, fill: 'backwards' }))
    })
  }

  function changeText(element, text) {
    if (!element || element.textContent === text) return
    const previous = element.textContent
    element.textContent = text
    if (!previous || !text || reduced.matches || element.closest('[hidden],dialog:not([open])')) return
    const stack = document.createElement('span')
    stack.className = 'copy-stack'
    const former = document.createElement('span')
    former.setAttribute('aria-hidden', 'true')
    former.dataset.copy = previous
    const current = document.createElement('span')
    current.textContent = text
    stack.append(former, current)
    element.replaceChildren(stack)
    former.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, easing: ease, fill: 'forwards' })
    const enter = current.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 190, easing: ease })
    enter.onfinish = () => { if (stack.parentNode === element) element.textContent = text }
  }

  function ripple(event) {
    if (reduced.matches || event.button > 0) return
    const button = event.target.closest('button:not(:disabled), a.button, a.doc-download-pill')
    if (!button) return
    const rect = button.getBoundingClientRect()
    const x = event.detail === 0 && event.type === 'click' ? rect.width / 2 : event.clientX - rect.left
    const y = event.detail === 0 && event.type === 'click' ? rect.height / 2 : event.clientY - rect.top
    const diameter = 2 * Math.hypot(Math.max(x, rect.width - x), Math.max(y, rect.height - y))
    if (getComputedStyle(button).position === 'static') button.classList.add('ripple-anchor')
    button.querySelector(':scope > .press-ripple')?.remove()
    const clip = document.createElement('span')
    clip.setAttribute('aria-hidden', 'true')
    clip.className = 'press-ripple'
    const wave = document.createElement('i')
    wave.style.cssText = `width:${diameter}px;height:${diameter}px;left:${x-diameter/2}px;top:${y-diameter/2}px`
    clip.append(wave)
    button.append(clip)
    const motion = wave.animate([{ transform: 'scale(.04)', opacity: .17 }, { transform: 'scale(1)', opacity: 0 }],
      { duration: 330, easing: ease })
    motion.onfinish = motion.oncancel = () => clip.remove()
  }
  document.addEventListener('pointerdown', ripple, { passive: true })
  document.addEventListener('click', event => { if (event.detail === 0) ripple(event) })

  // Keep the original link as the fallback and show progress only for a real wait.
  const downloading = new WeakSet()
  document.addEventListener('click', async event => {
    const link = event.target.closest('a.doc-download-pill[download]')
    if (!link || event.defaultPrevented || event.button > 0 || event.metaKey || event.ctrlKey ||
        event.altKey || event.shiftKey || link.origin !== location.origin) return
    event.preventDefault()
    if (downloading.has(link)) return
    downloading.add(link)
    const filename = link.download
    const href = link.href
    const timer = setTimeout(() => link.setAttribute('aria-busy', 'true'), 120)
    const download = document.createElement('a')
    download.download = filename
    try {
      const response = await fetch(href)
      if (!response.ok) throw new Error(String(response.status))
      const blobURL = URL.createObjectURL(await response.blob())
      download.href = blobURL
      setTimeout(() => URL.revokeObjectURL(blobURL), 60000)
    } catch {
      download.href = href
    } finally {
      clearTimeout(timer)
      link.removeAttribute('aria-busy')
      downloading.delete(link)
    }
    document.body.append(download)
    download.click()
    download.remove()
  })

  // Move only the dialog being held, within the available viewport margins.
  for (const header of document.querySelectorAll('dialog .dialog-head')) {
    const dialog = header.closest('dialog')
    let drag, settling
    header.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0 || reduced.matches || dialog.dataset.closing ||
          event.target.closest('button,a,input,select,textarea')) return
      const base = dialog.getBoundingClientRect()
      const viewport = window.visualViewport
      const left = viewport?.offsetLeft || 0, top = viewport?.offsetTop || 0
      const live = new DOMMatrixReadOnly(getComputedStyle(dialog).transform === 'none' ? undefined : getComputedStyle(dialog).transform)
      settling?.cancel()
      drag = { id: event.pointerId, startX: event.clientX, startY: event.clientY,
        x: live.m41, y: live.m42, baseX: live.m41, baseY: live.m42,
        minX: Math.min(0, left + 4 - base.left + live.m41), maxX: Math.max(0, left + (viewport?.width || innerWidth) - base.right + live.m41 - 4),
        minY: Math.min(0, top + 4 - base.top + live.m42), maxY: Math.max(0, top + (viewport?.height || innerHeight) - base.bottom + live.m42 - 4) }
      header.setPointerCapture(event.pointerId)
    })
    header.addEventListener('pointermove', event => {
      if (drag?.id !== event.pointerId) return
      drag.x = Math.max(drag.minX, Math.min(drag.maxX, drag.baseX + (event.clientX - drag.startX) * .38, 44), -44)
      drag.y = Math.max(drag.minY, Math.min(drag.maxY, drag.baseY + (event.clientY - drag.startY) * .38, 44), -44)
      dialog.style.transform = `translate3d(${drag.x}px,${drag.y}px,0)`
    })
    function release(event) {
      if (drag?.id !== event.pointerId) return
      const { x, y } = drag
      drag = null
      dialog.style.removeProperty('transform')
      if ((!x && !y) || !dialog.open || reduced.matches) return
      settling = dialog.animate([
        { transform: `translate(${x}px,${y}px)`, easing: ease },
        { transform: `translate(${-x*.06}px,${-y*.06}px)`, offset: .73, easing: ease },
        { transform: 'translate(0,0)' }
      ], { duration: 310 })
    }
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) header.addEventListener(type, release)
    dialog.addEventListener('close', () => { drag = null; settling?.cancel(); dialog.style.removeProperty('transform') })
  }

  // Keep the current course section identifiable once its heading scrolls away.
  const heading = document.getElementById('courses-title')
  const coursePage = document.getElementById('courses-page')
  const dockLabel = document.querySelector('[data-m-tab="courses"] > span')
  const sideLabel = document.getElementById('course-nav-label')
  let above = false
  function updateLabel() {
    const text = above && !coursePage.hidden ? heading.textContent : '课程'
    changeText(phone.matches ? dockLabel : sideLabel, text)
  }
  new IntersectionObserver(([entry]) => {
    above = !entry.isIntersecting && entry.boundingClientRect.bottom < 0
    updateLabel()
  }).observe(heading)
  const labelObserver = new MutationObserver(updateLabel)
  labelObserver.observe(heading, { childList: true })
  labelObserver.observe(coursePage, { attributes: true, attributeFilter: ['hidden'] })
  phone.addEventListener('change', updateLabel)

  function slidePanels(previous, next, forward, distance) {
    if (reduced.matches) return []
    const shift = forward ? distance : -distance
    const timing = { duration: forward ? 270 : 230, easing: ease }
    return [
      previous.animate([
        { transform: 'translateX(0)', opacity: 1 },
        { transform: `translateX(${-shift * .48}px)`, opacity: 0 }
      ], { ...timing, fill: 'forwards' }),
      next.animate([
        { transform: `translateX(${shift}px)`, opacity: .64 },
        { transform: 'translateX(0)', opacity: 1 }
      ], timing)
    ]
  }

  return { stagger, changeText, slidePanels }
})()
