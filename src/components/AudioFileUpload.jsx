import React, { useRef, useState, useCallback } from 'react'
import { MicIcon, UploadIcon, XIcon, FileIcon, PlayIcon, PauseIcon, VolumeIcon, VolumeXIcon } from './Icons'

function AudioFileUpload({ 
  theme, 
  onFileLoad, 
  onClose, 
  isProcessing,
  supportedFormats = ['audio/wav', 'audio/mp3', 'audio/mpeg', 'audio/webm', 'audio/ogg', 'audio/m4a', 'audio/flac', 'audio/x-m4a', 'audio/aac', 'video/mp4', 'video/webm', 'video/ogg', 'video/quicktime']
}) {
  const fileInputRef = useRef(null)
  const [dragActive, setDragActive] = useState(false)
  const [selectedFile, setSelectedFile] = useState(null)
  const [fileInfo, setFileInfo] = useState(null)
  const [error, setError] = useState(null)

  const validateFile = useCallback((file) => {
    if (!file) return false
    
    // Check file type
    const isValidType = supportedFormats.some(fmt => 
      file.type === fmt || file.name.toLowerCase().endsWith(fmt.replace('audio/', '.'))
    )
    
    if (!isValidType) {
      setError(`Unsupported format. Please use: WAV, MP3, MP4, WebM, OGG, M4A, AAC, or FLAC`)
      return false
    }
    
    // Check file size (max 100MB)
    if (file.size > 100 * 1024 * 1024) {
      setError('File too large. Maximum size is 100MB.')
      return false
    }
    
    setError(null)
    return true
  }, [supportedFormats])

  const handleFileSelect = useCallback((file) => {
    if (!validateFile(file)) return
    
    setSelectedFile(file)
    setFileInfo({
      name: file.name,
      size: formatFileSize(file.size),
      type: file.type || 'audio/unknown'
    })
  }, [validateFile])

  const handleDragOver = useCallback((e) => {
    e.preventDefault()
    e.stopPropagation()
    setDragActive(true)
  }, [])

  const handleDragLeave = useCallback((e) => {
    e.preventDefault()
    e.stopPropagation()
    setDragActive(false)
  }, [])

  const handleDrop = useCallback((e) => {
    e.preventDefault()
    e.stopPropagation()
    setDragActive(false)
    
    const file = e.dataTransfer.files[0]
    if (file) handleFileSelect(file)
  }, [handleFileSelect])

  const handleInputChange = useCallback((e) => {
    const file = e.target.files[0]
    if (file) handleFileSelect(file)
  }, [handleFileSelect])

  const handleProcess = useCallback(async () => {
    if (!selectedFile) return
    
    try {
      setError(null)
      onFileLoad(selectedFile)
    } catch (err) {
      setError('Failed to process file')
    }
  }, [selectedFile, onFileLoad])

  const handleRemove = useCallback(() => {
    setSelectedFile(null)
    setFileInfo(null)
    setError(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }, [])

  const formatFileSize = (bytes) => {
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  }

  const formatDuration = (seconds) => {
    const mins = Math.floor(seconds / 60)
    const secs = Math.floor(seconds % 60)
    return `${mins}:${secs.toString().padStart(2, '0')}`
  }

  return (
    <div className="audio-upload-overlay" role="dialog" aria-modal="true" aria-labelledby="upload-title">
      <div className="audio-upload-card" onDragOver={handleDragOver} onDragLeave={handleDragLeave} onDrop={handleDrop}>
        <button 
          className="audio-upload-close" 
          onClick={onClose}
          aria-label="Close upload dialog"
          disabled={isProcessing}
        >
          <XIcon size={20} />
        </button>
        
        <div className="audio-upload-header">
          <div className="audio-upload-icon">
            <UploadIcon size={48} />
          </div>
          <h2 id="upload-title">Upload Meeting Recording</h2>
          <p className="audio-upload-description">
            No microphone? Upload an audio file for speaker diarization and transcription.
          </p>
        </div>
        
        {!selectedFile ? (
          <div 
            className={`audio-upload-dropzone ${dragActive ? 'active' : ''}`}
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInputRef.current?.click() }}}
            tabIndex={0}
            role="button"
            aria-label="Select audio file"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept={supportedFormats.join(',')}
              onChange={handleInputChange}
              style={{ display: 'none' }}
              disabled={isProcessing}
            />
            
            <FileIcon size={48} style={{ marginBottom: '16px', opacity: 0.6 }} />
            <p className="dropzone-text">
              <strong>Drag & drop</strong> or <strong>click to select</strong> an audio/video file
            </p>
            <p className="dropzone-formats">
              Supported: WAV, MP3, MP4, WebM, OGG, M4A, AAC, FLAC (max 100MB)
            </p>
          </div>
        ) : (
          <div className="audio-upload-file-info">
            <div className="file-info-main">
              <FileIcon size={32} style={{ color: 'var(--primary)' }} />
              <div className="file-details">
                <h3>{fileInfo.name}</h3>
                <div className="file-meta">
                  <span>{fileInfo.size}</span>
                  <span>•</span>
                  <span>{fileInfo.type}</span>
                </div>
              </div>
            </div>
            
            <div className="audio-upload-preview">
              <AudioPreview file={selectedFile} />
            </div>
            
            {error && (
              <div className="audio-upload-error" style={{ color: 'var(--danger)' }}>
                {error}
              </div>
            )}
            
            <div className="audio-upload-actions">
              <button 
                className="btn secondary" 
                onClick={handleRemove}
                disabled={isProcessing}
              >
                <XIcon size={14} /> Change File
              </button>
              <button 
                className="btn primary" 
                onClick={handleProcess}
                disabled={isProcessing}
              >
                {isProcessing ? (
                  <>
                    <svg className="spin" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <circle cx="12" cy="12" r="10" strokeOpacity="0.25" />
                      <path d="M12 2a10 10 0 0 1 10 10" strokeOpacity="1" strokeLinecap="round" />
                    </svg>
                    Processing...
                  </>
                ) : (
                  <>
                    <PlayIcon size={14} /> Process & Analyze
                  </>
                )}
              </button>
            </div>
          </div>
        )}
        
        <div className="audio-upload-note">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="10" />
            <path d="M12 16v-4" />
            <path d="M12 8h.01" />
          </svg>
          <span>Your audio is processed locally for speaker diarization. Audio is also sent to the transcription backend for speech-to-text conversion.</span>
        </div>
      </div>
    </div>
  )
}

