# Enterprise Meeting Voice Analyzer - User Walkthrough

## Quick Start (30 seconds)

1. **Open the app** → `http://127.0.0.1:5173` (or your deployed URL)
2. **Allow microphone** when browser prompts (or click "Continue Without Microphone" to upload a file)
3. **Add participants** in the left sidebar (Name + Role)
4. **Enroll each speaker** → Click the 🎙️ microphone icon next to their name, speak for 5 seconds
5. **Start Meeting** → Click "Start Meeting" (large blue button)
6. **Watch live** → Real-time waveform, spectrum, speaker timeline, and transcript
7. **Stop & Export** → Click "Stop Meeting" → "Export Transcript (JSON)"

---

## Detailed Walkthrough

### 1. First Load - Microphone Permission

When you first open the app, you'll see a **Microphone Permission dialog**:

```
┌─────────────────────────────────────────┐
│         🎙️ Microphone Access Required    │
│                                         │
│  This application needs microphone      │
│  access for real-time speaker           │
│  diarization and voice enrollment.      │
│                                         │
│  ✅ Voice enrollment & speaker ID       │
│  ✅ Real-time meeting transcription     │
│  ✅ Audio recording & playback          │
│                                         │
│  [ Allow Microphone Access ]            │
│  [ Continue Without Microphone ]        │
│                                         │
│  🔒 Your audio is processed locally.    │
│  No data leaves your device.            │
└─────────────────────────────────────────┘
```

**Options:**
- **Allow Microphone Access** → Triggers browser permission prompt → Choose "Allow"
- **Continue Without Microphone** → Opens file upload for existing recordings

> **If you accidentally denied permission:** The dialog will show browser-specific instructions (Chrome/Firefox/Safari/Edge) with screenshots of where to click in the address bar.

---

### 2. Add Participants (Sidebar)

**Left Sidebar → "Add Participant" section:**

| Field | Example | Purpose |
|-------|---------|---------|
| Name | "Sarah Chen" | Display name in transcript |
| Role | "Product Lead" | Optional context badge |

Click **"Add Participant"** → Speaker card appears in "Enrolled Speakers" list with:
- Color indicator (auto-assigned: Indigo, Teal, Green, Amber, Red...)
- Status: "Not enrolled - click microphone to calibrate"
- Share of Voice: 0% (updates during meeting)

> **Pro tip:** Add all expected speakers *before* the meeting starts. You can add more during recording but enrollment requires stopping.

---

### 3. Voice Enrollment (Critical Step!)

**For each speaker, click the 🎙️ icon on their card:**

```
┌─────────────────────────────────────────┐
│  Speaker: Sarah Chen (Product Lead)     │
│  Status: Calibrating voice... 45%       │
│  ████████████░░░░░░░░░░░░░░░░░░░░░░░░  │
│                                         │
│  Please speak naturally for 5 seconds.  │
│  Say: "Hello, this is Sarah speaking..." │
└─────────────────────────────────────────┘
```

**What happens:**
1. 5-second countdown starts
2. Audio captured → Analyzed (pitch, timbre, spectral centroid)
3. Creates **VoiceSignature** (unique voice fingerprint)
4. Status changes to **"Voice enrolled ✓"**
5. Share of Voice tracking now works for this speaker

**Requirements:**
- Quiet environment (background noise < -50dB)
- Speak naturally at normal volume
- 5 seconds minimum (auto-stops)
- One speaker at a time

> **Why enroll?** Without enrollment, speakers show as "Unknown Speaker" and Share of Voice is inaccurate. Enrollment enables accurate diarization.

---

### 4. Start Meeting

Once ≥1 speaker is enrolled, the **"Start Meeting"** button becomes active:

```
[ 🎙️ Start Meeting ]    ← Blue, prominent
[ 🛑 Stop Meeting ]     ← Red (disabled until recording)
[ ▶️ Playback Recording ] ← Gray (disabled until recording exists)
[ 📥 Export Transcript ] ← Gray (disabled until speakers exist)
```

**Click "Start Meeting"** → Status badge changes to **"RECORDING"** with pulsing red dot.

---

### 5. Live Visualization (Main Canvas)

**Top 60% - Real-time Audio:**

