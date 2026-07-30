// Audio Processing Constants
export const AUDIO_CONSTANTS = {
  SAMPLE_RATE: 48000,
  FFT_SIZE: 2048,
  SMOOTHING_TIME_CONSTANT: 0.85,
  ANALYSIS_INTERVAL: 150, // ms - diarization update frequency
  ENROLLMENT_DURATION: 5000, // ms - 5 second enrollment
  MIN_PITCH: 50,
  MAX_PITCH: 500,
  FREQUENCY_BINS: 32, // Number of frequency energy bins for timbre
  NOISE_GATE_MIN: -100,
  NOISE_GATE_MAX: -20,
  IDENTIFICATION_THRESHOLD: 0.75,
}

// Visual Constants
export const VISUAL_CONSTANTS = {
  CANVAS_WIDTH: 1400,
  CANVAS_HEIGHT: 800,
  TIMELINE_HEIGHT: 200,
  OSCILLOSCOPE_HEIGHT: 300,
  SIDEBAR_WIDTH: 320,
  HEADER_HEIGHT: 72,
  COLORS: {
    // Light theme
    light: {
      bg: '#f8fafc',
      surface: '#ffffff',
      surfaceHover: '#f1f5f9',
      border: '#e2e8f0',
      primary: '#3b82f6',
      primaryHover: '#2563eb',
      secondary: '#64748b',
      accent: '#06b6d4',
      success: '#10b981',
      warning: '#f59e0b',
      danger: '#ef4444',
      text: '#0f172a',
      textSecondary: '#475569',
      textMuted: '#94a3b8',
      // Speaker colors
      speakers: [
        '#4f46e5', // Indigo
        '#06b6d4', // Cyan
        '#10b981', // Emerald
        '#f59e0b', // Amber
        '#ef4444', // Red
        '#ec4899', // Pink
        '#8b5cf6', // Violet
        '#14b8a6', // Teal
      ],
      silence: '#94a3b8',
      unknown: '#64748b',
    },
    // Dark theme
    dark: {
      bg: '#0f172a',
      surface: '#1e293b',
      surfaceHover: '#334155',
      border: '#334155',
      primary: '#60a5fa',
      primaryHover: '#3b82f6',
      secondary: '#94a3b8',
      accent: '#22d3ee',
      success: '#34d399',
      warning: '#fbbf24',
      danger: '#f87171',
      text: '#f1f5f9',
      textSecondary: '#cbd5e1',
      textMuted: '#64748b',
      speakers: [
        '#818cf8', // Indigo
        '#22d3ee', // Cyan
        '#34d399', // Emerald
        '#fbbf24', // Amber
        '#f87171', // Red
        '#f472b6', // Pink
        '#a78bfa', // Violet
        '#2dd4bf', // Teal
      ],
      silence: '#475569',
      unknown: '#64748b',
    }
  }
}

// UI Constants
export const UI_CONSTANTS = {
  DEBOUNCE_MS: 300,
  ANIMATION_DURATION: 200,
  TIMELINE_SEGMENT_MIN_WIDTH: 4,
  MAX_TIMELINE_SEGMENTS: 2000,
  TRANSCRIPT_MAX_LENGTH: 5000,
}