const crypto = require('node:crypto')
const fs = require('node:fs')
const http = require('node:http')

const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token'
const GOOGLE_API_ROOT = 'https://www.googleapis.com/calendar/v3'
const GOOGLE_SCOPES = [
  'openid',
  'email',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
]
const MAX_RESULTS = 2500

const base64url = value => value.toString('base64url')

function formatDate(date) {
  const pad = value => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function buildEventRange() {
  const start = new Date()
  start.setHours(0, 0, 0, 0)
  const end = new Date(start)
  end.setDate(end.getDate() + 366)
  return {
    from: formatDate(start),
    to: formatDate(end),
    timeMin: start.toISOString(),
    timeMax: end.toISOString(),
  }
}

function timingSafeEqual(left, right) {
  const leftBuffer = Buffer.from(String(left || ''))
  const rightBuffer = Buffer.from(String(right || ''))
  return leftBuffer.length === rightBuffer.length && crypto.timingSafeEqual(leftBuffer, rightBuffer)
}

class GoogleCalendarService {
  constructor({ safeStorage, storagePath, openExternal }) {
    this.safeStorage = safeStorage
    this.storagePath = storagePath
    this.openExternal = openExternal
  }

  loadAuth() {
    if (!fs.existsSync(this.storagePath)) return null
    if (!this.safeStorage.isEncryptionAvailable()) {
      throw new Error('A encriptação segura não está disponível neste dispositivo.')
    }
    try {
      const encrypted = fs.readFileSync(this.storagePath)
      return JSON.parse(this.safeStorage.decryptString(encrypted))
    } catch {
      throw new Error('Não foi possível ler a ligação Google guardada. Desliga e volta a ligar a conta.')
    }
  }

  saveAuth(auth) {
    if (!this.safeStorage.isEncryptionAvailable()) {
      throw new Error('A encriptação segura não está disponível neste dispositivo.')
    }
    const encrypted = this.safeStorage.encryptString(JSON.stringify(auth))
    fs.writeFileSync(this.storagePath, encrypted, { mode: 0o600 })
  }

  getConnection() {
    const auth = this.loadAuth()
    return auth ? { connected: true, email: auth.email || '' } : { connected: false, email: '' }
  }

  async connect(input = {}) {
    const { clientId, clientSecret } = input || {}
    const previous = this.loadAuth()
    const resolvedClientId = String(clientId || previous?.clientId || '').trim()
    const resolvedClientSecret = String(clientSecret || previous?.clientSecret || '').trim()
    if (!/^[\w.-]+\.apps\.googleusercontent\.com$/.test(resolvedClientId)) {
      throw new Error('O Client ID não parece ser um OAuth Desktop client do Google.')
    }

    const token = await this.authorize(resolvedClientId, resolvedClientSecret)
    const refreshToken = token.refresh_token || previous?.refreshToken
    if (!refreshToken) {
      throw new Error('O Google não devolveu um refresh token. Revoga a autorização anterior e volta a ligar a conta.')
    }

    const auth = {
      clientId: resolvedClientId,
      clientSecret: resolvedClientSecret,
      accessToken: token.access_token,
      refreshToken,
      expiresAt: Date.now() + Number(token.expires_in || 3600) * 1000,
      email: '',
    }
    this.saveAuth(auth)
    const profile = await this.requestGoogle('https://www.googleapis.com/oauth2/v3/userinfo')
    auth.email = profile.email || ''
    this.saveAuth(auth)
    const calendars = await this.listCalendars()
    return { connected: true, email: auth.email, calendars }
  }

  async authorize(clientId, clientSecret) {
    const verifier = base64url(crypto.randomBytes(48))
    const challenge = base64url(crypto.createHash('sha256').update(verifier).digest())
    const expectedState = base64url(crypto.randomBytes(32))

    return new Promise((resolve, reject) => {
      let settled = false
      let redirectUri = ''
      let timeout
      const server = http.createServer(async (request, response) => {
        let callback
        try {
          callback = new URL(request.url, redirectUri)
        } catch {
          response.writeHead(400).end('Pedido inválido.')
          return
        }
        if (callback.pathname !== '/oauth2callback') {
          response.writeHead(404).end('Not found')
          return
        }
        if (!timingSafeEqual(callback.searchParams.get('state'), expectedState)) {
          response.writeHead(400).end('Estado OAuth inválido. Fecha esta janela.')
          finish(new Error('A resposta OAuth não corresponde ao pedido iniciado.'))
          return
        }
        const oauthError = callback.searchParams.get('error')
        if (oauthError) {
          response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
            .end('<p>Autorização cancelada. Podes fechar esta janela.</p>')
          finish(new Error(oauthError === 'access_denied'
            ? 'A autorização do Google foi cancelada.'
            : 'O Google não autorizou o acesso ao calendário.'))
          return
        }

        const code = callback.searchParams.get('code')
        if (!code) {
          response.writeHead(400).end('Código OAuth em falta.')
          finish(new Error('O Google não devolveu um código de autorização.'))
          return
        }

        response.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        }).end('<!doctype html><meta charset="utf-8"><title>Ligação concluída</title><p>Google Calendar ligado. Podes fechar esta janela e voltar à app.</p>')

        try {
          const body = new URLSearchParams({
            client_id: clientId,
            code,
            code_verifier: verifier,
            grant_type: 'authorization_code',
            redirect_uri: redirectUri,
          })
          if (clientSecret) body.set('client_secret', clientSecret)
          const tokenResponse = await fetch(GOOGLE_TOKEN_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body,
            signal: AbortSignal.timeout(15000),
          })
          const token = await tokenResponse.json()
          if (!tokenResponse.ok) {
            throw new Error(token.error === 'invalid_grant'
              ? 'O código de autorização expirou. Tenta ligar novamente.'
              : 'O Google recusou a autorização. Confirma o OAuth client e tenta novamente.')
          }
          if (!token.access_token) throw new Error('O Google não devolveu um token de acesso.')
          finish(null, token)
        } catch (error) {
          finish(error)
        }
      })

      const finish = (error, value) => {
        if (settled) return
        settled = true
        clearTimeout(timeout)
        if (server.listening) server.close()
        if (error) reject(error)
        else resolve(value)
      }

      server.once('error', error => finish(error))
      server.listen(0, '127.0.0.1', async () => {
        const address = server.address()
        redirectUri = `http://127.0.0.1:${address.port}/oauth2callback`
        const url = new URL('https://accounts.google.com/o/oauth2/v2/auth')
        url.searchParams.set('client_id', clientId)
        url.searchParams.set('redirect_uri', redirectUri)
        url.searchParams.set('response_type', 'code')
        url.searchParams.set('scope', GOOGLE_SCOPES.join(' '))
        url.searchParams.set('state', expectedState)
        url.searchParams.set('code_challenge', challenge)
        url.searchParams.set('code_challenge_method', 'S256')
        url.searchParams.set('access_type', 'offline')
        url.searchParams.set('prompt', 'consent')
        timeout = setTimeout(() => finish(new Error('A autorização Google expirou. Tenta novamente.')), 3 * 60 * 1000)
        try {
          await this.openExternal(url.href)
        } catch {
          finish(new Error('Não foi possível abrir o browser para autorizar o Google.'))
        }
      })
    })
  }

  async refreshAuth(auth) {
    if (!auth?.refreshToken) throw new Error('A ligação Google expirou. Volta a autorizar o calendário.')
    const body = new URLSearchParams({
      client_id: auth.clientId,
      refresh_token: auth.refreshToken,
      grant_type: 'refresh_token',
    })
    if (auth.clientSecret) body.set('client_secret', auth.clientSecret)

    const response = await fetch(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      signal: AbortSignal.timeout(15000),
    })
    const token = await response.json()
    if (!response.ok || !token.access_token) {
      throw new Error(token.error === 'invalid_grant'
        ? 'A autorização Google expirou ou foi revogada. Volta a ligar a conta.'
        : 'Não foi possível renovar a autorização Google.')
    }
    const updated = {
      ...auth,
      accessToken: token.access_token,
      refreshToken: token.refresh_token || auth.refreshToken,
      expiresAt: Date.now() + Number(token.expires_in || 3600) * 1000,
    }
    this.saveAuth(updated)
    return updated
  }

  async requestGoogle(url, { method = 'GET', body } = {}, retry = true) {
    let auth = this.loadAuth()
    if (!auth) throw new Error('Liga primeiro a tua conta Google.')
    if (!auth.accessToken || auth.expiresAt <= Date.now() + 60000) auth = await this.refreshAuth(auth)

    const response = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${auth.accessToken}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(15000),
    })
    if (response.status === 401 && retry) {
      const refreshed = await this.refreshAuth(auth)
      this.saveAuth(refreshed)
      return this.requestGoogle(url, { method, body }, false)
    }
    if (response.status === 204) return null
    const text = await response.text()
    let result = null
    try { result = text ? JSON.parse(text) : null } catch {}
    if (!response.ok) {
      throw new Error(`Google Calendar API respondeu com HTTP ${response.status}.`)
    }
    return result
  }

  async listCalendars() {
    const calendars = []
    let pageToken
    do {
      const url = new URL(`${GOOGLE_API_ROOT}/users/me/calendarList`)
      url.searchParams.set('maxResults', '250')
      if (pageToken) url.searchParams.set('pageToken', pageToken)
      const page = await this.requestGoogle(url.href)
      calendars.push(...(page.items || []))
      pageToken = page.nextPageToken
    } while (pageToken)

    return calendars
      .filter(calendar => !calendar.deleted && ['owner', 'writer'].includes(calendar.accessRole))
      .map(calendar => ({
        id: calendar.id,
        summary: calendar.summary || calendar.id,
        primary: Boolean(calendar.primary),
        accessRole: calendar.accessRole,
      }))
  }

  async syncCalendar(calendarId, { localBlocks = [], knownDates = [], syncState = {} } = {}) {
    if (!calendarId || calendarId === 'primary') {
      throw new Error('Escolhe um calendário dedicado; o calendário principal não pode ser usado.')
    }
    const calendars = await this.listCalendars()
    const calendar = calendars.find(item => item.id === calendarId)
    if (!calendar || calendar.primary || !['owner', 'writer'].includes(calendar.accessRole)) {
      throw new Error('Escolhe um calendário dedicado ao qual tens acesso de escrita.')
    }

    const range = buildEventRange()
    const events = await this.listEvents(calendarId, range)
    const api = {
      insertEvent: (id, body) => this.requestGoogle(`${GOOGLE_API_ROOT}/calendars/${encodeURIComponent(id)}/events?sendUpdates=none`, { method: 'POST', body }),
      updateEvent: (id, eventId, body) => this.requestGoogle(`${GOOGLE_API_ROOT}/calendars/${encodeURIComponent(id)}/events/${encodeURIComponent(eventId)}?sendUpdates=none`, { method: 'PATCH', body }),
      deleteEvent: (id, eventId) => this.requestGoogle(`${GOOGLE_API_ROOT}/calendars/${encodeURIComponent(id)}/events/${encodeURIComponent(eventId)}?sendUpdates=none`, { method: 'DELETE' }),
    }
    const { reconcileEvents } = require('./googleCalendarReconcile.cjs')
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
    const changes = await reconcileEvents({
      calendarId,
      localBlocks,
      knownDates: new Set(knownDates),
      syncState,
      remoteEvents: events,
      api,
      timeZone,
    })
    const refreshedEvents = await this.listEvents(calendarId, range)
    return {
      ...changes,
      calendarLabel: calendar.summary,
      externalEvents: refreshedEvents
        .filter(event => !event.deleted && !event.status?.includes('cancelled') && !event.extendedProperties?.private?.wsidnManagedBy)
        .map(event => this.toAppEvent(event, calendar.summary)),
    }
  }

  async listEvents(calendarId, range) {
    const events = []
    let pageToken
    do {
      const url = new URL(`${GOOGLE_API_ROOT}/calendars/${encodeURIComponent(calendarId)}/events`)
      url.searchParams.set('timeMin', range.timeMin)
      url.searchParams.set('timeMax', range.timeMax)
      url.searchParams.set('singleEvents', 'true')
      url.searchParams.set('showDeleted', 'false')
      url.searchParams.set('maxResults', String(MAX_RESULTS))
      url.searchParams.set('orderBy', 'startTime')
      if (pageToken) url.searchParams.set('pageToken', pageToken)
      const page = await this.requestGoogle(url.href)
      events.push(...(page.items || []))
      pageToken = page.nextPageToken
    } while (pageToken)
    return events
  }

  toAppEvent(event, calendarLabel) {
    const start = event.start?.dateTime ? new Date(event.start.dateTime) : null
    const end = event.end?.dateTime ? new Date(event.end.dateTime) : null
    const date = start ? formatDate(start) : event.start?.date
    const pad = value => String(value).padStart(2, '0')
    const startTime = start ? `${pad(start.getHours())}:${pad(start.getMinutes())}` : null
    const endTime = end ? `${pad(end.getHours())}:${pad(end.getMinutes())}` : null
    return {
      id: `gcal-api-${event.id}`,
      date,
      title: event.summary || 'Sem título',
      subtitle: calendarLabel,
      notes: [event.description, event.location].filter(Boolean).join(' · '),
      type: 'google',
      source: 'google',
      startTime,
      endTime,
    }
  }

  disconnect() {
    try {
      fs.unlinkSync(this.storagePath)
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
    return { connected: false, email: '' }
  }
}

module.exports = { GoogleCalendarService }
