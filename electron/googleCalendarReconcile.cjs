const APP_MARKER = 'what-should-i-do-next'

function localDateTime(date, time, timeZone) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time || '')) {
    throw new Error('Um bloco do Horário tem uma data ou hora inválida.')
  }
  return { dateTime: `${date}T${time}:00`, timeZone }
}

function snapshotFromLocal(item) {
  return {
    title: String(item.block.title || '').trim() || 'Bloco de estudo',
    description: String(item.block.notes || ''),
    date: item.date,
    startTime: item.block.startTime,
    endTime: item.block.endTime,
  }
}

function snapshotFromRemote(event) {
  if (!event.start?.dateTime || !event.end?.dateTime) return null
  const start = new Date(event.start.dateTime)
  const end = new Date(event.end.dateTime)
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null
  const pad = value => String(value).padStart(2, '0')
  const date = `${start.getFullYear()}-${pad(start.getMonth() + 1)}-${pad(start.getDate())}`
  return {
    title: String(event.summary || 'Bloco de estudo'),
    description: String(event.description || ''),
    date,
    startTime: `${pad(start.getHours())}:${pad(start.getMinutes())}`,
    endTime: `${pad(end.getHours())}:${pad(end.getMinutes())}`,
  }
}

function sameSnapshot(left, right) {
  return left && right &&
    left.title === right.title &&
    left.description === right.description &&
    left.date === right.date &&
    left.startTime === right.startTime &&
    left.endTime === right.endTime
}

function managedKey(event) {
  const properties = event.extendedProperties?.private
  return properties?.wsidnManagedBy === APP_MARKER ? properties.wsidnBlockKey : null
}

function eventResource(snapshot, blockKey, timeZone, previousEvent) {
  const privateProperties = {
    ...(previousEvent?.extendedProperties?.private || {}),
    wsidnManagedBy: APP_MARKER,
    wsidnBlockKey: blockKey,
  }
  return {
    summary: snapshot.title,
    description: snapshot.description,
    start: localDateTime(snapshot.date, snapshot.startTime, timeZone),
    end: localDateTime(snapshot.date, snapshot.endTime, timeZone),
    extendedProperties: { private: privateProperties },
  }
}

function keyParts(blockKey) {
  const match = /^(\d{4}-\d{2}-\d{2})::(.+)$/.exec(blockKey || '')
  if (!match) return null
  try {
    return { date: match[1], id: decodeURIComponent(match[2]) }
  } catch {
    return null
  }
}

