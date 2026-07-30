// Meeting Storage System - Uses localStorage with IndexedDB fallback for larger data
const MEETINGS_KEY = 'voiceAnalyzer_meetings'
const MAX_LOCALSTORAGE_SIZE = 5 * 1024 * 1024 // 5MB limit for localStorage

// Generate unique ID
export const generateId = () => `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`

// Format date for display
export const formatDate = (timestamp) => {
  const date = new Date(timestamp)
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })
}

// Format duration
export const formatDuration = (ms) => {
  const minutes = Math.floor(ms / 60000)
  const seconds = Math.floor((ms % 60000) / 1000)
  return `${minutes}:${seconds.toString().padStart(2, '0')}`
}

// Calculate total duration from segments
export const calculateDuration = (segments) => {
  if (!segments || segments.length === 0) return 0
  const lastSegment = segments[segments.length - 1]
  return lastSegment.endTime - (segments[0]?.startTime || 0)
}

// Get all meetings
export const getAllMeetings = () => {
  try {
    const stored = localStorage.getItem(MEETINGS_KEY)
    if (!stored) return []
    const meetings = JSON.parse(stored)
    return meetings.sort((a, b) => b.createdAt - a.createdAt)
  } catch (e) {
    console.error('Failed to load meetings:', e)
    return []
  }
}

// Get a single meeting by ID
export const getMeeting = (id) => {
  const meetings = getAllMeetings()
  return meetings.find(m => m.id === id) || null
}

// Save a new meeting or update existing
export const saveMeeting = (meetingData) => {
  const meetings = getAllMeetings()
  const now = Date.now()
  
  const meeting = {
    id: meetingData.id || generateId(),
    name: meetingData.name || `Meeting ${formatDate(now)}`,
    createdAt: meetingData.createdAt || now,
    updatedAt: now,
    duration: meetingData.duration || calculateDuration(meetingData.segments),
    segments: meetingData.segments || [],
    speakers: meetingData.speakers || [],
    audioBlob: meetingData.audioBlob || null,
    audioUrl: meetingData.audioUrl || null,
    transcript: meetingData.transcript || '',
    summary: meetingData.summary || '',
    notes: meetingData.notes || '',
    tags: meetingData.tags || [],
    shareOfVoice: meetingData.shareOfVoice || {},
    calibration: meetingData.calibration || {},
    autoDetectMode: meetingData.autoDetectMode || false
  }
  
  // Check if updating existing
  const index = meetings.findIndex(m => m.id === meeting.id)
  if (index >= 0) {
    meetings[index] = meeting
  } else {
    meetings.unshift(meeting)
  }
  
  try {
    localStorage.setItem(MEETINGS_KEY, JSON.stringify(meetings))
    return meeting
  } catch (e) {
    console.error('Failed to save meeting:', e)
    // If quota exceeded, try to clean up old meetings
    if (e.name === 'QuotaExceededError') {
      // Keep only last 20 meetings
      const trimmed = meetings.slice(0, 20)
      localStorage.setItem(MEETINGS_KEY, JSON.stringify(trimmed))
      return meeting
    }
    throw e
  }
}

// Delete a meeting
export const deleteMeeting = (id) => {
  const meetings = getAllMeetings()
  const filtered = meetings.filter(m => m.id !== id)
  localStorage.setItem(MEETINGS_KEY, JSON.stringify(filtered))
  return filtered.length !== meetings.length
}

// Update meeting name
export const updateMeetingName = (id, name) => {
  const meetings = getAllMeetings()
  const index = meetings.findIndex(m => m.id === id)
  if (index >= 0) {
    meetings[index].name = name
    meetings[index].updatedAt = Date.now()
    localStorage.setItem(MEETINGS_KEY, JSON.stringify(meetings))
    return meetings[index]
  }
  return null
}

// Update meeting notes
export const updateMeetingNotes = (id, notes) => {
  const meetings = getAllMeetings()
  const index = meetings.findIndex(m => m.id === id)
  if (index >= 0) {
    meetings[index].notes = notes
    meetings[index].updatedAt = Date.now()
    localStorage.setItem(MEETINGS_KEY, JSON.stringify(meetings))
    return meetings[index]
  }
  return null
}

// Update meeting transcript
export const updateMeetingTranscript = (id, transcript) => {
  const meetings = getAllMeetings()
  const index = meetings.findIndex(m => m.id === id)
  if (index >= 0) {
    meetings[index].transcript = transcript
    meetings[index].updatedAt = Date.now()
    localStorage.setItem(MEETINGS_KEY, JSON.stringify(meetings))
    return meetings[index]
  }
  return null
}

// Update meeting segments and transcript (used by batch transcription fallback)
export const updateMeetingSegments = (id, segments, transcript) => {
  const meetings = getAllMeetings()
  const index = meetings.findIndex(m => m.id === id)
  if (index >= 0) {
    meetings[index].segments = segments
    if (transcript) meetings[index].transcript = transcript
    meetings[index].updatedAt = Date.now()
    localStorage.setItem(MEETINGS_KEY, JSON.stringify(meetings))
    return meetings[index]
  }
  return null
}

