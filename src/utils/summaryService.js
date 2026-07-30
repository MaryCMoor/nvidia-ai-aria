// Meeting Summary Service
// Calls the FastAPI backend for structured meeting summarization and Q&A

const API_BASE = import.meta.env.VITE_WHISPER_API_URL || ''

/**
 * Generate a structured meeting summary from a transcript.
 * @param {string} transcript - Full meeting transcript text
 * @param {Object} options
 * @param {string} [options.meetingName] - Name of the meeting
 * @param {number} [options.durationMs] - Duration in milliseconds
 * @param {number} [options.numSpeakers] - Number of speakers (0 for auto)
 * @returns {Promise<Object>} Structured summary { bluf, key_points, action_items, decisions, questions, keywords, speaker_analysis, statistics }
 */
export async function generateSummary(transcript, options = {}) {
  if (!transcript || !transcript.trim()) {
    throw new Error('Transcript is required to generate a summary')
  }

  const response = await fetch(`${API_BASE}/summarize`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      transcript,
      meeting_name: options.meetingName || '',
      duration_ms: options.durationMs || 0,
      num_speakers: options.numSpeakers || 0,
    }),
  })

  if (!response.ok) {
    const error = await response.json().catch(() => ({ detail: 'Summarization failed' }))
    throw new Error(error.detail || `HTTP ${response.status}`)
  }

  return response.json()
}

/**
 * Ask a question about a meeting using the backend Q&A endpoint.
 * @param {string} question - User's question
 * @param {string} transcript - Full transcript for context
 * @param {Object|null} summary - Previously generated summary object
 * @returns {Promise<string>} Answer text
 */
export async function askQuestion(question, transcript, summary = null) {
  if (!question || !question.trim()) {
    throw new Error('Question is required')
  }

  const response = await fetch(`${API_BASE}/ask`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      question,
      transcript: transcript || '',
      summary,
    }),
  })

  if (!response.ok) {
    const error = await response.json().catch(() => ({ detail: 'Q&A failed' }))
    throw new Error(error.detail || `HTTP ${response.status}`)
  }

  const data = await response.json()
  return data.answer
}

export default { generateSummary, askQuestion }
