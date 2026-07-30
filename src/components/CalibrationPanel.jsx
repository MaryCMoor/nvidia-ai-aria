import React from 'react'
import { XIcon } from './Icons'

function CalibrationPanel({ theme, calibration, onUpdate, onClose }) {
  const controls = [
    {
      key: 'noiseGateDb',
      label: 'Noise Gate Threshold',
      min: -100,
      max: -20,
      step: 1,
      value: calibration.noiseGateDb,
      description: 'Minimum audio level (dB) to consider as speech. Lower values detect quieter speech but may pick up background noise.'
    },
    {
      key: 'identificationThreshold',
      label: 'Identification Sensitivity',
      min: 0.3,
      max: 0.95,
      step: 0.01,
      value: calibration.identificationThreshold,
      description: 'How strict the voice matching is. Higher values require closer matches to enrolled speakers, reducing false positives but potentially missing the speaker.'
    },
    {
      key: 'pitchWeight',
      label: 'Pitch Weight',
      min: 0,
      max: 1,
      step: 0.05,
      value: calibration.pitchWeight,
      description: 'Weight given to fundamental frequency (pitch) in speaker identification. Higher values rely more on vocal pitch.'
    },
    {
      key: 'timbreWeight',
      label: 'Timbre Weight',
      min: 0,
      max: 1,
      step: 0.05,
      value: calibration.timbreWeight,
      description: 'Weight given to spectral timbre (frequency bins) in speaker identification. Higher values rely more on voice quality/character.'
    }
  ]

  return (
    <>
      <div className="panel-overlay" onClick={onClose} aria-hidden="true" />
      <div className="calibration-panel" role="dialog" aria-modal="true" aria-labelledby="calibration-title">
        <div className="panel-header">
          <h2 id="calibration-title" className="panel-title">Voice Identification Calibration</h2>
          <button className="panel-close" onClick={onClose} aria-label="Close calibration panel">
            <XIcon size={18} />
          </button>
        </div>
        
        <div className="panel-content">
          <p style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)', marginBottom: '20px', lineHeight: 1.6 }}>
            Fine-tune the speaker diarization engine parameters. Changes take effect immediately during live recording.
          </p>
          
          {controls.map(control => (
            <div key={control.key} className="calibration-group">
              <div className="calibration-label">
                <span>{control.label}</span>
                <span className="calibration-value">
                  {control.key === 'noiseGateDb' 
                    ? `${control.value} dB`
                    : control.key === 'identificationThreshold'
                    ? `${Math.round(control.value * 100)}%`
                    : `${Math.round(control.value * 100)}%`}
                </span>
              </div>
              <input
                type="range"
                className="calibration-slider"
                min={control.min}
                max={control.max}
                step={control.step}
                value={control.value}
                onChange={(e) => onUpdate(control.key, parseFloat(e.target.value))}
                aria-label={control.label}
              />
              <p className="calibration-description">{control.description}</p>
            </div>
          ))}
          
          <div className="calibration-group" style={{ background: 'var(--surface-hover)', borderRadius: 'var(--radius)', padding: '16px' }}>
            <div className="calibration-label">
              <span>Pitch + Timbre Balance</span>
              <span className="calibration-value">
                {Math.round(calibration.pitchWeight * 100)}% / {Math.round(calibration.timbreWeight * 100)}%
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
              <span style={{ color: 'var(--speaker-0)' }}>Pitch</span>
              <div style={{ flex: 1, height: '4px', background: 'var(--border)', borderRadius: '2px', position: 'relative' }}>
                <div style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  height: '100%',
                  width: `${calibration.pitchWeight * 100}%`,
                  background: 'var(--speaker-0)',
                  borderRadius: '2px'
                }} />
              </div>
              <span style={{ color: 'var(--speaker-1)' }}>Timbre</span>
            </div>
            <p className="calibration-description" style={{ marginTop: '8px' }}>
              Recommended: 30% Pitch / 70% Timbre. Pitch works well for gender differentiation; timbre captures unique vocal characteristics.
            </p>
          </div>
        </div>
        
        <div className="panel-footer">
          <button className="btn secondary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </>
  )
}

export default CalibrationPanel