function AudioPreview({ file }) {
  const audioRef = useRef(null)
  const [isPlaying, setIsPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [volume, setVolume] = useState(1)
  const [isMuted, setIsMuted] = useState(false)
  const [url, setUrl] = useState(null)

  useEffect(() => {
    if (file) {
      const objectUrl = URL.createObjectURL(file)
      setUrl(objectUrl)
      if (audioRef.current) {
        audioRef.current.src = objectUrl
        audioRef.current.load()
      }
      return () => URL.revokeObjectURL(objectUrl)
    }
  }, [file])

  const handleLoadedMetadata = () => {
    if (audioRef.current) setDuration(audioRef.current.duration)
  }

  const handleTimeUpdate = () => {
    if (audioRef.current) setCurrentTime(audioRef.current.currentTime)
  }

  const handleEnded = () => setIsPlaying(false)

  const handlePlayPause = () => {
    if (!audioRef.current) return
    if (isPlaying) audioRef.current.pause()
    else audioRef.current.play()
    setIsPlaying(!isPlaying)
  }

  const handleSeek = (e) => {
    if (!audioRef.current) return
    const rect = e.currentTarget.getBoundingClientRect()
    const percent = (e.clientX - rect.left) / rect.width
    const newTime = percent * duration
    audioRef.current.currentTime = newTime
    setCurrentTime(newTime)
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
    if (audioRef.current) audioRef.current.muted = !isMuted
    setIsMuted(!isMuted)
  }

  const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60)
    const secs = Math.floor(seconds % 60)
    return `${mins}:${secs.toString().padStart(2, '0')}`
  }

  return (
    <div className="audio-preview">
      <audio
        ref={audioRef}
        onLoadedMetadata={handleLoadedMetadata}
        onTimeUpdate={handleTimeUpdate}
        onEnded={handleEnded}
        preload="metadata"
      />
      
      <div className="audio-preview-waveform" onClick={handleSeek} role="slider" aria-label="Playback position" tabIndex={0} aria-valuemin={0} aria-valuemax={duration} aria-valuenow={currentTime}>
        <div className="waveform-progress" style={{ width: duration > 0 ? `${(currentTime / duration) * 100}%` : '0%' }} />
        <div className="waveform-playhead" style={{ left: duration > 0 ? `${(currentTime / duration) * 100}%` : '0%' }} />
      </div>
      
      <div className="audio-preview-controls">
        <button 
          className="audio-preview-btn" 
          onClick={handlePlayPause}
          aria-label={isPlaying ? 'Pause' : 'Play'}
        >
          {isPlaying ? <PauseIcon size={20} /> : <PlayIcon size={20} />}
        </button>
        
        <div className="audio-preview-time">
          <span>{formatTime(currentTime)}</span>
          <span>/</span>
          <span>{formatTime(duration)}</span>
        </div>
        
        <button 
          className="audio-preview-btn" 
          onClick={handleMuteToggle}
          aria-label={isMuted ? 'Unmute' : 'Mute'}
        >
          {isMuted ? <VolumeXIcon size={18} /> : <VolumeIcon size={18} />}
        </button>
        
        <input
          type="range"
          className="audio-preview-volume"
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
  )
}

export default AudioFileUpload