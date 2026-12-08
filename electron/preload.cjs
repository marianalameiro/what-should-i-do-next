const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('electronAPI', {
  moveWindow: (dx, dy) => ipcRenderer.send('move-window', { dx, dy }),
  focusMainWindow: () => ipcRenderer.send('focus-main'),
  loadSettings: () => ipcRenderer.invoke('load-settings'),
  saveSettings: (data) => ipcRenderer.invoke('save-settings', data),
  exportWidgetData: (data) => ipcRenderer.invoke('export-widget-data', data),
  exportPomodoroState: (data) => ipcRenderer.invoke('export-pomodoro-state', data),
  readDoneQueue: () => ipcRenderer.invoke('read-done-queue'),
  clearDoneQueue: () => ipcRenderer.invoke('clear-done-queue'),
  fetchGoogleCalendarIcs: (url) => ipcRenderer.invoke('fetch-google-calendar-ics', url),
  getGoogleCalendarConnection: () => ipcRenderer.invoke('google-calendar-connection'),
  connectGoogleCalendar: (credentials) => ipcRenderer.invoke('google-calendar-connect', credentials),
  listGoogleCalendars: () => ipcRenderer.invoke('google-calendar-list'),
  syncGoogleCalendar: (payload) => ipcRenderer.invoke('google-calendar-sync', payload),
  disconnectGoogleCalendar: () => ipcRenderer.invoke('google-calendar-disconnect'),
  onDoneQueueChanged: (cb) => ipcRenderer.on('done-queue-changed', cb),
  offDoneQueueChanged: (cb) => ipcRenderer.removeListener('done-queue-changed', cb),
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
  onAuthCallback: (cb) => ipcRenderer.on('auth-callback', (_e, url) => cb(url)),
})