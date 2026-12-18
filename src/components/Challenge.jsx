import { useEffect, useState } from 'react'
import { getAttribution } from '../utils/attribution'
import {
  fetchChallenge, gapLabel, startChallenge, challengeLink, shareOut, logShare,
} from '../utils/share'
import { track as phTrack } from '../utils/posthog'
import '../styles/ShareResults.css'

// The challenge token arrives as utm_content on a challenge link and is kept
// through sign-up by utils/attribution.js.
function activeToken() {
  const a = getAttribution()
  return a.utm_campaign === 'challenge' ? a.utm_content : null
}

function useChallenge() {
  const [challenge, setChallenge] = useState(null)
  useEffect(() => {
    let alive = true
    const token = activeToken()
    if (token) fetchChallenge(token).then((c) => { if (alive) setChallenge(c) })
    return () => { alive = false }
  }, [])
  return challenge
}

const nameOf = (c) => c?.first_name || 'Your friend'

/** Start screen: "Keith challenged you." */
export function ChallengeBanner() {
  const challenge = useChallenge()
  useEffect(() => { if (challenge) phTrack('challenge_banner_shown') }, [challenge])
  if (!challenge) return null
  const name = nameOf(challenge)
  return (
    <div className="challenge-card" role="note">
      <p className="sr-eyebrow">You've been challenged</p>
      <h3 className="sr-title">{name} challenged you.</h3>
      <p className="cc-message">
        <strong>{name}'s score:</strong> {gapLabel(challenge.age_diff)}. Can you beat it?
      </p>
    </div>
  )
}

/** Results screen: you vs. the friend who challenged you. */
export function ChallengeCompare({ phase1Results, resultId }) {
  const challenge = useChallenge()
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState(null)
  useEffect(() => { if (challenge) phTrack('challenge_compare_shown') }, [challenge])
  if (!challenge || !phase1Results) return null

  const name = nameOf(challenge)
  const mine = Number.isFinite(phase1Results.ageDiff)
    ? phase1Results.ageDiff
    : (phase1Results.trueHealthAge || 0) - (phase1Results.chronoAge || 0)
  const theirs = challenge.age_diff
  const reversible = phase1Results.reversibleYears || 0
  const youWin = mine < theirs
  const tie = mine === theirs

  let message
  if (youWin) message = `You beat ${name}! Send ${name} your score.`
  else if (tie) message = `It's a tie with ${name}. Send ${name} your score.`
  else if (reversible > 0) message = `${name} is ahead for now. Your ${reversible} reversible ${reversible === 1 ? 'year is' : 'years are'} how you pass ${name}.`
  else message = `${name} is ahead for now. Your plan below shows how to pass ${name}.`

  const challengeBack = async () => {
    setBusy(true)
    const { token, saved } = startChallenge({ ageDiff: mine, reversibleYears: reversible })
    const sharing = shareOut({
      title: 'My TrueHealth Age score',
      text: youWin
        ? `I took your TrueHealth Age challenge, ${name}. I beat your score! Here's mine:`
        : `I took your TrueHealth Age challenge, ${name}. Here's my score:`,
      url: challengeLink(token),
    })
    try {
      await saved
      const how = await sharing
      if (how !== 'dismissed') {
        logShare('challenge', { resultId, trueHealthAge: phase1Results.trueHealthAge, grade: phase1Results.grade, source: `reply_${how}` })
        if (how === 'copied') setNote('Link copied. Paste it to ' + name + '.')
      }
    } catch (err) {
      setNote(err.message)
    }
    setBusy(false)
  }

  return (
    <section className="challenge-card" aria-label={`You compared with ${name}`}>
      <p className="sr-eyebrow">Your challenge</p>
      <div className="cc-vs">
        <div className={`cc-side ${youWin || tie ? 'cc-win' : ''}`}>
          <p className="cc-name">You</p>
          <p className="cc-gap">{gapLabel(mine)}</p>
        </div>
        <div className={`cc-side ${!youWin ? 'cc-win' : ''}`}>
          <p className="cc-name">{name}</p>
          <p className="cc-gap">{gapLabel(theirs)}</p>
        </div>
      </div>
      <p className="cc-message">{message}</p>
      <button type="button" className="sr-btn sr-primary" onClick={challengeBack} disabled={busy}>
        {busy ? 'Opening…' : `Send ${name} My Score`}
      </button>
      {note && <p className="sr-note" role="status">{note}</p>}
    </section>
  )
}
