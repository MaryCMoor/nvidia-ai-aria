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
import { generateSummary } from './utils/summaryService'
import { mapTranscriptToSegments, transcriptionResultToSegments, toSpeakerId } from './transcriptPipeline'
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
  const [showMicPermission, setShowMicPermission] = useState(false)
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
  const [finalizingMeeting, setFinalizingMeeting] = useState(null)

  // Meeting History State
  const [selectedMeeting, setSelectedMeeting] = useState(null)

  // Ref to accumulate Whisper transcript chunks during recording
  const whisperTranscriptRef = useRef([])
  const seenTranscriptChunkKeysRef = useRef(new Set())

  // Live per-speaker transcript boxes while recording
  const [liveTranscriptBoxes, setLiveTranscriptBoxes] = useState([])
  const liveTranscriptBoxesRef = useRef([])

  const pushLiveTranscriptBox = useCallback((text, isFinal, start, end, speaker) => {
    const cleanText = (text || '').trim()
    if (!cleanText) return

    const currentSpeaker = segmentRef.current?.speaker
    const activeSpeaker = (
      currentSpeaker && currentSpeaker !== 'Silence' && currentSpeaker !== 'Unknown Speaker'
        ? currentSpeaker
        : speaker && speaker !== 'Unknown'
          ? speaker
          : 'Speaker 1'
    )

    const boxes = [...liveTranscriptBoxesRef.current]
    const lastBox = boxes[boxes.length - 1]
    const isSameSpeaker = lastBox && lastBox.speaker === activeSpeaker

    if (isSameSpeaker) {
      // Replace the previous partial from the same speaker, otherwise append final text.
      const previousStable = lastBox.stableText || ''
      lastBox.text = isFinal
        ? `${previousStable} ${cleanText}`.trim()
        : `${previousStable} ${cleanText}`.trim()
      lastBox.stableText = isFinal ? lastBox.text : previousStable
      lastBox.isFinal = isFinal
      lastBox.end = end
    } else {
      boxes.push({
        id: `live-${Date.now()}-${boxes.length}`,
        speaker: activeSpeaker,
        text: cleanText,
        stableText: isFinal ? cleanText : '',
        isFinal,
        start,
        end,
      })
    }

    liveTranscriptBoxesRef.current = boxes
    setLiveTranscriptBoxes(boxes)
  }, [])

  // Whisper Transcription
  const whisper = useWhisperTranscription({
    streaming: true,
    callbacks: {
      onStreamStart: () => {
        console.log('Whisper streaming started')
        whisperTranscriptRef.current = []
        seenTranscriptChunkKeysRef.current = new Set()
        liveTranscriptBoxesRef.current = []
        setLiveTranscriptBoxes([])
      },
      onStreamEnd: () => {
        console.log('Whisper streaming ended')
      },
      onTranscript: (text, isFinal, start, end, speaker) => {
        if (!text || !text.trim()) return
        const cleanText = text.trim()
        const chunkKey = `${start ?? ''}:${end ?? ''}:${cleanText}`
        if (!seenTranscriptChunkKeysRef.current.has(chunkKey)) {
          seenTranscriptChunkKeysRef.current.add(chunkKey)
          // Streaming chunks from the backend are usable transcript text even when marked partial.
          whisperTranscriptRef.current.push({ text: cleanText, start, end, speaker: speaker || 'Speaker 1' })
        }
        pushLiveTranscriptBox(cleanText, isFinal, start, end, speaker || 'Speaker 1')
      },
    },
  })

  // Refs for high-frequency updates
  const featuresRef = useRef(null)
  const segmentRef = useRef(null)
  const animationFrameRef = useRef(null)
  const lastShareUpdateRef = useRef(0)
  const playbackAnimationRef = useRef(null)
  const recordingStartTimeRef = useRef(0)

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

  // Do NOT auto-prompt microphone on first load.
  // User chooses: connect microphone, or upload a past recording.
  // The mic permission overlay is shown only when the user explicitly
  // clicks "Start Meeting" or "Enroll Speaker" without having granted mic yet.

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
      // Show the mic permission overlay with the upload alternative
      setShowMicPermission(true)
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
        // Show the mic permission overlay with the upload alternative
        setShowMicPermission(true)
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

      recordingStartTimeRef.current = performance.now()
      await audioEngine.startAudioRecording()
      audioEngine.startRecording(speakers, calibration, autoDetectMode)
      setSegments([])
      liveTranscriptBoxesRef.current = []
      setLiveTranscriptBoxes([])

      // Start streaming transcription
      if (whisper.startStreaming) {
        whisper.startStreaming()
      }
    }, [speakers, calibration, audioEngine, micPermissionGranted, autoDetectMode, whisper])

  const handleStopRecording = useCallback(async () => {
    setFinalizingMeeting({
      title: 'Finalizing meeting',
      detail: 'Stopping recording and preparing audio...',
      step: 'stop',
    })

    try {
      const finalSegments = audioEngine.stopRecording()
      const audioBlob = await audioEngine.stopAudioRecording()

      // Stop the microphone to actually stop recording
      audioEngine.stopMicrophone?.()

      setFinalizingMeeting({
        title: 'Generating transcript',
        detail: 'Converting captured voice into text...',
        step: 'transcript',
      })

      // Finalize streaming before building the meeting transcript.
      if (whisper.stopStreaming) {
        await whisper.stopStreaming()
      }

      let audioUrl = null
      if (audioBlob) {
        audioUrl = audioEngine.createAudioUrl()
        setPlaybackAudioUrl(audioUrl)
      }

      let transcriptSegments = whisperTranscriptRef.current
      let segmentsForMeeting = mapTranscriptToSegments(finalSegments, transcriptSegments, recordingStartTimeRef.current)

      // Always run batch transcription before saving. Streaming is useful for live display,
      // but the saved MeetingDetail summary must be based on the complete captured transcript.
      if (audioBlob && whisper.transcribe) {
        try {
          const result = await whisper.transcribe(audioBlob)
          const batchSegments = result?.segments || []
          if (batchSegments.length > 0) {
            if (segmentsForMeeting.length > 0) {
              segmentsForMeeting = mapTranscriptToSegments(segmentsForMeeting, batchSegments, recordingStartTimeRef.current)
              const matchedText = segmentsForMeeting.some(segment => segment.text && segment.text.trim())
              if (!matchedText) {
                segmentsForMeeting = transcriptionResultToSegments(batchSegments)
              }
            } else {
              segmentsForMeeting = transcriptionResultToSegments(batchSegments)
            }
          }
        } catch (err) {
          console.error('Batch transcription failed:', err)
          setError(`Transcription failed: ${err.message}`)
        }
      }

      setSegments(segmentsForMeeting)
      setPlaybackSegments(segmentsForMeeting)

      // Save meeting only after the transcript is available, so MeetingDetail can show it.
      if (segmentsForMeeting.length > 0 || audioBlob) {
        const meetingSpeakers = speakers.map(s => ({ id: s.id, name: s.name, role: s.role, color: s.color, enrollments: s.enrollments }))
        const recordingStart = recordingStartTimeRef.current || 0
        const shouldNormalizeSegments = segmentsForMeeting.some(seg => (seg.startTime || 0) >= recordingStart && recordingStart > 0)
        const normalizedSegments = segmentsForMeeting.map(seg => {
          const startOffset = shouldNormalizeSegments ? Math.max(0, (seg.startTime || 0) - recordingStart) : (seg.startTime || 0)
          const endOffset = shouldNormalizeSegments ? Math.max(startOffset, (seg.endTime || 0) - recordingStart) : (seg.endTime || 0)
          return {
            ...seg,
            startTime: startOffset,
            endTime: endOffset,
            startTimestamp: Date.now() + startOffset,
            endTimestamp: Date.now() + endOffset,
          }
        })
        const normalizedTranscript = generateTranscriptFromSegments(normalizedSegments, meetingSpeakers)
        const duration = normalizedSegments.length > 0
          ? normalizedSegments[normalizedSegments.length - 1].endTime - normalizedSegments[0].startTime
          : 0

        if (!normalizedTranscript.trim()) {
          setFinalizingMeeting(null)
          setError('Transcript was empty. Please check that the backend is connected and the microphone captured speech, then try again.')
          return
        }

        setFinalizingMeeting({
          title: 'Generating AI summary',
          detail: 'Extracting BLUF, decisions, action items, and speaker insights...',
          step: 'summary',
        })

        let summary = ''
        try {
          const summaryResult = await generateSummary(normalizedTranscript, {
            meetingName: `Meeting ${new Date().toLocaleString()}`,
            durationMs: duration,
            numSpeakers: meetingSpeakers.length,
          })
          summary = JSON.stringify(summaryResult)
        } catch (err) {
          console.error('Pre-generation summary failed:', err)
          // MeetingDetail can still retry; do not block showing transcript.
          summary = ''
        }

        const savedMeeting = meetingStore.saveMeeting({
          name: `Meeting ${new Date().toLocaleString()}`,
          createdAt: Date.now(),
          duration,
          segments: normalizedSegments,
          speakers: meetingSpeakers,
          audioBlob,
          audioUrl,
          transcript: normalizedTranscript,
          summary,
          notes: '',
          tags: [],
          shareOfVoice: audioEngine.getShareOfVoice(),
          calibration,
          autoDetectMode,
        })

        setSegments(normalizedSegments)
        setPlaybackSegments(normalizedSegments)
        console.log('Meeting saved with transcript:', savedMeeting.id, 'transcript chars:', normalizedTranscript.length)

        setFinalizingMeeting({
          title: 'Meeting ready',
          detail: summary ? 'Transcript and AI summary are ready.' : 'Transcript is ready. Summary can be retried on the detail page.',
          step: 'ready',
        })
        await new Promise(resolve => setTimeout(resolve, 500))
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
    } finally {
      setFinalizingMeeting(null)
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

  // Audio file processing — transcribe file, create segments with Speaker labels, go to MeetingDetail
  const handleAudioFileLoad = useCallback(async (file) => {
    setIsProcessingFile(true)
    setShowAudioUpload(false)

    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext
      const audioContext = new AudioContext({ sampleRate: 48000 })
      const arrayBuffer = await file.arrayBuffer()
      const audioBuffer = await audioContext.decodeAudioData(arrayBuffer)
      const wavBlob = audioBufferToWav(audioBuffer)
      const url = URL.createObjectURL(wavBlob)
      const duration = audioBuffer.duration * 1000
      await audioContext.close()

      let transcribedSegments = []
      if (whisper.transcribe) {
        const result = await whisper.transcribe(wavBlob)
        console.log('[Upload] Whisper transcription done:', result?.segments?.length || 0, 'segments')

        if (result?.segments?.length > 0) {
          transcribedSegments = result.segments.map((seg, idx) => {
            const speaker = seg.speaker || 'Speaker 1'
            return {
              id: `upload-seg-${idx}`,
              speaker,
              speakerId: toSpeakerId(speaker),
              text: seg.text || '',
              startTime: (seg.start || 0) * 1000,
              endTime: (seg.end || 0) * 1000,
              startTimestamp: Date.now() + (seg.start || 0) * 1000,
              endTimestamp: Date.now() + (seg.end || 0) * 1000,
              whisperConfidence: 1.0,
            }
          })
        }
      }

      if (transcribedSegments.length === 0) {
        transcribedSegments = [{
          id: `upload-seg-${Date.now()}`,
          speaker: 'Speaker 1',
          speakerId: 'speaker-1',
          text: '',
          startTime: 0,
          endTime: duration,
          startTimestamp: Date.now(),
          endTimestamp: Date.now() + duration,
          whisperConfidence: 0,
        }]
      }

      const uniqueSpeakers = [...new Set(transcribedSegments.map(s => s.speaker))]
      const speakerColors = VISUAL_CONSTANTS.COLORS[theme].speakers
      const meetingSpeakers = uniqueSpeakers.map((label, idx) => ({
        id: toSpeakerId(label),
        name: label,
        role: '',
        color: speakerColors[idx % speakerColors.length],
        enrollments: [],
      }))

      const transcript = generateTranscriptFromSegments(transcribedSegments, meetingSpeakers)
      if (!transcript.trim()) {
        throw new Error('No transcript text was returned for this audio file.')
      }

      const savedMeeting = meetingStore.saveMeeting({
        name: `Uploaded: ${file.name}`,
        createdAt: Date.now(),
        duration,
        segments: transcribedSegments,
        speakers: meetingSpeakers,
        audioBlob: wavBlob,
        audioUrl: url,
        transcript,
        summary: '',
        notes: '',
        tags: [],
        shareOfVoice: {},
        calibration,
        autoDetectMode: false,
      })

      setPlaybackAudioUrl(url)
      setPlaybackSegments(transcribedSegments)
      setSegments(transcribedSegments)
      setSelectedMeeting(savedMeeting)
      console.log('Meeting saved from upload with transcript:', savedMeeting.id, 'transcript chars:', transcript.length)
    } catch (err) {
      console.error('Audio file processing failed:', err)
      setError('Failed to process audio file: ' + err.message)
    } finally {
      setIsProcessingFile(false)
    }
  }, [calibration, theme, whisper])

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


      {finalizingMeeting && (
        <div
          className="meeting-finalizing-overlay"
          role="status"
          aria-live="polite"
          aria-label={finalizingMeeting.title}
        >
          <div className="meeting-finalizing-card">
            <svg className="spin" width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <circle cx="12" cy="12" r="10" strokeOpacity="0.25" />
              <path d="M12 2a10 10 0 0 1 10 10" strokeOpacity="1" strokeLinecap="round" />
            </svg>
            <h2>{finalizingMeeting.title}</h2>
            <p>{finalizingMeeting.detail}</p>
            <div className="meeting-finalizing-steps" aria-hidden="true">
              {['stop', 'transcript', 'summary', 'ready'].map((step) => (
                <span
                  key={step}
                  className={`meeting-finalizing-step ${finalizingMeeting.step === step ? 'active' : ''}`}
                />
              ))}
            </div>
          </div>
        </div>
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
              onUploadRecording={() => setShowAudioUpload(true)}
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
            liveTranscriptBoxes={liveTranscriptBoxes}
            isStreaming={recordingState === 'recording' || whisper.status === 'streaming'}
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
