// Campaign attribution that survives the whole sign-up journey.
//
// Visitors arrive from a Short's bio link with utm_* tags on the URL. The old
// code read the tags from the URL at the moment of sign-up, which lost them
// whenever the URL changed first: email confirmation links, Google sign-in
// redirects, password-reset links, or a return visit days later. Here the tags
// are saved on the first page load and read back at sign-up.

const STORAGE_KEY = 'tha_attribution'
const MAX_AGE_MS = 90 * 24 * 60 * 60 * 1000 // tags older than 90 days are dropped
const KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content']

function readStored() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const saved = JSON.parse(raw)
    if (!saved?.utm_source || !saved.saved_at || Date.now() - saved.saved_at > MAX_AGE_MS) {
      localStorage.removeItem(STORAGE_KEY)
      return null
    }
    return saved
  } catch {
    return null // storage blocked (private mode) or bad JSON: never break the app
  }
}

function readUrl() {
  try {
    const params = new URLSearchParams(window.location.search)
    if (!params.get('utm_source')) return null
    const tags = {}
    KEYS.forEach((k) => { if (params.get(k)) tags[k] = params.get(k).slice(0, 200) })
    return tags
  } catch {
    return null
  }
}

// Call once on app load. A tagged visit replaces older saved tags, so the
// most recent video that sent the person gets the credit.
export function captureAttribution() {
  const fromUrl = readUrl()
  if (!fromUrl) return
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...fromUrl, saved_at: Date.now() }))
  } catch {
    /* storage blocked: getAttribution still reads the URL directly */
  }
}

// Tags for the users row: from the current URL if present, else the saved
// copy. Only keys with values are returned, so an upsert never blanks out
// tags already stored on the user.
export function getAttribution() {
  const tags = readUrl() || readStored() || {}
  const out = {}
  KEYS.forEach((k) => { if (tags[k]) out[k] = tags[k] })
  return out
}
