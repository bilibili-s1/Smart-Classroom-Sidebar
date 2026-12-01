const { contextBridge, ipcRenderer } = require('electron');

function subscribe(channel, callback) {
  const listener = (_event, value) => callback(value);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld('desktopApi', {
  getBootstrap: () => ipcRenderer.invoke('app:bootstrap'),
  verifyPassword: (password) => ipcRenderer.invoke('auth:verify', password),
  lockSettings: () => ipcRenderer.invoke('auth:lock'),
  activity: () => ipcRenderer.invoke('auth:activity'),
  updateSettings: (settings) => ipcRenderer.invoke('settings:update', settings),
  updateLayout: (layout) => ipcRenderer.invoke('layout:update', layout),
  updateData: (data) => ipcRenderer.invoke('data:update', data),
  changePassword: (currentPassword, newPassword) => ipcRenderer.invoke('auth:change-password', currentPassword, newPassword),
  refreshUsb: () => ipcRenderer.invoke('usb:refresh'),
  setUsbWatch: (active) => ipcRenderer.invoke('usb:watch', active),
  backup: () => ipcRenderer.invoke('data:backup'),
  restore: () => ipcRenderer.invoke('data:restore'),
  hideToTray: () => ipcRenderer.invoke('window:hide-to-tray'),
  showSidebar: () => ipcRenderer.invoke('window:show-sidebar'),
  setIgnoreMouse: (ignore) => ipcRenderer.invoke('window:ignore-mouse', ignore),
  getIgnoreMouse: () => ipcRenderer.invoke('window:get-ignore-mouse'),
  onPointerSample: (callback) => subscribe('window:pointer-sample', callback),
  quit: () => ipcRenderer.invoke('app:quit'),
  startComputerLock: () => ipcRenderer.invoke('lock:start'),
  unlockComputerWithPassword: (password) => ipcRenderer.invoke('lock:unlock-password', password),
  forceUnlockComputer: () => ipcRenderer.invoke('lock:force-unlock'),
  getLockBackground: () => ipcRenderer.invoke('lock:get-background'),
  getLockStatus: () => ipcRenderer.invoke('lock:get-status'),
  lotteryDraw: (kind, count, filter) => ipcRenderer.invoke('lottery:draw', kind, count, filter),
  updateLotteryPool: (pool) => ipcRenderer.invoke('lottery:update-pool', pool),
  updateLotterySettings: (settings) => ipcRenderer.invoke('lottery:update-settings', settings),
  resetLotteryDrawn: () => ipcRenderer.invoke('lottery:reset-drawn'),
  clearLotteryHistory: () => ipcRenderer.invoke('lottery:clear-history'),
  getLotteryProfile: () => ipcRenderer.invoke('lottery:get-profile'),
  showNotice: (notice) => ipcRenderer.invoke('notice:show', notice),
  closeNotice: () => ipcRenderer.invoke('notice:close'),
  showDutyBar: (payload) => ipcRenderer.invoke('overlay:duty-bar', payload),
  hideDutyBar: () => ipcRenderer.invoke('overlay:hide-duty-bar'),
  showQuickToast: (payload) => ipcRenderer.invoke('overlay:quick', payload),
  closeQuickToast: () => ipcRenderer.invoke('overlay:close-quick'),
  runOverlayAction: (actionId) => ipcRenderer.invoke('overlay:action', actionId),
  getPptStatus: () => ipcRenderer.invoke('ppt:status'),
  exitPpt: () => ipcRenderer.invoke('ppt:exit'),
  ejectUsb: (driveLetter) => ipcRenderer.invoke('usb:eject', driveLetter),
  syncWindowLevel: () => ipcRenderer.invoke('window:level'),
  openFloatWindow: (cardId, rect) => ipcRenderer.invoke('float:open', cardId, rect),
  closeFloatWindow: (cardId) => ipcRenderer.invoke('float:close', cardId),
  onLayoutChanged: (listener) => {
    const handler = (_event, value) => listener(value);
    ipcRenderer.on('layout:changed', handler);
    return () => ipcRenderer.removeListener('layout:changed', handler);
  },
  setWindowFocusable: (focusable) => ipcRenderer.invoke('window:set-focusable', focusable),
  getMigrationNotes: () => ipcRenderer.invoke('app:migration-notes'),
  onAuthChanged: (callback) => subscribe('auth:changed', callback),
  onUsbChanged: (callback) => subscribe('usb:changed', callback),
  onLotteryChanged: (callback) => subscribe('lottery:changed', callback),
  onLockChanged: (callback) => subscribe('lock:changed', callback),
  onOverlayUpdate: (callback) => subscribe('overlay:update', callback),
});
