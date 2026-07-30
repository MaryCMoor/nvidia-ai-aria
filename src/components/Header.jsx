import React from 'react'
import { SunIcon, MoonIcon, UsersIcon, BarChartIcon, MicIcon, MenuIcon, XIcon, PlayIcon, StopIcon, WifiIcon, WifiOffIcon, DownloadIcon } from './Icons'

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