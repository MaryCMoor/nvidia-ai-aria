// Main App Component
import React, { useState, useCallback, useEffect, useRef } from 'react'
import { useAudioEngine } from './hooks/useAudioEngine'
import { useWhisperTranscription } from './hooks/useWhisperTranscription'
import { VoiceSignature } from './audio/AudioProcessor'
import { VISUAL_CONSTANTS, UI_CONSTANTS } from './constants'
import { checkHealth } from './utils/whisperService'
import Sidebar from './components/Sidebar'
import Header from './components/Header'
import VisualizerCanvas from './components/VisualizerCanvas'
import TranscriptFeed from './components/TranscriptFeed'
import Controls from './components/Controls'
import CalibrationPanel from './components/CalibrationPanel'
import ExportModal from './components/ExportModal'
import PlaybackModal from './components/PlaybackModal'
import ErrorOverlay from './components/ErrorOverlay'
import MicrophonePermission from './components/MicrophonePermission'
import AudioFileUpload from './components/AudioFileUpload'
import WelcomeWalkthrough from './components/WelcomeWalkthrough'
import ThemeToggle from './components/ThemeToggle'
import SpeakerMappingModal from './components/SpeakerMappingModal'
import MeetingHistory from './components/MeetingHistory'
import MeetingDetail from './components/MeetingDetail'
import { meetingStore, generateTranscriptFromSegments } from './storage/MeetingStore'
import './App.css'

