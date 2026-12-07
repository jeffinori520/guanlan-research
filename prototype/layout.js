const LAYOUT_PANEL_LABELS = {
  navigation: '主导航', marketRibbon: '市场快览', drawingToolbar: '绘图工具',
  watchlist: '市场列表', ai: '研究与统计', bottom: '研究面板',
};
const LAYOUT_PANEL_SELECTORS = {
  navigation: '.navigation', marketRibbon: '.market-ribbon', drawingToolbar: '.drawing-toolbar',
  watchlist: '.watchlist', ai: '.ai-panel', bottom: '.bottom-panel',
};
// TradingView-style side rails: one click shows or hides the panel on that side.
const LAYOUT_RAILS = {
  left: { label: '左侧面板', items: ['navigation', 'drawingToolbar'] },
  right: { label: '右侧面板', items: ['watchlist', 'ai', 'bottom'] },
};
const LAYOUT_RAIL_ICONS = {
  navigation: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  drawingToolbar: '<path d="m4 20 4.5-1L19 8.5 15.5 5 5 15.5 4 20Z"/><path d="m13.5 7 3.5 3.5"/>',
  watchlist: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>',
  ai: '<path d="M12 3l2.2 5.3L19.5 10l-5.3 2.2L12 17.5l-2.2-5.3L4.5 10l5.3-1.7L12 3Z"/>',
  bottom: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 14h18"/>',
};
const LAYOUT_RAIL_WIDTH = 38;
const LAYOUT_SIZE_DEFAULTS = { navigation: 174, sidebar: 307, bottom: 147, watchlistRatio: 0.43 };
const layoutClamp = (value, min, max) => Math.min(max, Math.max(min, value));
const layoutCopy = value => JSON.parse(JSON.stringify(value));
const layoutRecord = value => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
const layoutNumber = (value, fallback, min, max) => typeof value === 'number' && Number.isFinite(value) ? layoutClamp(value, min, max) : fallback;

/** Accept only known, finite settings. Workspaces never share nested objects. */
export function layoutNormalizeState(input) {
  const source = layoutRecord(layoutRecord(input).layouts);
  const result = { version: 1, layouts: {} };
  for (const workspace of ['global', 'compare']) {
    const current = layoutRecord(source[workspace]);
    const panels = layoutRecord(current.panels);
    const sizes = layoutRecord(current.sizes);
    const grids = layoutRecord(current.grids);
    const next = { panels: {}, sizes: {}, grids: {} };
    for (const id of Object.keys(LAYOUT_PANEL_LABELS)) next.panels[id] = typeof panels[id] === 'boolean' ? panels[id] : true;
    next.sizes = {
      navigation: layoutNumber(sizes.navigation, 174, 48, 320),
      sidebar: layoutNumber(sizes.sidebar, 307, 240, 560),
      bottom: layoutNumber(sizes.bottom, 147, 48, 560),
      watchlistRatio: layoutNumber(sizes.watchlistRatio, 0.43, 0.1, 0.9),
    };
    for (const count of ['1', '2', '3', '4']) {
      const grid = layoutRecord(grids[count]);
      next.grids[count] = { x: layoutNumber(grid.x, 0.5, 0.1, 0.9), y: layoutNumber(grid.y, 0.5, 0.1, 0.9) };
    }
    result.layouts[workspace] = next;
  }
  return result;
}

