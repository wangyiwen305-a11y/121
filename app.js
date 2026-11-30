const assets = [
  { type: "image", src: "latest/ticket-1-products.png", preview: "latest/ticket-1-products.png", width: 508, height: 1545 },
  { type: "image", src: "latest/ticket-2.png", preview: "previews/ticket-2.png", width: 948, height: 1659 },
  { type: "html", src: "latest/ticket-3.html", preview: "latest/ticket-3-cutout.png", previewWidth: 556, previewHeight: 1891, width: 1072, height: 1947 },
  { type: "image", src: "latest/ticket-4.png", preview: "previews/ticket-4.png", width: 1422, height: 2532 },
  { type: "image", src: "latest/ticket-5.png", preview: "previews/ticket-5.png", width: 524, height: 1620 },
  { type: "image", src: "latest/ticket-6.png", preview: "previews/ticket-6.png", width: 1024, height: 1536 },
  { type: "html", src: "latest/ticket-7.html", preview: "previews/ticket-7.png", width: 1072, height: 1947 },
  { type: "image", src: "latest/ticket-8.png", preview: "previews/ticket-8.png", width: 1000, height: 3340 },
  { type: "image", src: "latest/ticket-9.png", preview: "previews/ticket-9.png", width: 941, height: 1671 },
  { type: "html", src: "latest/ticket-10.html", preview: "previews/ticket-10.png", width: 1072, height: 1947 },
  { type: "image", src: "latest/ticket-11.png", preview: "previews/ticket-11.png", width: 392, height: 1660 },
  { type: "image", src: "latest/ticket-12.png", preview: "previews/ticket-12.png", width: 416, height: 1600 },
  { type: "image", src: "latest/ticket-13.png", preview: "previews/ticket-13.png", width: 1055, height: 1491 }
];
const PRELOAD_AHEAD = 2;
const BUILD_VERSION = "20261130-2";
const rotations = [-8, 6, -4, 8, -6, 4, -9, 7, -5, 5, -7, 4, -3];
const offsets = [{x:0,y:-22},{x:-18,y:-4},{x:19,y:4},{x:-27,y:6},{x:27,y:-1},{x:-12,y:14},{x:14,y:12},{x:-30,y:20},{x:32,y:18},{x:-19,y:25},{x:22,y:29},{x:-11,y:34},{x:12,y:38}];

const stack = document.querySelector('#stack');
const screen = document.querySelector('#screen');
const pageShell = document.querySelector('.page-shell');
const statusText = document.querySelector('#statusText');
const hint = document.querySelector('#hint');
const emptyState = document.querySelector('#emptyState');
emptyState.hidden = true;
let activeIndex = 0;
let expanded = false;
let drag = { active: false, pointerId: null, startX: 0, startY: 0, x: 0, y: 0, baseY: 0, moved: false, mode: null };
let zoom = 1;
let sourcePinchStartZoom = 1;
let openingTimer = 0;
let transitionTimer = 0;
let transformFrame = 0;
let syncedResourceIndex = -1;
let openingComplete = false;
const pointers = new Map();
let pinchStart = null;
const prefetchedSources = new Set();
const runWhenIdle = window.requestIdleCallback
  ? (task) => window.requestIdleCallback(task, { timeout: 1200 })
  : (task) => window.setTimeout(task, 32);

