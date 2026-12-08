export function getSubjectLabel(settings, count = 1) {
  const singular = settings?.subjectLabel?.trim() || 'Cadeira'
  const plural = settings?.subjectLabelPlural?.trim() || `${singular}s`
  return count === 1 ? singular : plural
}

export function getSubjectLabelsFromStorage(count = 1) {
  try {
    return getSubjectLabel(JSON.parse(localStorage.getItem('user-settings') || '{}'), count)
  } catch {
    return getSubjectLabel(null, count)
  }
}
