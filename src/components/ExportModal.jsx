import React from 'react'
import { XIcon, DownloadIcon, CheckIcon } from './Icons'

function ExportModal({ theme, onClose, onExport }) {
  return (
    <>
      <div className="panel-overlay" onClick={onClose} aria-hidden="true" />
      <div className="export-modal" role="dialog" aria-modal="true" aria-labelledby="export-title">
        <div className="panel-header">
          <h2 id="export-title" className="panel-title">Export Meeting Data</h2>
          <button className="panel-close" onClick={onClose} aria-label="Close export modal">
            <XIcon size={18} />
          </button>
        </div>
        
        <div className="panel-content">
          <p style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)', marginBottom: '16px', lineHeight: 1.6 }}>
            Export the complete diarized transcript as a JSON file. This includes all speaker segments, timestamps, confidence scores, and calibration settings.
          </p>
          
          <div className="export-preview" style={{ maxHeight: '300px', overflow: 'auto' }}>
            <pre style={{ margin: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
{JSON.stringify({
  metadata: {
    exportedAt: new Date().toISOString(),
    speakers: [{ name: "Sarah (Product)", role: "Product", color: "#4f46e5" }],
    calibration: { noiseGateDb: -50, identificationThreshold: 0.65, pitchWeight: 0.3, timbreWeight: 0.7 },
    shareOfVoice: { "Sarah (Product)": 45.2, "Dave (Engineering)": 38.7, "Silence": 16.1 }
  },
  segments: [
    { id: "uuid", speaker: "Sarah (Product)", speakerId: "uuid", startTime: 0, startTimestamp: "2024-01-15T10:30:00.000Z", endTime: 15230, endTimestamp: "2024-01-15T10:30:15.230Z", text: "Let's review the quarterly metrics...", confidence: 0.92 },
    { id: "uuid", speaker: "Dave (Engineering)", speakerId: "uuid", startTime: 16100, startTimestamp: "2024-01-15T10:30:16.100Z", endTime: 28450, endTimestamp: "2024-01-15T10:30:28.450Z", text: "The API latency has improved...", confidence: 0.87 }
  ]
}, null, 2)}</pre>
          </div>
        </div>
        
        <div className="panel-footer">
          <button className="btn secondary" onClick={onClose}>Cancel</button>
          <button className="btn primary" onClick={() => { onExport(); onClose(); }}>
            <DownloadIcon size={14} /> Export JSON
          </button>
        </div>
      </div>
    </>
  )
}

export default ExportModal