function fallbackImage(label) {
  const safeLabel = String(label).replace(/[<>&"']/g, '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="900" viewBox="0 0 600 900"><rect width="600" height="900" fill="#171717"/><rect x="32" y="32" width="536" height="836" fill="none" stroke="#4f4f4f" stroke-width="3" stroke-dasharray="12 12"/><text x="300" y="430" fill="#bdbdbd" font-family="sans-serif" font-size="28" text-anchor="middle">图片暂未加载</text><text x="300" y="478" fill="#727272" font-family="sans-serif" font-size="18" text-anchor="middle">${safeLabel}</text></svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

function revealImage(image, card) {
  const reveal = () => {
    if (!image.isConnected) return;
    card.classList.remove('is-resource-error');
    card.classList.add('is-resource-ready');
    if (image.classList.contains('ticket-image-full')) card.classList.add('is-full-ready');
  };
  if (image.classList.contains('ticket-image-full') && typeof image.decode === 'function') {
    image.decode().catch(() => {}).finally(() => requestAnimationFrame(reveal));
  } else {
    requestAnimationFrame(reveal);
  }
}

function useFallbackImage(image, card, label) {
  if (image.dataset.fallbackApplied === 'true') return;
  image.dataset.fallbackApplied = 'true';
  card.classList.add('is-resource-error');
  image.src = fallbackImage(label);
}

function prefetchSource(url) {
  if (!url || prefetchedSources.has(url)) return;
  prefetchedSources.add(url);
  runWhenIdle(() => {
    fetch(url, { cache: 'force-cache', priority: 'low' }).catch(() => prefetchedSources.delete(url));
  });
}

function scrollLimit(card) {
  return Math.max(260, card.scrollHeight - screen.clientHeight - 24);
}

function createCards() {
  stack.innerHTML = '';
  syncedResourceIndex = -1;
  assets.forEach((src, index) => {
    const card = document.createElement('div');
    card.className = 'ticket';
    card.dataset.index = index;
    if (index === 0) card.classList.add('ticket--slightly-wide');
    if ([1, 3, 5, 12].includes(index)) card.classList.add('ticket--expanded-plus');
    if (index === 5) card.classList.add('ticket--expanded-extra');
    if (index === 8 || index === 12) card.classList.add('ticket--wide-expanded');
    card.style.zIndex = String(assets.length - index);
    if (src.type === 'html') {
      card.classList.add('ticket--source');
      card.style.aspectRatio = `${src.previewWidth || src.width} / ${src.previewHeight || src.height}`;
      const preview = document.createElement('img');
      preview.className = 'source-preview';
      preview.src = `./assets/${src.preview}?v=${BUILD_VERSION}`;
      preview.alt = `第 ${index + 1} 张小票预览`;
      preview.width = src.previewWidth || src.width;
      preview.height = src.previewHeight || src.height;
      preview.loading = 'eager';
      preview.decoding = 'async';
      preview.fetchPriority = 'low';
      preview.draggable = false;
      preview.addEventListener('load', () => revealImage(preview, card));
      preview.addEventListener('error', () => useFallbackImage(preview, card, `第 ${index + 1} 张`));
      card.appendChild(preview);
      const frame = document.createElement('iframe');
      frame.title = `第 ${index + 1} 张原始小票页面`;
      frame.dataset.src = `./assets/${src.src}?v=${BUILD_VERSION}`;
      frame.loading = 'lazy';
      frame.setAttribute('scrolling', 'auto');
      card.appendChild(frame);
      frame.addEventListener('load', () => {
        if (frame.getAttribute('src') && frame.getAttribute('src') !== 'about:blank') {
          card.classList.add('is-resource-ready', 'is-frame-ready');
        }
        try {
          const sourceDocument = frame.contentDocument;
          sourceDocument.documentElement.style.touchAction = 'pan-y pinch-zoom';
          if (sourceDocument.body) sourceDocument.body.style.touchAction = 'pan-y pinch-zoom';
          let startX = 0;
          let startY = 0;
          let horizontal = false;
          const sourcePointers = new Map();
          let pinchDistance = 0;
          sourceDocument.addEventListener('pointerdown', (event) => {
            startX = event.clientX;
            startY = event.clientY;
            horizontal = false;
            sourcePointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
            if (sourcePointers.size === 2) {
              const points = [...sourcePointers.values()];
              pinchDistance = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
              window.postMessage({ type: 'source-pinch', phase: 'start', scale: 1 }, '*');
            }
          }, { passive: true });
          sourceDocument.addEventListener('pointermove', (event) => {
            if (sourcePointers.has(event.pointerId)) sourcePointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
            if (sourcePointers.size >= 2) {
              const points = [...sourcePointers.values()];
              const distance = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
              event.preventDefault();
              window.postMessage({ type: 'source-pinch', phase: 'move', scale: distance / Math.max(1, pinchDistance) }, '*');
              return;
            }
            const dx = event.clientX - startX;
            const dy = event.clientY - startY;
            if (!horizontal && Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * .85) {
              horizontal = true;
              window.postMessage({ type: 'source-drag', phase: 'start', dx: 0, dy: 0 }, '*');
            }
            if (horizontal) {
              event.preventDefault();
              window.postMessage({ type: 'source-drag', phase: 'move', dx, dy }, '*');
            }
          }, { passive: false });
          sourceDocument.addEventListener('pointerup', (event) => {
            sourcePointers.delete(event.pointerId);
            if (sourcePointers.size < 2 && pinchDistance) {
              window.postMessage({ type: 'source-pinch', phase: 'end', scale: 1 }, '*');
              pinchDistance = 0;
            }
            if (horizontal) window.postMessage({ type: 'source-drag', phase: 'end', dx: event.clientX - startX, dy: event.clientY - startY }, '*');
            horizontal = false;
          }, { passive: true });
        } catch (_) {}
      });
      const dismissButton = document.createElement('button');
      dismissButton.className = 'source-dismiss';
      dismissButton.type = 'button';
      dismissButton.textContent = '向左翻页 →';
      dismissButton.setAttribute('aria-label', `第 ${index + 1} 张源文件向左翻页`);
      card.appendChild(dismissButton);
      dismissButton.addEventListener('pointerdown', (event) => event.stopPropagation());
      dismissButton.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        dismissSourceToLeft(card);
      });
    } else {
      card.classList.add('ticket--image');
      card.style.aspectRatio = `${src.width} / ${src.height}`;
      const preview = document.createElement('img');
      preview.className = 'ticket-image-preview';
      preview.src = `./assets/${src.preview}?v=${BUILD_VERSION}`;
      preview.alt = '';
      preview.width = src.width;
      preview.height = src.height;
      preview.loading = 'eager';
      preview.decoding = 'async';
      preview.fetchPriority = index === 0 ? 'high' : 'low';
      preview.draggable = false;
      preview.addEventListener('load', () => revealImage(preview, card));
      preview.addEventListener('error', () => useFallbackImage(preview, card, `第 ${index + 1} 张`));
      card.appendChild(preview);
      const image = document.createElement('img');
      image.className = 'ticket-image-full';
      image.dataset.src = `./assets/${src.src}?v=${BUILD_VERSION}`;
      image.alt = `第 ${index + 1} 张小票`;
      image.width = src.width;
      image.height = src.height;
      image.loading = 'lazy';
      image.decoding = 'async';
      image.fetchPriority = index === 0 ? 'high' : 'low';
      image.draggable = false;
      image.addEventListener('load', () => revealImage(image, card));
      image.addEventListener('error', () => card.classList.add('is-resource-error'));
      card.appendChild(image);
      if (index === 0) image.alt = '首页小票，商品名称依次为蛋白质、热量、糖、钠、脂肪';
    }
    stack.appendChild(card);
    bindCard(card);
  });
  renderCards();
}

function currentCard() { return stack.querySelector(`[data-index="${activeIndex}"]`); }
function syncCardResources() {
  if (!openingComplete) {
    const activeCard = currentCard();
    const activeImage = activeCard?.querySelector('.ticket-image-full[data-src]');
    if (activeImage && !activeImage.hasAttribute('src')) {
      activeImage.fetchPriority = 'high';
      activeImage.src = activeImage.dataset.src;
    }
    return;
  }
  if (syncedResourceIndex === activeIndex) return;
  syncedResourceIndex = activeIndex;
  [...stack.children].forEach((card) => {
    const index = Number(card.dataset.index);
    const image = card.querySelector('.ticket-image-full[data-src]');
    const frame = card.querySelector('iframe[data-src]');
    const shouldPreload = index >= activeIndex && index <= activeIndex + PRELOAD_AHEAD;

    if (image) {
      if (shouldPreload && !image.hasAttribute('src')) {
        image.fetchPriority = index === activeIndex ? 'high' : 'low';
        image.src = image.dataset.src;
      } else if (index < activeIndex && image.hasAttribute('src')) {
        image.removeAttribute('src');
        card.classList.remove('is-full-ready', 'is-resource-error');
      }
    }

    if (frame) {
      if (index === activeIndex && !frame.hasAttribute('src')) {
        frame.src = frame.dataset.src;
      } else if (index > activeIndex && index <= activeIndex + PRELOAD_AHEAD) {
        prefetchSource(frame.dataset.src);
      } else if (index < activeIndex && frame.hasAttribute('src')) {
        frame.src = 'about:blank';
        frame.removeAttribute('src');
        card.classList.remove('is-frame-ready');
      }
    }
  });
}
function cardScale(card) {
  if (card.classList.contains('ticket--wide-expanded')) return zoom * 1.82;
  if (card.classList.contains('ticket--expanded-extra')) return zoom * 1.22;
  if (card.classList.contains('ticket--expanded-plus')) return zoom * 1.12;
  if (card.classList.contains('ticket--slightly-wide')) return zoom * 1.12;
  return zoom;
}

function dismissSourceToLeft(card) {
  if (Number(card.dataset.index) !== activeIndex || card.classList.contains('is-dismissed')) return;
  window.clearTimeout(transitionTimer);
  card.style.transition = 'transform .42s cubic-bezier(.2,.85,.25,1), opacity .34s ease';
  card.style.transform = `translate(-50%, 0) translate3d(${-screen.clientWidth * 1.45}px, 0, 0) rotate(-9deg) scale(1)`;
  card.classList.add('is-dismissed');
  transitionTimer = window.setTimeout(() => {
    activeIndex += 1;
    expanded = activeIndex < assets.length;
    zoom = 1;
    drag = { active: false, x: 0, y: 0, baseY: 0 };
    renderCards();
  }, 390);
}

function renderActiveTransform() {
  const card = currentCard();
  if (!card || !expanded) return;
  const x = drag.active ? drag.x : 0;
  const y = drag.active ? drag.y : Number(card.dataset.scrollY || 0);
  card.style.transform = `translate(-50%, 0) translate3d(${x}px, ${y}px, 0) rotate(0deg) scale(${cardScale(card)})`;
}

function queueActiveTransform() {
  if (transformFrame) return;
  transformFrame = requestAnimationFrame(() => {
    transformFrame = 0;
    renderActiveTransform();
  });
}

function renderCards() {
  [...stack.children].forEach((card) => {
    const index = Number(card.dataset.index);
    const hidden = index < activeIndex;
    card.classList.toggle('is-top', index === activeIndex);
    card.classList.toggle('is-expanded', index === activeIndex && expanded && !hidden);
    card.classList.toggle('is-dismissed', hidden);
    card.classList.toggle('is-past', hidden);
    if (index === activeIndex && expanded) {
      renderActiveTransform();
    } else {
      const offset = offsets[index];
      const scale = index === activeIndex ? 1 : Math.max(.82, 1 - index * .012);
      card.style.transform = `translate(-50%, -50%) translate3d(${offset.x}px, ${offset.y}px, 0) rotate(${rotations[index]}deg) scale(${scale})`;
    }
  });
  statusText.textContent = activeIndex < assets.length ? `第 ${activeIndex + 1} 张 / 共 ${assets.length} 张` : `共 ${assets.length} 张`;
  emptyState.hidden = activeIndex < assets.length;
  syncCardResources();
}

function bindCard(card) {
  card.addEventListener('pointerdown', (event) => {
    if (Number(card.dataset.index) !== activeIndex) return;
    if (drag.active) {
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers.size >= 2) {
        const values = [...pointers.values()];
        pinchStart = { distance: Math.hypot(values[0].x - values[1].x, values[0].y - values[1].y), zoom };
        drag.mode = 'pinch';
      }
      return;
    }
    if (event.isTrusted && card.setPointerCapture) card.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    drag = { active: true, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, x: 0, y: Number(card.dataset.scrollY || 0), baseY: Number(card.dataset.scrollY || 0), moved: false, mode: null, limit: expanded ? scrollLimit(card) : 260 };
    card.classList.add('is-dragging');
    hint.classList.add('is-hidden');
  });

  card.addEventListener('pointermove', (event) => {
    if (!drag.active || Number(card.dataset.index) !== activeIndex) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size >= 2 || drag.mode === 'pinch') {
      if (!pinchStart && pointers.size >= 2) {
        const values = [...pointers.values()];
        pinchStart = { distance: Math.hypot(values[0].x - values[1].x, values[0].y - values[1].y), zoom };
      }
      if (pinchStart && pointers.size >= 2) {
        const values = [...pointers.values()];
        const distance = Math.hypot(values[0].x - values[1].x, values[0].y - values[1].y);
        zoom = Math.min(1.45, Math.max(.68, pinchStart.zoom * distance / pinchStart.distance));
        const wasExpanded = expanded;
        expanded = true;
        if (wasExpanded) queueActiveTransform();
        else renderCards();
      }
      return;
    }
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    drag.moved = Math.abs(dx) + Math.abs(dy) > 5;
    if (!drag.mode && Math.abs(dx) + Math.abs(dy) > 8) drag.mode = Math.abs(dx) > Math.abs(dy) ? 'horizontal' : 'vertical';
    if (drag.mode === 'horizontal') drag.x = dx;
    if (drag.mode === 'vertical') drag.y = Math.max(-(drag.limit || 260), Math.min(260, drag.baseY + dy));
    queueActiveTransform();
  });

  const release = (event) => {
    if (Number(card.dataset.index) !== activeIndex) return;
    pointers.delete(event.pointerId);
    if (pointers.size < 2) pinchStart = null;
    if (!drag.active || drag.pointerId !== event.pointerId) return;
    card.classList.remove('is-dragging');
    const shouldDismiss = Math.abs(drag.x) > Math.max(120, screen.clientWidth * .5);
    if (expanded && !shouldDismiss) card.dataset.scrollY = String(drag.y);
    drag.active = false;
    if (shouldDismiss) {
      window.clearTimeout(transitionTimer);
      card.style.transition = 'transform .42s cubic-bezier(.2,.85,.25,1), opacity .34s ease';
      card.style.transform = `translate(-50%, -50%) translate3d(${drag.x < 0 ? -screen.clientWidth * 1.4 : screen.clientWidth * 1.4}px, ${drag.y}px, 0) rotate(${drag.x < 0 ? -10 : 10}deg) scale(${cardScale(card)})`;
      card.classList.add('is-dismissed');
      transitionTimer = window.setTimeout(() => {
        activeIndex += 1;
        expanded = activeIndex < assets.length;
        zoom = 1;
        drag = { active: false, x: 0, y: 0, baseY: 0 };
        renderCards();
      }, 390);
    } else {
      drag.x = 0;
      drag.y = expanded ? Number(card.dataset.scrollY || drag.y) : 0;
      queueActiveTransform();
    }
  };
  card.addEventListener('pointerup', release);
  card.addEventListener('pointercancel', release);
  card.addEventListener('click', (event) => {
    if (Number(card.dataset.index) !== activeIndex || drag.moved) return;
    event.preventDefault();
    expanded = true;
    zoom = 1;
    drag = { active: false, x: 0, y: 0, baseY: 0 };
    renderCards();
  });
}