function App() {
  // UI State (triggers re-renders)
  const [theme, setTheme] = useState('dark')
  
  // Apply theme to document.documentElement for CSS variable inheritance
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
  }, [theme])
  const [speakers, setSpeakers] = useState([])
  const [segments, setSegments] = useState([])
  const [currentFeatures, setCurrentFeatures] = useState(null)
  const [currentSegment, setCurrentSegment] = useState(null)
  const [recordingState, setRecordingState] = useState('idle') // idle, ready, enrolling, recording, stopped
  const [enrollmentProgress, setEnrollmentProgress] = useState(0)
  const [enrollingSpeaker, setEnrollingSpeaker] = useState(null)
  const [newSpeakerName, setNewSpeakerName] = useState('')
  const [newSpeakerRole, setNewSpeakerRole] = useState('')
  const [showExport, setShowExport] = useState(false)
  const [showPlayback, setShowPlayback] = useState(false)
  const [playbackAudioUrl, setPlaybackAudioUrl] = useState(null)
  const [playbackSegments, setPlaybackSegments] = useState([])
  const [playbackHighlight, setPlaybackHighlight] = useState(null)
  const [error, setError] = useState(null)
  const [shareOfVoice, setShareOfVoice] = useState({ percentages: {}, totalDuration: 0 })

  // Derived state
  const hasRecording = playbackAudioUrl !== null || segments.length > 0
  const [calibration, setCalibration] = useState({
    noiseGateDb: -50,
    identificationThreshold: 0.65,
    pitchWeight: 0.3,
    timbreWeight: 0.7
  })
  const [editingSegmentId, setEditingSegmentId] = useState(null)
  const [editingText, setEditingText] = useState('')
  const [micPermissionGranted, setMicPermissionGranted] = useState(false)
  const [showMicPermission, setShowMicPermission] = useState(true)
  const [showAudioUpload, setShowAudioUpload] = useState(false)
  const [isProcessingFile, setIsProcessingFile] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [showWelcome, setShowWelcome] = useState(() => {
    return !localStorage.getItem('voiceAnalyzer_welcomeShown')
  })
  const [autoDetectMode, setAutoDetectMode] = useState(true)
  const [showSpeakerMapping, setShowSpeakerMapping] = useState(false)
  const [pendingAutoSpeakers, setPendingAutoSpeakers] = useState([])
  const [isMuted, setIsMuted] = useState(false)
  const [showCalibration, setShowCalibration] = useState(false) // Collapsed by default
  const [backendConnected, setBackendConnected] = useState(false)

  // Meeting History State
  const [selectedMeeting, setSelectedMeeting] = useState(null)

  // Whisper Transcription
  const whisper = useWhisperTranscription({
    streaming: true,
    callbacks: {
      onStreamStart: () => {
        console.log('Whisper streaming started')
      },
      onStreamEnd: () => {
        console.log('Whisper streaming ended')
      },
      onPartialResult: (text, isFinal, start, end) => {
        if (isFinal) {
          // Update segments with final transcribed text
          setSegments(prev => {
            // Find segment that matches this time range and update its text
            const updated = prev.map(s => {
              // Match by time proximity (within 0.5s)
              if (Math.abs(s.startTime - start) < 0.5 && Math.abs(s.endTime - end) < 0.5) {
                return { ...s, text, whisperConfidence: 1.0 }
              }
              return s
            })
            return updated
          })
        }
      },
    },
  })

  // Refs for high-frequency updates
  const featuresRef = useRef(null)
  const segmentRef = useRef(null)
  const animationFrameRef = useRef(null)
  const lastShareUpdateRef = useRef(0)
  const playbackAnimationRef = useRef(null)

  // Audio Engine
  const audioEngine = useAudioEngine()

  // Initialize callbacks
  useEffect(() => {
    audioEngine.setCallbacks({
      onFeatures: (features, segment) => {
        featuresRef.current = features
        if (segment) segmentRef.current = segment
        setCurrentFeatures(features)
        if (segment) setCurrentSegment(segment)
      },
      onSegment: (segment) => {
        setSegments(prev => [...prev, segment])
        setCurrentSegment(segment)
      },
      onEnrollmentProgress: (progress) => {
        setEnrollmentProgress(progress)
      },
      onEnrollmentComplete: (signature) => {
        setSpeakers(prev => {
          const existing = prev.find(s => s.id === signature.id)
          if (existing) {
            return prev.map(s => s.id === signature.id ? signature : s)
          }
          return [...prev, signature]
        })
        setEnrollingSpeaker(null)
        setEnrollmentProgress(0)
      },
      onError: (message) => {
        setError(message)
      },
      onStateChange: (state) => {
        setRecordingState(state)
      },
      onAudioData: (audioData) => {
        // Send audio to Whisper streaming (audio is at 48kHz from audio engine)
        if (whisper.sendAudio) {
          whisper.sendAudio(audioData, 48000)
        }
      },
    })
  }, [audioEngine, whisper])

  // Check backend health periodically
  useEffect(() => {
    let interval
    const checkBackend = async () => {
      try {
        const { model_loaded } = await checkHealth()
        setBackendConnected(model_loaded)
      } catch (e) {
        setBackendConnected(false)
      }
    }
    checkBackend()
    interval = setInterval(checkBackend, 30000) // Check every 30 seconds
    return () => clearInterval(interval)
  }, [])

  // Check microphone permission on mount
  useEffect(() => {
    const checkMicPermission = async () => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setMicPermissionGranted(false)
        return
      }
      
      try {
        const permission = await navigator.permissions.query({ name: 'microphone' })
        setMicPermissionGranted(permission.state === 'granted')
        
        permission.onchange = () => {
          setMicPermissionGranted(permission.state === 'granted')
        }
      } catch (e) {
        // Permissions API not supported
        setMicPermissionGranted(false)
      }
    }
    
    checkMicPermission()
  }, [])

  // Auto-prompt microphone on first load for auto-detect mode
  useEffect(() => {
    if (autoDetectMode && !micPermissionGranted && !showMicPermission) {
      // Trigger the permission prompt by attempting to access microphone
      const promptMic = async () => {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
          stream.getTracks().forEach(t => t.stop())
          setMicPermissionGranted(true)
        } catch (e) {
          // User denied or error - show the permission overlay
          setShowMicPermission(true)
        }
      }
      promptMic()
    }
  }, [autoDetectMode, micPermissionGranted, showMicPermission])

  // Load saved speakers from localStorage
  useEffect(() => {
    const saved = localStorage.getItem('voiceAnalyzer_speakers')
    if (saved) {
      try {
        const parsed = JSON.parse(saved)
        const signatures = parsed.map(s => VoiceSignature.fromJSON(s))
        setSpeakers(signatures)
        audioEngine.updateSignatures(signatures)
      } catch (e) {
        console.error('Failed to load speakers:', e)
      }
    }
  }, [audioEngine])

  // Save speakers to localStorage
  useEffect(() => {
    if (speakers.length > 0) {
      localStorage.setItem('voiceAnalyzer_speakers', JSON.stringify(speakers.map(s => s.toJSON())))
      audioEngine.updateSignatures(speakers)
    }
  }, [speakers, audioEngine])

  // Animation loop for visualization
  useEffect(() => {
    const animate = () => {
      const vizData = audioEngine.getVisualizationData()
      if (vizData) {
        // This will be consumed by the canvas component via ref
      }
      
      // Throttle share of voice updates
      const now = Date.now()
      if (now - lastShareUpdateRef.current > 1000) {
        setShareOfVoice(audioEngine.getShareOfVoice())
        lastShareUpdateRef.current = now
      }
      
      animationFrameRef.current = requestAnimationFrame(animate)
    }
    
    animationFrameRef.current = requestAnimationFrame(animate)
    
    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current)
      }
    }
  }, [audioEngine])

  // Handlers
  const handleAddSpeaker = useCallback(() => {
    if (!newSpeakerName.trim()) return
    
    const speakerColors = VISUAL_CONSTANTS.COLORS[theme].speakers
    const color = speakerColors[speakers.length % speakerColors.length]
    
    const signature = new VoiceSignature(
      newSpeakerName.trim(),
      newSpeakerRole.trim(),
      color
    )
    
    setSpeakers(prev => [...prev, signature])
    setNewSpeakerName('')
    setNewSpeakerRole('')
  }, [newSpeakerName, newSpeakerRole, speakers.length, theme])

  const handleEnrollSpeaker = useCallback((speaker) => {
    if (!micPermissionGranted) {
      setShowAudioUpload(true)
      setError('Microphone not available. Please upload a recording or allow microphone access.')
      return
    }
    
    // Start microphone first (sets up audio context, analyser, and media stream)
    audioEngine.startMicrophone().then(micStarted => {
      if (micStarted) {
        setEnrollingSpeaker(speaker)
        audioEngine.startEnrollment(speaker)
      } else {
        setError('Failed to start microphone. Please check permissions and try again.')
      }
    })
  }, [audioEngine, micPermissionGranted])

  const handleStartRecording = useCallback(async () => {
      if (!micPermissionGranted) {
        setShowAudioUpload(true)
        setError('Microphone not available. Please upload a recording or allow microphone access.')
        return
      }

      // In auto-detect mode, we don't need pre-enrolled speakers
      if (!autoDetectMode) {
        if (speakers.length === 0) {
          setError('Please add and enroll at least one speaker before recording')
          return
        }

        const hasEnrolled = speakers.some(s => s.enrollments.length > 0)
        if (!hasEnrolled) {
          setError('Please enroll at least one speaker before recording')
          return
        }
      }

      // Start microphone first (sets up audio context, analyser, and media stream)
      const micStarted = await audioEngine.startMicrophone()
      if (!micStarted) {
        setError('Failed to start microphone. Please check permissions and try again.')
        return
      }

      await audioEngine.startAudioRecording()
      audioEngine.startRecording(speakers, calibration, autoDetectMode)
      setSegments([])

      // Start streaming transcription
      if (whisper.startStreaming) {
        whisper.startStreaming()
      }
    }, [speakers, calibration, audioEngine, micPermissionGranted, autoDetectMode, whisper])

  const handleStopRecording = useCallback(async () => {
    const finalSegments = audioEngine.stopRecording()
    const audioBlob = await audioEngine.stopAudioRecording()
    
    // Stop the microphone to actually stop recording
    audioEngine.stopMicrophone?.()
    
    let audioUrl = null
    if (audioBlob) {
      audioUrl = audioEngine.createAudioUrl()
      setPlaybackAudioUrl(audioUrl)
      setPlaybackSegments(finalSegments)
    }
    
    setSegments(finalSegments)
    
    // Save meeting to history
    if (finalSegments.length > 0 || audioBlob) {
      const transcript = generateTranscriptFromSegments(finalSegments, speakers)
      const duration = finalSegments.length > 0 
        ? finalSegments[finalSegments.length - 1].endTime - finalSegments[0].startTime 
        : 0
      
      const meetingData = {
        name: `Meeting ${new Date().toLocaleString()}`,
        createdAt: Date.now(),
        duration,
        segments: finalSegments,
        speakers: speakers.map(s => ({ id: s.id, name: s.name, role: s.role, color: s.color, enrollments: s.enrollments })),
        audioBlob,
        audioUrl,
        transcript,
        summary: '',
        notes: '',
        tags: [],
        shareOfVoice: audioEngine.getShareOfVoice(),
        calibration,
        autoDetectMode
      }
      
      const savedMeeting = meetingStore.saveMeeting(meetingData)
      console.log('Meeting saved:', savedMeeting.id)
      
      // Navigate to the meeting detail dashboard
      setSelectedMeeting(savedMeeting)
    }
    
    // If auto-detect mode was used, get detected speakers and show mapping modal
    if (autoDetectMode) {
      const autoSpeakers = audioEngine.getAutoSpeakers?.() || []
      if (autoSpeakers.length > 0) {
        setPendingAutoSpeakers(autoSpeakers)
        setShowSpeakerMapping(true)
      }
    }

    // Stop streaming transcription
    if (whisper.stopStreaming) {
      whisper.stopStreaming()
    }

    // Also run batch transcription as fallback/cleanup for full recording
    if (audioBlob && whisper.transcribe) {
      whisper.transcribe(audioBlob).catch(err => {
        console.error('Batch transcription failed:', err)
        setError(`Transcription failed: ${err.message}`)
      })
    }
  }, [audioEngine, autoDetectMode, speakers, calibration, whisper])

  const handleDeleteSpeaker = useCallback((id) => {
    setSpeakers(prev => prev.filter(s => s.id !== id))
  }, [])

  const handleUpdateCalibration = useCallback((key, value) => {
    setCalibration(prev => ({ ...prev, [key]: value }))
    audioEngine.updateDiarizationOptions({ [key]: value })
  }, [audioEngine])

  const handleExport = useCallback(() => {
    const exportData = {
      metadata: {
        exportedAt: new Date().toISOString(),
        speakers: speakers.map(s => ({ id: s.id, name: s.name, role: s.role, color: s.color })),
        calibration,
        shareOfVoice
      },
      segments: segments.map(s => ({
        id: s.id,
        speaker: s.speaker,
        speakerId: s.speakerId,
        startTime: s.startTime,
        startTimestamp: s.startTimestamp,
        endTime: s.endTime,
        endTimestamp: s.endTimestamp,
        text: s.text || '',
        confidence: s.confidence
      }))
    }
    
    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `meeting-diarization-${Date.now()}.json`
    a.click()
    URL.revokeObjectURL(url)
  }, [speakers, segments, calibration, shareOfVoice])

  // Export recorded audio as WebM/Opus file (browser-native format)
  const handleExportAudio = useCallback(() => {
    const audioBlob = audioEngine.getAudioBlob()
    if (!audioBlob) {
      alert('No audio recording available to export')
      return
    }
    
    const url = URL.createObjectURL(audioBlob)
    const a = document.createElement('a')
    a.href = url
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-')
    a.download = `meeting-recording-${timestamp}.webm`
    a.click()
    URL.revokeObjectURL(url)
  }, [audioEngine])

  const handleOpenPlayback = useCallback(() => {
    if (playbackAudioUrl && playbackSegments.length > 0) {
      setShowPlayback(true)
    }
  }, [playbackAudioUrl, playbackSegments])

  const handleSegmentEdit = useCallback((segmentId, text) => {
    setEditingSegmentId(segmentId)
    setEditingText(text)
  }, [])

  const handleSegmentSave = useCallback((segmentId) => {
    setSegments(prev => prev.map(s => 
      s.id === segmentId ? { ...s, text: editingText } : s
    ))
    setEditingSegmentId(null)
    setEditingText('')
  }, [editingText])

  const handleSegmentCancel = useCallback(() => {
    setEditingSegmentId(null)
    setEditingText('')
  }, [])

  const handleMuteToggle = useCallback(() => {
    setIsMuted(prev => !prev)
  }, [])

  const handlePlaybackTimeUpdate = useCallback((currentTime) => {
    // Find active segment
    const activeSegment = playbackSegments.find(s => 
      currentTime * 1000 >= s.startTime && currentTime * 1000 <= s.endTime
    )
    setPlaybackHighlight(activeSegment?.id || null)
  }, [playbackSegments])

  const handleThemeToggle = useCallback(() => {
    setTheme(prev => prev === 'dark' ? 'light' : 'dark')
  }, [])

  const handleCloseError = useCallback(() => {
    setError(null)
  }, [])

  // Audio file processing
  const handleAudioFileLoad = useCallback(async (file) => {
    setIsProcessingFile(true)
    setShowAudioUpload(false)
    
    try {
      // Create audio context for processing
      const AudioContext = window.AudioContext || window.webkitAudioContext
      const audioContext = new AudioContext({ sampleRate: 48000 })
      
      // Decode audio file
      const arrayBuffer = await file.arrayBuffer()
      const audioBuffer = await audioContext.decodeAudioData(arrayBuffer)
      
      // Initialize audio engine if needed
      await audioEngine.initializeAudio()
      
      // Create offline processing
      const offlineContext = new OfflineAudioContext(
        1,
        audioBuffer.duration * audioContext.sampleRate,
        audioContext.sampleRate
      )
      
      const source = offlineContext.createBufferSource()
      source.buffer = audioBuffer
      source.connect(offlineContext.destination)
      source.start(0)
      
      // Render audio to get the processed buffer
      const renderedBuffer = await offlineContext.startRendering()
      
      // Process the audio buffer through diarization
      if (speakers.some(s => s.enrollments.length > 0)) {
        audioEngine.startRecording(speakers, calibration)
        
        // Process in chunks
        const channelData = renderedBuffer.getChannelData(0)
        const chunkSize = 4096
        let position = 0
        const segments = []
        
        while (position < channelData.length) {
          const chunk = channelData.slice(position, position + chunkSize)
          if (chunk.length < chunkSize) break
          
          // Create mock features from chunk
          const features = {
            timestamp: position / audioContext.sampleRate * 1000,
            pitch: 0,
            spectralCentroid: 0,
            spectralRolloff: 0,
            frequencyBins: new Float32Array(32),
            db: -30,
            zcr: 0,
            pitchConfidence: 0
          }
          
          // Simple energy calculation
          let sum = 0
          for (let i = 0; i < chunk.length; i++) {
            sum += chunk[i] * chunk[i]
          }
          features.db = 10 * Math.log10(sum / chunk.length + 1e-10)
          
          if (features.db > -50) {
            const result = audioEngine.diarizationRef.current?.process(features)
            if (result?.isNew) {
              segments.push(result.segment)
            }
          }
          
          position += chunkSize
        }
        
        const finalSegments = audioEngine.stopRecording()
        
        // Create audio blob for playback
                const wavBlob = audioBufferToWav(renderedBuffer)
                const url = URL.createObjectURL(wavBlob)
                setPlaybackAudioUrl(url)
                setPlaybackSegments(finalSegments)
                setSegments(finalSegments)

                // Save meeting to history
                if (finalSegments.length > 0) {
                  const transcript = generateTranscriptFromSegments(finalSegments, speakers)
                  const duration = finalSegments.length > 0
                    ? finalSegments[finalSegments.length - 1].endTime - finalSegments[0].startTime
                    : 0

                  const meetingData = {
                    name: `Uploaded: ${file.name}`,
                    createdAt: Date.now(),
                    duration,
                    segments: finalSegments,
                    speakers: speakers.map(s => ({ id: s.id, name: s.name, role: s.role, color: s.color, enrollments: s.enrollments })),
                    audioBlob: wavBlob,
                    audioUrl: url,
                    transcript,
                    summary: '',
                    notes: '',
                    tags: [],
                    shareOfVoice: audioEngine.getShareOfVoice(),
                    calibration,
                    autoDetectMode: false
                  }

                  const savedMeeting = meetingStore.saveMeeting(meetingData)
                  console.log('Meeting saved from upload:', savedMeeting.id)
                }

                // Transcribe the uploaded audio with Whisper
                if (wavBlob && whisper.transcribe) {
                  whisper.transcribe(wavBlob).catch(err => {
                    console.error('Transcription failed:', err)
                    setError(`Transcription failed: ${err.message}`)
                  })
                }
              }

              await audioContext.close()
            } catch (err) {
              console.error('Audio file processing failed:', err)
              setError('Failed to process audio file: ' + err.message)
            } finally {
              setIsProcessingFile(false)
            }
          }, [speakers, calibration, audioEngine, whisper])

  // Helper: Convert AudioBuffer to WAV blob
  const audioBufferToWav = (buffer) => {
    const numChannels = buffer.numberOfChannels
    const sampleRate = buffer.sampleRate
    const length = buffer.length * numChannels * 2 + 44
    const arrayBuffer = new ArrayBuffer(length)
    const view = new DataView(arrayBuffer)
    const channels = []
    let offset = 0
    
    // Write WAV header
    writeString(view, offset, 'RIFF'); offset += 4
    view.setUint32(offset, length - 8, true); offset += 4
    writeString(view, offset, 'WAVE'); offset += 4
    writeString(view, offset, 'fmt '); offset += 4
    view.setUint32(offset, 16, true); offset += 4
    view.setUint16(offset, 1, true); offset += 2
    view.setUint16(offset, numChannels, true); offset += 2
    view.setUint32(offset, sampleRate, true); offset += 4
    view.setUint32(offset, sampleRate * numChannels * 2, true); offset += 4
    view.setUint16(offset, numChannels * 2, true); offset += 2
    view.setUint16(offset, 16, true); offset += 2
    writeString(view, offset, 'data'); offset += 4
    view.setUint32(offset, buffer.length * numChannels * 2, true); offset += 4
    
    // Write audio data
    for (let i = 0; i < numChannels; i++) {
      channels.push(buffer.getChannelData(i))
    }
    
    for (let i = 0; i < buffer.length; i++) {
      for (let ch = 0; ch < numChannels; ch++) {
        const sample = Math.max(-1, Math.min(1, channels[ch][i]))
        view.setInt16(offset, sample * 0x7FFF, true)
        offset += 2
      }
    }
    
    return new Blob([arrayBuffer], { type: 'audio/wav' })
  }

  const writeString = (view, offset, string) => {
    for (let i = 0; i < string.length; i++) {
      view.setUint8(offset + i, string.charCodeAt(i))
    }
  }

  // Generate placeholder transcript for demo
  useEffect(() => {
    if (segments.length > 0 && !segments.some(s => s.text)) {
      const placeholderTexts = [
        'Let\'s review the quarterly metrics and discuss the roadmap.',
        'The API latency has improved significantly since last sprint.',
        'We need to allocate more resources to the mobile team.',
        'Customer feedback suggests we should prioritize the dark mode feature.',
        'The deployment pipeline is now fully automated.',
        'I\'ll follow up with the design team on the new mockups.',
        'Q3 targets look achievable if we maintain current velocity.',
        'Let\'s schedule a sync with the security team next week.'
      ]
      
      setSegments(prev => prev.map((s, i) => ({
        ...s,
        text: s.text || placeholderTexts[i % placeholderTexts.length]
      })))
    }
  }, [segments])

  return (
    <div className={`app ${theme}`}>
      {showWelcome && (
        <WelcomeWalkthrough
          theme={theme}
          onClose={() => setShowWelcome(false)}
        />
      )}
      {error && (
        <ErrorOverlay message={error} onClose={handleCloseError} theme={theme} />
      )}
      
      {showMicPermission && !micPermissionGranted && (
        <MicrophonePermission
          theme={theme}
          onGranted={() => {
            setMicPermissionGranted(true)
            setShowMicPermission(false)
          }}
          onDismissed={() => setShowMicPermission(false)}
          isRequesting={recordingState === 'enrolling' || recordingState === 'recording'}
        />
      )}
      
      {showAudioUpload && (
        <AudioFileUpload
          theme={theme}
          onFileLoad={handleAudioFileLoad}
          onClose={() => setShowAudioUpload(false)}
          isProcessing={isProcessingFile}
        />
      )}

      {/* Meeting History Bar at top */}
      <MeetingHistory
        theme={theme}
        onOpenMeeting={setSelectedMeeting}
        audioEngine={audioEngine}
        speakers={speakers}
        calibration={calibration}
        autoDetectMode={autoDetectMode}
      />

      <Header
              theme={theme}
              onThemeToggle={handleThemeToggle}
              recordingState={recordingState}
              speakerCount={speakers.length}
              enrolledCount={speakers.filter(s => s.enrollments.length > 0).length}
              onSidebarToggle={() => setSidebarOpen(!sidebarOpen)}
              sidebarOpen={sidebarOpen}
              autoDetectMode={autoDetectMode}
              onStartRecording={handleStartRecording}
              onStopRecording={handleStopRecording}
              hasRecording={hasRecording}
              onOpenPlayback={handleOpenPlayback}
              onExportLogs={handleExport}
              backendConnected={backendConnected}
            />
      
      <div className="main-layout">
        <Sidebar
                theme={theme}
                speakers={speakers}
                newSpeakerName={newSpeakerName}
                newSpeakerRole={newSpeakerRole}
                setNewSpeakerName={setNewSpeakerName}
                setNewSpeakerRole={setNewSpeakerRole}
                onAddSpeaker={handleAddSpeaker}
                onEnrollSpeaker={handleEnrollSpeaker}
                onDeleteSpeaker={handleDeleteSpeaker}
                enrollingSpeaker={enrollingSpeaker}
                enrollmentProgress={enrollmentProgress}
                shareOfVoice={shareOfVoice}
                recordingState={recordingState}
                onStartRecording={handleStartRecording}
                onStopRecording={handleStopRecording}
                onExport={handleExport}
                onOpenPlayback={handleOpenPlayback}
                hasRecording={hasRecording}
                showCalibration={showCalibration}
                setShowCalibration={setShowCalibration}
                audioEngine={audioEngine}
                sidebarOpen={sidebarOpen}
                onSidebarClose={() => setSidebarOpen(false)}
                autoDetectMode={autoDetectMode}
                onToggleAutoDetect={setAutoDetectMode}
                onToggleMode={() => setAutoDetectMode(!autoDetectMode)}
                // Whisper transcription
                whisperStatus={whisper.status}
                whisperText={whisper.text}
                onTranscribe={whisper.transcribe && playbackAudioUrl ? async () => {
                  try {
                    const response = await fetch(playbackAudioUrl)
                    const blob = await response.blob()
                    await whisper.transcribe(blob)
                  } catch (err) {
                    console.error('Failed to fetch audio for transcription:', err)
                    setError(`Failed to load audio: ${err.message}`)
                  }
                } : undefined}
              />
        
        <main className="main-content">
          <VisualizerCanvas
            theme={theme}
            currentFeatures={currentFeatures}
            currentSegment={currentSegment}
            segments={segments}
            recordingState={recordingState}
            speakers={speakers}
            audioEngine={audioEngine}
          />
          
          <TranscriptFeed
            theme={theme}
            segments={segments}
            speakers={speakers}
            currentSegment={currentSegment}
            editingSegmentId={editingSegmentId}
            editingText={editingText}
            setEditingText={setEditingText}
            onSegmentEdit={handleSegmentEdit}
            onSegmentSave={handleSegmentSave}
            onSegmentCancel={handleSegmentCancel}
          />
        </main>
      </div>
      
      <Controls
        theme={theme}
        isMuted={isMuted}
        onMuteToggle={handleMuteToggle}
        hasRecording={!!playbackAudioUrl}
        onExportAudio={handleExportAudio}
        recordingState={recordingState}
      />
      
      {showCalibration && (
        <CalibrationPanel
          theme={theme}
          calibration={calibration}
          onUpdate={handleUpdateCalibration}
          onClose={() => setShowCalibration(false)}
        />
      )}
      
      {showExport && (
        <ExportModal
          theme={theme}
          onClose={() => setShowExport(false)}
          onExport={handleExport}
        />
      )}
      
      {showPlayback && (
        <PlaybackModal
          theme={theme}
          audioUrl={playbackAudioUrl}
          segments={playbackSegments}
          speakers={speakers}
          highlightId={playbackHighlight}
          onTimeUpdate={handlePlaybackTimeUpdate}
          onClose={() => {
            setShowPlayback(false)
            setPlaybackHighlight(null)
          }}
        />
      )}
      
      <ThemeToggle theme={theme} onToggle={handleThemeToggle} />
      {showSpeakerMapping && pendingAutoSpeakers.length > 0 && (
        <SpeakerMappingModal
          theme={theme}
          autoSpeakers={pendingAutoSpeakers}
          segments={segments}
          playbackAudioUrl={playbackAudioUrl}
          audioEngine={audioEngine}
          onComplete={(signatures) => {
            setSpeakers(signatures)
            setShowSpeakerMapping(false)
            setPendingAutoSpeakers([])
          }}
          onCancel={() => {
            setShowSpeakerMapping(false)
            setPendingAutoSpeakers([])
          }}
        />
      )}
      
      {selectedMeeting && (
        <MeetingDetail
          theme={theme}
          meeting={selectedMeeting}
          onClose={() => setSelectedMeeting(null)}
          audioEngine={audioEngine}
        />
      )}
    </div>
  )
}

export default App