| View | What You See |
|------|--------------|
| **Oscilloscope** | Live waveform (green = current speaker's color) |
| **Spectrum** | Frequency bars (bass → treble, height = amplitude) |
| **Pitch** | Fundamental frequency line (Hz) |
| **Volume** | RMS level meter (dB) |

**Bottom 40% - Speaker Timeline:**

```
Time →
┌────────────────────────────────────────────────────────┐
│ ████████░░░░░████░░░██████████░░░░░░░████████░░░░░░░░░░ │
│ Sarah    Silence   Mike    Sarah      Silence   Sarah   │
│ 0:00     0:15     0:22     0:35       0:50     1:05    │
└────────────────────────────────────────────────────────┘
```

- Colored blocks = speaker segments (match speaker colors)
- Gray = silence
- White = unknown/unidentified
- Auto-scrolls, keeps last 60 seconds visible

---

### 6. Live Transcript (Bottom Panel)

**Real-time diarized segments appear as they happen:**

```
┌────────────────────────────────────────────────────────┐
│ 🔴 LIVE Transcript (3 segments)                    [📋] │
├────────────────────────────────────────────────────────┤
│ █ Sarah Chen (Product Lead)    0:00 - 0:15            │
│ "Let's review the quarterly metrics and discuss..."   │
│ [Edit] [Save] [Cancel]                                  │
├────────────────────────────────────────────────────────┤
│ █ Mike Torres (Engineering)     0:22 - 0:34           │
│ "The API latency has improved significantly..."       │
│ [Edit] [Save] [Cancel]                                  │
├────────────────────────────────────────────────────────┤
│ █ Sarah Chen (Product Lead)    0:35 - 0:50            │
│ "We need to allocate more resources to mobile..."     │
└────────────────────────────────────────────────────────┘
```

**Features:**
- Click **Edit** → Modify text inline
- Click **Save** → Persists to export
- Current speaker highlighted with colored border
- Auto-scrolls to latest segment

---

### 7. Share of Voice (Sidebar - Updates Live)

```
Share of Voice
┌─────────────────────────────────────────┐
│ █ Sarah Chen        42.3% ████████░░░░░░░ │
│ █ Mike Torres       35.1% ██████░░░░░░░░░░ │
│ █ Unknown Speaker   22.6% ████░░░░░░░░░░░ │
└─────────────────────────────────────────┘
```

- Updates every second during recording
- Percentages = speaking time / total meeting time
- Unknown = segments not matching enrolled voices

---

### 8. Stop Meeting & Review

**Click "Stop Meeting"** → Recording stops, status: **"READY"**

Now you can:
1. **Playback Recording** → Opens modal with full timeline + audio player
2. **Export Transcript (JSON)** → Downloads complete meeting data

---

### 9. Playback Modal

```
┌────────────────────────────────────────────────────────┐
│ ▶️ Playback Recording                              [×] │
├────────────────────────────────────────────────────────┤
│ ████████░░░░░████░░░██████████░░░░░░░████████░░░░░░░░░░ │  ← Timeline
│ 0:00              1:30              3:00              4:30│
├────────────────────────────────────────────────────────┤
│ [⏮] [⏸/▶] [⏭]     1:45 / 4:30     [🔊] ━━━━━━━━━━━━━  │
├────────────────────────────────────────────────────────┤
│ Current: Sarah Chen (Product Lead)                      │
│ "Let's review the quarterly metrics..."                 │
└────────────────────────────────────────────────────────┘
```

- Click timeline to seek
- Segment highlights as audio plays
- Speed controls (0.5x, 1x, 1.5x, 2x)
- Volume slider

---

### 10. Export JSON

**Click "Export Transcript (JSON)"** → Downloads `meeting-transcript-<timestamp>.json`

```json
{
  "version": "1.0",
  "exportedAt": "2026-01-15T14:32:00.000Z",
  "duration": 270000,
  "speakers": [
    {
      "id": "uuid",
      "name": "Sarah Chen",
      "role": "Product Lead",
      "color": "#4f46e5",
      "enrollments": 1
    }
  ],
  "segments": [
    {
      "id": "uuid",
      "speakerId": "uuid",
      "speakerName": "Sarah Chen",
      "speakerColor": "#4f46e5",
      "startTime": 0,
      "endTime": 15000,
      "text": "Let's review the quarterly metrics...",
      "confidence": 0.92
    }
  ],
  "shareOfVoice": {
    "Sarah Chen": 42.3,
    "Mike Torres": 35.1,
    "Unknown Speaker": 22.6
  }
}
```

---

## No Microphone? Upload a Recording!

**Click "Continue Without Microphone"** → Opens **Audio File Upload**:

```
┌─────────────────────────────────────────┐
│         📁 Upload Meeting Recording      │
│                                         │
│  Drag & drop or click to select         │
│  Supported: WAV, MP3, WebM, OGG, M4A    │
│  Max size: 100MB                        │
│                                         │
│  ┌─────────────────────────────────┐   │
│  │ 📄 quarterly-review.mp3 (24MB)  │   │
│  │ ▶️ 0:00 / 45:32  [🔊] ━━━━━━━━━  │   │
│  └─────────────────────────────────┘   │
│                                         │
│  [ Process & Analyze ]                  │
│  [ Cancel ]                             │
└─────────────────────────────────────────┘
```

**Process & Analyze** runs full diarization offline:
1. Decodes audio → 48kHz mono
2. Processes in 4096-sample chunks through DiarizationEngine
3. Generates segments, timeline, share of voice
4. Creates WAV blob for playback
5. Results appear in transcript/timeline/playback just like live

---

## Settings & Calibration

**Sidebar → Gear icon (⚙️) → Calibration Panel:**

| Setting | Default | Range | Effect |
|---------|---------|-------|--------|
| Noise Gate | -50 dB | -80 to -20 | Silences below threshold |
| ID Threshold | 0.65 | 0.3 - 0.9 | Similarity for speaker match |
| Pitch Weight | 0.3 | 0 - 1 | Importance of pitch vs timbre |
| Timbre Weight | 0.7 | 0 - 1 | Importance of spectral shape |

**Adjust if:**
- Too many "Unknown" → Lower ID Threshold
- False speaker switches → Raise ID Threshold
- Background noise picked up → Raise Noise Gate (e.g., -40dB)

---

## Mobile Usage

**Phone/Tablet optimized:**
- Hamburger menu (☰) opens/closes sidebar drawer
- Canvas scales to screen width
- Touch-friendly buttons (44px+ targets)
- Landscape mode reduces header/transcript height
- Safe-area insets for notched devices

---

## Theme Toggle

**Bottom-right floating button** (🌙/☀️):
- **Dark mode** (default) - Slate/Indigo/Teal, easy on eyes
- **Light mode** - Clean white/blue, better for printing
- Persists in localStorage

---

## Keyboard Shortcuts

| Key | Action |
|-----|--------|
| `Space` | Play/Pause (in playback modal) |
| `←/→` | Seek ±5s (in playback modal) |
| `M` | Toggle mute |
| `Escape` | Close modals/overlays |

---

## Troubleshooting

| Issue | Solution |
|-------|----------|
| "Microphone not found" | Check OS privacy settings → Allow browser mic access |
| "Permission denied" | Click mic icon in address bar → Allow → Refresh |
| No speakers detected | Enroll each speaker (5 sec each), speak clearly |
| "Unknown Speaker" dominant | Lower ID Threshold to 0.5, re-enroll in quieter room |
| Audio choppy | Close other tabs, check CPU usage |
| File upload fails | Use WAV/MP3 < 100MB, try Chrome/Edge |
| Theme not applying | Refresh page (localStorage sync issue) |

---

## Architecture (For Developers)

```
src/
├── App.jsx                 # Main orchestrator, state, layout
├── constants/index.js      # All config: audio, visual, colors
├── audio/
│   └── AudioProcessor.js   # DSP: autocorrelation, FFT, cosine similarity
├── hooks/
│   └── useAudioEngine.js   # Web Audio lifecycle, enrolment, diarization
├── components/
│   ├── Header.jsx          # Top bar, status, stats, theme toggle
│   ├── Sidebar.jsx         # Participants, enrollment, controls (mobile drawer)
│   ├── VisualizerCanvas.jsx # Split-screen canvas 2D render loop
│   ├── TranscriptFeed.jsx  # Live editable diarized segments
│   ├── Controls.jsx        # Record/Stop/Play/Export/Mute bar
│   ├── CalibrationPanel.jsx # Noise gate, threshold, weights
│   ├── AudioFileUpload.jsx # Drag-drop, preview, offline processing
│   ├── MicrophonePermission.jsx # Guided permission flow
│   ├── PlaybackModal.jsx   # Timeline-synced audio player
│   ├── ExportModal.jsx     # JSON preview & download
│   ├── ErrorOverlay.jsx    # Toast notifications
│   ├── Icons.jsx           # 18 inline SVGs
│   └── ThemeToggle.jsx     # Dark/light floating button
└── styles via App.css      # 1300+ lines B2B SaaS design system
```

**Tech Stack:**
- React 18 + Vite 5
- Web Audio API (AnalyserNode, OfflineAudioContext)
- Canvas 2D (single RAF loop, 1400×800 internal)
- Zero external audio/ML dependencies
- All DSP client-side (autocorrelation, FFT, cosine similarity)

---

## Privacy & Security

- **100% client-side** - No server, no cloud, no tracking
- Audio never leaves browser
- Speaker signatures stored in localStorage (optional)
- Works offline after first load (PWA-ready)
- HTTPS required for microphone (localhost exempt)

---

## Browser Support

| Browser | Microphone | File Upload | Offline |
|---------|------------|-------------|---------|
| Chrome 108+ | ✅ | ✅ | ✅ |
| Firefox 108+ | ✅ | ✅ | ✅ |
| Safari 15.4+ | ✅ | ✅ | ✅ |
| Edge 108+ | ✅ | ✅ | ✅ |
| Mobile Safari | ✅ | ✅ | ✅ |
| Chrome Android | ✅ | ✅ | ✅ |

> **Requires:** `getUserMedia`, `AudioContext`, `OfflineAudioContext`, `FileReader`, `Canvas 2D`

---

## Next Steps

1. **Run a test meeting** with 2-3 colleagues
2. **Tune calibration** for your room acoustics
3. **Export JSON** → Integrate with your analytics pipeline
4. **Customize colors/branding** in `constants/index.js`
5. **Add Web Speech API** for real transcription (currently placeholder)

---

**Built with:** React 18, Vite 5, Web Audio API, Canvas 2D  
**No external dependencies** beyond React/Vite  
**License:** MIT