/** Local layout controller. Persistence belongs to the host through onChange. */
export class WorkspaceLayout {
  constructor({ root = document, state, onChange = () => {} } = {}) {
    this.root = root;
    this.document = root.nodeType === 9 ? root : root.ownerDocument;
    this.window = this.document.defaultView;
    this.onChange = typeof onChange === 'function' ? onChange : () => {};
    this.state = layoutNormalizeState(state);
    this.notifiedState = JSON.stringify(this.state);
    this.workspace = 'global';
    this.indices = [0, 1, 2, 3];
    this.listeners = [];
    this.gridListeners = [];
    this.owned = [];
    this.gridHandles = [];
    this.snapshots = new Map();
    this.handles = new Map();
    this.metrics = {};
    this.frame = null;
    this.drag = null;
    this.destroyed = false;
    this.shell = this.find('.app-shell');
    if (!this.shell) throw new TypeError('WorkspaceLayout needs an .app-shell element.');
    this.main = this.find('.main-workspace');
    this.sidebar = this.find('.research-sidebar');
    this.grid = this.find('#chart-grid');
    this.panels = Object.fromEntries(Object.entries(LAYOUT_PANEL_SELECTORS).map(([id, selector]) => [id, this.find(selector)]));
    this.snapshot(this.shell);
    this.shell.classList.add('wl-managed');
    this.installManager();
    this.installRails();
    this.installCloseButtons();
    this.installOuterHandles();
    this.listen(this.document, 'pointerdown', event => {
      if (!this.manager.contains(event.target)) this.closeManager();
    });
    this.listen(this.document, 'keydown', event => {
      if (event.key !== 'Escape') return;
      if (this.drag) { event.preventDefault(); this.finishDrag(false); }
      if (!this.menu.hidden) { event.preventDefault(); this.closeManager(true); }
    });
    this.listen(this.window, 'resize', () => this.requestApply());
    if (typeof this.window.ResizeObserver === 'function') {
      this.observer = new this.window.ResizeObserver(() => this.requestApply());
      for (const element of [this.shell, this.main, this.grid]) if (element) this.observer.observe(element);
    }
    this.onChartsRendered({ workspace: 'global', indices: this.indices });
  }

  find(selector) { return this.root.matches?.(selector) ? this.root : this.root.querySelector(selector); }
  current() { return this.state.layouts[this.workspace]; }
  getState() { return layoutCopy(this.state); }

  setState(state) {
    this.finishDrag(false);
    this.state = layoutNormalizeState(state);
    this.notifiedState = JSON.stringify(this.state);
    this.apply();
  }

  snapshot(element) {
    if (element && !this.snapshots.has(element)) this.snapshots.set(element, {
      style: element.getAttribute('style'), hidden: element.hidden,
      classes: element.getAttribute('class'), count: element.getAttribute('data-wl-count'),
    });
  }

  style(element, property, value) {
    if (!element) return;
    this.snapshot(element);
    element.style.setProperty(property, value);
  }

  hide(element, hidden) {
    if (!element) return;
    this.snapshot(element);
    element.hidden = hidden;
  }

  listen(element, type, listener, options, bucket = this.listeners) {
    if (!element) return;
    element.addEventListener(type, listener, options);
    bucket.push(() => element.removeEventListener(type, listener, options));
  }

  element(tag, className, text) {
    const element = this.document.createElement(tag);
    if (className) element.className = className;
    if (text) element.textContent = text;
    return element;
  }

  installManager() {
    this.manager = this.element('div', 'wl-panel-manager');
    this.managerButton = this.element('button', 'toolbar-button wl-manager-button', '面板');
    this.managerButton.type = 'button';
    this.managerButton.setAttribute('aria-label', '管理面板布局');
    this.managerButton.setAttribute('aria-expanded', 'false');
    this.managerButton.setAttribute('aria-haspopup', 'dialog');
    this.menu = this.element('div', 'wl-panel-menu');
    this.menu.id = `wl-panel-menu-${Math.random().toString(36).slice(2, 8)}`;
    this.menu.hidden = true;
    this.menu.setAttribute('role', 'dialog');
    this.menu.setAttribute('aria-label', '面板布局');
    this.managerButton.setAttribute('aria-controls', this.menu.id);
    this.menuHeading = this.element('strong', 'wl-menu-heading');
    this.menu.append(this.menuHeading);
    this.checkboxes = {};
    for (const [id, label] of Object.entries(LAYOUT_PANEL_LABELS)) {
      const row = this.element('label', 'wl-panel-option');
      const checkbox = this.element('input');
      checkbox.type = 'checkbox';
      checkbox.setAttribute('aria-label', label);
      row.append(checkbox, this.element('span', '', label));
      this.menu.append(row);
      this.checkboxes[id] = checkbox;
      this.listen(checkbox, 'change', () => this.togglePanel(id));
    }
    this.menu.append(this.element('p', 'wl-menu-note', '图表主区始终保留。拖动分隔条调整尺寸，双击分隔条复位。'));
    const reset = this.element('button', 'wl-reset-layout', '恢复当前工作区布局');
    reset.type = 'button';
    this.listen(reset, 'click', event => {
      event.stopPropagation();
      this.state.layouts[this.workspace] = layoutNormalizeState().layouts[this.workspace];
      this.apply();
      this.notify();
    });
    this.menu.append(reset);
    this.manager.append(this.managerButton, this.menu);
    (this.find('.workspace-actions') || this.find('.workspace-header') || this.shell).append(this.manager);
    this.owned.push(this.manager);
    this.listen(this.managerButton, 'click', event => {
      event.stopPropagation();
      if (this.menu.hidden) this.openManager(); else this.closeManager();
    });
  }

