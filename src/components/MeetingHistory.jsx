import React, { useState, useCallback, useEffect } from 'react'
import {
  ChevronDownIcon, ChevronUpIcon, SearchIcon,
  EditIcon, TrashIcon, DownloadIcon, ClockIcon, UsersIcon,
  FileTextIcon
} from '../components/Icons'
import { meetingStore } from '../storage/MeetingStore'
import { formatDuration, formatRelativeTime } from '../storage/MeetingStore'

function MeetingHistory({ theme, onClose, onOpenMeeting, audioEngine, speakers, calibration, autoDetectMode }) {
  const [meetings, setMeetings] = useState([])
  const [isOpen, setIsOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [sortBy, setSortBy] = useState('date')
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(null)
  const [editingMeetingId, setEditingMeetingId] = useState(null)
  const [editName, setEditName] = useState('')

  const loadMeetings = useCallback(() => {
    const stored = meetingStore.getAllMeetings()
    setMeetings(stored)
  }, [])

  useEffect(() => {
    loadMeetings()
    window.addEventListener('storage', loadMeetings)
    return () => window.removeEventListener('storage', loadMeetings)
  }, [loadMeetings])

  useEffect(() => {
    const interval = setInterval(loadMeetings, 2000)
    return () => clearInterval(interval)
  }, [loadMeetings])

  const filteredMeetings = meetings
    .filter(m => 
      m.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      m.speakers.some(s => s.name.toLowerCase().includes(searchQuery.toLowerCase()))
    )
    .sort((a, b) => {
      switch (sortBy) {
        case 'name': return a.name.localeCompare(b.name)
        case 'duration': return b.duration - a.duration
        case 'date':
        default: return b.createdAt - a.createdAt
      }
    })

  const confirmDelete = (id) => {
    meetingStore.deleteMeeting(id)
    setMeetings(prev => prev.filter(m => m.id !== id))
    setShowDeleteConfirm(null)
  }

  const handleOpenMeeting = (meeting) => {
    if (onOpenMeeting) {
      onOpenMeeting(meeting)
    }
    setIsOpen(false)
  }

  if (meetings.length === 0 && !isOpen) {
    return null
  }

  const colors = {
    light: { bg: '#f8fafc', surface: '#fff', border: '#e2e8f0', text: '#0f172a', textSecondary: '#475569', textMuted: '#94a3b8', primary: '#3b82f6', danger: '#ef4444' },
    dark: { bg: '#0f172a', surface: '#1e293b', border: '#334155', text: '#f1f5f9', textSecondary: '#cbd5e1', textMuted: '#64748b', primary: '#60a5fa', danger: '#f87171' }
  }[theme]

  return (
    <>
      {/* Meeting History Bar - always visible at top when there are meetings */}
      <div 
        className="meeting-history-bar"
        style={{
          background: colors.surface,
          borderBottom: `1px solid ${colors.border}`,
          padding: '8px 16px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '16px',
          flexWrap: 'wrap',
          transition: 'all 0.3s ease'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <FileTextIcon size={18} style={{ color: colors.primary }} />
          <span style={{ fontWeight: 600, color: colors.text, fontSize: '0.875rem' }}>
            Meeting History ({meetings.length})
          </span>
          <button
            className="icon-btn"
            onClick={() => setIsOpen(!isOpen)}
            aria-label={isOpen ? 'Collapse meeting history' : 'Expand meeting history'}
            style={{ color: colors.textSecondary }}
          >
            {isOpen ? <ChevronUpIcon size={18} /> : <ChevronDownIcon size={18} />}
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: 1, maxWidth: '400px' }}>
          <div style={{ position: 'relative', flex: 1 }}>
            <SearchIcon size={16} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: colors.textMuted }} />
            <input
              type="text"
              placeholder="Search meetings..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{
                width: '100%',
                padding: '6px 12px 6px 36px',
                borderRadius: '20px',
                border: `1px solid ${colors.border}`,
                background: colors.bg,
                color: colors.text,
                fontSize: '0.8125rem',
                outline: 'none'
              }}
            />
          </div>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            style={{
              padding: '6px 10px',
              borderRadius: '8px',
              border: `1px solid ${colors.border}`,
              background: colors.bg,
              color: colors.text,
              fontSize: '0.75rem',
              cursor: 'pointer'
            }}
          >
            <option value="date">Date (newest)</option>
            <option value="name">Name (A-Z)</option>
            <option value="duration">Duration</option>
          </select>
        </div>
      </div>

      {/* Expanded Meeting List */}
      {isOpen && (
        <div 
          className="meeting-history-panel"
          style={{
            background: colors.surface,
            borderBottom: `1px solid ${colors.border}`,
            maxHeight: '400px',
            overflow: 'auto'
          }}
        >
          <div style={{ padding: '12px 16px' }}>
            {filteredMeetings.length === 0 ? (
              <div style={{ textAlign: 'center', color: colors.textMuted, padding: '24px' }}>
                {searchQuery ? 'No meetings match your search' : 'No meetings recorded yet'}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {filteredMeetings.map((meeting) => (
                  <div
                    key={meeting.id}
                    className="meeting-history-item"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '12px',
                      padding: '12px',
                      background: colors.bg,
                      borderRadius: '10px',
                      border: `1px solid ${colors.border}`,
                      transition: 'all 0.2s ease'
                    }}
                  >
                    <div style={{ flex: 1, minWidth: 0 }}>
                      {editingMeetingId === meeting.id ? (
                        <input
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              meetingStore.updateMeetingName(meeting.id, editName.trim())
                              setEditingMeetingId(null)
                            } else if (e.key === 'Escape') {
                              setEditingMeetingId(null)
                              setEditName(meeting.name)
                            }
                          }}
                          onBlur={() => {
                            meetingStore.updateMeetingName(meeting.id, editName.trim())
                            setEditingMeetingId(null)
                          }}
                          autoFocus
                          style={{
                            fontSize: '0.875rem',
                            fontWeight: 500,
                            color: colors.text,
                            background: 'transparent',
                            border: `1px solid ${colors.primary}`,
                            borderRadius: '4px',
                            padding: '2px 8px',
                            outline: 'none',
                            width: '100%'
                          }}
                        />
                      ) : (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }} onDoubleClick={() => { setEditingMeetingId(meeting.id); setEditName(meeting.name); }}>
                          <h4 style={{ margin: 0, fontSize: '0.875rem', fontWeight: 600, color: colors.text, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {meeting.name}
                          </h4>
                          <EditIcon size={14} style={{ color: colors.textMuted, opacity: 0.5 }} />
                        </div>
                      )}
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginTop: '4px', flexWrap: 'wrap', fontSize: '0.7rem', color: colors.textMuted }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                          <ClockIcon size={12} /> {formatDuration(meeting.duration)}
                        </span>
                        <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                          <UsersIcon size={12} /> {meeting.speakers?.length || 0} speakers
                        </span>
                        <span>{formatRelativeTime(meeting.createdAt)}</span>
                        {meeting.tags && meeting.tags.length > 0 && (
                          <span style={{ display: 'flex', alignItems: 'center', gap: '4px', color: colors.primary }}>
                            {meeting.tags.map(t => `#${t}`).join(' ')}
                          </span>
                        )}
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <button
                        className="icon-btn"
                        onClick={() => handleOpenMeeting(meeting)}
                        aria-label="Open meeting details"
                        style={{ color: colors.textSecondary }}
                      >
                        <FileTextIcon size={18} />
                      </button>
                      <button
                        className="icon-btn"
                        onClick={() => meetingStore.exportMeeting(meeting.id)}
                        aria-label="Export meeting"
                        style={{ color: colors.textSecondary }}
                      >
                        <DownloadIcon size={18} />
                      </button>
                      <button
                        className="icon-btn"
                        onClick={(e) => { e.stopPropagation(); setShowDeleteConfirm(meeting.id); }}
                        aria-label="Delete meeting"
                        style={{ color: colors.danger }}
                      >
                        <TrashIcon size={18} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {showDeleteConfirm && (
        <div className="modal-overlay" style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center',
          justifyContent: 'center', zIndex: 1000
        }} onClick={() => setShowDeleteConfirm(null)}>
          <div className="modal-card" style={{
            background: colors.surface, padding: '24px', borderRadius: '12px',
            minWidth: '320px', maxWidth: '90vw'
          }} onClick={e => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 12px', color: colors.text }}>Delete Meeting?</h3>
            <p style={{ color: colors.textSecondary, marginBottom: '20px' }}>
              This action cannot be undone. The meeting and all its data will be permanently removed.
            </p>
            <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
              <button className="btn secondary" onClick={() => setShowDeleteConfirm(null)}>Cancel</button>
              <button className="btn danger" onClick={() => confirmDelete(showDeleteConfirm)}>Delete</button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

export default MeetingHistory