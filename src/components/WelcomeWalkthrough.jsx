import React, { useState, useEffect } from 'react'
import { XIcon, CheckIcon, SkipForwardIcon as ArrowRightIcon } from './Icons'

function WelcomeWalkthrough({ onClose, theme }) {
  const [step, setStep] = useState(0)
  const [dontShowAgain, setDontShowAgain] = useState(false)

  const steps = [
    {
      title: "Welcome to Voice Analyzer",
      description: "Enterprise-grade speaker diarization & meeting intelligence — 100% in your browser.",
      icon: (
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
          <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
          <line x1="12" y1="19" x2="12" y2="22" />
        </svg>
      ),
    },
    {
      title: "Step 1: Allow Microphone",
      description: "Click 'Allow Microphone Access' when prompted. This enables real-time voice enrollment and speaker identification.",
      icon: (
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
          <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
          <line x1="12" y1="19" x2="12" y2="22" />
        </svg>
      ),
    },
    {
      title: "Step 2: Add Participants",
      description: "Use the left sidebar to add each meeting participant (Name + Role). This creates their profile for voice enrollment.",
      icon: (
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      ),
    },
    {
      title: "Step 3: Enroll Voices",
      description: "Click the 🎙️ microphone icon next to each speaker. Have them speak naturally for 5 seconds. This creates their unique voice fingerprint.",
      icon: (
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
          <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
          <line x1="12" y1="19" x2="12" y2="22" />
          <path d="M16 11l-4 4-4-4" />
        </svg>
      ),
    },
    {
      title: "Step 4: Start Meeting",
      description: "Click 'Start Meeting' (blue button). Watch live waveform, speaker timeline, and real-time transcript with Share of Voice analytics.",
      icon: (
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <polygon points="5 3 19 12 5 21 5 3" />
        </svg>
      ),
    },
    {
      title: "Step 5: Review & Export",
      description: "Click 'Stop Meeting' → 'Playback Recording' to review with synced timeline, or 'Export Transcript (JSON)' for complete meeting data.",
      icon: (
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="7 10 12 15 17 10" />
          <line x1="12" y1="15" x2="12" y2="3" />
        </svg>
      ),
    },
    {
      title: "No Microphone? Upload a File!",
      description: "Click 'Continue Without Microphone' to upload an existing recording (WAV, MP3, WebM, M4A). Full offline diarization runs in your browser.",
      icon: (
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="17 8 12 3 7 8" />
          <line x1="12" y1="3" x2="12" y2="15" />
        </svg>
      ),
    },
    {
      title: "You're Ready! 🎉",
      description: "Privacy-first: all processing happens locally. No data leaves your device. Works offline after first load.",
      icon: (
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        </svg>
      ),
    },
  ]

  const handleNext = () => {
    if (step < steps.length - 1) {
      setStep(step + 1)
    } else {
      if (dontShowAgain) {
        localStorage.setItem('voiceAnalyzer_welcomeShown', 'true')
      }
      onClose()
    }
  }

  const handleSkip = () => {
    if (dontShowAgain) {
      localStorage.setItem('voiceAnalyzer_welcomeShown', 'true')
    }
    onClose()
  }

  const currentStep = steps[step]
  const isLastStep = step === steps.length - 1

  return (
    <div className="welcome-overlay" role="dialog" aria-modal="true" aria-labelledby="welcome-title">
      <div className="welcome-card">
        <button
          className="welcome-close"
          onClick={handleSkip}
          aria-label="Close walkthrough"
        >
          <XIcon size={20} />
        </button>

        <div className="welcome-icon" style={{ color: 'var(--primary)' }}>
          {currentStep.icon}
        </div>

        <h2 id="welcome-title">{currentStep.title}</h2>
        <p className="welcome-description">{currentStep.description}</p>

        <div className="welcome-progress">
          {steps.map((_, i) => (
            <div
              key={i}
              className={`welcome-dot ${i <= step ? 'active' : ''} ${i < step ? 'completed' : ''}`}
            >
              {i < step && <CheckIcon size={12} />}
            </div>
          ))}
        </div>

        <div className="welcome-actions">
          {!isLastStep && (
            <button className="btn ghost" onClick={handleSkip} style={{ flex: 1 }}>
              Skip
            </button>
          )}
          <button
            className={`btn ${isLastStep ? 'primary' : 'primary'}`}
            onClick={handleNext}
            style={{ flex: 1 }}
          >
            {isLastStep ? 'Get Started' : 'Next'}
            {!isLastStep && <ArrowRightIcon size={16} />}
          </button>
        </div>

        <label className="welcome-dont-show">
          <input
            type="checkbox"
            checked={dontShowAgain}
            onChange={(e) => setDontShowAgain(e.target.checked)}
          />
          <span>Don't show again</span>
        </label>
      </div>
    </div>
  )
}

export default WelcomeWalkthrough