  openManager() {
    if (this.destroyed) return;
    this.refreshManager();
    this.menu.hidden = false;
    this.managerButton.setAttribute('aria-expanded', 'true');
    this.positionManager();
    this.menu.querySelector('input')?.focus();
  }

  closeManager(restoreFocus = false) {
    if (!this.menu) return;
    this.menu.hidden = true;
    this.managerButton.setAttribute('aria-expanded', 'false');
    if (restoreFocus) this.managerButton.focus();
  }

  positionManager() {
    if (this.menu.hidden) return;
    const bounds = this.managerButton.getBoundingClientRect();
    const width = Math.min(244, this.window.innerWidth - 16);
    this.menu.style.width = `${width}px`;
    this.menu.style.left = `${layoutClamp(bounds.right - width, 8, Math.max(8, this.window.innerWidth - width - 8))}px`;
    this.menu.style.top = `${Math.min(bounds.bottom + 8, Math.max(8, this.window.innerHeight - 340))}px`;
    this.menu.style.maxHeight = `${Math.max(120, this.window.innerHeight - 24)}px`;
  }

  refreshManager() {
    for (const [id, checkbox] of Object.entries(this.checkboxes)) checkbox.checked = this.current().panels[id];
    this.menuHeading.textContent = this.workspace === 'compare' ? '跨资产比较 · 面板' : '全球市场 · 面板';
  }

