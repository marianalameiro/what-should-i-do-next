const { app, BrowserWindow, ipcMain, session, Tray, nativeImage, shell, safeStorage } = require('electron')
const path = require('path')
const fs = require('fs')
const { GoogleCalendarService } = require('./googleCalendar.cjs')

// Garante uma única instância — se já existir uma, foca a janela existente e sai
const gotTheLock = app.requestSingleInstanceLock()
if (!gotTheLock) {
  app.quit()
}

let mainWindow
let trayWindow
let tray
let lastWidgetWriteLogKey = null
let lastDoneQueueLogKey = null
let pendingAuthUrl = null
let googleCalendarService

// ── OAuth deep link (wsidn://auth?code=...) ─────────────────────────────────
// O login Google abre no browser do sistema e regressa à app por este esquema.
app.setAsDefaultProtocolClient('wsidn')

function sendAuthCallback(url) {
  if (!url || !url.startsWith('wsidn://')) return
  if (mainWindow && mainWindow.webContents) {
    mainWindow.webContents.send('auth-callback', url)
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show(); mainWindow.focus()
  } else {
    pendingAuthUrl = url // entrega quando a janela estiver pronta
  }
}

// macOS entrega o retorno do OAuth por aqui
app.on('open-url', (event, url) => {
  event.preventDefault()
  sendAuthCallback(url)
})

function createTray() {
  try {
    // Ícone da app (versão @1x + @2x para Retina) — Electron carrega automaticamente
    // o @2x em displays de alta densidade.
    const iconPath = path.join(__dirname, 'trayIcon.png')
    const icon = nativeImage.createFromPath(iconPath)
    if (icon.isEmpty()) throw new Error(`Ícone do tray não encontrado: ${iconPath}`)
    icon.setTemplateImage(true)

    tray = new Tray(icon)
    tray.setToolTip('What Should I Do Next')

    trayWindow = new BrowserWindow({
      width: 280,
      height: 420,
      show: false,
      frame: false,
      fullscreenable: false,
      resizable: false,
      transparent: true,
      alwaysOnTop: true,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        preload: path.join(__dirname, 'preload.cjs'),
      }
    })

    trayWindow.on('blur', () => trayWindow.hide())

    tray.on('click', (event, bounds) => {
      if (trayWindow.isVisible()) {
        trayWindow.hide()
        return
      }
      const { width, height } = trayWindow.getBounds()
      // No macOS, bounds.y é o topo do menu bar e bounds.height é a sua altura.
      // O popup deve aparecer imediatamente abaixo do ícone.
      const x = Math.round(bounds.x + bounds.width / 2 - width / 2)
      const y = process.platform === 'darwin'
        ? bounds.y + bounds.height   // abaixo do menu bar
        : bounds.y - height          // acima da barra de tarefas (Windows/Linux)
      trayWindow.setBounds({ x, y, width, height })
      trayWindow.show()
    })

    const isDev = process.env.ELECTRON_DEV === '1'
    if (isDev) {
      trayWindow.loadURL('http://localhost:5173/#/tray')
    } else {
      trayWindow.loadURL(`file://${path.join(__dirname, '../dist/index.html')}#/tray`)
    }
  } catch (err) {
    console.error('[Tray] Falha ao criar tray:', err)
  }
}

function getSettingsPath() {
  return path.join(app.getPath('userData'), 'user-settings.json')
}

function getWidgetDataPath() {
  return path.join(app.getPath('home'), '.wsidnext-widget.json')
}

function validateGoogleCalendarUrl(value) {
  const raw = String(value || '').trim().replace(/^webcal:/i, 'https:')
  let parsed
  try {
    parsed = new URL(raw)
  } catch {
    throw new Error('URL iCal inválido.')
  }

  if (
    parsed.protocol !== 'https:' ||
    parsed.hostname !== 'calendar.google.com' ||
    parsed.username ||
    parsed.password ||
    parsed.port ||
    !/^\/calendar\/ical\/.+\/basic\.ics$/i.test(parsed.pathname)
  ) {
    throw new Error('Apenas URLs iCal do Google Calendar são aceites.')
  }
  return parsed.href
}

function assertTrustedRenderer(event) {
  const frameUrl = event.senderFrame?.url
  let sender
  try {
    sender = new URL(frameUrl)
  } catch {
    throw new Error('Origem não autorizada para aceder ao Google Calendar.')
  }
  const isDevRenderer =
    process.env.ELECTRON_DEV === '1' &&
    (sender.hostname === 'localhost' || sender.hostname === '127.0.0.1') &&
    sender.port === '5173'
  if (sender.protocol !== 'file:' && !isDevRenderer) {
    throw new Error('Origem não autorizada para aceder ao Google Calendar.')
  }
}

