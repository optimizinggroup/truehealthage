// Sharing helpers: personal invite links, the win-back picture, and friend
// challenges. Every link carries utm tags that utils/attribution.js keeps
// through sign-up, so each new user is credited to the person who sent them:
//   utm_source=referral, utm_campaign=invite|challenge, utm_content=<code>
// Invite code = "i" + first 12 hex chars of the sender's user id.
// Challenge code = the random token in public.challenges.

import { useEffect, useState } from 'react'
import { createClient } from '@supabase/supabase-js'
import { Capacitor } from '@capacitor/core'
import { Share } from '@capacitor/share'
import { track as phTrack } from './posthog'

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY,
)

const SITE = 'https://truehealthage.com'
const APP = 'https://app.truehealthage.com'

// ── Links ────────────────────────────────────────────────────────────────

export function inviteCode(userId) {
  return userId ? 'i' + userId.replace(/-/g, '').slice(0, 12) : null
}

export function inviteLink(userId) {
  const code = inviteCode(userId)
  if (!code) return SITE
  return `${SITE}/age?utm_source=referral&utm_medium=share&utm_campaign=invite&utm_content=${code}`
}

export function challengeLink(token) {
  return `${APP}/?utm_source=referral&utm_medium=share&utm_campaign=challenge&utm_content=${token}`
}

async function currentUser() {
  try {
    const { data: { session } } = await supabase.auth.getSession()
    return session?.user || null
  } catch {
    return null
  }
}

export function firstNameOf(user) {
  const meta = user?.user_metadata || {}
  const full = (meta.full_name || meta.name || '').trim()
  const first = full.split(/\s+/)[0] || ''
  return first.slice(0, 40)
}

// React hook: the signed-in user's invite link (plain site link until known).
export function useInviteLink() {
  const [link, setLink] = useState(SITE)
  useEffect(() => {
    let alive = true
    currentUser().then((u) => { if (alive && u) setLink(inviteLink(u.id)) })
    return () => { alive = false }
  }, [])
  return link
}

// ── Measurement ──────────────────────────────────────────────────────────

// Logged to share_events (database) and PostHog. Never throws.
export async function logShare(platform, { resultId = null, trueHealthAge = null, grade = null, source = '' } = {}) {
  phTrack('share_completed', { platform, source })
  try {
    const user = await currentUser()
    const { error } = await supabase.from('share_events').insert({
      user_id: user?.id || null,
      result_id: resultId,
      platform,
      true_health_age: trueHealthAge,
      grade,
    })
    if (error) console.warn('share log failed (non-fatal):', error)
  } catch (err) {
    console.warn('share log failed (non-fatal):', err)
  }
}

// ── Sharing ──────────────────────────────────────────────────────────────

// Opens the phone's share sheet with text + link (+ picture when given).
// Returns 'native' | 'web' | 'web_file' | 'copied' | 'dismissed'.
export async function shareOut({ title, text, url, file = null }) {
  try {
    if (Capacitor.isNativePlatform()) {
      await Share.share({ title, text, url, dialogTitle: title })
      return 'native'
    }
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ title, text: `${text} ${url}`, files: [file] })
      return 'web_file'
    }
    if (navigator.share) {
      await navigator.share({ title, text, url })
      return 'web'
    }
    await navigator.clipboard.writeText(`${text} ${url}`)
    return 'copied'
  } catch (err) {
    if (err?.name === 'AbortError') return 'dismissed'
    try {
      await navigator.clipboard.writeText(`${text} ${url}`)
      return 'copied'
    } catch {
      return 'dismissed'
    }
  }
}

// ── The win-back picture ─────────────────────────────────────────────────

// Headline is good news for every result: reversible years if any, else
// years younger than birthday, else a plain "I know my number."
export function cardHeadline({ reversibleYears = 0, ageDiff = 0 }) {
  if (reversibleYears > 0) {
    return `I found ${reversibleYears} ${reversibleYears === 1 ? 'year' : 'years'} I can win back.`
  }
  if (ageDiff < 0) {
    const n = Math.abs(ageDiff)
    return `My body tests ${n} ${n === 1 ? 'year' : 'years'} younger than my birthday.`
  }
  return 'I just found out my TrueHealth Age.'
}

function wrapLines(ctx, text, maxWidth) {
  const words = text.split(' ')
  const lines = []
  let line = ''
  for (const w of words) {
    const test = line ? `${line} ${w}` : w
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line)
      line = w
    } else {
      line = test
    }
  }
  if (line) lines.push(line)
  return lines
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

