import React from 'react'
import { MicIcon, SettingsIcon } from './Icons'

function MicrophonePermission({ theme, onGranted, onDismissed, isRequesting }) {
  const [permissionState, setPermissionState] = React.useState('prompt') // 'prompt' | 'granted' | 'denied' | 'unsupported'
  const [error, setError] = React.useState(null)

  const checkPermission = React.useCallback(async () => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setPermissionState('unsupported')
      return
    }

    try {
      const permission = await navigator.permissions.query({ name: 'microphone' })
      setPermissionState(permission.state)
      
      permission.onchange = () => {
        setPermissionState(permission.state)
      }
    } catch (e) {
      // Permissions API not supported, will try getUserMedia directly
      setPermissionState('prompt')
    }
  }, [])

  const requestPermission = React.useCallback(async () => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setError('Microphone access is not supported in this browser')
      setPermissionState('unsupported')
      return
    }

    try {
      setError(null)
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      
      // Stop the stream immediately - we just needed permission
      stream.getTracks().forEach(track => track.stop())
      
      setPermissionState('granted')
      onGranted?.()
    } catch (err) {
      let message = 'Microphone access was denied'
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        message = 'Microphone access denied. Please click the microphone icon in your browser address bar to allow access, then try again.'
      } else if (err.name === 'NotFoundError') {
        message = 'No microphone found. Please connect a microphone and try again.'
      } else if (err.name === 'NotReadableError') {
        message = 'Microphone is in use by another application. Please close other apps using the microphone and try again.'
      } else if (err.name === 'OverconstrainedError') {
        message = 'Microphone does not meet the required constraints.'
      }
      
      setError(message)
      setPermissionState('denied')
    }
  }, [onGranted])

  React.useEffect(() => {
    checkPermission()
  }, [checkPermission])

  // If already granted, call onGranted
  React.useEffect(() => {
    if (permissionState === 'granted' && !isRequesting) {
      onGranted?.()
    }
  }, [permissionState, onGranted, isRequesting])

  if (permissionState === 'granted' && !isRequesting) {
    return null // Don't render if already granted and not explicitly requesting
  }

  if (permissionState === 'unsupported') {
    return (
      <div className="mic-permission-overlay" role="alert">
        <div className="mic-permission-card">
          <div className="mic-permission-icon" style={{ color: 'var(--danger)' }}>
            <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
              <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
              <line x1="12" y1="19" x2="12" y2="22" />
              <line x1="4" y1="9" x2="20" y2="9" />
            </svg>
          </div>
          <h3>Microphone Not Supported</h3>
          <p>Your browser does not support microphone access. Please use a modern browser like Chrome, Firefox, Edge, or Safari.</p>
          <button className="btn primary" onClick={onDismissed}>Continue Anyway</button>
        </div>
      </div>
    )
  }

  return (
    <div className="mic-permission-overlay" role="dialog" aria-modal="true" aria-labelledby="mic-permission-title">
      <div className="mic-permission-card">
        <div className="mic-permission-icon" style={{ color: 'var(--primary)' }}>
          <MicIcon size={48} />
        </div>
        
        <h2 id="mic-permission-title">Microphone Access Required</h2>
        
        {permissionState === 'prompt' && (
          <>
            <p className="mic-permission-description">
              This application needs microphone access to perform real-time speaker diarization and voice enrollment.
            </p>
            <div className="mic-permission-features">
              <div className="feature-item">
                <MicIcon size={16} style={{ color: 'var(--primary)' }} />
                <span>Voice enrollment & speaker identification</span>
              </div>
              <div className="feature-item">
                <MicIcon size={16} style={{ color: 'var(--primary)' }} />
                <span>Real-time meeting transcription</span>
              </div>
              <div className="feature-item">
                <MicIcon size={16} style={{ color: 'var(--primary)' }} />
                <span>Audio recording & playback</span>
              </div>
            </div>
          </>
        )}
        
        {permissionState === 'denied' && (
          <>
            <div className="mic-permission-denied" style={{ color: 'var(--danger)' }}>
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10" />
                <line x1="15" y1="9" x2="9" y2="15" />
                <line x1="9" y1="9" x2="15" y2="15" />
              </svg>
            </div>
            <p className="mic-permission-description" style={{ color: 'var(--text)' }}>
              {error || 'Microphone access was denied. Please enable it in your browser settings.'}
            </p>
            
            <div className="mic-permission-instructions">
              <h4>How to enable microphone:</h4>
              <ol>
                <li>Click the <strong>microphone icon</strong> in your browser's address bar (top-left)</li>
                <li>Select <strong>"Allow"</strong> for this site</li>
                <li>Click <strong>"Reload"</strong> or refresh the page</li>
              </ol>
              <p className="mic-permission-note">
                <strong>Chrome:</strong> Click the lock/mic icon left of the URL → Microphone → Allow<br/>
                <strong>Firefox:</strong> Click the mic icon left of the URL → Allow<br/>
                <strong>Safari:</strong> Safari Settings → Websites → Microphone → Allow<br/>
                <strong>Edge:</strong> Click the lock/mic icon left of the URL → Microphone → Allow
              </p>
            </div>
          </>
        )}
        
        {error && (
          <div className="mic-permission-error" style={{ color: 'var(--danger)', background: 'var(--danger-bg)', padding: '12px', borderRadius: 'var(--radius)', marginBottom: '16px' }}>
            {error}
          </div>
        )}
        
        <div className="mic-permission-actions">
          {permissionState === 'denied' && (
            <button 
              className="btn secondary" 
              onClick={requestPermission}
              disabled={isRequesting}
              style={{ flex: 1 }}
            >
              {isRequesting ? 'Requesting...' : 'Try Again'}
            </button>
          )}
          {permissionState === 'prompt' && (
            <button 
              className="btn primary" 
              onClick={requestPermission}
              disabled={isRequesting}
              style={{ flex: 1 }}
            >
              {isRequesting ? 'Requesting...' : 'Allow Microphone Access'}
            </button>
          )}
          <button 
            className="btn ghost" 
            onClick={onDismissed}
            disabled={isRequesting}
            style={{ flex: 1 }}
          >
            Continue Without Microphone
          </button>
        </div>
        
        <p className="mic-permission-privacy">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
          </svg>
          Your audio is processed locally in the browser. No data leaves your device.
        </p>
      </div>
    </div>
  )
}

export default MicrophonePermission