// Delegate the gesture start from the screen as a fallback for mobile browsers
// that retarget pointer events when an image or an embedded source page is touched.
screen.addEventListener('pointerdown', (event) => {
  const card = currentCard();
  if (!card || event.target.closest?.('.ticket') !== card) return;
  if (drag.active) {
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size >= 2) {
      const values = [...pointers.values()];
      pinchStart = { distance: Math.hypot(values[0].x - values[1].x, values[0].y - values[1].y), zoom };
      drag.mode = 'pinch';
    }
    return;
  }
  pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  drag = { active: true, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, x: 0, y: Number(card.dataset.scrollY || 0), baseY: Number(card.dataset.scrollY || 0), moved: false, mode: null, limit: expanded ? scrollLimit(card) : 260 };
  card.classList.add('is-dragging');
  hint.classList.add('is-hidden');
}, { passive: false });

window.addEventListener('message', (event) => {
  const data = event.data;
  if (!data) return;
  const card = currentCard();
  if (!card || !card.classList.contains('ticket--source')) return;
  if (data.type === 'source-pinch') {
    if (data.phase === 'start') {
      expanded = true;
      sourcePinchStartZoom = zoom;
    }
    if (data.phase === 'move') {
      zoom = Math.min(1.45, Math.max(.68, sourcePinchStartZoom * (Number(data.scale) || 1)));
      expanded = true;
      queueActiveTransform();
    }
    return;
  }
  if (data.type !== 'source-drag') return;
  const pointerId = 9876;
  const makeEvent = (type, x, y) => new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    pointerId,
    pointerType: 'mouse',
    clientX: x,
    clientY: y,
    buttons: type === 'pointerup' ? 0 : 1
  });
  if (data.phase === 'start') card.dispatchEvent(makeEvent('pointerdown', 0, 0));
  if (data.phase === 'move') card.dispatchEvent(makeEvent('pointermove', data.dx, data.dy));
  if (data.phase === 'end') card.dispatchEvent(makeEvent('pointerup', data.dx, data.dy));
});

