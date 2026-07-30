import React, { useRef, useEffect, useCallback } from 'react'
import { XIcon, CheckIcon, MicIcon } from './Icons'

function TranscriptFeed({
  theme,
  segments,
  speakers,
  currentSegment,
  editingSegmentId,
  editingText,
  setEditingText,
  onSegmentEdit,
  onSegmentSave,
  onSegmentCancel,
  liveTranscriptBoxes = [],
  isStreaming = false,
}) {
  const listRef = useRef(null)
  const isUserScrollingRef = useRef(false)

  // Auto-scroll to latest segment (unless user is scrolling)
  useEffect(() => {
    if (isStreaming && liveTranscriptBoxes.length > 0 && listRef.current) {
      const lastElement = listRef.current.lastElementChild
      if (lastElement) lastElement.scrollIntoView({ behavior: 'smooth', block: 'end' })
    } else if (segments.length > 0 && !isUserScrollingRef.current && listRef.current) {
      const lastElement = listRef.current.lastElementChild
      if (lastElement) {
        lastElement.scrollIntoView({ behavior: 'smooth', block: 'end' })
      }
    }
  }, [segments.length, liveTranscriptBoxes.length])

  const handleScroll = useCallback(() => {
    if (!listRef.current) return
    const { scrollTop, scrollHeight, clientHeight } = listRef.current
    // User is near bottom (within 100px) - allow auto-scroll
    isUserScrollingRef.current = scrollTop + clientHeight < scrollHeight - 100
  }, [])

  const formatTime = useCallback((timestamp) => {
    const date = new Date(timestamp)
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
  }, [])

  const getSpeakerColor = useCallback((speakerName) => {
    const speaker = speakers.find(s => s.name === speakerName)
    if (speaker) return speaker.color
    if (speakerName === 'Silence') return 'var(--silence)'
    if (speakerName === 'Unknown Speaker') return 'var(--unknown)'
    return 'var(--speaker-0)'
  }, [speakers])

  if (isStreaming && liveTranscriptBoxes.length > 0) {
    return (
      <div className="transcript-feed" role="region" aria-label="Live meeting transcript" aria-live="polite">
        <div className="transcript-header">
          <span className="transcript-title">
            <MicIcon size={14} aria-hidden="true" />
            Live Transcript
          </span>
          <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span className="live-dot" aria-hidden="true"></span>
            {liveTranscriptBoxes.length} speaker box{liveTranscriptBoxes.length !== 1 ? 'es' : ''}
          </span>
        </div>
        <div ref={listRef} className="transcript-list" onScroll={handleScroll} role="log" aria-live="polite" aria-atomic="false">
          {liveTranscriptBoxes.map((box, index) => {
            const isCurrent = index === liveTranscriptBoxes.length - 1 && !box.isFinal
            const speakerColor = getSpeakerColor(box.speaker)
            return (
              <div key={box.id} className={`transcript-segment ${isCurrent ? 'current' : ''}`} role="article" aria-label={`${box.speaker} live transcript`}>
                <div className="segment-header">
                  <span
                    className="segment-speaker-badge"
                    style={{
                      background: `${speakerColor}20`,
                      color: speakerColor,
                      border: `1px solid ${speakerColor}40`
                    }}
                  >
                    🎙️ {box.speaker}
                    {isCurrent && <span className="live-dot" aria-hidden="true"></span>}
                  </span>
                </div>
                <div className="segment-text">
                  {box.text}
                  {isCurrent && <span className="typing-cursor">▋</span>}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    )
  }

  if (segments.length === 0) {
    return (
      <div className="transcript-feed" role="region" aria-label="Meeting transcript">
        <div className="transcript-header">
          <span className="transcript-title">
            <MicIcon size={14} aria-hidden="true" />
            Live Transcript
          </span>
          {currentSegment && currentSegment.speaker !== 'Silence' && (
            <span className="live-indicator" aria-hidden="true"></span>
          )}
        </div>
        <div className="transcript-list">
          <div className="empty-transcript">
            <div className="empty-transcript-icon">📝</div>
            <p>No speech detected yet. Start a meeting to see live transcription.</p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="transcript-feed" role="region" aria-label="Meeting transcript" aria-live="polite">
      <div className="transcript-header">
        <span className="transcript-title">
          <MicIcon size={14} aria-hidden="true" />
          Live Transcript
        </span>
        <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
          {segments.length} segment{segments.length !== 1 ? 's' : ''}
        </span>
      </div>

      <div
        ref={listRef}
        className="transcript-list"
        onScroll={handleScroll}
        role="log"
        aria-live="polite"
        aria-atomic="false"
      >
        {segments.map((segment, index) => {
          const isCurrent = currentSegment && segment.id === currentSegment.id
          const isEditing = editingSegmentId === segment.id
          const speakerColor = getSpeakerColor(segment.speaker)
          const isSilence = segment.speaker === 'Silence'
          const isUnknown = segment.speaker === 'Unknown Speaker'

          return (
            <div
              key={segment.id}
              className={`transcript-segment ${isCurrent ? 'current' : ''} ${isEditing ? 'editing' : ''}`}
              role="article"
              aria-label={`${segment.speaker}, ${formatTime(segment.startTimestamp)} to ${formatTime(segment.endTimestamp)}`}
            >
              <div className="segment-header">
                <span
                  className="segment-speaker-badge"
                  style={{
                    background: `${speakerColor}20`,
                    color: speakerColor,
                    border: `1px solid ${speakerColor}40`
                  }}
                  aria-label={`Speaker: ${segment.speaker}`}
                >
                  {isSilence ? '🔇' : isUnknown ? '❓' : '🎙️'}
                  {segment.speaker}
                </span>

                <div className="segment-timestamps">
                  <span>{formatTime(segment.startTimestamp)}</span>
                  <span aria-hidden="true">→</span>
                  <span>{formatTime(segment.endTimestamp)}</span>
                  <span aria-hidden="true">|</span>
                  <span>{((segment.endTime - segment.startTime) / 1000).toFixed(1)}s</span>
                  {segment.confidence && (
                    <>
                      <span aria-hidden="true">|</span>
                      <span style={{ color: 'var(--success)' }}>
                        {Math.round(segment.confidence * 100)}% match
                      </span>
                    </>
                  )}
                </div>
              </div>

              {isEditing ? (
                <>
                  <textarea
                    className="segment-text editable"
                    value={editingText}
                    onChange={(e) => setEditingText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault()
                        onSegmentSave(segment.id)
                      } else if (e.key === 'Escape') {
                        onSegmentCancel()
                      }
                    }}
                    autoFocus
                    rows={3}
                    placeholder="Edit transcript..."
                    aria-label="Edit transcript text"
                    style={{
                      width: '100%',
                      padding: '8px 12px',
                      border: '1px solid var(--primary)',
                      borderRadius: 'var(--radius)',
                      background: 'var(--surface)',
                      color: 'var(--text)',
                      fontFamily: 'var(--font-sans)',
                      fontSize: '0.875rem',
                      lineHeight: '1.6',
                      resize: 'vertical',
                      outline: 'none',
                      boxShadow: '0 0 0 2px rgba(59, 130, 246, 0.2)'
                    }}
                  />
                  <div className="segment-actions">
                    <button
                      className="segment-btn primary"
                      onClick={() => onSegmentSave(segment.id)}
                      aria-label="Save changes"
                    >
                      <CheckIcon size={12} /> Save
                    </button>
                    <button
                      className="segment-btn"
                      onClick={onSegmentCancel}
                      aria-label="Cancel editing"
                    >
                      <XIcon size={12} /> Cancel
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div
                    className="segment-text"
                    onDoubleClick={() => onSegmentEdit(segment.id, segment.text || '')}
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        onSegmentEdit(segment.id, segment.text || '')
                      }
                    }}
                    role="button"
                    aria-label={segment.text ? `Edit transcript: ${segment.text.substring(0, 50)}...` : 'Add transcript'}
                  >
                    {segment.text || (
                      <span style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>
                        {isSilence ? '— Silence —' : isUnknown ? '— Unidentified speaker —' : 'Double-click to add transcript'}
                      </span>
                    )}
                  </div>

                  {!isSilence && (
                    <div className="segment-actions">
                      <button
                        className="segment-btn"
                        onClick={() => onSegmentEdit(segment.id, segment.text || '')}
                        aria-label={`Edit transcript for ${segment.speaker}`}
                      >
                        ✏️ Edit
                      </button>
                      {segment.text && (
                        <button
                          className="segment-btn"
                          onClick={() => {
                            navigator.clipboard.writeText(segment.text)
                          }}
                          aria-label="Copy transcript to clipboard"
                        >
                          📋 Copy
                        </button>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

export default TranscriptFeed
