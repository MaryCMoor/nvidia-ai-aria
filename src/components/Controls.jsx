import React from 'react'
import { VolumeIcon, VolumeXIcon, DownloadIcon } from './Icons'

function Controls({ theme, isMuted, onMuteToggle, hasRecording, onExportAudio, recordingState }) {
  const isRecording = recordingState === 'recording'
  const isEnrolling = recordingState === 'enrolling'
  const isIdle = recordingState === 'idle'
  
  const getColors = () => ({
    light: {
      primary: '#3b82f6',
      primaryHover: '#2563eb',
      danger: '#ef4444',
      dangerHover: '#dc2626',
      warning: '#f59e0b',
      warningHover: '#d97706',
      success: '#10b981',
      successHover: '#059669',
      surface: '#ffffff',
      surfaceHover: '#f1f5f9',
      border: '#e2e8f0',
      text: '#0f172a',
      textSecondary: '#475569',
      textMuted: '#94a3b8',
      bg: '#f8fafc',
    },
    dark: {
      primary: '#60a5fa',
      primaryHover: '#3b82f6',
      danger: '#f87171',
      dangerHover: '#ef4444',
      warning: '#fbbf24',
      warningHover: '#f59e0b',
      success: '#34d399',
      successHover: '#10b981',
      surface: '#1e293b',
      surfaceHover: '#334155',
      border: '#334155',
      text: '#f1f5f9',
      textSecondary: '#cbd5e1',
      textMuted: '#64748b',
      bg: '#0f172a',
    }
  })[theme]

  const colors = getColors()

  return (
    <div className="controls-bar" role="region" aria-label="Meeting controls" style={{ padding: '0 24px' }}>
      <div className="control-group" style={{ 
        display: 'flex', 
        alignItems: 'center', 
        gap: '12px',
        marginLeft: 'auto' 
      }}>
        {/* Export Audio Button */}
        {hasRecording && !isRecording && (
          <button
            className="control-btn secondary"
            onClick={onExportAudio}
            aria-label="Export audio recording"
            style={{
              background: colors.surfaceHover,
              border: `1px solid ${colors.border}`,
              borderRadius: '8px',
              padding: '8px 12px',
              color: colors.text,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              fontSize: '0.875rem',
              fontWeight: 500,
              transition: 'all 150ms ease',
            }}
            onMouseEnter={(e) => { e.target.style.background = colors.border; e.target.style.color = colors.primary; }}
            onMouseLeave={(e) => { e.target.style.background = colors.surfaceHover; e.target.style.color = colors.text; }}
          >
            <DownloadIcon size={16} />
            <span>Export Audio</span>
          </button>
        )}

        {/* Mute Toggle */}
        <button
          className="control-btn secondary"
          onClick={onMuteToggle}
          aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
          aria-pressed={isMuted}
          style={{
            background: colors.surfaceHover,
            border: `1px solid ${colors.border}`,
            borderRadius: '8px',
            padding: '8px',
            color: colors.text,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            transition: 'all 150ms ease',
          }}
          onMouseEnter={(e) => { e.target.style.background = colors.border; }}
          onMouseLeave={(e) => { e.target.style.background = colors.surfaceHover; }}
        >
          {isMuted ? <VolumeXIcon size={18} /> : <VolumeIcon size={18} />}
        </button>
      </div>
    </div>
  )
}

export default Controls