async function fetchGoogleCalendarIcs(event, url) {
  assertTrustedRenderer(event)

  let currentUrl = validateGoogleCalendarUrl(url)
  let response
  for (let redirects = 0; redirects <= 3; redirects += 1) {
    response = await fetch(currentUrl, {
      headers: { Accept: 'text/calendar' },
      redirect: 'manual',
      signal: AbortSignal.timeout(15000),
    })
    if (response.status < 300 || response.status >= 400) break
    const location = response.headers.get('location')
    if (!location || redirects === 3) throw new Error('O Google Calendar redirecionou demasiadas vezes.')
    currentUrl = validateGoogleCalendarUrl(new URL(location, currentUrl).href)
  }

  if (!response.ok) throw new Error(`O Google Calendar respondeu com HTTP ${response.status}.`)
  const contentLength = Number(response.headers.get('content-length') || 0)
  if (contentLength > 5 * 1024 * 1024) throw new Error('O calendário excede o limite de 5 MB.')

  const text = await response.text()
  if (Buffer.byteLength(text, 'utf8') > 5 * 1024 * 1024) {
    throw new Error('O calendário excede o limite de 5 MB.')
  }
  if (!/BEGIN:VCALENDAR/i.test(text)) throw new Error('O Google Calendar não devolveu um ficheiro iCal válido.')
  return text
}

function createWindow() {
  const isDev = process.env.ELECTRON_DEV === '1'

  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 800,
    minHeight: 600,
    titleBarStyle: 'hidden',
    trafficLightPosition: { x: 16, y: 16 },
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,     // keep renderer isolated from Node
      webSecurity: true,          // enforce same-origin policy; never disable
      allowRunningInsecureContent: false, // block mixed HTTP/HTTPS content
      preload: path.join(__dirname, 'preload.cjs'),
    },
    icon: path.join(__dirname, 'icon.icns'),
    backgroundColor: '#f7f7f8',
  })

  // ── Block navigation to unexpected origins ──────────────────────────────────
  // Prevents renderer-level XSS from redirecting the window to an attacker URL.
  mainWindow.webContents.on('will-navigate', (event, url) => {
    let parsed
    try { parsed = new URL(url) } catch { event.preventDefault(); return }

    const allowed =
      parsed.protocol === 'file:' ||                               // prod build
      (isDev && url.startsWith('http://localhost:5173')) ||        // dev server
      parsed.hostname.endsWith('supabase.co') ||                   // Supabase auth
      parsed.hostname === 'accounts.google.com'                    // Google OAuth

    if (!allowed) {
      console.warn(`[SECURITY] Blocked navigation to: ${url}`)
      event.preventDefault()
    }
  })

  // ── Block unexpected popup windows ──────────────────────────────────────────
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    let parsed
    try { parsed = new URL(url) } catch { return { action: 'deny' } }

    const allowed =
      parsed.hostname === 'accounts.google.com' ||
      parsed.hostname.endsWith('supabase.co')

    if (!allowed) {
      console.warn(`[SECURITY] Blocked window.open to: ${url}`)
      return { action: 'deny' }
    }
    return { action: 'allow' }
  })

  // Limpa a referência ao fechar para que o activate a recrie corretamente
  mainWindow.on('closed', () => { mainWindow = null })

  // Entrega um retorno de OAuth que tenha chegado antes da janela existir
  mainWindow.webContents.on('did-finish-load', () => {
    if (pendingAuthUrl) {
      mainWindow.webContents.send('auth-callback', pendingAuthUrl)
      pendingAuthUrl = null
    }
  })

  if (isDev) {
    mainWindow.loadURL('http://localhost:5173')
  } else {
    const distPath = path.join(__dirname, '../dist/index.html')
    mainWindow.loadFile(distPath)
  }
}

// Segunda instância → foca a janela da primeira em vez de abrir outra
app.on('second-instance', (_event, argv) => {
  const urlArg = argv.find(a => typeof a === 'string' && a.startsWith('wsidn://'))
  if (urlArg) sendAuthCallback(urlArg)
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
    mainWindow.focus()
  } else {
    createWindow()
  }
})

