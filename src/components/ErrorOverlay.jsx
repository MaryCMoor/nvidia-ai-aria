import React from 'react'
import { XIcon, AlertTriangleIcon } from './Icons'

function ErrorOverlay({ message, onClose, theme }) {
  return (
    <div className="error-overlay" role="alert" aria-live="assertive">
      <AlertTriangleIcon className="error-icon" size={24} aria-hidden="true" />
      <div className="error-content">
        <div className="error-title">Error</div>
        <div className="error-message">{message}</div>
      </div>
      <button className="error-close" onClick={onClose} aria-label="Dismiss error">
        <XIcon size={18} />
      </button>
    </div>
  )
}

export default ErrorOverlay