async function reconcileEvents({ calendarId, localBlocks, knownDates, syncState, remoteEvents, api, timeZone }) {
  const state = { ...syncState }
  const localByKey = new Map(localBlocks.map(item => [item.blockKey, item]))
  const remoteByKey = new Map()
  const remoteKeysById = new Map()
  const pulls = []
  const imports = []
  const deletedBlockKeys = []
  const errors = []
  const matchedRemoteKeys = new Set()

  for (const event of remoteEvents) {
    const key = managedKey(event)
    if (!key) continue
    remoteByKey.set(key, event)
    const parts = keyParts(key)
    if (parts) {
      const keys = remoteKeysById.get(parts.id) || []
      keys.push(key)
      remoteKeysById.set(parts.id, keys)
    }
  }

  for (const [blockKey, item] of localByKey) {
    let remoteKey = blockKey
    let remote = remoteByKey.get(blockKey)
    if (!remote) {
      const parts = keyParts(blockKey)
      const candidates = (remoteKeysById.get(parts?.id) || []).filter(key => !matchedRemoteKeys.has(key))
      if (candidates.length > 1) {
        candidates.forEach(key => matchedRemoteKeys.add(key))
        errors.push(`O bloco "${item.block.title || 'Bloco de estudo'}" corresponde a mais do que um evento Google.`)
        continue
      }
      if (candidates.length === 1) {
        remoteKey = candidates[0]
        remote = remoteByKey.get(remoteKey)
      }
    }
    const previous = state[remoteKey] || state[blockKey]
    const localSnapshot = snapshotFromLocal(item)

    if (!remote) {
      if (previous?.eventId) {
        deletedBlockKeys.push(blockKey)
        delete state[blockKey]
      } else {
        try {
          const created = await api.insertEvent(calendarId, eventResource(localSnapshot, blockKey, timeZone))
          state[blockKey] = { eventId: created.id, snapshot: localSnapshot }
        } catch (error) {
          errors.push(error.message)
        }
      }
      continue
    }
    matchedRemoteKeys.add(remoteKey)

    const remoteSnapshot = snapshotFromRemote(remote)
    if (!remoteSnapshot) {
      errors.push(`"${remote.summary || 'Evento'}" não tem horas compatíveis com o Horário.`)
      continue
    }

    const parts = keyParts(blockKey)
    if (!parts) {
      errors.push('Foi encontrado um bloco com uma referência inválida.')
      continue
    }
    const newBlockKey = `${remoteSnapshot.date}::${encodeURIComponent(parts.id)}`
    if (newBlockKey !== blockKey) {
      if (localByKey.has(newBlockKey)) {
        errors.push(`"${remote.summary || 'Evento'}" colide com outro bloco no Horário.`)
        continue
      }
      const localChanged = previous && !sameSnapshot(localSnapshot, previous.snapshot)
      const remoteChanged = previous && !sameSnapshot(remoteSnapshot, previous.snapshot)
      if (previous && localChanged && !remoteChanged) {
        try {
          await api.updateEvent(calendarId, remote.id, eventResource(localSnapshot, blockKey, timeZone, remote))
          if (remoteKey !== blockKey) delete state[remoteKey]
          state[blockKey] = { eventId: remote.id, snapshot: localSnapshot }
        } catch (error) {
          errors.push(error.message)
        }
        continue
      }
      try {
        await api.updateEvent(calendarId, remote.id, eventResource(remoteSnapshot, newBlockKey, timeZone, remote))
        if (remoteKey !== newBlockKey) delete state[remoteKey]
        delete state[blockKey]
        state[newBlockKey] = { eventId: remote.id, snapshot: remoteSnapshot }
        pulls.push({ blockKey, newBlockKey, snapshot: remoteSnapshot })
      } catch (error) {
        errors.push(error.message)
      }
      continue
    }

    if (!previous) {
      if (!sameSnapshot(localSnapshot, remoteSnapshot)) pulls.push({ blockKey, snapshot: remoteSnapshot })
      state[blockKey] = { eventId: remote.id, snapshot: remoteSnapshot }
      continue
    }

    const localChanged = !sameSnapshot(localSnapshot, previous.snapshot)
    const remoteChanged = !sameSnapshot(remoteSnapshot, previous.snapshot)
    if (remoteChanged) {
      pulls.push({ blockKey, snapshot: remoteSnapshot })
      state[blockKey] = { eventId: remote.id, snapshot: remoteSnapshot }
    } else if (localChanged) {
      try {
        await api.updateEvent(calendarId, remote.id, eventResource(localSnapshot, blockKey, timeZone, remote))
        state[blockKey] = { eventId: remote.id, snapshot: localSnapshot }
      } catch (error) {
        errors.push(error.message)
      }
    } else {
      state[blockKey] = { eventId: remote.id, snapshot: remoteSnapshot }
    }
  }

  for (const [blockKey, remote] of remoteByKey) {
    if (matchedRemoteKeys.has(blockKey)) continue
    if (localByKey.has(blockKey)) continue
    const parts = keyParts(blockKey)
    if (!parts) {
      errors.push('Foi encontrado um evento gerido com uma referência inválida.')
      continue
    }

    if (knownDates.has(parts.date)) {
      try {
        await api.deleteEvent(calendarId, remote.id)
        delete state[blockKey]
      } catch (error) {
        errors.push(error.message)
      }
      continue
    }

    const snapshot = snapshotFromRemote(remote)
    if (!snapshot) {
      errors.push(`"${remote.summary || 'Evento'}" não tem horas compatíveis com o Horário.`)
      continue
    }
    imports.push({ blockKey, id: parts.id, ...snapshot })
    state[blockKey] = { eventId: remote.id, snapshot }
  }

  return { state, pulls, imports, deletedBlockKeys, errors }
}

module.exports = { APP_MARKER, reconcileEvents }