app.whenReady().then(() => {
  googleCalendarService = new GoogleCalendarService({
    safeStorage,
    storagePath: path.join(app.getPath('userData'), 'google-calendar-auth.enc'),
    openExternal: url => shell.openExternal(url),
  })

  // ── Block all plaintext HTTP to external hosts (HTTPS only) ────────────────
  // Requests to localhost are exempt so the Vite dev server works normally.
  session.defaultSession.webRequest.onBeforeRequest(
    { urls: ['http://*/*'] },
    (details, callback) => {
      const url = details.url
      if (url.startsWith('http://localhost') || url.startsWith('http://127.0.0.1')) {
        callback({ cancel: false })
      } else {
        console.warn(`[SECURITY] Blocked plaintext HTTP request: ${url}`)
        callback({ cancel: true })
      }
    }
  )

  // ── Add security response headers to all requests ──────────────────────────
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'X-Content-Type-Options': ['nosniff'],
        'X-Frame-Options': ['DENY'],
        'Referrer-Policy': ['strict-origin-when-cross-origin'],
      },
    })
  })

  // Nuke stale/corrupted service worker DB left by vite-plugin-pwa
  const swPath = path.join(app.getPath('userData'), 'Service Worker')
  try { if (fs.existsSync(swPath)) fs.rmSync(swPath, { recursive: true, force: true }) } catch {}

  // Observa a home directory para detetar qualquer escrita no ficheiro da fila da widget.
  // Vigiar a diretoria é mais robusto do que vigiar o ficheiro diretamente: funciona
  // mesmo que o ficheiro seja substituído atomicamente (write temp + rename).
  let watchDebounce = null
  try {
    fs.watch(app.getPath('home'), (event, filename) => {
      if (filename !== '.wsidnext-done-queue.json') return
      console.log('[Electron] fs.watch detetou mudança na done-queue:', { event, filename })
      clearTimeout(watchDebounce)
      watchDebounce = setTimeout(() => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          console.log('[Electron] A enviar done-queue-changed para o renderer')
          mainWindow.webContents.send('done-queue-changed')
        }
      }, 100)
    })
  } catch {}

  ipcMain.on('move-window', (event, { dx, dy }) => {
    if (!mainWindow) return
    const [x, y] = mainWindow.getPosition()
    mainWindow.setPosition(x + dx, y + dy)
  })

  ipcMain.on('focus-main', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.show()
      mainWindow.focus()
      app.focus()
    }
  })

  ipcMain.handle('load-settings', () => {
    try {
      const filePath = getSettingsPath()
      if (!fs.existsSync(filePath)) return null
      return JSON.parse(fs.readFileSync(filePath, 'utf8'))
    } catch {
      return null
    }
  })

  ipcMain.handle('fetch-google-calendar-ics', fetchGoogleCalendarIcs)
  ipcMain.handle('google-calendar-connection', event => {
    assertTrustedRenderer(event)
    return googleCalendarService.getConnection()
  })
  ipcMain.handle('google-calendar-connect', (event, credentials) => {
    assertTrustedRenderer(event)
    return googleCalendarService.connect(credentials)
  })
  ipcMain.handle('google-calendar-list', event => {
    assertTrustedRenderer(event)
    return googleCalendarService.listCalendars()
  })
  ipcMain.handle('google-calendar-sync', (event, payload) => {
    assertTrustedRenderer(event)
    return googleCalendarService.syncCalendar(payload?.calendarId, payload)
  })
  ipcMain.handle('google-calendar-disconnect', event => {
    assertTrustedRenderer(event)
    return googleCalendarService.disconnect()
  })

  ipcMain.handle('save-settings', (event, data) => {
    try {
      fs.writeFileSync(getSettingsPath(), JSON.stringify(data), 'utf8')
      return true
    } catch {
      return false
    }
  })

  ipcMain.handle('export-widget-data', (event, data) => {
    try {
      fs.writeFileSync(getWidgetDataPath(), JSON.stringify(data, null, 2), 'utf8')
      const logKey = JSON.stringify({
        date: data?.date,
        totalCount: data?.totalCount,
        doneCount: data?.doneCount,
      })
      if (logKey !== lastWidgetWriteLogKey) {
        console.log('[Electron] Widget data gravada:', {
          path: getWidgetDataPath(),
          date: data?.date,
          totalCount: data?.totalCount,
          doneCount: data?.doneCount,
        })
        lastWidgetWriteLogKey = logKey
      }
      return true
    } catch {
      return false
    }
  })

  ipcMain.handle('read-done-queue', () => {
    try {
      const qf = path.join(app.getPath('home'), '.wsidnext-done-queue.json')
      if (!fs.existsSync(qf)) return []
      const queue = JSON.parse(fs.readFileSync(qf, 'utf8'))
      const logKey = JSON.stringify(queue || [])
      if (logKey !== lastDoneQueueLogKey) {
        console.log('[Electron] Done queue lida:', { path: qf, items: queue.length })
        lastDoneQueueLogKey = logKey
      }
      return queue
    } catch (error) {
      console.log('[Electron] Erro a ler done-queue:', error?.message)
      return []
    }
  })

  ipcMain.handle('open-external', (event, url) => {
    shell.openExternal(url)
  })

  ipcMain.handle('clear-done-queue', () => {
    try {
      const qf = path.join(app.getPath('home'), '.wsidnext-done-queue.json')
      fs.writeFileSync(qf, '[]', 'utf8')
      console.log('[Electron] Done queue limpa:', { path: qf })
      return true
    } catch (error) {
      console.log('[Electron] Erro a limpar done-queue:', error?.message)
      return false
    }
  })

  ipcMain.handle('export-pomodoro-state', (event, data) => {
    try {
      const widgetPath = getWidgetDataPath()
      let existing = {}
      try { existing = JSON.parse(fs.readFileSync(widgetPath, 'utf8')) } catch {}
      existing.pomodoro = data
      fs.writeFileSync(widgetPath, JSON.stringify(existing, null, 2), 'utf8')
      return true
    } catch {
      return false
    }
  })


  createWindow()
  createTray()
  
  app.on('activate', () => {
    // Se clicarem no ícone da doca e a janela principal estiver fechada (mas a Tray a manter a app viva), recriamos a principal!
    if (!mainWindow || mainWindow.isDestroyed()) {
      createWindow()
    } else {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.show()
    }
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