// Draws a 1080x1350 picture (fits Instagram, Facebook, texts). Returns a
// PNG File, or null if the browser cannot draw it.
export async function makeShareCard({ reversibleYears, ageDiff, trueHealthAge, chronoAge, showNumber }) {
  try {
    const W = 1080
    const H = 1350
    const canvas = document.createElement('canvas')
    canvas.width = W
    canvas.height = H
    const ctx = canvas.getContext('2d')
    const font = (weight, size) => `${weight} ${size}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif`

    const bg = ctx.createLinearGradient(0, 0, 0, H)
    bg.addColorStop(0, '#0F766E')
    bg.addColorStop(1, '#0D9488')
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, W, H)

    ctx.fillStyle = 'rgba(255,255,255,0.08)'
    ctx.beginPath(); ctx.arc(W - 80, 160, 320, 0, Math.PI * 2); ctx.fill()

    ctx.fillStyle = '#FFFFFF'
    ctx.font = font(800, 44)
    ctx.fillText('TRUEHEALTH AGE', 90, 140)
    ctx.fillStyle = '#99F6E4'
    ctx.fillRect(90, 165, 120, 8)

    const headline = cardHeadline({ reversibleYears, ageDiff })
    ctx.fillStyle = '#FFFFFF'
    ctx.font = font(800, 96)
    const lines = wrapLines(ctx, headline, W - 180)
    let y = showNumber ? 380 : 460
    for (const l of lines) { ctx.fillText(l, 90, y); y += 112 }

    // Supporting line under the headline.
    ctx.fillStyle = '#CCFBF1'
    ctx.font = font(600, 40)
    const sub = reversibleYears > 0
      ? 'My free TrueHealth Age test showed me where.'
      : 'Found out with the free TrueHealth Age test.'
    for (const l of wrapLines(ctx, sub, W - 180)) { y += 10; ctx.fillText(l, 90, y); y += 50 }

    if (showNumber && trueHealthAge && chronoAge) {
      y += 40
      ctx.fillStyle = 'rgba(255,255,255,0.14)'
      roundRect(ctx, 90, y - 70, W - 180, 190, 28); ctx.fill()
      ctx.fillStyle = '#FFFFFF'
      ctx.font = font(800, 84)
      ctx.fillText(String(trueHealthAge), 140, y + 60)
      ctx.fillText(String(chronoAge), 600, y + 60)
      ctx.font = font(600, 34)
      ctx.fillStyle = '#CCFBF1'
      ctx.fillText('My TrueHealth Age', 140, y + 105)
      ctx.fillText('My real age', 600, y + 105)
    }

    ctx.fillStyle = '#FFFFFF'
    roundRect(ctx, 90, H - 290, W - 180, 180, 32); ctx.fill()
    ctx.fillStyle = '#0F172A'
    ctx.font = font(800, 56)
    ctx.fillText("What's yours?", 140, H - 205)
    ctx.fillStyle = '#0D9488'
    ctx.font = font(700, 38)
    ctx.fillText('Free 5-minute test · truehealthage.com', 140, H - 145)

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (!blob) return null
    return new File([blob], 'my-truehealth-age.png', { type: 'image/png' })
  } catch (err) {
    console.warn('share card failed (non-fatal):', err)
    return null
  }
}

export function downloadFile(file) {
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = file.name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

// ── Friend challenges ────────────────────────────────────────────────────

function randomToken(len = 16) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'
  const bytes = new Uint8Array(len)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => chars[b % chars.length]).join('')
}

const clampInt = (n, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(n) || 0)))

// Starts a challenge for the signed-in user. Returns { token, saved }:
// the token is ready at once, so the share sheet can open inside the tap
// (iPhone Safari blocks a share sheet opened after a network wait), and
// `saved` resolves when the row is stored. `saved` rejects with a plain
// message the screen can show.
export function startChallenge({ ageDiff, reversibleYears }) {
  const token = randomToken()
  const saved = (async () => {
    const user = await currentUser()
    if (!user) throw new Error('Please sign in to send a challenge.')
    const { error } = await supabase.from('challenges').insert({
      token,
      user_id: user.id,
      first_name: firstNameOf(user) || null,
      age_diff: clampInt(ageDiff, -30, 30),
      reversible_years: clampInt(reversibleYears, 0, 30),
    })
    if (error) {
      console.error('challenge insert failed:', error)
      throw new Error('Could not create the challenge. Please try again.')
    }
    return token
  })()
  return { token, saved }
}

// Reads a challenge by token (public). Returns null when missing.
export async function fetchChallenge(token) {
  if (!token || !/^[A-Za-z0-9]{12,32}$/.test(token)) return null
  try {
    const { data, error } = await supabase.rpc('get_challenge', { p_token: token })
    if (error) throw error
    return data?.[0] || null
  } catch (err) {
    console.warn('challenge lookup failed (non-fatal):', err)
    return null
  }
}

// "5 years younger than birthday" style label for a score gap.
export function gapLabel(ageDiff) {
  const n = Math.abs(Math.round(ageDiff))
  const yrs = n === 1 ? 'year' : 'years'
  if (ageDiff < 0) return `${n} ${yrs} younger than birthday`
  if (ageDiff > 0) return `${n} ${yrs} above birthday age`
  return 'Right at birthday age'
}