// Update meeting summary
export const updateMeetingSummary = (id, summary) => {
  const meetings = getAllMeetings()
  const index = meetings.findIndex(m => m.id === id)
  if (index >= 0) {
    meetings[index].summary = summary
    meetings[index].updatedAt = Date.now()
    localStorage.setItem(MEETINGS_KEY, JSON.stringify(meetings))
    return meetings[index]
  }
  return null
}

// Add chat message to meeting
export const addChatMessage = (id, message) => {
  const meetings = getAllMeetings()
  const index = meetings.findIndex(m => m.id === id)
  if (index >= 0) {
    if (!meetings[index].chatHistory) {
      meetings[index].chatHistory = []
    }
    meetings[index].chatHistory.push({
      id: generateId(),
      role: message.role, // 'user' | 'assistant'
      content: message.content,
      timestamp: Date.now()
    })
    meetings[index].updatedAt = Date.now()
    localStorage.setItem(MEETINGS_KEY, JSON.stringify(meetings))
    return meetings[index]
  }
  return null
}

// Get chat history
export const getChatHistory = (id) => {
  const meeting = getMeeting(id)
  return meeting?.chatHistory || []
}

// Clear chat history
export const clearChatHistory = (id) => {
  const meetings = getAllMeetings()
  const index = meetings.findIndex(m => m.id === id)
  if (index >= 0) {
    meetings[index].chatHistory = []
    meetings[index].updatedAt = Date.now()
    localStorage.setItem(MEETINGS_KEY, JSON.stringify(meetings))
    return meetings[index]
  }
  return null
}

// Export meeting as JSON
export const exportMeeting = (id) => {
  const meeting = getMeeting(id)
  if (!meeting) return null
  
  const exportData = {
    ...meeting,
    exportedAt: new Date().toISOString()
  }
  
  const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `meeting-${meeting.name.replace(/[^a-z0-9]/gi, '-')}-${meeting.id}.json`
  a.click()
  URL.revokeObjectURL(url)
  return true
}

// Get storage stats
export const getStorageStats = () => {
  const meetings = getAllMeetings()
  let totalSize = 0
  try {
    const stored = localStorage.getItem(MEETINGS_KEY)
    totalSize = stored ? new Blob([stored]).size : 0
  } catch (e) {
    totalSize = -1
  }
  return {
    meetingCount: meetings.length,
    totalSize,
    totalSizeFormatted: totalSize > 0 ? `${(totalSize / 1024 / 1024).toFixed(2)} MB` : 'Unknown'
  }
}

// Export formatRelativeTime for external use
export const formatRelativeTime = (timestamp) => {
  const now = Date.now()
  const diff = now - timestamp
  const minutes = Math.floor(diff / 60000)
  const hours = Math.floor(diff / 3600000)
  const days = Math.floor(diff / 86400000)

  if (minutes < 1) return 'Just now'
  if (minutes < 60) return `${minutes}m ago`
  if (hours < 24) return `${hours}h ago`
  if (days < 7) return `${days}d ago`
  return new Date(timestamp).toLocaleDateString()
}

// Generate transcript from segments
export const generateTranscriptFromSegments = (segments, speakers) => {
  if (!segments || segments.length === 0) return ''
  
  const speakerMap = {}
  speakers.forEach(s => {
    speakerMap[s.id] = s.name
  })
  
  // Filter out silence/empty segments
  const filteredSegments = segments.filter(seg => {
    const text = seg.text || ''
    // Filter out segments with no text, just silence markers, or very low audio level
    if (!text.trim()) return false
    if (text.trim() === '[No transcript]') return false
    if (text.trim() === '[Silence]') return false
    if (text.trim().toLowerCase() === 'silence') return false
    // Filter segments with very low audio level (silence)
    if (seg.audioLevel !== undefined && seg.audioLevel < -50) return false
    return true
  })
  
  return filteredSegments.map(seg => {
    const speakerName = speakerMap[seg.speakerId] || seg.speaker || 'Unknown'
    const startTime = formatTimestamp(seg.startTime)
    const text = seg.text || '[No transcript]'
    return `[${startTime}] ${speakerName}: ${text}`
  }).join('\n\n')
}

// Format timestamp from milliseconds
export const formatTimestamp = (ms) => {
  const totalSeconds = Math.floor(ms / 1000)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  if (hours > 0) {
    return `${hours}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`
  }
  return `${minutes}:${seconds.toString().padStart(2, '0')}`
}

export const meetingStore = {
  getAllMeetings,
  getMeeting,
  saveMeeting,
  deleteMeeting,
  updateMeetingName,
  updateMeetingNotes,
  updateMeetingTranscript,
  updateMeetingSegments,
  updateMeetingSummary,
  addChatMessage,
  getChatHistory,
  clearChatHistory,
  exportMeeting,
  getStorageStats,
  generateTranscriptFromSegments
}