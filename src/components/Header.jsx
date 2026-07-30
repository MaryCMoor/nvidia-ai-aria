import React, { useState, useRef, useEffect } from 'react'
import { SunIcon, MoonIcon, UsersIcon, BarChartIcon, MicIcon, MenuIcon, XIcon, PlayIcon, StopIcon, WifiIcon, WifiOffIcon, DownloadIcon, InfoIcon } from './Icons'

function Header({ theme, onThemeToggle, recordingState, speakerCount, enrolledCount, onSidebarToggle, sidebarOpen, autoDetectMode, onStartRecording, onStopRecording, hasRecording, onOpenPlayback, onExportLogs, backendConnected }) {
  const getStatusConfig = () => {
    switch (recordingState) {
      case 'recording':
        return { label: 'RECORDING', className: 'recording', dotClass: 'recording' }
      case 'enrolling':
        return { label: 'ENROLLING', className: 'enrolling', dotClass: 'enrolling' }
      case 'ready':
        return { label: 'READY', className: '', dotClass: 'ready' }
      default:
        return { label: 'IDLE', className: '', dotClass: '' }
    }
  }
  
  const status = getStatusConfig()
  const [showInfo, setShowInfo] = useState(false)
  const popoverRef = useRef(null)
  
  // Close popover when clicking outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (popoverRef.current && !popoverRef.current.contains(event.target)) {
        setShowInfo(false)
      }
    }
    
    if (showInfo) {
      document.addEventListener('mousedown', handleClickOutside)
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [showInfo])

  const infoContent = (
    <div style={{ maxWidth: '520px', padding: '8px 0' }}>
      <h3 id="info-title" style={{ margin: '0 0 16px', fontSize: '1rem', fontWeight: 600, color: 'var(--text)' }}>About ARIA Ensemble</h3>
      <div style={{ fontSize: '0.8125rem', lineHeight: 1.6, color: 'var(--text-secondary)' }}>
        <p style={{ margin: '0 0 12px' }}><strong>The "In-Person Boardroom" Speaker Attribution & Task Gap</strong></p>
        <p style={{ margin: '0 0 12px' }}>Virtual meeting platforms easily attribute speech when participants join from separate, isolated devices. However, during in-person meetings, multiple participants share a single physical room microphone. Standard transcription software cannot distinguish between speakers on a single audio channel, resulting in a single, un-attributed "wall of text" labeled under a generic name like "Conference Room A."</p>
        <p style={{ margin: '0 0 12px' }}>Furthermore, critical action items, decisions, and task assignments get buried inside this dense, continuous wall of text. Without an automated extraction mechanism, meeting minutes are often delayed, incomplete, or entirely forgotten, meaning teams must manually read back through transcripts to find out who promised to do what.</p>
        <p style={{ margin: '0 0 12px' }}><strong>Impact:</strong></p>
        <ul style={{ margin: '0 0 12px', paddingLeft: '20px' }}>
          <li style={{ marginBottom: '6px' }}><strong>Post-Meeting Friction:</strong> Project managers and assistants spend significant time retroactively editing meeting logs to assign statements to their rightful speakers and manually compiling action items.</li>
          <li style={{ marginBottom: '6px' }}><strong>Loss of Accountability:</strong> Task deadlines are missed because the specific commitments made in physical meetings lack automated, immediate documentation and explicit owner-attribution.</li>
          <li style={{ marginBottom: '6px' }}><strong>Complex Backend Requirement:</strong> Bridging the gap between physical-world boardroom audio and advanced AI models requires a seamless, low-latency streaming pipeline that can capture audio from a browser and process it instantly on a server without breaking the flow of a meeting.</li>
        </ul>
        <p style={{ margin: '0' }}><strong>BLUF (Bottom Line Up Front):</strong></p>
        <p style={{ margin: '8px 0 0' }}>ARIA Ensemble (Acoustic Real-time Identification & Attribution) is an enterprise meeting assistant consisting of a high-performance React frontend and a specialized processing backend.</p>
        <p style={{ margin: '8px 0 0' }}>The React frontend handles the microphone streaming, sending a real-time audio stream to the server while rendering a canvas-based wave visualizer. The backend processes this stream to run advanced speaker diarization, high-fidelity transcription, and NLP-driven action item extraction.</p>
        <p style={{ margin: '8px 0 0' }}>These annotated transcript segments are immediately sent back to the frontend, instantly populating an interactive "Meeting Minutes" dashboard where commitments and action items (e.g., "I will follow up" or "Dave, please send that report") are automatically converted into color-coded, speaker-assigned task cards with editable check-boxes—providing teams with a fast-review summary immediately following physical boardroom collaborations.</p>
      </div>
    </div>
  )

  return (
    <header className="header" role="banner">
      <div className="header-left">
        <button
          className="sidebar-toggle"
          onClick={onSidebarToggle}
          aria-label={sidebarOpen ? 'Close sidebar' : 'Open sidebar'}
          aria-expanded={sidebarOpen}
        >
          {sidebarOpen ? <XIcon size={20} /> : <MenuIcon size={20} />}
        </button>
        <div className="logo">
          <div className="logo-icon" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
              <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
              <line x1="12" y1="19" x2="12" y2="22" />
            </svg>
          </div>
          <span>ASIC - ARIA Ensemble</span>
        </div>
      </div>
      
      <div className="header-right">
        {/* Backend Connection Status */}
        <div className={`connection-badge ${backendConnected ? 'connected' : 'disconnected'}`}>
          <span className="connection-dot" aria-hidden="true"></span>
          <span>{backendConnected ? 'Connected' : 'Disconnected'}</span>
          {backendConnected ? <WifiIcon size={14} /> : <WifiOffIcon size={14} />}
        </div>
        
        {/* Recording Status Badge */}
        <div className="status-badge">
          <span className={`status-dot ${status.dotClass}`} aria-hidden="true"></span>
          <span>{status.label}</span>
        </div>
       
        <div className="stat-item">
          <UsersIcon size={14} aria-hidden="true" />
          <span>{speakerCount} <span className="stat-value">Participants</span></span>
        </div>
       
        <div className="stat-item">
          <MicIcon size={14} aria-hidden="true" />
          <span>{enrolledCount} <span className="stat-value">Enrolled</span></span>
        </div>

        {/* One-click Start Meeting button */}
        {recordingState !== 'recording' && (
          <button
            className="btn header-start-btn primary"
            onClick={onStartRecording}
            disabled={!autoDetectMode && enrolledCount === 0}
            aria-label="Start meeting"
            title={!autoDetectMode && enrolledCount === 0 ? 'Enroll speakers first or switch to Auto-Detect mode' : 'Start meeting'}
          >
            <MicIcon size={18} />
            <span>Start Meeting</span>
          </button>
        )}
       
        {recordingState === 'recording' && (
          <button
            className="btn header-stop-btn danger"
            onClick={onStopRecording}
            aria-label="Stop meeting"
            title="Stop meeting"
          >
            <StopIcon size={18} />
            <span>Stop</span>
          </button>
        )}

        {hasRecording && recordingState !== 'recording' && (
          <button
            className="btn header-play-btn secondary"
            onClick={onOpenPlayback}
            aria-label="Playback recording"
            title="Playback recording"
          >
            <PlayIcon size={18} />
            <span>Playback</span>
          </button>
        )}

        {/* Export Logs Button */}
        <button
          className="btn header-export-btn secondary"
          onClick={onExportLogs}
          aria-label="Export meeting logs"
          title="Export meeting logs"
        >
          <DownloadIcon size={18} />
          <span>Export</span>
        </button>

        {/* Info Button */}
        <div className="info-popover" ref={popoverRef}>
          <button
            className="icon-btn info-btn"
            onClick={() => setShowInfo(!showInfo)}
            aria-label="About ARIA Ensemble"
            aria-expanded={showInfo}
            aria-controls="info-popover-content"
          >
            <InfoIcon size={20} />
          </button>
          {showInfo && (
            <div id="info-popover-content" className="info-popover-content" role="dialog" aria-modal="true" aria-labelledby="info-title">
              {infoContent}
            </div>
          )}
        </div>
       
        <button
          className="theme-toggle-btn"
          onClick={onThemeToggle}
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
          title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
        >
          {theme === 'dark' ? <SunIcon size={20} /> : <MoonIcon size={20} />}
        </button>
      </div>
    </header>
  )
}

export default Header