  installRails() {
    this.railButtons = [];
    for (const [side, rail] of Object.entries(LAYOUT_RAILS)) {
      const bar = this.element('div', `wl-rail wl-rail-${side}`);
      bar.setAttribute('role', 'toolbar');
      bar.setAttribute('aria-label', rail.label);
      bar.setAttribute('aria-orientation', 'vertical');
      for (const id of rail.items) {
        if (!this.panels[id]) continue;
        const button = this.element('button', 'wl-rail-button');
        button.type = 'button';
        button.dataset.wlRail = id;
        button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${LAYOUT_RAIL_ICONS[id]}</svg>`;
        bar.append(button);
        this.railButtons.push(button);
        this.listen(button, 'click', event => { event.preventDefault(); event.stopPropagation(); this.togglePanel(id); });
      }
      // Both rails are outer shell columns: full window height, outside navigation and terminal.
      if (side === 'left') this.shell.prepend(bar); else this.shell.append(bar);
      this.owned.push(bar);
    }
  }

  refreshRails() {
    for (const button of this.railButtons) {
      const id = button.dataset.wlRail;
      const open = this.current().panels[id];
      const label = `${open ? '隐藏' : '显示'}${LAYOUT_PANEL_LABELS[id]}`;
      button.setAttribute('aria-pressed', String(open));
      button.setAttribute('aria-label', label);
      button.title = label;
    }
  }

  installCloseButtons() {
    for (const [id, panel] of Object.entries(this.panels)) {
      if (!panel) continue;
      const button = this.element('button', `wl-panel-close${['navigation', 'marketRibbon'].includes(id) ? ' wl-close-corner' : ''}`, '×');
      button.type = 'button';
      button.title = `关闭${LAYOUT_PANEL_LABELS[id]}，可从侧边栏或“面板”重新打开`;
      button.setAttribute('aria-label', `关闭${LAYOUT_PANEL_LABELS[id]}`);
      if (id === 'drawingToolbar') panel.prepend(button);
      else (panel.querySelector('header') || panel).append(button);
      this.owned.push(button);
      this.listen(button, 'click', event => {
        event.preventDefault(); event.stopPropagation();
        this.togglePanel(id);
        this.managerButton.focus();
      });
    }
  }

  togglePanel(id) {
    if (!Object.hasOwn(LAYOUT_PANEL_LABELS, id) || this.destroyed) return;
    this.finishDrag(false);
    this.current().panels[id] = !this.current().panels[id];
    this.apply();
    this.notify();
  }

  notify() {
    const serialized = JSON.stringify(this.state);
    if (this.destroyed || serialized === this.notifiedState) return;
    this.notifiedState = serialized;
    this.onChange(this.getState());
  }

  createHandle(type, label, axis, parent, before = null, grid = false) {
    if (!parent) return null;
    const handle = this.element('div', `wl-separator wl-separator-${axis} wl-resize-${type}`);
    handle.dataset.wlResize = type;
    handle.tabIndex = 0;
    handle.setAttribute('role', 'separator');
    handle.setAttribute('aria-label', label);
    handle.setAttribute('aria-orientation', axis === 'x' ? 'vertical' : 'horizontal');
    handle.title = `${label}：拖动或使用方向键；双击复位`;
    parent.insertBefore(handle, before);
    const bucket = grid ? this.gridListeners : this.listeners;
    this.listen(handle, 'pointerdown', event => this.startDrag(event, type, handle), undefined, bucket);
    this.listen(handle, 'dblclick', event => { event.preventDefault(); event.stopPropagation(); this.resetHandle(type); }, undefined, bucket);
    this.listen(handle, 'keydown', event => this.handleKey(event, type), undefined, bucket);
    if (grid) this.gridHandles.push(handle); else this.owned.push(handle);
    this.handles.set(type, handle);
    return handle;
  }

  installOuterHandles() {
    this.createHandle('navigation', '调整导航宽度', 'x', this.panels.navigation);
    this.createHandle('sidebar', '调整右侧面板宽度', 'x', this.sidebar);
    this.createHandle('watchlistRatio', '调整市场列表与研究面板比例', 'y', this.sidebar, this.panels.ai);
    this.createHandle('bottom', '调整研究面板高度', 'y', this.panels.bottom);
  }

  clearGridHandles() {
    this.gridListeners.splice(0).forEach(remove => remove());
    this.gridHandles.splice(0).forEach(handle => handle.remove());
    this.handles.delete('gridX'); this.handles.delete('gridY');
  }

  onChartsRendered({ workspace = 'global', indices = [] } = {}) {
    if (this.destroyed) return;
    this.finishDrag(false);
    this.clearGridHandles();
    this.workspace = workspace === 'compare' ? 'compare' : 'global';
    this.indices = Array.isArray(indices) && indices.length ? [...indices] : [0];
    this.grid = this.find('#chart-grid');
    if (this.grid) {
      this.snapshot(this.grid);
      this.grid.dataset.wlCount = String(this.indices.length);
      if (this.indices.length > 1) this.createHandle('gridX', '调整图表左右比例', 'x', this.grid, null, true);
      if (this.indices.length >= 3) this.createHandle('gridY', '调整图表上下比例', 'y', this.grid, null, true);
    }
    this.apply();
  }

  requestApply() {
    if (this.destroyed || this.frame !== null) return;
    this.frame = this.window.requestAnimationFrame(() => { this.frame = null; this.apply(); });
  }

  apply() {
    if (this.destroyed) return;
    const { panels, sizes, grids } = this.current();
    const width = this.shell.clientWidth || this.window.innerWidth;
    const height = this.window.innerHeight;
    const mobile = width <= 800;
    const compactNavigation = width > 800 && width <= 1150;
    this.shell.classList.toggle('wl-mobile', mobile);
    for (const [id, panel] of Object.entries(this.panels)) this.hide(panel, !panels[id]);
    const sidebarVisible = panels.watchlist || panels.ai;
    this.hide(this.sidebar, !sidebarVisible);
    const navMin = mobile ? 48 : 56;
    const navMax = mobile ? Math.min(96, width * 0.2) : Math.max(navMin, Math.min(320, width - (sidebarVisible ? 570 : 360)));
    const navWidth = panels.navigation ? (compactNavigation ? 62 : layoutClamp(sizes.navigation, navMin, navMax)) : 0;
    this.metrics.navigation = { value: navWidth, min: navMin, max: navMax, span: width, sign: 1 };
    this.style(this.shell, '--wl-nav-width', `${navWidth}px`);
    const railWidth = mobile || !this.railButtons.length ? '0px' : `${LAYOUT_RAIL_WIDTH}px`;
    this.style(this.shell, '--wl-rail-left', railWidth);
    this.style(this.shell, '--wl-rail-right', railWidth);
    this.shell.classList.toggle('wl-nav-expanded', navWidth >= 150 && !mobile);
    const terminalWidth = width - navWidth - (mobile ? 0 : this.railButtons.length ? 2 * LAYOUT_RAIL_WIDTH : 0);
    const sidebarMax = Math.max(240, Math.min(560, terminalWidth - 320));
    const sidebarWidth = mobile ? terminalWidth : layoutClamp(sizes.sidebar, 240, sidebarMax);
    this.metrics.sidebar = { value: sidebarWidth, min: 240, max: sidebarMax, span: terminalWidth, sign: -1 };
    this.style(this.shell, '--wl-sidebar-width', `${sidebarWidth}px`);
    const mobileSidebarHeight = layoutClamp(height * 0.85, 440, 760);
    this.style(this.shell, '--wl-mobile-sidebar-height', `${mobileSidebarHeight}px`);
    const mainHeight = this.main?.clientHeight || Math.max(240, height - 200);
    const bottomMax = mobile ? Math.min(560, height * 0.6) : Math.max(48, mainHeight - Math.min(220, mainHeight * 0.6) - 32);
    const bottomMin = Math.min(96, bottomMax);
    const bottomHeight = layoutClamp(sizes.bottom, bottomMin, bottomMax);
    this.metrics.bottom = { value: bottomHeight, min: bottomMin, max: bottomMax, span: mainHeight, sign: -1 };
    this.style(this.shell, '--wl-bottom-height', `${bottomHeight}px`);
    const available = Math.max(1, (mobile ? mobileSidebarHeight : mainHeight) - 7);
    const ratioMin = layoutClamp(125 / available, 0.1, 0.45);
    const ratioMax = layoutClamp(1 - 200 / available, 0.55, 0.9);
    const ratio = layoutClamp(sizes.watchlistRatio, ratioMin, ratioMax);
    this.metrics.watchlistRatio = { value: ratio, min: ratioMin, max: ratioMax, span: available, sign: 1 };
    this.style(this.shell, '--wl-watchlist-height', `${ratio * available}px`);
    this.shell.classList.toggle('wl-sidebar-both', panels.watchlist && panels.ai);
    const gridSize = this.grid?.getBoundingClientRect();
    const gridWidth = gridSize?.width || 600;
    const gridHeight = gridSize?.height || 400;
    const grid = grids[String(this.indices.length)] || grids['1'];
    const xMin = layoutClamp(180 / Math.max(1, gridWidth), 0.1, 0.45);
    const yMin = layoutClamp(150 / Math.max(1, gridHeight), 0.1, 0.45);
    const x = layoutClamp(grid.x, xMin, 1 - xMin);
    const y = layoutClamp(grid.y, yMin, 1 - yMin);
    this.metrics.gridX = { value: x, min: xMin, max: 1 - xMin, span: gridWidth, sign: 1 };
    this.metrics.gridY = { value: y, min: yMin, max: 1 - yMin, span: gridHeight, sign: 1 };
    if (this.grid) {
      this.style(this.grid, '--wl-grid-columns', this.indices.length > 1 ? `${x}fr ${1 - x}fr` : 'minmax(0, 1fr)');
      this.style(this.grid, '--wl-grid-rows', this.indices.length >= 3 ? `${y}fr ${1 - y}fr` : 'minmax(0, 1fr)');
      this.style(this.grid, '--wl-grid-x', `${x * 100}%`);
      this.style(this.grid, '--wl-grid-y', `${y * 100}%`);
    }
    for (const [type, handle] of this.handles) {
      const metric = this.metrics[type];
      const isRatio = type === 'watchlistRatio' || type.startsWith('grid');
      const unit = isRatio ? 100 : 1;
      handle.setAttribute('aria-valuemin', String(Math.round(metric.min * unit)));
      handle.setAttribute('aria-valuemax', String(Math.round(metric.max * unit)));
      handle.setAttribute('aria-valuenow', String(Math.round(metric.value * unit)));
      handle.setAttribute('aria-valuetext', `${Math.round(metric.value * unit)}${isRatio ? '%' : ' 像素'}`);
      handle.hidden = type === 'sidebar' ? mobile || !sidebarVisible : type === 'watchlistRatio' ? !(panels.watchlist && panels.ai) : type.startsWith('grid') ? mobile : !panels[type];
    }
    this.refreshManager();
    this.refreshRails();
    this.positionManager();
  }

  setValue(type, value) {
    const metric = this.metrics[type];
    value = layoutClamp(value, metric.min, metric.max);
    if (type.startsWith('grid')) this.current().grids[String(this.indices.length)][type === 'gridX' ? 'x' : 'y'] = value;
    else this.current().sizes[type] = value;
    this.apply();
  }

  resetHandle(type) {
    this.finishDrag(false);
    this.setValue(type, type.startsWith('grid') ? 0.5 : LAYOUT_SIZE_DEFAULTS[type]);
    this.notify();
  }

  handleKey(event, type) {
    const vertical = ['navigation', 'sidebar', 'gridX'].includes(type);
    const backward = vertical ? 'ArrowLeft' : 'ArrowUp';
    const forward = vertical ? 'ArrowRight' : 'ArrowDown';
    if (![backward, forward, 'Home', 'End'].includes(event.key)) return;
    event.preventDefault(); event.stopPropagation();
    const metric = this.metrics[type];
    const ratio = type === 'watchlistRatio' || type.startsWith('grid');
    const step = (event.shiftKey ? 32 : 8) / (ratio ? metric.span : 1);
    const value = event.key === 'Home' ? metric.min : event.key === 'End' ? metric.max : metric.value + (event.key === forward ? 1 : -1) * metric.sign * step;
    this.setValue(type, value);
    this.notify();
  }

  startDrag(event, type, handle) {
    if (event.button !== 0 || this.drag || handle.hidden) return;
    event.preventDefault(); event.stopPropagation();
    handle.focus();
    this.drag = { type, handle, pointerId: event.pointerId, x: event.clientX, y: event.clientY, metric: { ...this.metrics[type] }, before: this.getState() };
    handle.setPointerCapture?.(event.pointerId);
    this.shell.classList.add('wl-dragging');
    const move = next => {
      if (!this.drag || next.pointerId !== this.drag.pointerId) return;
      const { metric } = this.drag;
      const vertical = ['navigation', 'sidebar', 'gridX'].includes(type);
      const delta = vertical ? next.clientX - this.drag.x : next.clientY - this.drag.y;
      const ratio = type === 'watchlistRatio' || type.startsWith('grid');
      this.setValue(type, metric.value + delta * metric.sign / (ratio ? metric.span : 1));
    };
    const finish = next => { if (next.pointerId === this.drag?.pointerId) this.finishDrag(next.type !== 'pointercancel'); };
    this.window.addEventListener('pointermove', move);
    this.window.addEventListener('pointerup', finish);
    this.window.addEventListener('pointercancel', finish);
    this.drag.cleanup = () => {
      this.window.removeEventListener('pointermove', move);
      this.window.removeEventListener('pointerup', finish);
      this.window.removeEventListener('pointercancel', finish);
    };
  }

  finishDrag(commit = true) {
    if (!this.drag) return;
    const drag = this.drag;
    this.drag = null;
    drag.cleanup?.();
    if (drag.handle.hasPointerCapture?.(drag.pointerId)) drag.handle.releasePointerCapture(drag.pointerId);
    this.shell.classList.remove('wl-dragging');
    if (!commit) { this.state = drag.before; this.apply(); }
    else if (JSON.stringify(this.state) !== JSON.stringify(drag.before)) this.notify();
  }

  destroy() {
    if (this.destroyed) return;
    this.finishDrag(false);
    this.destroyed = true;
    if (this.frame !== null) this.window.cancelAnimationFrame(this.frame);
    this.observer?.disconnect();
    this.clearGridHandles();
    this.listeners.splice(0).forEach(remove => remove());
    this.owned.splice(0).forEach(element => element.remove());
    for (const [element, snapshot] of this.snapshots) {
      if (snapshot.style === null) element.removeAttribute('style'); else element.setAttribute('style', snapshot.style);
      element.hidden = snapshot.hidden;
      if (element === this.shell) element.setAttribute('class', snapshot.classes || '');
      if (snapshot.count === null) element.removeAttribute('data-wl-count'); else element.setAttribute('data-wl-count', snapshot.count);
    }
    this.snapshots.clear();
  }
}
