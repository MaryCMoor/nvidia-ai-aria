import React, { useRef, useEffect, useCallback, useMemo } from 'react'
import { VISUAL_CONSTANTS } from '../constants'
import { useDeviceDetection, useResponsiveCanvas, useAdaptiveVisuals } from '../hooks/useDeviceDetection'

function VisualizerCanvas({
  theme,
  currentFeatures,
  currentSegment,
  segments,
  recordingState,
  speakers,
  audioEngine
}) {
  const canvasRef = useRef(null)
  const animationRef = useRef(null)
  const lastTimeRef = useRef(0)
  const waveformHistoryRef = useRef([])
  const timelineSegmentsRef = useRef([])
  const timelineStartTimeRef = useRef(null)
  
  // Device detection and responsive sizing
  const deviceInfo = useDeviceDetection()
  const canvasSize = useResponsiveCanvas(deviceInfo, VISUAL_CONSTANTS.CANVAS_WIDTH, VISUAL_CONSTANTS.CANVAS_HEIGHT)
  const adaptiveSettings = useAdaptiveVisuals(deviceInfo)
  
  const canvasWidth = canvasSize.width
  const canvasHeight = canvasSize.height
  const timelineHeight = Math.max(80, Math.floor(VISUAL_CONSTANTS.TIMELINE_HEIGHT * (canvasHeight / VISUAL_CONSTANTS.CANVAS_HEIGHT)))
  const oscilloscopeHeight = Math.max(120, Math.floor(VISUAL_CONSTANTS.OSCILLOSCOPE_HEIGHT * (canvasHeight / VISUAL_CONSTANTS.CANVAS_HEIGHT)))
  
  // Color helpers
  const getColors = () => VISUAL_CONSTANTS.COLORS[theme]
  const getSpeakerColor = (speakerName) => {
    const speaker = speakers.find(s => s.name === speakerName)
    if (speaker) return speaker.color
    if (speakerName === 'Silence') return getColors().silence
    if (speakerName === 'Unknown Speaker') return getColors().unknown
    return getColors().speakers[0]
  }
  useEffect(() => {
    if (recordingState === 'recording' && audioEngine) {
      const vizData = audioEngine.getVisualizationData()
      if (vizData && vizData.frequency) {
        setSpectrumHistory(prev => {
          // Use adaptive history length
          const maxLength = adaptiveSettings.spectrumHistoryLength
          const newHistory = [...prev, vizData.frequency].slice(-maxLength)
          return newHistory
        })
      }
    }
  }, [recordingState, audioEngine, adaptiveSettings.spectrumHistoryLength])

  // State for expanded spectrum view when recording
  const [showExpandedSpectrum, setShowExpandedSpectrum] = React.useState(false)
  const [spectrumHistory, setSpectrumHistory] = React.useState([])

  // Track recording state changes to trigger expanded spectrum
  useEffect(() => {
    if (recordingState === 'recording') {
      setShowExpandedSpectrum(true)
      // Clear history on new recording
      setSpectrumHistory([])
    } else if (recordingState === 'idle') {
      // Keep spectrum visible for a bit after recording stops
      setTimeout(() => setShowExpandedSpectrum(false), 3000)
    }
  }, [recordingState])

  // Drawing functions
  const drawBackground = (ctx, colors) => {
    // Main background
    ctx.fillStyle = colors.bg
    ctx.fillRect(0, 0, canvasWidth, canvasHeight)
    
    // Subtle grid
    ctx.strokeStyle = colors.border
    ctx.lineWidth = 0.5
    
    // Vertical grid lines (time)
    for (let x = 0; x <= canvasWidth; x += 50) {
      ctx.beginPath()
      ctx.moveTo(x, 0)
      ctx.lineTo(x, canvasHeight)
      ctx.stroke()
    }
    
    // Horizontal grid lines
    for (let y = 0; y <= canvasHeight; y += 50) {
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(canvasWidth, y)
      ctx.stroke()
    }
    
    // Section dividers
    ctx.strokeStyle = colors.border
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(0, oscilloscopeHeight)
    ctx.lineTo(canvasWidth, oscilloscopeHeight)
    ctx.stroke()
    
    ctx.beginPath()
    ctx.moveTo(0, canvasHeight - timelineHeight)
    ctx.lineTo(canvasWidth, canvasHeight - timelineHeight)
    ctx.stroke()
  }

  const drawOscilloscope = (ctx, colors) => {
    const height = oscilloscopeHeight
    const centerY = height / 2
    const vizData = audioEngine.getVisualizationData()
    
    if (!vizData) return
    
    const { timeDomain, frequency } = vizData
    
    // Draw waveform
    ctx.strokeStyle = colors.primary
    ctx.lineWidth = 2
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.beginPath()
    
    const sliceWidth = canvasWidth / timeDomain.length
    let x = 0
    
    for (let i = 0; i < timeDomain.length; i++) {
      const v = timeDomain[i] * 0.8 // amplitude
      const y = centerY + v * centerY * 0.9
      
      if (i === 0) {
        ctx.moveTo(x, y)
      } else {
        ctx.lineTo(x, y)
      }
      x += sliceWidth
    }
    
    ctx.stroke()
    
    // Draw frequency bars (spectrum analyzer)
    const barWidth = canvasWidth / frequency.length * 2
    let barX = 0
    
    for (let i = 0; i < frequency.length; i += 2) {
      const magnitude = frequency[i] / 255
      const barHeight = magnitude * (height * 0.4)
      
      const hue = 200 + magnitude * 60 // cyan to blue
      ctx.fillStyle = `hsl(${hue}, 80%, ${50 + magnitude * 30}%)`
      
      ctx.fillRect(
        barX,
        centerY - barHeight / 2,
        Math.max(1, barWidth - 1),
        barHeight
      )
      
      barX += barWidth
    }
    
    // Current speaker indicator
    if (currentSegment && currentSegment.speaker !== 'Silence') {
      const speakerColor = getSpeakerColor(currentSegment.speaker)
      ctx.fillStyle = speakerColor
      ctx.font = '600 14px Inter, sans-serif'
      ctx.textAlign = 'left'
      ctx.fillText(`🎙️ ${currentSegment.speaker}`, 16, 30)
      
      // Confidence indicator
      if (currentSegment.confidence) {
        const confPct = Math.round(currentSegment.confidence * 100)
        ctx.fillStyle = colors.textSecondary
        ctx.font = '400 12px Inter, sans-serif'
        ctx.fillText(`Confidence: ${confPct}%`, 16, 50)
      }
    } else if (currentFeatures) {
      // Show audio level when no speaker
      const level = Math.min((currentFeatures.db + 100) / 80, 1)
      ctx.fillStyle = level > 0.1 ? colors.warning : colors.textMuted
      ctx.font = '600 14px Inter, sans-serif'
      ctx.fillText(level > 0.1 ? '🎤 Detecting speech...' : '🔇 Silence', 16, 30)
      
      // Level meter
      const meterWidth = 150
      const meterHeight = 8
      const meterX = 16
      const meterY = 55
      
      ctx.fillStyle = colors.border
      ctx.fillRect(meterX, meterY, meterWidth, meterHeight)
      
      ctx.fillStyle = level > 0.1 ? colors.warning : colors.success
      ctx.fillRect(meterX, meterY, meterWidth * level, meterHeight)
    }
    
    // Recording state indicator
    if (recordingState === 'recording') {
      const pulse = (Math.sin(performance.now() / 200) + 1) / 2
      ctx.fillStyle = `rgba(239, 68, 68, ${0.3 + pulse * 0.3})`
      ctx.beginPath()
      ctx.arc(canvasWidth - 30, 30, 8 + pulse * 4, 0, Math.PI * 2)
      ctx.fill()
      
      ctx.fillStyle = colors.danger
      ctx.font = '600 12px Inter, sans-serif'
      ctx.textAlign = 'right'
      ctx.fillText('● REC', canvasWidth - 50, 35)
    }
  }

  const drawTimeline = (ctx, colors) => {
    const y = canvasHeight - timelineHeight
    const height = timelineHeight
    
    // Timeline background
    ctx.fillStyle = colors.surface
    ctx.fillRect(0, y, canvasWidth, height)
    
    // Time ruler
    ctx.fillStyle = colors.textMuted
    ctx.font = '400 10px JetBrains Mono, monospace'
    ctx.textAlign = 'center'
    
    const timeRange = timelineSegmentsRef.current.length > 0 
      ? timelineSegmentsRef.current[timelineSegmentsRef.current.length - 1].endTime - (timelineStartTimeRef.current || 0)
      : 60000 // default 1 minute
    
    const pixelsPerMs = canvasWidth / Math.max(timeRange, 1000)
    
    // Draw time markers every 30 seconds
    for (let t = 0; t <= timeRange; t += 30000) {
      const x = t * pixelsPerMs
      if (x > canvasWidth) break
      
      ctx.strokeStyle = colors.border
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x, y + height)
      ctx.stroke()
      
      const minutes = Math.floor(t / 60000)
      const seconds = Math.floor((t % 60000) / 1000)
      ctx.fillText(`${minutes}:${seconds.toString().padStart(2, '0')}`, x, y + 16)
    }
    
    // Draw segments
    for (const segment of timelineSegmentsRef.current) {
      const startX = (segment.startTime - (timelineStartTimeRef.current || segment.startTime)) * pixelsPerMs
      const endX = (segment.endTime - (timelineStartTimeRef.current || segment.startTime)) * pixelsPerMs
      const width = Math.max(VISUAL_CONSTANTS.TIMELINE_SEGMENT_MIN_WIDTH, endX - startX)
      
      if (startX > canvasWidth || endX < 0) continue
      
      const segmentColor = getSpeakerColor(segment.speaker)
      
      // Segment background
      ctx.fillStyle = segmentColor
      ctx.globalAlpha = 0.85
      ctx.fillRect(startX, y + 20, width, height - 40)
      ctx.globalAlpha = 1
      
      // Speaker label for wider segments
      if (width > 60) {
        ctx.fillStyle = '#ffffff'
        ctx.font = '500 11px Inter, sans-serif'
        ctx.textAlign = 'left'
        const label = segment.speaker.length > 12 ? segment.speaker.substring(0, 12) + '…' : segment.speaker
        ctx.fillText(label, startX + 6, y + height / 2 + 4)
      }
      
      // Highlight current segment
      if (currentSegment && segment.id === currentSegment.id) {
        ctx.strokeStyle = colors.accent
        ctx.lineWidth = 2
        ctx.strokeRect(startX, y + 20, width, height - 40)
      }
    }
    
    // Current time indicator (live)
    if (recordingState === 'recording' && timelineStartTimeRef.current) {
      const now = performance.now()
      const currentX = (now - timelineStartTimeRef.current) * pixelsPerMs
      
      if (currentX >= 0 && currentX <= canvasWidth) {
        ctx.strokeStyle = colors.accent
        ctx.lineWidth = 2
        ctx.setLineDash([6, 4])
        ctx.beginPath()
        ctx.moveTo(currentX, y)
        ctx.lineTo(currentX, y + height)
        ctx.stroke()
        ctx.setLineDash([])
        
        // Time label
        ctx.fillStyle = colors.accent
        ctx.font = '600 10px JetBrains Mono, monospace'
        ctx.textAlign = 'center'
        const elapsed = now - timelineStartTimeRef.current
        const minutes = Math.floor(elapsed / 60000)
        const seconds = Math.floor((elapsed % 60000) / 1000)
        ctx.fillText(`LIVE ${minutes}:${seconds.toString().padStart(2, '0')}`, currentX, y + 14)
      }
    }
    
    // Legend
    const legendY = y + height - 18
    let legendX = 16
    const drawnSpeakers = new Set()
    
    for (const segment of timelineSegmentsRef.current.slice(-20)) {
      if (drawnSpeakers.has(segment.speaker)) continue
      drawnSpeakers.add(segment.speaker)
      
      const color = getSpeakerColor(segment.speaker)
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.arc(legendX + 6, legendY, 5, 0, Math.PI * 2)
      ctx.fill()
      
      ctx.fillStyle = colors.text
      ctx.font = '400 10px Inter, sans-serif'
      ctx.textAlign = 'left'
      ctx.fillText(segment.speaker, legendX + 14, legendY + 3)
      
      legendX += ctx.measureText(segment.speaker).width + 24
      
      if (legendX > canvasWidth - 100) break
    }
  }

  const drawFeaturesPanel = (ctx, colors) => {
    // Feature panel on the right side of oscilloscope
    if (!currentFeatures) return
    
    const panelX = canvasWidth - 220
    const panelY = oscilloscopeHeight + 10
    const panelWidth = 210
    const panelHeight = canvasHeight - timelineHeight - oscilloscopeHeight - 20
    
    ctx.fillStyle = colors.surface
    ctx.fillRect(panelX, panelY, panelWidth, panelHeight)
    
    ctx.strokeStyle = colors.border
    ctx.lineWidth = 1
    ctx.strokeRect(panelX, panelY, panelWidth, panelHeight)
    
    ctx.fillStyle = colors.text
    ctx.font = '600 11px Inter, sans-serif'
    ctx.textAlign = 'left'
    ctx.fillText('LIVE ACOUSTIC FEATURES', panelX + 12, panelY + 20)
    
    const features = [
      { label: 'Pitch (F0)', value: `${Math.round(currentFeatures.pitch)} Hz`, key: 'pitch' },
      { label: 'Spectral Centroid', value: `${Math.round(currentFeatures.spectralCentroid)} Hz`, key: 'centroid' },
      { label: 'Spectral Rolloff', value: `${Math.round(currentFeatures.spectralRolloff)} Hz`, key: 'rolloff' },
      { label: 'Level', value: `${currentFeatures.db.toFixed(1)} dB`, key: 'db' },
      { label: 'Zero Crossing Rate', value: `${(currentFeatures.zcr * 100).toFixed(1)}%`, key: 'zcr' },
      { label: 'Pitch Confidence', value: `${(currentFeatures.pitchConfidence * 100).toFixed(0)}%`, key: 'pitchConf' }
    ]
    
    features.forEach((f, i) => {
          const y = panelY + 40 + i * 28
          ctx.fillStyle = colors.textMuted
          ctx.font = '400 10px Inter, sans-serif'
          ctx.fillText(f.label, panelX + 12, y)

          ctx.fillStyle = colors.text
          ctx.font = '500 11px JetBrains Mono, monospace'
          ctx.fillText(f.value, panelX + 12, y + 16)

          // Mini bars for visual feedback
          if (f.key === 'db') {
            const level = Math.min((currentFeatures.db + 100) / 80, 1)
            ctx.fillStyle = colors.border
            ctx.fillRect(panelX + 12, y + 18, 180, 4)
            ctx.fillStyle = level > 0.1 ? colors.warning : colors.success
            ctx.fillRect(panelX + 12, y + 18, 180 * level, 4)
          }
        })
      }

      // Draw expanded spectrum analyzer (waterfall) when recording
      const drawExpandedSpectrum = (ctx, colors) => {
        // Respect adaptive settings - disable waterfall on mobile/simplified mode
        if (!adaptiveSettings.enableWaterfall || !showExpandedSpectrum || spectrumHistory.length === 0) return

        // Scale spectrum height for mobile
        const spectrumHeight = adaptiveSettings.simplifiedMode ? 120 : 180
        const y = canvasHeight - timelineHeight - spectrumHeight - 10
        const width = canvasWidth - 20
        const x = 10

        // Background
        ctx.fillStyle = colors.surface
        ctx.fillRect(x, y, width, spectrumHeight)
        ctx.strokeStyle = colors.border
        ctx.lineWidth = 1
        ctx.strokeRect(x, y, width, spectrumHeight)

        // Title
        ctx.fillStyle = colors.text
        ctx.font = adaptiveSettings.simplifiedMode ? '500 10px Inter, sans-serif' : '600 12px Inter, sans-serif'
        ctx.textAlign = 'left'
        ctx.fillText('🎵 SPECTRUM WATERFALL (Live)', x + 12, y + 20)

        // Frequency axis labels
        ctx.fillStyle = colors.textMuted
        ctx.font = adaptiveSettings.simplifiedMode ? '400 8px JetBrains Mono, monospace' : '400 9px JetBrains Mono, monospace'
        ctx.textAlign = 'center'
        for (let i = 0; i <= 4; i++) {
          const freq = (i / 4) * 12000 // 0-12kHz
          const fx = x + 10 + (i / 4) * (width - 20)
          ctx.fillText(`${Math.round(freq / 1000)}k`, fx, y + spectrumHeight - 5)
        }

        // Draw waterfall (spectrum history as heatmap)
        // Use adaptive history length
        const historyToShow = spectrumHistory.slice(-adaptiveSettings.spectrumHistoryLength)
        const barWidth = width / 128 // frequency bins
        const rowHeight = (spectrumHeight - 30) / Math.max(historyToShow.length, 1)

        for (let row = 0; row < historyToShow.length; row++) {
          const freqData = historyToShow[row]
          if (!freqData) continue

          const rowY = y + spectrumHeight - 10 - row * rowHeight

          for (let i = 0; i < freqData.length; i += 2) {
            const magnitude = freqData[i] / 255
            if (magnitude < 0.02) continue

            const hue = 240 - magnitude * 240 // blue (low) -> red (high)
            ctx.fillStyle = `hsl(${hue}, 80%, ${30 + magnitude * 50}%)`
            ctx.fillRect(
              x + 10 + i * (barWidth / 2),
              rowY,
              Math.max(1, barWidth / 2),
              rowHeight
            )
          }
        }

        // Current spectrum line overlay (top row)
        if (historyToShow.length > 0) {
          const currentFreq = historyToShow[historyToShow.length - 1]
          ctx.strokeStyle = colors.primary
          ctx.lineWidth = adaptiveSettings.simplifiedMode ? 1.5 : 2
          ctx.beginPath()
          for (let i = 0; i < currentFreq.length; i += 2) {
            const magnitude = currentFreq[i] / 255
            const h = magnitude * (spectrumHeight - 40)
            const fx = x + 10 + i * (barWidth / 2)
            const fy = y + spectrumHeight - 10 - h
            if (i === 0) ctx.moveTo(fx, fy)
            else ctx.lineTo(fx, fy)
          }
          ctx.stroke()
        }

        // Recording indicator
        const pulse = (Math.sin(performance.now() / 150) + 1) / 2
        ctx.fillStyle = `rgba(239, 68, 68, ${0.5 + pulse * 0.5})`
        ctx.beginPath()
        ctx.arc(canvasWidth - 30, y + 20, adaptiveSettings.simplifiedMode ? 8 : 10 + pulse * 6, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = colors.danger
        ctx.font = adaptiveSettings.simplifiedMode ? '600 11px Inter, sans-serif' : '700 14px Inter, sans-serif'
        ctx.textAlign = 'right'
        ctx.fillText('● RECORDING', canvasWidth - 50, y + 25)
      }

      const render = useCallback(() => {
        const canvas = canvasRef.current
        if (!canvas) return

        const ctx = canvas.getContext('2d')
        if (!ctx) return

        const colors = getColors()

        // Clear and draw
        drawBackground(ctx, colors)
        drawOscilloscope(ctx, colors)
        drawTimeline(ctx, colors)
        drawFeaturesPanel(ctx, colors)
        drawExpandedSpectrum(ctx, colors) // NEW: expanded spectrum when recording

        // Schedule next frame with adaptive frame rate
        const frameInterval = 1000 / adaptiveSettings.frameRateTarget
        const now = performance.now()
        if (now - lastTimeRef.current >= frameInterval) {
          lastTimeRef.current = now
          animationRef.current = requestAnimationFrame(render)
        } else {
          animationRef.current = requestAnimationFrame(render)
        }
      }, [showExpandedSpectrum, spectrumHistory, adaptiveSettings.frameRateTarget, adaptiveSettings.simplifiedMode])

  // Initialize canvas
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    
    // Set canvas resolution
    canvas.width = canvasWidth
    canvas.height = canvasHeight
    
    // Start render loop
    animationRef.current = requestAnimationFrame(render)
    
    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current)
      }
    }
  }, [render])

  // Handle resize
  useEffect(() => {
    const handleResize = () => {
      // Canvas internal resolution stays fixed, CSS handles scaling
    }
    
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [])

  return (
    <div className="visualizer-container" role="img" aria-label="Real-time audio visualization and meeting timeline">
      <canvas
        ref={canvasRef}
        className="visualizer-canvas"
        width={canvasWidth}
        height={canvasHeight}
        style={{
          width: '100%',
          height: '100%',
          imageRendering: 'auto'
        }}
        aria-hidden="true"
      />
      
      {/* Overlay labels */}
      <div className="visualizer-overlay" style={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        pointerEvents: 'none',
        display: 'flex',
        flexDirection: 'column',
        fontFamily: 'var(--font-sans)'
      }}>
        <div style={{
          padding: '12px 16px',
          display: 'flex',
          justifyContent: 'space-between',
          fontSize: '0.7rem',
          fontWeight: 600,
          textTransform: 'uppercase',
          letterSpacing: '0.05em',
          color: 'var(--text-muted)',
          background: 'linear-gradient(180deg, var(--surface) 0%, transparent 100%)',
          borderBottom: '1px solid var(--border)'
        }}>
          <span>📊 Live Oscilloscope & Spectrum</span>
          <span>{recordingState === 'recording' ? '● LIVE' : recordingState === 'enrolling' ? '◎ ENROLLING' : '○ IDLE'}</span>
        </div>
        
        <div style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column'
        }}>
          <div style={{
            height: `${(oscilloscopeHeight / canvasHeight) * 100}%`,
            borderBottom: '2px solid var(--border)',
            position: 'relative'
          }}>
            {currentSegment && currentSegment.speaker !== 'Silence' && (
              <div style={{
                position: 'absolute',
                top: '12px',
                left: '16px',
                background: getSpeakerColor(currentSegment.speaker),
                color: 'white',
                padding: '4px 10px',
                borderRadius: '999px',
                fontSize: '0.7rem',
                fontWeight: 600,
                textTransform: 'uppercase',
                letterSpacing: '0.03em',
                boxShadow: 'var(--shadow)',
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}>
                <span style={{
                  width: '8px',
                  height: '8px',
                  background: 'white',
                  borderRadius: '50%',
                  animation: 'pulse 1s infinite'
                }}></span>
                {currentSegment.speaker}
                {currentSegment.confidence && (
                  <span style={{ fontSize: '0.65rem', opacity: 0.9 }}>
                    {Math.round(currentSegment.confidence * 100)}%
                  </span>
                )}
              </div>
            )}
          </div>
          
          <div style={{
            height: `${((canvasHeight - timelineHeight - oscilloscopeHeight) / canvasHeight) * 100}%`,
            borderBottom: '2px solid var(--border)',
            position: 'relative',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--text-muted)',
            fontSize: '0.8125rem'
          }}>
            <span>ACOUSTIC FEATURES PANEL</span>
          </div>
          
          <div style={{
            height: `${(timelineHeight / canvasHeight) * 100}%`,
            position: 'relative'
          }}>
            <div style={{
              position: 'absolute',
              top: '8px',
              left: '16px',
              fontSize: '0.7rem',
              fontWeight: 600,
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
              color: 'var(--text-muted)',
              display: 'flex',
              alignItems: 'center',
              gap: '8px'
            }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--text-muted)' }}>
                <line x1="18" y1="20" x2="18" y2="10" />
                <line x1="12" y1="20" x2="12" y2="4" />
                <line x1="6" y1="20" x2="6" y2="14" />
              </svg>
              Meeting Timeline
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default VisualizerCanvas