document.addEventListener('pointerup', (event) => {
  if (!drag.active) return;
  if (event.target?.closest?.('.ticket')) return;
  const card = currentCard();
  if (card) card.classList.remove('is-dragging');
  if (card && expanded) card.dataset.scrollY = String(drag.y);
  drag.active = false;
  drag.x = 0;
  drag.y = 0;
  pointers.clear();
  pinchStart = null;
  queueActiveTransform();
}, true);

document.addEventListener('pointercancel', () => {
  const card = currentCard();
  if (card) card.classList.remove('is-dragging');
  if (card && expanded) card.dataset.scrollY = String(drag.y);
  drag.active = false;
  drag.x = 0;
  drag.y = 0;
  pointers.clear();
  pinchStart = null;
  queueActiveTransform();
}, true);

screen.addEventListener('wheel', (event) => {
  const card = currentCard();
  if (!expanded || !card) return;
  if (event.ctrlKey || event.metaKey) {
    event.preventDefault();
    zoom = Math.min(1.45, Math.max(.68, zoom - event.deltaY * .001));
    queueActiveTransform();
    return;
  }
  if (!card.classList.contains('ticket--source')) {
    event.preventDefault();
    drag.y = Math.max(-scrollLimit(card), Math.min(260, Number(card.dataset.scrollY || drag.y) - event.deltaY * .35));
    card.dataset.scrollY = String(drag.y);
    queueActiveTransform();
  }
}, { passive: false });

function playOpeningSequence() {
  requestAnimationFrame(() => {
    document.body.classList.remove('is-opening');
    pageShell.classList.add('is-entering');
  });

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  openingTimer = window.setTimeout(() => {
    openingComplete = true;
    syncedResourceIndex = -1;
    expanded = true;
    zoom = 1;
    renderCards();
    hint.classList.add('is-hidden');
  }, reducedMotion ? 140 : 3300);
}

document.querySelector('#resetButton').addEventListener('click', reset);
document.querySelector('#emptyReset').addEventListener('click', reset);
function reset() {
  window.clearTimeout(openingTimer);
  window.clearTimeout(transitionTimer);
  if (transformFrame) cancelAnimationFrame(transformFrame);
  transformFrame = 0;
  pointers.clear();
  pinchStart = null;
  activeIndex = 0;
  openingComplete = false;
  expanded = false;
  zoom = 1;
  drag = { active: false, x: 0, y: 0, baseY: 0 };
  hint.classList.remove('is-hidden');
  createCards();
}
createCards();
playOpeningSequence();
