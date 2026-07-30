import React, { useRef, useEffect, useState, useCallback } from 'react'
import { XIcon, PlayIcon, PauseIcon, VolumeIcon, VolumeXIcon, SkipBackIcon, SkipForwardIcon } from './Icons'

function PlaybackModal({ theme, audioUrl, segments, speakers, highlightId, onTimeUpdate, onClose }) {
  const audioRef = useRef(null)
  const canvasRef = useRef(null)
  const animationRef = useRef(null)
  const [isPlaying, setIsPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [volume, setVolume] = useState(1)
  const [isMuted, setIsMuted] = useState(false)
  
  const getSpeakerColor = (speakerName) => {
    const speaker = speakers.find(s => s.name === speakerName)
    if (speaker) return speaker.color
    if (speakerName === 'Silence') return 'var(--silence)'
    if (speakerName === 'Unknown Speaker') return 'var(--unknown)'
    return 'var(--speaker-0)'
  }

  // Initialize audio
  useEffect(() => {
    if (audioUrl && audioRef.current) {
      audioRef.current.src = audioUrl
      audioRef.current.load()
    }
  }, [audioUrl])

  // Audio event handlers
  const handleLoadedMetadata = () => {
    if (audioRef.current) {
      setDuration(audioRef.current.duration)
    }
  }

  const handleTimeUpdate = () => {
    if (audioRef.current) {
      const time = audioRef.current.currentTime
      setCurrentTime(time)
      onTimeUpdate(time)
    }
  }

  const handleEnded = () => {
    setIsPlaying(false)
    setCurrentTime(0)
    onTimeUpdate(0)
  }

  const handlePlayPause = () => {
    if (!audioRef.current) return
    
    if (isPlaying) {
      audioRef.current.pause()
    } else {
      audioRef.current.play()
    }
    setIsPlaying(!isPlaying)
  }

  const handleSeek = (e) => {
    if (!audioRef.current) return
    const rect = e.currentTarget.getBoundingClientRect()
    const percent = (e.clientX - rect.left) / rect.width
    const newTime = percent * duration
    audioRef.current.currentTime = newTime
    setCurrentTime(newTime)
    onTimeUpdate(newTime)
  }

  const handleVolumeChange = (e) => {
    const newVolume = parseFloat(e.target.value)
    setVolume(newVolume)
    if (audioRef.current) {
      audioRef.current.volume = newVolume
      audioRef.current.muted = false
    }
    setIsMuted(false)
  }

  const handleMuteToggle = () => {
    if (audioRef.current) {
      audioRef.current.muted = !isMuted
    }
    setIsMuted(!isMuted)
  }

  const handleSkip = (seconds) => {
    if (!audioRef.current) return
    const newTime = Math.max(0, Math.min(duration, currentTime + seconds))
    audioRef.current.currentTime = newTime
    setCurrentTime(newTime)
    onTimeUpdate(newTime)
  }

  // Draw timeline on canvas
  const drawTimeline = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    
    const width = canvas.width
    const height = canvas.height
    
    // Clear
    ctx.fillStyle = 'var(--bg)'
    ctx.fillRect(0, 0, width, height)
    
    if (segments.length === 0) return
    
    const totalDuration = segments[segments.length - 1].endTime - segments[0].startTime
    const startTime = segments[0].startTime
    
    // Draw segments
    for (const segment of segments) {
      const x = ((segment.startTime - startTime) / totalDuration) * width
      const w = Math.max(2, ((segment.endTime - segment.startTime) / totalDuration) * width)
      
      if (x + w < 0 || x > width) continue
      
      const color = getSpeakerColor(segment.speaker)
      ctx.fillStyle = color
      ctx.globalAlpha = segment.id === highlightId ? 1 : 0.7
      ctx.fillRect(x, 10, w, height - 20)
      ctx.globalAlpha = 1
      
      // Highlight active segment
      if (segment.id === highlightId) {
        ctx.strokeStyle = 'var(--accent)'
        ctx.lineWidth = 3
        ctx.strokeRect(x, 10, w, height - 20)
      }
    }
    
    // Current time indicator
    const progress = duration > 0 ? currentTime / duration : 0
    const indicatorX = progress * width
    
    ctx.strokeStyle = 'var(--accent)'
    ctx.lineWidth = 2
    ctx.setLineDash([8, 4])
    ctx.beginPath()
    ctx.moveTo(indicatorX, 0)
    ctx.lineTo(indicatorX, height)
    ctx.stroke()
    ctx.setLineDash([])
    
    // Time markers
    ctx.fillStyle = 'var(--text-muted)'
    ctx.font = '400 10px JetBrains Mono, monospace'
    ctx.textAlign = 'center'
    
    for (let t = 0; t <= duration; t += 30) {
      const x = (t / duration) * width
      ctx.beginPath()
      ctx.moveTo(x, height - 5)
      ctx.lineTo(x, height)
      ctx.stroke()
      
      if (t % 60 === 0) {
        const mins = Math.floor(t / 60)
        const secs = Math.floor(t % 60)
        ctx.fillText(`${mins}:${secs.toString().padStart(2, '0')}`, x, height - 8)
      }
    }
  }, [segments, highlightId, currentTime, duration])

  // Draw timeline on mount and updates
  useEffect(() => {
    drawTimeline()
  }, [drawTimeline])

  // Canvas resize
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    
    const resize = () => {
      const rect = canvas.parentElement.getBoundingClientRect()
      canvas.width = rect.width
      canvas.height = 180
      drawTimeline()
    }
    
    resize()
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [drawTimeline])

  const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60)
    const secs = Math.floor(seconds % 60)
    return `${mins}:${secs.toString().padStart(2, '0')}`
  }

  return (
    <>
      <div className="panel-overlay" onClick={onClose} aria-hidden="true" />
      <div className="playback-modal" role="dialog" aria-modal="true" aria-labelledby="playback-title">
        <div className="panel-header">
          <h2 id="playback-title" className="panel-title">Playback Recording</h2>
          <button className="panel-close" onClick={onClose} aria-label="Close playback">
            <XIcon size={18} />
          </button>
        </div>
        
        <div className="playback-timeline">
          <canvas
            ref={canvasRef}
            className="playback-timeline-canvas"
            aria-label="Meeting timeline with speaker segments"
          />
          
          {/* Segment details */}
          {highlightId && (
            <div style={{ marginTop: '16px', padding: '16px', background: 'var(--surface-hover)', borderRadius: 'var(--radius)', border: '1px solid var(--border)' }}>
              <h3 style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--text)', marginBottom: '8px' }}>Active Segment</h3>
              {segments.map(s => {
                if (s.id !== highlightId) return null
                const color = getSpeakerColor(s.speaker)
                return (
                  <div key={s.id} style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center' }}>
                    <span style={{ background: `${color}20`, color, padding: '4px 10px', borderRadius: '999px', fontSize: '0.7rem', fontWeight: 600, border: `1px solid ${color}40` }}>
                      {s.speaker}
                    </span>
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                      {formatTime((s.startTime - segments[0].startTime) / 1000)} - {formatTime((s.endTime - segments[0].startTime) / 1000)}
                    </span>
                    <span style={{ fontSize: '0.8125rem', color: 'var(--text)' }}>{s.text || '— No transcript —'}</span>
                  </div>
                )
              })}
            </div>
          )}
        </div>
        
        <div className="playback-controls">
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flex: 1 }}>
            <button
              className="playback-btn"
              onClick={() => handleSkip(-10)}
              aria-label="Rewind 10 seconds"
              title="Rewind 10s"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polygon points="19 20 9 12 19 4 19 20" />
                <line x1="5" y1="19" x2="5" y2="5" />
              </svg>
            </button>
            
            <button
              className="playback-btn primary"
              onClick={handlePlayPause}
              aria-label={isPlaying ? 'Pause playback' : 'Play playback'}
            >
              {isPlaying ? <PauseIcon size={24} /> : <PlayIcon size={24} />}
            </button>
            
            <button
              className="playback-btn"
              onClick={() => handleSkip(10)}
              aria-label="Forward 10 seconds"
              title="Forward 10s"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polygon points="5 4 15 12 5 20 5 4" />
                <line x1="19" y1="5" x2="19" y2="19" />
              </svg>
            </button>
          </div>
          
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <span className="playback-time">{formatTime(currentTime)} / {formatTime(duration)}</span>
            
            <button
              className="playback-btn"
              onClick={handleMuteToggle}
              aria-label={isMuted ? 'Unmute' : 'Mute'}
              style={{ width: '40px', height: '40px' }}
            >
              {isMuted ? <VolumeXIcon size={18} /> : <VolumeIcon size={18} />}
            </button>
            
            <input
              type="range"
              className="playback-volume"
              min="0"
              max="1"
              step="0.05"
              value={isMuted ? 0 : volume}
              onChange={handleVolumeChange}
              aria-label="Volume"
              disabled={isMuted}
            />
          </div>
        </div>
        
        <audio
          ref={audioRef}
          onLoadedMetadata={handleLoadedMetadata}
          onTimeUpdate={handleTimeUpdate}
          onEnded={handleEnded}
          preload="metadata"
        />
      </div>
    </>
  )
}

export default PlaybackModal