// Whisper Transcription Service
// Calls the FastAPI backend for speech-to-text (REST + WebSocket streaming)

const API_BASE = import.meta.env.VITE_WHISPER_API_URL || 'http://localhost:8000'
const WS_BASE = import.meta.env.VITE_WHISPER_WS_URL || 'ws://localhost:8000'

/**
 * @typedef {Object} TranscriptionSegment
 * @property {number} start
 * @property {number} end
 * @property {string} text
 * @property {number} [confidence]
 * @property {boolean} [is_final]
 */

/**
 * @typedef {Object} TranscriptionResponse
 * @property {string} text
 * @property {TranscriptionSegment[]} segments
 * @property {string} language
 * @property {number} language_probability
 * @property {number} duration
 */

/**
 * @typedef {Object} StreamingTranscriptionChunk
 * @property {string} text
 * @property {boolean} is_final
 * @property {number} start
 * @property {number} end
 * @property {string} [language]
 */

/**
 * Transcribe audio file via REST API (batch)
 * @param {Blob} audioBlob 
 * @param {Object} options
 * @returns {Promise<TranscriptionResponse>}
 */
export async function transcribeAudio(audioBlob, options = {}) {
  const formData = new FormData()
  formData.append('file', audioBlob, 'audio.wav')
  formData.append('language', options.language || 'en')
  formData.append('task', options.task || 'transcribe')
  formData.append('vad_filter', String(options.vad_filter ?? true))
  formData.append('word_timestamps', String(options.word_timestamps ?? false))

  const response = await fetch(`${API_BASE}/transcribe`, {
    method: 'POST',
    body: formData,
  })

  if (!response.ok) {
    const error = await response.json().catch(() => ({ detail: 'Transcription failed' }))
    throw new Error(error.detail || `HTTP ${response.status}`)
  }

  return response.json()
}

/**
 * Transcribe short audio chunk via REST API
 * @param {Blob} audioBlob 
 * @param {Object} options
 * @returns {Promise<TranscriptionResponse>}
 */
export async function transcribeChunk(audioBlob, options = {}) {
  const formData = new FormData()
  formData.append('file', audioBlob, 'chunk.wav')
  formData.append('language', options.language || 'en')
  formData.append('task', options.task || 'transcribe')

  const response = await fetch(`${API_BASE}/transcribe-chunk`, {
    method: 'POST',
    body: formData,
  })

  if (!response.ok) {
    const error = await response.json().catch(() => ({ detail: 'Transcription failed' }))
    throw new Error(error.detail || `HTTP ${response.status}`)
  }

  return response.json()
}

/**
 * Create WebSocket connection for real-time streaming transcription
 * @param {Object} options
 * @param {function(StreamingTranscriptionChunk): void} options.onTranscription - Callback for each transcription chunk
 * @param {function(string): void} [options.onError] - Error callback
 * @param {function(): void} [options.onOpen] - Connection open callback
 * @param {function(): void} [options.onClose] - Connection close callback
 * @param {string} [options.language] - Language code
 * @returns {Object} WebSocket controller with sendAudio, sendConfig, finalize, close methods
 */
export function createStreamingTranscription(options) {
  const {
    onTranscription,
    onError,
    onOpen,
    onClose,
    language = 'en',
  } = options

  let ws = null
  let isConnected = false
  let reconnectAttempts = 0
  const maxReconnectAttempts = 3

  function connect() {
    const wsUrl = `${WS_BASE}/ws/transcribe${language ? `?language=${language}` : ''}`
    ws = new WebSocket(wsUrl)

    ws.binaryType = 'arraybuffer'

    ws.onopen = () => {
      isConnected = true
      reconnectAttempts = 0
      onOpen?.()
    }

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data)
        
        if (data.type === 'transcription') {
          onTranscription({
            text: data.text,
            is_final: data.is_final,
            start: data.start,
            end: data.end,
            language: data.language,
          })
        } else if (data.type === 'done') {
          // Finalization complete
        } else if (data.error) {
          onError?.(data.error)
        }
      } catch (e) {
        console.error('Failed to parse WebSocket message:', e)
      }
    }

    ws.onerror = (event) => {
      console.error('WebSocket error:', event)
      onError?.('WebSocket connection error')
    }

    ws.onclose = () => {
      isConnected = false
      onClose?.()
      
      // Auto-reconnect logic (optional)
      if (reconnectAttempts < maxReconnectAttempts) {
        reconnectAttempts++
        setTimeout(connect, 1000 * reconnectAttempts)
      }
    }
  }

  connect()

  return {
    /**
     * Send raw PCM audio data (16kHz, mono, 16-bit)
     * @param {ArrayBuffer|Float32Array|Int16Array} audioData
     */
    sendAudio(audioData) {
      if (!isConnected || ws?.readyState !== WebSocket.OPEN) return false
      
      let buffer
      if (audioData instanceof Float32Array) {
        // Convert float32 [-1, 1] to int16
        buffer = new Int16Array(audioData.length)
        for (let i = 0; i < audioData.length; i++) {
          const s = Math.max(-1, Math.min(1, audioData[i]))
          buffer[i] = s < 0 ? s * 0x8000 : s * 0x7FFF
        }
        ws.send(buffer.buffer)
      } else if (audioData instanceof Int16Array) {
        ws.send(audioData.buffer)
      } else if (audioData instanceof ArrayBuffer) {
        ws.send(audioData)
      } else {
        console.warn('Unsupported audio data type')
        return false
      }
      return true
    },

    /**
     * Send configuration update
     * @param {Object} config
     */
    sendConfig(config) {
      if (!isConnected || ws?.readyState !== WebSocket.OPEN) return false
      ws.send(JSON.stringify({ type: 'config', ...config }))
      return true
    },

    /**
     * Signal end of stream, process remaining buffer
     */
    finalize() {
      if (!isConnected || ws?.readyState !== WebSocket.OPEN) return false
      ws.send(JSON.stringify({ type: 'finalize' }))
      return true
    },

    /**
     * Close the connection
     */
    close() {
      if (ws) {
        ws.close()
        ws = null
      }
      isConnected = false
    },

    get isConnected() {
      return isConnected
    },
  }
}

/**
 * Health check
 * @returns {Promise<{status: string, model_loaded: boolean}>}
 */
export async function checkHealth() {
  const response = await fetch(`${API_BASE}/health`)
  return response.json()
}

export default {
  transcribeAudio,
  transcribeChunk,
  createStreamingTranscription,
  checkHealth,
}