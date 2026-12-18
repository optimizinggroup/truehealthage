import { useEffect, useState } from 'react'
import {
  makeShareCard, cardHeadline, shareOut, downloadFile, logShare,
  startChallenge, challengeLink, useInviteLink,
} from '../utils/share'
import { track as phTrack } from '../utils/posthog'
import '../styles/ShareResults.css'

/**
 * ShareResults — shown right under the number on the results page.
 * Three ways to share, all credited to this user through their links:
 *   1. A picture: "I found 4 years I can win back." (good news for every result;
 *      the actual health age appears only if the user ticks the box)
 *   2. A friend challenge: "Can you beat my score?" (friend sees first name +
 *      score gap only, after the user taps the button)
 *   3. A personal invite link to copy
 */
export default function ShareResults({ phase1Results, resultId }) {
  const inviteUrl = useInviteLink()
  const [showNumber, setShowNumber] = useState(false)
  const [file, setFile] = useState(null)
  const [previewUrl, setPreviewUrl] = useState(null)
  const [busy, setBusy] = useState(null)
  const [note, setNote] = useState(null)

  const reversibleYears = phase1Results?.reversibleYears || 0
  const ageDiff = Number.isFinite(phase1Results?.ageDiff)
    ? phase1Results.ageDiff
    : (phase1Results?.trueHealthAge || 0) - (phase1Results?.chronoAge || 0)
  const logMeta = { resultId, trueHealthAge: phase1Results?.trueHealthAge, grade: phase1Results?.grade }

  useEffect(() => { phTrack('share_results_shown') }, [])

  // Redraw the picture whenever the "show my number" choice changes.
  useEffect(() => {
    let alive = true
    let url = null
    makeShareCard({
      reversibleYears,
      ageDiff,
      trueHealthAge: phase1Results?.trueHealthAge,
      chronoAge: phase1Results?.chronoAge,
      showNumber,
    }).then((f) => {
      if (!alive || !f) return
      url = URL.createObjectURL(f)
      setFile(f)
      setPreviewUrl(url)
    })
    return () => { alive = false; if (url) URL.revokeObjectURL(url) }
  }, [showNumber, reversibleYears, ageDiff, phase1Results?.trueHealthAge, phase1Results?.chronoAge])

  const flash = (msg) => { setNote(msg); setTimeout(() => setNote(null), 3500) }

  const sharePicture = async () => {
    setBusy('picture')
    const headline = cardHeadline({ reversibleYears, ageDiff })
    const how = await shareOut({
      title: 'My TrueHealth Age',
      text: `${headline} Take the free 5-minute test and see yours:`,
      url: inviteUrl,
      file,
    })
    if (how === 'web_file' || how === 'web' || how === 'native') {
      logShare('picture', { ...logMeta, source: how })
    } else if (how === 'copied') {
      // Desktop: save the picture and copy the link so they can post both.
      if (file) downloadFile(file)
      logShare('picture_download', { ...logMeta, source: how })
      flash('Picture saved and link copied. Post them together.')
    }
    setBusy(null)
  }

  const sendChallenge = async () => {
    setBusy('challenge')
    const { token, saved } = startChallenge({ ageDiff, reversibleYears })
    const sharing = shareOut({
      title: 'Can you beat my score?',
      text: 'I just took the TrueHealth Age test. Can you beat my score? Free, 5 minutes:',
      url: challengeLink(token),
    })
    try {
      await saved
      const how = await sharing
      if (how !== 'dismissed') {
        logShare('challenge', { ...logMeta, source: how })
        if (how === 'copied') flash('Challenge link copied. Paste it to a friend.')
      }
    } catch (err) {
      // The row did not save, so the link would show no score: say so.
      flash(err.message)
    }
    setBusy(null)
  }

  const copyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl)
      logShare('invite_copy', { ...logMeta, source: 'results' })
      flash('Your invite link is copied.')
    } catch {
      flash(inviteUrl)
    }
  }

  return (
    <section className="share-results" aria-label="Share your results">
      <p className="sr-eyebrow">Share the good news</p>
      <h3 className="sr-title">Who else should know their number?</h3>

      {previewUrl && (
        <img className="sr-preview" src={previewUrl} alt={cardHeadline({ reversibleYears, ageDiff })} />
      )}

      <label className="sr-toggle">
        <input type="checkbox" checked={showNumber} onChange={(e) => setShowNumber(e.target.checked)} />
        <span>Show my TrueHealth Age on the picture</span>
      </label>

      <button type="button" className="sr-btn sr-primary" onClick={sharePicture} disabled={!!busy || !file}>
        {busy === 'picture' ? 'Opening…' : 'Share My Picture'}
      </button>

      <button type="button" className="sr-btn sr-secondary" onClick={sendChallenge} disabled={!!busy}>
        {busy === 'challenge' ? 'Creating…' : 'Challenge a Friend to Beat My Score'}
      </button>
      <p className="sr-fine">Your friend sees your first name and your score. Never your answers.</p>

      <button type="button" className="sr-link" onClick={copyInvite}>Copy my personal invite link</button>

      {note && <p className="sr-note" role="status">{note}</p>}
    </section>
  )
}
