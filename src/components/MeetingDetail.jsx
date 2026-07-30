import React, { useState, useCallback, useEffect, useRef } from 'react'
import {
  FileTextIcon, MessageSquareIcon, PenIcon, SparklesIcon,
  CopyIcon, EditIcon, SaveIcon, XIcon, SendIcon,
  DownloadIcon, TrashIcon, MicIcon, PlayIcon, PauseIcon,
  VolumeIcon, VolumeXIcon, ChevronLeftIcon,
  CheckCircleIcon, ChevronRightIcon, FlagIcon, UserIcon, CalendarIcon,
  PlusIcon, CheckIcon, AlertCircleIcon, TargetIcon, HelpCircleIcon,
  TrendingIcon, TagIcon
} from '../components/Icons'
import { meetingStore } from '../storage/MeetingStore'
import { generateTranscriptFromSegments } from '../storage/MeetingStore'
import { generateSummary, askQuestion } from '../utils/summaryService'

const toFiniteNumber = (value, fallback = 0) => {
  const number = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(number) ? number : fallback
}

const getShareOfVoicePercentages = (shareOfVoice) => {
  if (!shareOfVoice || typeof shareOfVoice !== 'object') return {}
  if (shareOfVoice.percentages && typeof shareOfVoice.percentages === 'object') {
    return shareOfVoice.percentages
  }
  return shareOfVoice
}

const formatPercentage = (value) => toFiniteNumber(value).toFixed(1)

