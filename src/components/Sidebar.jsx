import React from 'react'
import {
  PlusIcon, TrashIcon, SettingsIcon, DownloadIcon,
  PlayIcon, BarChartIcon, MicIcon, UsersIcon, XIcon, StopIcon,
  ZapIcon, MagicWandIcon
} from './Icons'

function Sidebar({
  theme,
  speakers,
  newSpeakerName,
  newSpeakerRole,
  setNewSpeakerName,
  setNewSpeakerRole,
  onAddSpeaker,
  onEnrollSpeaker,
  onDeleteSpeaker,
  enrollingSpeaker,
  enrollmentProgress,
  shareOfVoice,
  recordingState,
  onStartRecording,
  onStopRecording,
  onExport,
  onOpenPlayback,
  hasRecording,
  showCalibration,
  setShowCalibration,
  audioEngine,
  sidebarOpen,
  onSidebarClose,
  autoDetectMode,
  onToggleAutoDetect,
  onToggleMode,
  // Whisper transcription
  whisperStatus,
  whisperText,
  onTranscribe
}) {
  const colors = {
    light: { bg: '#f8fafc', surface: '#fff', surfaceHover: '#f1f5f9', border: '#e2e8f0', text: '#0f172a', textSecondary: '#475569', textMuted: '#94a3b8', primary: '#3b82f6', primaryHover: '#2563eb', warning: '#f59e0b', success: '#10b981', danger: '#ef4444' },
    dark: { bg: '#0f172a', surface: '#1e293b', surfaceHover: '#334155', border: '#334155', text: '#f1f5f9', textSecondary: '#cbd5e1', textMuted: '#64748b', primary: '#60a5fa', primaryHover: '#3b82f6', warning: '#fbbf24', success: '#34d399', danger: '#f87171' }
  }[theme]

  const formatTime = (ms) => {
    const totalSeconds = Math.floor(ms / 1000)
    const minutes = Math.floor(totalSeconds / 60)
    const seconds = totalSeconds % 60
    return `${minutes}:${seconds.toString().padStart(2, '0')}`
  }

  return (
    <>
      {sidebarOpen && (
        <div 
          className="sidebar-overlay" 
          onClick={onSidebarClose}
          aria-hidden="true"
        />
      )}
      <aside 
        className={`sidebar ${sidebarOpen ? 'open' : ''}`} 
        role="complementary" 
        aria-label="Meeting participants and controls"
      >
        <div className="sidebar-header">
          <span className="sidebar-title">Participants</span>
          <button
            className="icon-btn"
            onClick={() => setShowCalibration(true)}
            aria-label="Calibration settings"
            title="Calibration Settings"
          >
            <SettingsIcon size={18} />
          </button>
        </div>
        
        <div className="sidebar-content">
                  {/* Mode indicator - compact */}
                  <div className="sidebar-section" style={{ marginBottom: '12px' }}>
                    <div style={{
                      display: 'flex', alignItems: 'center', gap: '10px',
                      padding: '10px 12px', background: autoDetectMode ? 'rgba(59, 130, 246, 0.1)' : 'rgba(245, 158, 11, 0.1)',
                      borderRadius: 'var(--radius)', border: `1px solid ${autoDetectMode ? colors.primary : colors.warning}40`
                    }}>
                      <MagicWandIcon size={16} style={{ color: autoDetectMode ? colors.primary : colors.warning }} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 600, fontSize: '0.8125rem', color: colors.text }}>
                          {autoDetectMode ? 'Auto-Detect Mode' : 'Manual Enrollment Mode'}
                        </div>
                        <div style={{ fontSize: '0.7rem', color: colors.textMuted, marginTop: '2px' }}>
                          {autoDetectMode 
                            ? 'AI detects voices automatically — just start recording'
                            : 'Add & enroll speakers before recording'}
                        </div>
                      </div>
                      <button
                        onClick={onToggleMode}
                        className="btn secondary"
                        style={{ padding: '6px 10px', fontSize: '0.7rem', whiteSpace: 'nowrap' }}
                      >
                        Switch
                      </button>
                    </div>
                  </div>

                  {/* Speaker Management - only show in manual mode */}
                  {!autoDetectMode && (
                    <>
                      {/* Add Speaker Form */}
                      <div className="sidebar-section">
                        <div className="sidebar-section-title">
                          <UsersIcon size={14} />
                          Add Participant
                        </div>
                
                        <form className="add-speaker-form" onSubmit={(e) => { e.preventDefault(); onAddSpeaker() }}>
                          <div className="form-row">
                            <input
                              type="text"
                              className="form-input"
                              placeholder="Name (e.g., Sarah)"
                              value={newSpeakerName}
                              onChange={(e) => setNewSpeakerName(e.target.value)}
                              aria-label="Speaker name"
                              maxLength={30}
                            />
                            <input
                              type="text"
                              className="form-input"
                              placeholder="Role (e.g., Product)"
                              value={newSpeakerRole}
                              onChange={(e) => setNewSpeakerRole(e.target.value)}
                              aria-label="Speaker role"
                              maxLength={20}
                            />
                          </div>
                          <button
                            type="submit"
                            className="btn primary"
                            disabled={!newSpeakerName.trim()}
                            style={{ width: '100%' }}
                          >
                            <PlusIcon size={14} /> Add Participant
                          </button>
                        </form>
                      </div>
              
                      {/* Speaker List */}
                      <div className="sidebar-section">
                        <div className="sidebar-section-title">
                          <UsersIcon size={14} />
                          Enrolled Speakers ({speakers.filter(s => s.enrollments.length > 0).length}/{speakers.length})
                        </div>
                
                        {speakers.length === 0 ? (
                          <div className="empty-speakers">
                            <div className="empty-speakers-icon">🎙️</div>
                            <p className="empty-speakers-text">No participants added yet. Add speakers above to begin voice enrollment.</p>
                          </div>
                        ) : (
                          <div className="speaker-list" role="list" aria-label="Enrolled speakers">
                            {speakers.map((speaker, index) => {
                              const isEnrolling = enrollingSpeaker?.id === speaker.id
                              const isEnrolled = speaker.enrollments.length > 0
                              const sov = shareOfVoice[speaker.name] || 0
                      
                              return (
                                <div
                                  key={speaker.id}
                                  className={`speaker-card ${isEnrolled ? 'enrolled' : ''} ${isEnrolling ? 'enrolling' : ''}`}
                                  role="listitem"
                                >
                                  <div className="speaker-header">
                                    <div
                                      className="speaker-color"
                                      style={{ background: speaker.color }}
                                      aria-hidden="true"
                                    />
                                    <div className="speaker-info">
                                      <div className="speaker-name">{speaker.name}</div>
                                      {speaker.role && <div className="speaker-role">{speaker.role}</div>}
                                    </div>
                                    <div className="speaker-actions">
                                      <button
                                        className="icon-btn"
                                        onClick={() => onEnrollSpeaker(speaker)}
                                        disabled={isEnrolling || recordingState === 'recording'}
                                        aria-label={isEnrolled ? `Re-enroll ${speaker.name}` : `Enroll ${speaker.name}`}
                                        title={isEnrolled ? 'Re-enroll Voice' : 'Enroll Voice'}
                                      >
                                        <MicIcon size={14} />
                                      </button>
                                      <button
                                        className="icon-btn danger"
                                        onClick={() => onDeleteSpeaker(speaker.id)}
                                        disabled={recordingState === 'recording'}
                                        aria-label={`Remove ${speaker.name}`}
                                        title="Remove Participant"
                                      >
                                        <TrashIcon size={14} />
                                      </button>
                                    </div>
                                  </div>
                          
                                  {isEnrolling && (
                                    <div className="enrollment-progress">
                                      <div
                                        className="enrollment-progress-bar"
                                        style={{ width: `${enrollmentProgress * 100}%` }}
                                        role="progressbar"
                                        aria-valuenow={Math.round(enrollmentProgress * 100)}
                                        aria-valuemin={0}
                                        aria-valuemax={100}
                                      />
                                    </div>
                                  )}
                          
                                  <div className="enrollment-status">
                                    {isEnrolling && (
                                      <>
                                        <span className="status-dot enrolling" aria-hidden="true"></span>
                                        <span>Calibrating voice... {Math.round(enrollmentProgress * 100)}%</span>
                                      </>
                                    )}
                                    {isEnrolled && !isEnrolling && (
                                      <>
                                        <span className="status-dot ready" aria-hidden="true"></span>
                                        <span>Voice enrolled ✓</span>
                                      </>
                                    )}
                                    {!isEnrolled && !isEnrolling && (
                                      <>
                                        <span className="status-dot" style={{ background: 'var(--text-muted)' }} aria-hidden="true"></span>
                                        <span>Not enrolled - click microphone to calibrate</span>
                                      </>
                                    )}
                                    {isEnrolled && (
                                      <span style={{ marginLeft: 'auto', fontSize: '0.65rem', color: 'var(--text-muted)' }}>
                                        Share: {sov.toFixed(1)}%
                                      </span>
                                    )}
                                  </div>
                                </div>
                              )
                            })}
                          </div>
                        )}
                      </div>
                    </>
                  )}
          
                  {/* Auto-detected speakers preview (show during/after recording in auto mode) */}
                  {autoDetectMode && speakers.length > 0 && (
                    <div className="sidebar-section">
                      <div className="sidebar-section-title">
                        <UsersIcon size={14} />
                        Detected Speakers ({speakers.length})
                      </div>
                      <div className="speaker-list" role="list" aria-label="Auto-detected speakers">
                        {speakers.map((speaker, index) => {
                          const sov = shareOfVoice[speaker.name] || 0
                          return (
                            <div key={speaker.id} className="speaker-card enrolled" role="listitem">
                              <div className="speaker-header">
                                <div className="speaker-color" style={{ background: speaker.color }} aria-hidden="true" />
                                <div className="speaker-info">
                                  <div className="speaker-name">{speaker.name}</div>
                                  {speaker.role && <div className="speaker-role">{speaker.role}</div>}
                                </div>
                                <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>
                                  Share: {sov.toFixed(1)}%
                                </div>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  )}

                  {/* Share of Voice */}
                  {speakers.length > 0 && (
                    <div className="sidebar-section">
                      <div className="sidebar-section-title">
                        <BarChartIcon size={14} />
                        Share of Voice
                      </div>
                      <div className="share-of-voice">
                        {speakers.map((speaker, index) => {
                          const sov = shareOfVoice[speaker.name] || 0
                          return (
                            <div key={speaker.id} className="sov-item">
                              <div className="sov-header">
                                <div className="sov-speaker">
                                  <div className="sov-color" style={{ background: speaker.color }} aria-hidden="true" />
                                  <span className="sov-name">{speaker.name}</span>
                                </div>
                                <span className="sov-percentage">{sov.toFixed(1)}%</span>
                              </div>
                              <div className="sov-bar">
                                <div className="sov-bar-fill" style={{ width: `${sov}%`, background: speaker.color }} aria-hidden="true" />
                              </div>
                            </div>
                          )
                        })}
                        {Object.keys(shareOfVoice).length === 0 && speakers.length > 0 && (
                          <div style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.8125rem', padding: '20px 0' }}>
                            Start recording to see share of voice
                          </div>
                        )}
                      </div>
                    </div>
                  )}
          
                  {/* Meeting Controls */}
                                    <div className="sidebar-section">
                                      <div className="sidebar-section-title">
                                        <MicIcon size={14} />
                                        Meeting Controls
                                      </div>
           
                                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                        <button
                                          className="btn primary"
                                          onClick={onStartRecording}
                                          disabled={recordingState === 'recording' || (!autoDetectMode && speakers.filter(s => s.enrollments.length > 0).length === 0)}
                                          style={{ width: '100%' }}
                                        >
                                          <MicIcon size={16} />
                                          {recordingState === 'recording' ? 'Recording...' : autoDetectMode ? 'Start Meeting' : 'Start Meeting'}
                                        </button>
             
                                        <button
                                          className="btn danger"
                                          onClick={onStopRecording}
                                          disabled={recordingState !== 'recording'}
                                          style={{ width: '100%' }}
                                        >
                                          <StopIcon size={16} /> Stop Meeting
                                        </button>
             
                                        <button
                                          className="btn secondary"
                                          onClick={onOpenPlayback}
                                          disabled={!hasRecording}
                                          style={{ width: '100%' }}
                                        >
                                          <PlayIcon size={16} /> Playback Recording
                                        </button>
             
                                        <button
                                          className="btn secondary"
                                          onClick={onExport}
                                          disabled={speakers.length === 0}
                                          style={{ width: '100%' }}
                                        >
                                          <DownloadIcon size={16} /> Export Transcript (JSON)
                                        </button>

                                        {/* Whisper Transcription */}
                                        {hasRecording && onTranscribe && (
                                          <button
                                            className={`btn ${whisperStatus === 'transcribing' ? 'primary' : 'secondary'}`}
                                            onClick={onTranscribe}
                                            disabled={whisperStatus === 'transcribing' || whisperStatus === 'loading'}
                                            style={{ width: '100%' }}
                                          >
                                            {whisperStatus === 'transcribing' && <span className="spinner" aria-hidden="true"></span>}
                                            {whisperStatus === 'transcribing' ? 'Transcribing...' : 
                                             whisperStatus === 'done' ? 'Re-transcribe' : 
                                             'Transcribe with Whisper'}
                                          </button>
                                        )}

                                        {whisperStatus === 'done' && whisperText && (
                                          <div style={{ 
                                            marginTop: '8px', 
                                            padding: '8px', 
                                            background: 'var(--surface-hover)', 
                                            borderRadius: 'var(--radius)',
                                            fontSize: '0.75rem',
                                            color: 'var(--text-secondary)',
                                            maxHeight: '100px',
                                            overflow: 'auto'
                                          }}>
                                            <strong>Transcription:</strong>
                                            <div style={{ marginTop: '4px', whiteSpace: 'pre-wrap' }}>
                                              {whisperText.substring(0, 300)}{whisperText.length > 300 ? '...' : ''}
                                            </div>
                                          </div>
                                        )}

                                        {whisperStatus === 'error' && (
                                          <div style={{ 
                                            marginTop: '8px', 
                                            padding: '8px', 
                                            background: 'rgba(239, 68, 68, 0.1)', 
                                            borderRadius: 'var(--radius)',
                                            fontSize: '0.75rem',
                                            color: 'var(--danger)'
                                          }}>
                                            Transcription failed. Check console for details.
                                          </div>
                                        )}
                                      </div>
                                    </div>
                </div>
              </aside>
    </>
  )
}

export default Sidebar