function MeetingDetail({ theme, meeting, onClose, audioEngine }) {
  const [activeTab, setActiveTab] = useState('summary')
  const [notes, setNotes] = useState(meeting.notes || '')
  const [editingNotes, setEditingNotes] = useState(false)
  const [summaryData, setSummaryData] = useState(null)      // structured summary from backend
  const [generatingSummary, setGeneratingSummary] = useState(false)
  const [summaryError, setSummaryError] = useState(null)
  const [chatMessages, setChatMessages] = useState(meeting.chatHistory || [])
  const [chatInput, setChatInput] = useState('')
  const [sendingChat, setSendingChat] = useState(false)
  const [transcript, setTranscript] = useState('')
  const [editingTranscript, setEditingTranscript] = useState(false)
  const [editTranscriptText, setEditTranscriptText] = useState('')
  const [playingAudio, setPlayingAudio] = useState(false)
  const [audioCurrentTime, setAudioCurrentTime] = useState(0)
  const [audioDuration, setAudioDuration] = useState(0)
  const [audioVolume, setAudioVolume] = useState(1)
  const [audioMuted, setAudioMuted] = useState(false)
  const audioRef = useRef(null)
  const [meetingName, setMeetingName] = useState(meeting.name)
  const [editingName, setEditingName] = useState(false)
  const summaryGenRef = useRef(false)  // guard against duplicate auto-gen

  // Initialize transcript from segments
  useEffect(() => {
    if (meeting.segments && meeting.segments.length > 0) {
      const generated = generateTranscriptFromSegments(meeting.segments, meeting.speakers)
      setTranscript(generated)
      if (!meeting.transcript) {
        meetingStore.updateMeetingTranscript(meeting.id, generated)
      }
    } else if (meeting.transcript) {
      setTranscript(meeting.transcript)
    }
  }, [meeting])

  // Auto-generate summary when meeting opens (if transcript has content and no summary yet)
  const handleGenerateSummary = useCallback(async (force = false) => {
    if (!transcript || !transcript.trim()) return
    if (summaryGenRef.current && !force) return  // prevent duplicate auto-gen
    summaryGenRef.current = true

    setGeneratingSummary(true)
    setSummaryError(null)
    try {
      const result = await generateSummary(transcript, {
        meetingName: meeting.name,
        durationMs: meeting.duration || 0,
        numSpeakers: (meeting.speakers || []).length || 0,
      })
      setSummaryData(result)
      meetingStore.updateMeetingSummary(meeting.id, JSON.stringify(result))
    } catch (err) {
      console.error('Failed to generate summary:', err)
      setSummaryError(err.message || 'Failed to generate summary')
    } finally {
      setGeneratingSummary(false)
    }
  }, [transcript, meeting])

  // Auto-generate on mount if we have transcript but no cached summary
  useEffect(() => {
    // Try to restore cached structured summary
    if (meeting.summary) {
      try {
        const parsed = JSON.parse(meeting.summary)
        if (parsed && parsed.bluf) {
          setSummaryData(parsed)
          return
        }
      } catch {
        // Old format (markdown string) — regenerate with backend
      }
    }
    // Auto-generate if we have transcript
    if (transcript && transcript.trim() && !summaryData && !summaryGenRef.current) {
      handleGenerateSummary(false)
    }
  }, [transcript, meeting, summaryData, handleGenerateSummary])

  // Load chat history
  useEffect(() => {
    setChatMessages(meeting.chatHistory || [])
  }, [meeting.chatHistory])

  // Audio playback handlers
  useEffect(() => {
    if (meeting.audioUrl) {
      audioRef.current = new Audio(meeting.audioUrl)
      audioRef.current.addEventListener('loadedmetadata', () => {
        setAudioDuration(audioRef.current.duration)
      })
      audioRef.current.addEventListener('timeupdate', () => {
        setAudioCurrentTime(audioRef.current.currentTime)
      })
      audioRef.current.addEventListener('ended', () => {
        setPlayingAudio(false)
      })
    }
    return () => {
      if (audioRef.current) {
        audioRef.current.pause()
        audioRef.current.src = ''
      }
    }
  }, [meeting.audioUrl])

  const handlePlayPause = () => {
    if (!audioRef.current) return
    if (playingAudio) {
      audioRef.current.pause()
    } else {
      audioRef.current.play()
    }
    setPlayingAudio(!playingAudio)
  }

  const handleSeek = (e) => {
    if (!audioRef.current) return
    const rect = e.currentTarget.getBoundingClientRect()
    const percent = (e.clientX - rect.left) / rect.width
    const newTime = percent * audioDuration
    audioRef.current.currentTime = newTime
    setAudioCurrentTime(newTime)
  }

  const handleVolumeChange = (e) => {
    const vol = parseFloat(e.target.value)
    setAudioVolume(vol)
    if (audioRef.current) {
      audioRef.current.volume = vol
      audioRef.current.muted = false
    }
    setAudioMuted(false)
  }

  const handleMuteToggle = () => {
    if (audioRef.current) {
      audioRef.current.muted = !audioMuted
    }
    setAudioMuted(!audioMuted)
  }

  const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60)
    const secs = Math.floor(seconds % 60)
    return `${mins}:${secs.toString().padStart(2, '0')}`
  }

  const handleSaveNotes = () => {
    meetingStore.updateMeetingNotes(meeting.id, notes)
    setEditingNotes(false)
  }

  // ─── AI Chat: use backend /ask endpoint ──────────────────────────────────

  const handleSendChat = async () => {
    if (!chatInput.trim()) return
    const userMessage = chatInput.trim()
    setChatInput('')
    setSendingChat(true)

    // Add user message
    const userMsg = { role: 'user', content: userMessage, timestamp: Date.now() }
    setChatMessages(prev => [...prev, userMsg])
    meetingStore.addChatMessage(meeting.id, userMsg)

    try {
      const answer = await askQuestion(userMessage, transcript, summaryData)

      const assistantMsg = { role: 'assistant', content: answer, timestamp: Date.now() }
      setChatMessages(prev => [...prev, assistantMsg])
      meetingStore.addChatMessage(meeting.id, assistantMsg)
    } catch (err) {
      console.error('Chat error:', err)
      const errorMsg = {
        role: 'assistant',
        content: `Sorry, I couldn't process that request: ${err.message || 'Unknown error'}`,
        timestamp: Date.now(),
      }
      setChatMessages(prev => [...prev, errorMsg])
      meetingStore.addChatMessage(meeting.id, errorMsg)
    } finally {
      setSendingChat(false)
    }
  }

  const handleSaveName = () => {
    if (meetingName.trim() && meetingName !== meeting.name) {
      meetingStore.updateMeetingName(meeting.id, meetingName.trim())
    }
    setEditingName(false)
  }

  const handleCopyTranscript = () => {
    navigator.clipboard.writeText(transcript)
  }

  const handleExport = () => {
    meetingStore.exportMeeting(meeting.id)
  }

  const handleDelete = () => {
    if (window.confirm('Delete this meeting permanently?')) {
      meetingStore.deleteMeeting(meeting.id)
      onClose()
    }
  }

  const tabs = [
    { id: 'summary', label: 'AI Summary', icon: SparklesIcon },
    { id: 'transcript', label: 'Transcript', icon: FileTextIcon },
    { id: 'chat', label: 'AI Chat', icon: MessageSquareIcon },
    { id: 'notes', label: 'My Notes', icon: PenIcon },
  ]

  const colors = {
    light: { bg: '#f8fafc', surface: '#fff', surfaceHover: '#f1f5f9', border: '#e2e8f0', text: '#0f172a', textSecondary: '#475569', textMuted: '#94a3b8', primary: '#3b82f6', primaryHover: '#2563eb', success: '#10b981', danger: '#ef4444', warning: '#f59e0b', purple: '#8b5cf6', teal: '#14b8a6' },
    dark: { bg: '#0f172a', surface: '#1e293b', surfaceHover: '#334155', border: '#334155', text: '#f1f5f9', textSecondary: '#cbd5e1', textMuted: '#64748b', primary: '#60a5fa', primaryHover: '#3b82f6', success: '#34d399', danger: '#f87171', warning: '#fbbf24', purple: '#a78bfa', teal: '#2dd4bf' }
  }[theme]

  // ─── Summary Tab Rendering ───────────────────────────────────────────────

  const renderSummarySection = (title, icon, items, color, renderItem) => {
    if (!items || items.length === 0) return null
    return (
      <div style={{ marginBottom: '24px' }}>
        <div style={{
          display: 'flex', alignItems: 'center', gap: '8px',
          marginBottom: '12px',
        }}>
          <div style={{
            width: '28px', height: '28px', borderRadius: '6px',
            background: `${color}20`, color: color,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            flexShrink: 0,
          }}>
            {icon}
          </div>
          <h3 style={{
            margin: 0, fontSize: '0.95rem', fontWeight: 600,
            color: colors.text, textTransform: 'uppercase',
            letterSpacing: '0.03em',
          }}>
            {title} <span style={{ color: colors.textMuted, fontWeight: 400 }}>({items.length})</span>
          </h3>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {items.map((item, i) => renderItem(item, i))}
        </div>
      </div>
    )
  }

  const renderSummaryTab = () => {
    if (generatingSummary && !summaryData) {
      return (
        <div style={{
          display: 'flex', flexDirection: 'column', alignItems: 'center',
          justifyContent: 'center', height: '400px', textAlign: 'center',
        }}>
          <svg className="spin" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke={colors.primary} strokeWidth="2" style={{ marginBottom: '16px' }}>
            <circle cx="12" cy="12" r="10" strokeOpacity="0.25" />
            <path d="M12 2a10 10 0 0 1 10 10" strokeOpacity="1" strokeLinecap="round" />
          </svg>
          <h3 style={{ margin: '0 0 8px', color: colors.text }}>Analyzing transcript...</h3>
          <p style={{ color: colors.textMuted }}>
            Extracting key points, action items, and decisions with NLP
          </p>
        </div>
      )
    }

    if (summaryError && !summaryData) {
      return (
        <div style={{
          display: 'flex', flexDirection: 'column', alignItems: 'center',
          justifyContent: 'center', height: '400px', textAlign: 'center', padding: '32px',
        }}>
          <AlertCircleIcon size={48} style={{ color: colors.danger, marginBottom: '16px' }} />
          <h3 style={{ margin: '0 0 8px', color: colors.text }}>Summary generation failed</h3>
          <p style={{ color: colors.textMuted, marginBottom: '24px', maxWidth: '400px' }}>
            {summaryError}
          </p>
          <button
            className="btn primary"
            onClick={() => handleGenerateSummary(true)}
            disabled={generatingSummary || !transcript.trim()}
            style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
          >
            <SparklesIcon size={18} /> Retry
          </button>
        </div>
      )
    }

    if (!summaryData) {
      return (
        <div style={{
          display: 'flex', flexDirection: 'column', alignItems: 'center',
          justifyContent: 'center', height: '400px', textAlign: 'center', padding: '32px',
        }}>
          <SparklesIcon size={64} style={{ color: colors.textMuted, opacity: 0.5, marginBottom: '16px' }} />
          <h3 style={{ margin: '0 0 8px', color: colors.text }}>No summary generated yet</h3>
          <p style={{ color: colors.textMuted, marginBottom: '24px', maxWidth: '400px' }}>
            Click "Generate Summary" to create an AI-powered summary with BLUF, key points, action items, and decisions.
          </p>
          <button
            className="btn primary"
            onClick={() => handleGenerateSummary(true)}
            disabled={generatingSummary || !transcript.trim()}
            style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
          >
            <SparklesIcon size={18} /> Generate Summary Now
          </button>
        </div>
      )
    }

    const stats = summaryData.statistics || {}
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
        {/* ─── BLUF (Bottom Line Up Front) ─── */}
        <div style={{
          background: `linear-gradient(135deg, ${colors.primary}15, ${colors.purple}10)`,
          border: `1px solid ${colors.primary}40`,
          borderRadius: '12px', padding: '20px',
        }}>
          <div style={{
            display: 'flex', alignItems: 'center', gap: '8px',
            marginBottom: '12px',
          }}>
            <div style={{
              width: '28px', height: '28px', borderRadius: '6px',
              background: colors.primary, color: 'white',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: '0.7rem', fontWeight: 700, flexShrink: 0,
            }}>
              BLUF
            </div>
            <h3 style={{
              margin: 0, fontSize: '0.95rem', fontWeight: 600,
              color: colors.text, textTransform: 'uppercase',
              letterSpacing: '0.03em',
            }}>
              Bottom Line Up Front
            </h3>
          </div>
          <p style={{
            margin: 0, fontSize: '1.0625rem', lineHeight: 1.7,
            color: colors.text, fontWeight: 500,
          }}>
            {summaryData.bluf}
          </p>
        </div>

        {/* ─── Keywords / Topics ─── */}
        {summaryData.keywords && summaryData.keywords.length > 0 && (
          <div style={{
            display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center',
          }}>
            <span style={{
              fontSize: '0.75rem', fontWeight: 600, color: colors.textMuted,
              textTransform: 'uppercase', letterSpacing: '0.05em',
            }}>
              <TagIcon size={14} style={{ display: 'inline', verticalAlign: 'middle', marginRight: '4px' }} />
              Topics:
            </span>
            {summaryData.keywords.map((kw, i) => (
              <span key={i} style={{
                padding: '4px 12px', borderRadius: '20px',
                background: colors.surfaceHover, color: colors.textSecondary,
                fontSize: '0.8125rem', fontWeight: 500,
                border: `1px solid ${colors.border}`,
              }}>
                {kw}
              </span>
            ))}
          </div>
        )}

        {/* ─── Key Discussion Points ─── */}
        {renderSummarySection(
          'Key Discussion Points', <TrendingIcon size={16} />,
          summaryData.key_points, colors.primary,
          (item, i) => (
            <div key={i} style={{
              background: colors.surface, border: `1px solid ${colors.border}`,
              borderRadius: '8px', padding: '14px 16px',
              display: 'flex', gap: '12px',
            }}>
              <span style={{
                flexShrink: 0, width: '24px', height: '24px', borderRadius: '50%',
                background: colors.primary, color: 'white',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: '0.75rem', fontWeight: 700,
              }}>{i + 1}</span>
              <div style={{ flex: 1 }}>
                <p style={{ margin: 0, color: colors.text, lineHeight: 1.6, fontSize: '0.9375rem' }}>
                  {item.text}
                </p>
                <div style={{
                  display: 'flex', gap: '12px', marginTop: '6px',
                  fontSize: '0.75rem', color: colors.textMuted,
                }}>
                  <span><UserIcon size={12} style={{ display: 'inline', verticalAlign: 'middle', marginRight: '3px' }} />{item.speaker}</span>
                  {item.timestamp && <span>{item.timestamp}</span>}
                </div>
              </div>
            </div>
          )
        )}

        {/* ─── Action Items ─── */}
        {renderSummarySection(
          'Action Items', <TargetIcon size={16} />,
          summaryData.action_items, colors.warning,
          (item, i) => (
            <div key={i} style={{
              background: colors.surface, border: `1px solid ${colors.border}`,
              borderLeft: `3px solid ${colors.warning}`, borderRadius: '8px',
              padding: '14px 16px', display: 'flex', gap: '12px',
            }}>
              <CheckCircleIcon size={20} style={{ color: colors.warning, flexShrink: 0, marginTop: '2px' }} />
              <div style={{ flex: 1 }}>
                <p style={{ margin: 0, color: colors.text, lineHeight: 1.6, fontSize: '0.9375rem' }}>
                  {item.text}
                </p>
                <div style={{
                  display: 'flex', gap: '12px', marginTop: '6px',
                  fontSize: '0.75rem', color: colors.textMuted,
                }}>
                  <span><UserIcon size={12} style={{ display: 'inline', verticalAlign: 'middle', marginRight: '3px' }} />{item.speaker}</span>
                  {item.timestamp && <span>{item.timestamp}</span>}
                  {item.confidence > 0.5 && (
                    <span style={{ color: colors.warning, fontWeight: 600 }}>
                      High confidence
                    </span>
                  )}
                </div>
              </div>
            </div>
          )
        )}

        {/* ─── Decisions ─── */}
        {renderSummarySection(
          'Decisions Made', <FlagIcon size={16} />,
          summaryData.decisions, colors.success,
          (item, i) => (
            <div key={i} style={{
              background: colors.surface, border: `1px solid ${colors.border}`,
              borderLeft: `3px solid ${colors.success}`, borderRadius: '8px',
              padding: '14px 16px', display: 'flex', gap: '12px',
            }}>
              <CheckIcon size={20} style={{ color: colors.success, flexShrink: 0, marginTop: '2px' }} />
              <div style={{ flex: 1 }}>
                <p style={{ margin: 0, color: colors.text, lineHeight: 1.6, fontSize: '0.9375rem' }}>
                  {item.text}
                </p>
                <div style={{
                  display: 'flex', gap: '12px', marginTop: '6px',
                  fontSize: '0.75rem', color: colors.textMuted,
                }}>
                  <span><UserIcon size={12} style={{ display: 'inline', verticalAlign: 'middle', marginRight: '3px' }} />{item.speaker}</span>
                  {item.timestamp && <span>{item.timestamp}</span>}
                </div>
              </div>
            </div>
          )
        )}

        {/* ─── Questions Raised ─── */}
        {renderSummarySection(
          'Questions Raised', <HelpCircleIcon size={16} />,
          summaryData.questions, colors.purple,
          (item, i) => (
            <div key={i} style={{
              background: colors.surface, border: `1px solid ${colors.border}`,
              borderLeft: `3px solid ${colors.purple}`, borderRadius: '8px',
              padding: '14px 16px',
            }}>
              <p style={{ margin: 0, color: colors.text, lineHeight: 1.6, fontSize: '0.9375rem', fontStyle: 'italic' }}>
                "{item.text}"
              </p>
              <div style={{
                display: 'flex', gap: '12px', marginTop: '6px',
                fontSize: '0.75rem', color: colors.textMuted,
              }}>
                <span><UserIcon size={12} style={{ display: 'inline', verticalAlign: 'middle', marginRight: '3px' }} />{item.speaker}</span>
                {item.timestamp && <span>{item.timestamp}</span>}
              </div>
            </div>
          )
        )}

        {/* ─── Speaker Analysis ─── */}
        {summaryData.speaker_analysis && summaryData.speaker_analysis.length > 0 && (
          <div style={{ marginBottom: '24px' }}>
            <div style={{
              display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px',
            }}>
              <div style={{
                width: '28px', height: '28px', borderRadius: '6px',
                background: `${colors.teal}20`, color: colors.teal,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                flexShrink: 0,
              }}>
                <UserIcon size={16} />
              </div>
              <h3 style={{
                margin: 0, fontSize: '0.95rem', fontWeight: 600,
                color: colors.text, textTransform: 'uppercase', letterSpacing: '0.03em',
              }}>
                Speaker Analysis
              </h3>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {summaryData.speaker_analysis.map((s, i) => (
                <div key={i} style={{
                  background: colors.surface, border: `1px solid ${colors.border}`,
                  borderRadius: '8px', padding: '12px 16px',
                }}>
                  <div style={{
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                    marginBottom: '8px',
                  }}>
                    <span style={{ fontWeight: 600, color: colors.text, fontSize: '0.875rem' }}>
                      {s.speaker}
                    </span>
                    <span style={{ fontSize: '0.75rem', color: colors.textMuted }}>
                      {s.word_count} words · {s.sentence_count} statements
                    </span>
                  </div>
                  {/* Share of voice bar */}
                  <div style={{
                    height: '6px', background: colors.border, borderRadius: '3px', overflow: 'hidden',
                  }}>
                    <div style={{
                      height: '100%', background: colors.teal, borderRadius: '3px',
                      width: `${s.share_of_voice}%`,
                      transition: 'width 0.3s ease',
                    }} />
                  </div>
                  <div style={{
                    textAlign: 'right', fontSize: '0.7rem', color: colors.textMuted, marginTop: '4px',
                  }}>
                    {s.share_of_voice}% share of voice
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ─── Statistics Footer ─── */}
        <div style={{
          display: 'flex', flexWrap: 'wrap', gap: '16px',
          padding: '16px', background: colors.surface, borderRadius: '8px',
          border: `1px solid ${colors.border}`,
        }}>
          <span style={{ fontSize: '0.8125rem', color: colors.textMuted }}>
            <strong style={{ color: colors.text }}>{stats.total_sentences || 0}</strong> sentences
          </span>
          <span style={{ fontSize: '0.8125rem', color: colors.textMuted }}>
            <strong style={{ color: colors.text }}>{stats.total_words || 0}</strong> words
          </span>
          {stats.duration && (
            <span style={{ fontSize: '0.8125rem', color: colors.textMuted }}>
              <strong style={{ color: colors.text }}>{stats.duration}</strong> duration
            </span>
          )}
          <span style={{ fontSize: '0.8125rem', color: colors.textMuted }}>
            <strong style={{ color: colors.text }}>{stats.num_speakers || 0}</strong> speakers
          </span>
          {stats.avg_words_per_sentence > 0 && (
            <span style={{ fontSize: '0.8125rem', color: colors.textMuted }}>
              <strong style={{ color: colors.text }}>{stats.avg_words_per_sentence}</strong> avg words/sentence
            </span>
          )}
        </div>
      </div>
    )
  }

  return (
    <div
      className="meeting-detail-overlay"
      style={{
        position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
        background: colors.bg, zIndex: 1000,
        display: 'flex', flexDirection: 'column'
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="meeting-detail-title"
    >
      {/* Header */}
      <header style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '16px 24px', borderBottom: `1px solid ${colors.border}`,
        background: colors.surface, flexShrink: 0
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <button
            className="icon-btn"
            onClick={onClose}
            aria-label="Close meeting detail"
            style={{ color: colors.textSecondary }}
          >
            <ChevronLeftIcon size={24} />
          </button>

          {editingName ? (
            <input
              type="text"
              value={meetingName}
              onChange={(e) => setMeetingName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSaveName()}
              onBlur={handleSaveName}
              autoFocus
              style={{
                padding: '8px 12px', borderRadius: '8px',
                border: `1px solid ${colors.primary}`, background: colors.bg,
                color: colors.text, fontSize: '1.125rem', fontWeight: 600,
                outline: 'none', minWidth: '200px'
              }}
            />
          ) : (
            <h1
              id="meeting-detail-title"
              onDoubleClick={() => setEditingName(true)}
              style={{ margin: 0, fontSize: '1.125rem', fontWeight: 600, color: colors.text, cursor: 'pointer' }}
            >
              {meetingName}
            </h1>
          )}

          <span style={{
            padding: '4px 10px', borderRadius: '20px', fontSize: '0.7rem',
            fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em',
            background: meeting.autoDetectMode ? 'rgba(59, 130, 246, 0.15)' : 'rgba(16, 185, 129, 0.15)',
            color: meeting.autoDetectMode ? colors.primary : colors.success
          }}>
            {meeting.autoDetectMode ? 'AUTO-DETECT' : 'MANUAL'}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <button
            className="btn secondary"
            onClick={handleCopyTranscript}
            aria-label="Copy transcript"
            style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
          >
            <CopyIcon size={16} /> Copy
          </button>
          <button
            className="btn secondary"
            onClick={handleExport}
            aria-label="Export meeting"
            style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
          >
            <DownloadIcon size={16} /> Export
          </button>
          <button
            className="btn danger"
            onClick={handleDelete}
            aria-label="Delete meeting"
            style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
          >
            <TrashIcon size={16} /> Delete
          </button>
        </div>
      </header>

      {/* Tab Bar */}
      <div style={{
        display: 'flex', borderBottom: `1px solid ${colors.border}`,
        background: colors.surface, flexShrink: 0, overflowX: 'auto'
      }}>
        {tabs.map(tab => {
          const Icon = tab.icon
          const isActive = activeTab === tab.id
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              style={{
                padding: '12px 20px', border: 'none', background: 'transparent',
                color: isActive ? colors.primary : colors.textMuted,
                fontSize: '0.875rem', fontWeight: 500, cursor: 'pointer',
                display: 'flex', alignItems: 'center', gap: '8px',
                borderBottom: `2px solid ${isActive ? colors.primary : 'transparent'}`,
                marginBottom: '-1px', whiteSpace: 'nowrap',
                transition: 'all 0.2s ease'
              }}
              aria-selected={isActive}
              role="tab"
            >
              <Icon size={16} /> {tab.label}
            </button>
          )
        })}
      </div>

      {/* Tab Content */}
      <div style={{ flex: 1, overflow: 'auto', display: 'flex', flexDirection: 'column' }}>
        {/* Audio Player Bar (shown when audio available) */}
        {meeting.audioUrl && (
          <div style={{
            padding: '12px 24px', borderBottom: `1px solid ${colors.border}`,
            background: colors.surface, display: 'flex', alignItems: 'center', gap: '16px',
            flexShrink: 0
          }}>
            <button
              className="icon-btn"
              onClick={handlePlayPause}
              aria-label={playingAudio ? 'Pause' : 'Play'}
              style={{ color: colors.primary, fontSize: '1.5rem' }}
            >
              {playingAudio ? <PauseIcon size={24} /> : <PlayIcon size={24} />}
            </button>
            <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div style={{ flex: 1, height: '4px', background: colors.border, borderRadius: '2px', cursor: 'pointer', position: 'relative' }}
                onClick={handleSeek}>
                <div style={{
                  height: '100%', background: colors.primary, borderRadius: '2px',
                  width: audioDuration > 0 ? `${(audioCurrentTime / audioDuration) * 100}%` : '0%'
                }} />
                <div style={{
                  position: 'absolute', top: '50%', transform: 'translate(-50%, -50%)',
                  width: '12px', height: '12px', background: colors.primary, borderRadius: '50%',
                  left: audioDuration > 0 ? `${(audioCurrentTime / audioDuration) * 100}%` : '0%'
                }} />
              </div>
              <span style={{ fontSize: '0.75rem', color: colors.textMuted, fontFamily: 'monospace', minWidth: '90px' }}>
                {formatTime(audioCurrentTime)} / {formatTime(audioDuration)}
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <button className="icon-btn" onClick={handleMuteToggle} aria-label={audioMuted ? 'Unmute' : 'Mute'} style={{ color: colors.textSecondary }}>
                {audioMuted ? <VolumeXIcon size={20} /> : <VolumeIcon size={20} />}
              </button>
              <input
                type="range"
                min="0"
                max="1"
                step="0.1"
                value={audioVolume}
                onChange={handleVolumeChange}
                style={{ width: '80px', accentColor: colors.primary }}
                aria-label="Volume"
              />
            </div>
          </div>
        )}

        {/* Summary Tab */}
        {activeTab === 'summary' && (
          <div style={{ flex: 1, padding: '24px', overflow: 'auto' }}>
            <div style={{ maxWidth: '900px', margin: '0 auto' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
                <h2 style={{ margin: 0, color: colors.text }}>AI Summary</h2>
                <button
                  className={generatingSummary ? 'btn primary' : 'btn secondary'}
                  onClick={() => handleGenerateSummary(true)}
                  disabled={generatingSummary || !transcript.trim()}
                  style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
                >
                  {generatingSummary ? (
                    <svg className="spin" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <circle cx="12" cy="12" r="10" strokeOpacity="0.25" />
                      <path d="M12 2a10 10 0 0 1 10 10" strokeOpacity="1" strokeLinecap="round" />
                    </svg>
                  ) : (
                    <SparklesIcon size={16} />
                  )}
                  {generatingSummary ? 'Generating...' : summaryData ? 'Regenerate' : 'Generate Summary'}
                </button>
              </div>
              {renderSummaryTab()}
            </div>
          </div>
        )}

        {/* Transcript Tab */}
        {activeTab === 'transcript' && (
          <div style={{ flex: 1, padding: '24px', overflow: 'auto' }}>
            <div style={{ maxWidth: '900px', margin: '0 auto' }}>
              {editingTranscript ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                  <textarea
                    value={editTranscriptText}
                    onChange={(e) => setEditTranscriptText(e.target.value)}
                    style={{
                      width: '100%', minHeight: '500px', padding: '16px',
                      border: `1px solid ${colors.primary}`, borderRadius: '8px',
                      background: colors.bg, color: colors.text, fontSize: '0.9375rem',
                      fontFamily: 'Inter, sans-serif', lineHeight: 1.7,
                      outline: 'none', resize: 'vertical'
                    }}
                  />
                  <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end' }}>
                    <button className="btn secondary" onClick={() => setEditingTranscript(false)}>Cancel</button>
                    <button className="btn primary" onClick={() => {
                      setTranscript(editTranscriptText)
                      meetingStore.updateMeetingTranscript(meeting.id, editTranscriptText)
                      setEditingTranscript(false)
                    }}>Save Changes</button>
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                  <h2 style={{ margin: 0, color: colors.text }}>Transcript</h2>
                  <button
                    className="btn secondary"
                    onClick={() => { setEditTranscriptText(transcript); setEditingTranscript(true); }}
                    style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
                  >
                    <EditIcon size={16} /> Edit
                  </button>
                </div>
              )}
              {!editingTranscript && (
                <div style={{
                  background: colors.surface, border: `1px solid ${colors.border}`,
                  borderRadius: '8px', minHeight: '500px', padding: '24px',
                  color: colors.text, lineHeight: 1.7, whiteSpace: 'pre-wrap',
                  fontFamily: 'Inter, sans-serif', fontSize: '0.9375rem'
                }}>
                  {transcript || (
                    <div style={{ color: colors.textMuted, textAlign: 'center', paddingTop: '100px' }}>
                      <FileTextIcon size={48} style={{ opacity: 0.5, marginBottom: '16px' }} />
                      <p>No transcript available. Generate one from the meeting segments.</p>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Chat Tab */}
        {activeTab === 'chat' && (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            <div style={{ flex: 1, overflow: 'auto', padding: '24px' }}>
              <div style={{ maxWidth: '900px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {chatMessages.length === 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '300px', textAlign: 'center', color: colors.textMuted }}>
                    <MessageSquareIcon size={48} style={{ opacity: 0.5, marginBottom: '16px' }} />
                    <h3 style={{ margin: '0 0 8px', color: colors.text }}>Ask about this meeting</h3>
                    <p style={{ margin: 0, maxWidth: '400px' }}>
                      Ask questions like: "What were the key decisions?", "What are the action items?", "Who spoke the most?", or "Summarize the discussion"
                    </p>
                  </div>
                ) : (
                  chatMessages.map((msg, i) => (
                    <div key={i} style={{
                      display: 'flex', gap: '12px', maxWidth: '85%',
                      alignSelf: msg.role === 'user' ? 'flex-end' : 'flex-start',
                      flexDirection: msg.role === 'user' ? 'row-reverse' : 'row'
                    }}>
                      <div style={{
                        width: '32px', height: '32px', borderRadius: '50%',
                        background: msg.role === 'user' ? colors.primary : colors.surfaceHover,
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        flexShrink: 0, border: msg.role === 'assistant' ? `1px solid ${colors.border}` : 'none'
                      }}>
                        {msg.role === 'user' ? <MicIcon size={16} style={{ color: 'white' }} /> : <SparklesIcon size={16} style={{ color: colors.primary }} />}
                      </div>
                      <div style={{
                        padding: '12px 16px', borderRadius: '12px',
                        background: msg.role === 'user' ? colors.primary : colors.surface,
                        border: msg.role === 'assistant' ? `1px solid ${colors.border}` : 'none',
                        maxWidth: '100%'
                      }}>
                        <div style={{
                          color: msg.role === 'user' ? 'white' : colors.text,
                          lineHeight: 1.6, whiteSpace: 'pre-wrap'
                        }}>
                          {msg.content}
                        </div>
                        <div style={{
                          fontSize: '0.65rem', marginTop: '6px', opacity: 0.7,
                          color: msg.role === 'user' ? 'rgba(255,255,255,0.7)' : colors.textMuted
                        }}>
                          {new Date(msg.timestamp).toLocaleTimeString()}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Chat Input */}
            <div style={{
              padding: '16px 24px', borderTop: `1px solid ${colors.border}`,
              background: colors.surface, flexShrink: 0
            }}>
              <div style={{ maxWidth: '900px', margin: '0 auto', display: 'flex', gap: '12px' }}>
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && !sendingChat && handleSendChat()}
                  placeholder="Ask about this meeting..."
                  disabled={sendingChat}
                  style={{
                    flex: 1, padding: '12px 16px', borderRadius: '24px',
                    border: `1px solid ${colors.border}`, background: colors.bg,
                    color: colors.text, fontSize: '0.875rem', outline: 'none'
                  }}
                />
                <button
                  className="btn primary"
                  onClick={handleSendChat}
                  disabled={sendingChat || !chatInput.trim()}
                  style={{ padding: '12px 20px', borderRadius: '24px', display: 'flex', alignItems: 'center', gap: '6px' }}
                >
                  {sendingChat ? (
                    <svg className="spin" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <circle cx="12" cy="12" r="10" strokeOpacity="0.25" />
                      <path d="M12 2a10 10 0 0 1 10 10" strokeOpacity="1" strokeLinecap="round" />
                    </svg>
                  ) : (
                    <SendIcon size={18} />
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Notes Tab */}
        {activeTab === 'notes' && (
          <div style={{ flex: 1, padding: '24px', overflow: 'auto' }}>
            <div style={{ maxWidth: '900px', margin: '0 auto' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                <h2 style={{ margin: 0, color: colors.text }}>My Notes</h2>
                <button
                  className={editingNotes ? 'btn primary' : 'btn secondary'}
                  onClick={() => {
                    if (editingNotes) {
                      handleSaveNotes()
                    } else {
                      setEditingNotes(true)
                    }
                  }}
                  style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
                >
                  {editingNotes ? <SaveIcon size={16} /> : <EditIcon size={16} />}
                  {editingNotes ? 'Save' : 'Edit'}
                </button>
              </div>

              {editingNotes ? (
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Add your personal notes about this meeting..."
                  style={{
                    width: '100%', minHeight: '500px', padding: '16px',
                    border: `1px solid ${colors.primary}`, borderRadius: '8px',
                    background: colors.bg, color: colors.text, fontSize: '0.9375rem',
                    fontFamily: 'Inter, sans-serif', lineHeight: 1.7,
                    outline: 'none', resize: 'vertical'
                  }}
                />
              ) : (
                <div style={{
                  background: colors.surface, border: `1px solid ${colors.border}`,
                  borderRadius: '8px', minHeight: '500px', padding: '24px',
                  color: colors.text, lineHeight: 1.7, whiteSpace: 'pre-wrap',
                  fontFamily: 'Inter, sans-serif', fontSize: '0.9375rem'
                }}>
                  {notes || (
                    <div style={{ color: colors.textMuted, textAlign: 'center', paddingTop: '100px' }}>
                      <PenIcon size={48} style={{ opacity: 0.5, marginBottom: '16px' }} />
                      <p>No notes yet. Click "Edit" to start writing.</p>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export default MeetingDetail
