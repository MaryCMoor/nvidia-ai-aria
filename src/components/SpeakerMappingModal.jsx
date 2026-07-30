import React, { useState, useEffect } from 'react'
import { VoiceSignature } from '../audio/AudioProcessor'
import { UsersIcon, MicIcon, CheckIcon, EditIcon, XIcon, PlayIcon } from './Icons'

export default function SpeakerMappingModal({ 
  theme, 
  autoSpeakers, 
  segments, 
  playbackAudioUrl, 
  audioEngine,
  onComplete, 
  onCancel 
}) {
  const [mappings, setMappings] = useState({}) // clusterId -> { name, role }
  const [editingClusterId, setEditingClusterId] = useState(null)
  const [editName, setEditName] = useState('')
  const [editRole, setEditRole] = useState('')
  const [playingClusterId, setPlayingClusterId] = useState(null)
  const [audioElements, setAudioElements] = useState({})
  
  // Initialize mappings with auto-detected speaker names
  useEffect(() => {
    const initialMappings = {}
    for (const speaker of autoSpeakers) {
      initialMappings[speaker.clusterId] = {
        name: speaker.name,
        role: ''
      }
    }
    setMappings(initialMappings)
  }, [autoSpeakers])
  
  // Create audio elements for each speaker's segments
  useEffect(() => {
    if (!playbackAudioUrl || !segments.length) return
    
    const elements = {}
    for (const speaker of autoSpeakers) {
      const speakerSegments = segments.filter(s => s.speakerId === speaker.clusterId)
      if (speakerSegments.length > 0) {
        // We'll use the main audio URL and seek to segments
        elements[speaker.clusterId] = new Audio(playbackAudioUrl)
      }
    }
    setAudioElements(elements)
    
    return () => {
      Object.values(elements).forEach(audio => {
        audio.pause()
        audio.src = ''
      })
    }
  }, [playbackAudioUrl, segments, autoSpeakers])
  
  const handlePlayCluster = (clusterId) => {
    const audio = audioElements[clusterId]
    if (!audio) return
    
    const speakerSegments = segments.filter(s => s.speakerId === clusterId)
    if (!speakerSegments.length) return
    
    // Stop any currently playing
    Object.values(audioElements).forEach(a => a.pause())
    
    if (playingClusterId === clusterId) {
      setPlayingClusterId(null)
      return
    }
    
    // Play first segment of this speaker
    const firstSeg = speakerSegments[0]
    audio.currentTime = firstSeg.startTime / 1000
    audio.play().catch(console.error)
    setPlayingClusterId(clusterId)
    
    // Auto-stop at end of segment
    const handleTimeUpdate = () => {
      const lastSeg = speakerSegments[speakerSegments.length - 1]
      if (audio.currentTime >= lastSeg.endTime / 1000) {
        audio.pause()
        setPlayingClusterId(null)
        audio.removeEventListener('timeupdate', handleTimeUpdate)
      }
    }
    audio.addEventListener('timeupdate', handleTimeUpdate)
  }
  
  const handleEditClick = (clusterId) => {
    const mapping = mappings[clusterId]
    setEditingClusterId(clusterId)
    setEditName(mapping.name)
    setEditRole(mapping.role)
  }
  
  const handleSaveEdit = () => {
    if (!editingClusterId || !editName.trim()) return
    setMappings(prev => ({
      ...prev,
      [editingClusterId]: { ...prev[editingClusterId], name: editName.trim(), role: editRole.trim() }
    }))
    setEditingClusterId(null)
    setEditName('')
    setEditRole('')
  }
  
  const handleCancelEdit = () => {
    setEditingClusterId(null)
    setEditName('')
    setEditRole('')
  }
  
  const handleComplete = () => {
    // Convert mappings to VoiceSignature objects
    const signatures = []
    for (const speaker of autoSpeakers) {
      const mapping = mappings[speaker.clusterId]
      if (!mapping) continue
      
      const sig = new VoiceSignature(mapping.name, mapping.role, speaker.color)
      sig.id = speaker.clusterId
      
      // Add enrollments from segments
      for (const seg of segments) {
        if (seg.speakerId === speaker.clusterId && seg.features) {
          sig.addEnrollment(seg.features)
        }
      }
      
      signatures.push(sig)
    }
    onComplete(signatures)
  }
  
  const colors = {
    light: { bg: '#f8fafc', surface: '#fff', border: '#e2e8f0', text: '#0f172a', textSecondary: '#475569', textMuted: '#94a3b8', primary: '#3b82f6', primaryHover: '#2563eb', danger: '#ef4444', success: '#10b981', shadow: '0 1px 3px rgba(15,23,42,0.1)', shadowLg: '0 10px 25px rgba(15,23,42,0.15)', radius: '8px', radiusLg: '12px', transition: '150ms ease' },
    dark: { bg: '#0f172a', surface: '#1e293b', border: '#334155', text: '#f1f5f9', textSecondary: '#cbd5e1', textMuted: '#64748b', primary: '#60a5fa', primaryHover: '#3b82f6', danger: '#f87171', success: '#34d399', shadow: '0 1px 3px rgba(0,0,0,0.3)', shadowLg: '0 10px 25px rgba(0,0,0,0.4)', radius: '8px', radiusLg: '12px', transition: '150ms ease' }
  }[theme]
  
  const totalSegments = segments.filter(s => !s.isSilence).length
  const totalDuration = segments.reduce((sum, s) => sum + (s.endTime - s.startTime), 0) / 1000
  
  return (
    <div className="panel-overlay" onClick={onCancel} style={{
      position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.5)', zIndex: 199,
      animation: 'fadeIn 200ms ease-out'
    }}>
      <div className="speaker-mapping-modal" style={{
        position: 'fixed', top: '50%', left: '50%', transform: 'translate(-50%, -50%)',
        width: '720px', maxWidth: '95vw', maxHeight: '85vh',
        background: colors.surface, border: `1px solid ${colors.border}`,
        borderRadius: colors.radiusLg, boxShadow: colors.shadowLg, zIndex: 200,
        display: 'flex', flexDirection: 'column', animation: 'modalIn 200ms ease-out'
      }} onClick={e => e.stopPropagation()}>
        <style jsx>{`
          @keyframes modalIn { from { opacity: 0; transform: translate(-50%, -50%) scale(0.95); } to { opacity: 1; transform: translate(-50%, -50%) scale(1); } }
          @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
        `}</style>
        
        <div className="panel-header" style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '20px 24px', borderBottom: `1px solid ${colors.border}`
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: 'linear-gradient(135deg, var(--primary), var(--accent))', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white' }}>
              <UsersIcon size={20} />
            </div>
            <div>
              <h2 style={{ margin: 0, fontSize: '1.125rem', fontWeight: 600, color: colors.text }}>
                Identify Speakers
              </h2>
              <p style={{ margin: '4px 0 0', fontSize: '0.8125rem', color: colors.textMuted }}>
                {autoSpeakers.length} voice{autoSpeakers.length !== 1 ? 's' : ''} detected • {totalSegments} segments • {totalDuration.toFixed(1)}s total
              </p>
            </div>
          </div>
          <button onClick={onCancel} style={{
            width: '32px', height: '32px', border: 'none', background: colors.surfaceHover,
            borderRadius: '8px', color: colors.textSecondary, cursor: 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'all var(--transition)'
          }} onMouseOver={e => e.target.style.background = colors.border} onMouseOut={e => e.target.style.background = colors.surfaceHover}>
            <XIcon size={20} />
          </button>
        </div>
        
        <div className="panel-content" style={{ padding: '20px 24px', overflowY: 'auto', flex: 1 }}>
          <p style={{ fontSize: '0.875rem', color: colors.textSecondary, marginBottom: '20px', lineHeight: 1.6 }}>
            The meeting has been analyzed and <strong>{autoSpeakers.length} distinct voice{autoSpeakers.length !== 1 ? 's' : ''}</strong> were detected automatically. 
            Listen to each speaker's audio and assign names/roles. You can edit these later.
          </p>
          
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {autoSpeakers.map((speaker, index) => {
              const mapping = mappings[speaker.clusterId]
              const speakerSegments = segments.filter(s => s.speakerId === speaker.clusterId)
              const speakerDuration = speakerSegments.reduce((sum, s) => sum + (s.endTime - s.startTime), 0) / 1000
              const isEditing = editingClusterId === speaker.clusterId
              const isPlaying = playingClusterId === speaker.clusterId
              
              return (
                <div key={speaker.clusterId} style={{
                  background: colors.surfaceHover, border: `1px solid ${colors.border}`,
                  borderRadius: colors.radius, overflow: 'hidden',
                  borderLeft: `4px solid ${speaker.color}`
                }}>
                  <div style={{ padding: '16px', display: 'flex', alignItems: 'center', gap: '16px' }}>
                    {/* Speaker color indicator + play button */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <div style={{ 
                        width: '44px', height: '44px', borderRadius: '50%', 
                        background: speaker.color, display: 'flex', alignItems: 'center', justifyContent: 'center',
                        flexShrink: 0, boxShadow: `0 0 0 3px ${speaker.color}33`
                      }}>
                        <span style={{ fontWeight: 700, fontSize: '1rem', color: 'white' }}>
                          {index + 1}
                        </span>
                      </div>
                      
                      <button 
                        onClick={() => handlePlayCluster(speaker.clusterId)}
                        disabled={!audioElements[speaker.clusterId]}
                        style={{
                          width: '40px', height: '40px', borderRadius: '50%',
                          background: isPlaying ? colors.primary : colors.surface,
                          color: isPlaying ? 'white' : colors.text, cursor: 'pointer',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          transition: 'all var(--transition)', 
                          border: `1px solid ${colors.border}`,
                          opacity: audioElements[speaker.clusterId] ? 1 : 0.5
                        }}
                        onMouseOver={e => !e.target.disabled && (e.target.style.background = isPlaying ? colors.primaryHover : colors.border)}
                        onMouseOut={e => !e.target.disabled && (e.target.style.background = isPlaying ? colors.primary : colors.surface)}
                      >
                        {isPlaying ? <span style={{width:'6px',height:'6px',background:'white',borderRadius:'1px'}} /> : <PlayIcon size={18} />}
                      </button>
                    </div>
                    
                    {/* Name/Role - editable */}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      {isEditing ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                          <input
                            type="text"
                            value={editName}
                            onChange={e => setEditName(e.target.value)}
                            onKeyDown={e => e.key === 'Enter' && handleSaveEdit()}
                            autoFocus
                            style={{
                              padding: '8px 12px', border: `1px solid ${colors.primary}`, borderRadius: '6px',
                              background: colors.surface, color: colors.text, fontSize: '0.9375rem',
                              fontWeight: 600, outline: 'none', fontFamily: 'inherit'
                            }}
                            placeholder="Speaker name"
                          />
                          <input
                            type="text"
                            value={editRole}
                            onChange={e => setEditRole(e.target.value)}
                            onKeyDown={e => e.key === 'Enter' && handleSaveEdit()}
                            style={{
                              padding: '8px 12px', border: `1px solid ${colors.border}`, borderRadius: '6px',
                              background: colors.surface, color: colors.text, fontSize: '0.8125rem',
                              outline: 'none', fontFamily: 'inherit'
                            }}
                            placeholder="Role (optional)"
                          />
                          <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
                            <button onClick={handleSaveEdit} style={{
                              padding: '6px 12px', borderRadius: '6px', border: 'none',
                              background: colors.primary, color: 'white', fontSize: '0.75rem',
                              fontWeight: 500, cursor: 'pointer'
                            }}>Save</button>
                            <button onClick={handleCancelEdit} style={{
                              padding: '6px 12px', borderRadius: '6px', border: `1px solid ${colors.border}`,
                              background: colors.surface, color: colors.textSecondary, fontSize: '0.75rem',
                              fontWeight: 500, cursor: 'pointer'
                            }}>Cancel</button>
                          </div>
                        </div>
                      ) : (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                          <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 600, color: colors.text }}>
                            {mapping.name}
                          </h3>
                          {mapping.role && (
                            <span style={{
                              padding: '2px 8px', borderRadius: '999px', fontSize: '0.7rem',
                              fontWeight: 500, textTransform: 'uppercase', letterSpacing: '0.03em',
                              background: `${speaker.color}22`, color: speaker.color
                            }}>
                              {mapping.role}
                            </span>
                          )}
                          {!mapping.role && (
                            <span style={{ fontSize: '0.75rem', color: colors.textMuted }}>
                              No role assigned
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                    
                    {/* Stats & Edit button */}
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '16px' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '2px' }}>
                        <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.875rem', fontWeight: 600, color: colors.text }}>
                          {speakerDuration.toFixed(1)}s
                        </span>
                        <span style={{ fontSize: '0.7rem', color: colors.textMuted }}>
                          {speakerSegments.length} segment{speakerSegments.length !== 1 ? 's' : ''}
                        </span>
                      </div>
                      <button 
                        onClick={() => handleEditClick(speaker.clusterId)}
                        disabled={isEditing}
                        style={{
                          padding: '8px', borderRadius: '8px',
                          background: colors.surface, color: colors.textSecondary, cursor: 'pointer',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          transition: 'all var(--transition)', 
                          border: `1px solid ${colors.border}`,
                          opacity: isEditing ? 0.5 : 1
                        }}
                        onMouseOver={e => !e.target.disabled && (e.target.style.background = colors.border)}
                        onMouseOut={e => !e.target.disabled && (e.target.style.background = colors.surface)}
                      >
                        <EditIcon size={18} />
                      </button>
                    </div>
                  </div>
                  
                  {/* Segment timeline preview */}
                  {speakerSegments.length > 0 && (
                    <div style={{
                      padding: '0 16px 16px', borderTop: `1px solid ${colors.border}`,
                      background: colors.surface
                    }}>
                      <div style={{ 
                        height: '32px', background: colors.bg, borderRadius: '4px', 
                        position: 'relative', overflow: 'hidden'
                      }}>
                        {speakerSegments.map(seg => (
                          <div key={seg.id} style={{
                            position: 'absolute', top: 0, bottom: 0,
                            left: `${(seg.startTime / totalDuration / 1000) * 100}%`,
                            width: `${Math.max(1, (seg.endTime - seg.startTime) / totalDuration / 1000 * 100)}%`,
                            background: speaker.color, opacity: 0.7,
                            borderRadius: '2px', minWidth: '2px'
                          }} />
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
          
          {autoSpeakers.length === 0 && (
            <div style={{ 
              textAlign: 'center', padding: '40px 20px', color: colors.textMuted,
              background: colors.surfaceHover, borderRadius: colors.radius,
              border: `1px dashed ${colors.border}`
            }}>
              <MicIcon size={48} style={{ marginBottom: '16px', opacity: 0.5 }} />
              <p style={{ fontSize: '1rem', marginBottom: '8px' }}>No speakers detected</p>
              <p style={{ fontSize: '0.875rem' }}>Try recording a longer meeting or check microphone levels</p>
            </div>
          )}
        </div>
        
        <div className="panel-footer" style={{
          display: 'flex', justifyContent: 'flex-end', gap: '12px',
          padding: '16px 24px', borderTop: `1px solid ${colors.border}`,
          background: colors.surfaceHover, borderRadius: `0 0 ${colors.radiusLg} ${colors.radiusLg}`
        }}>
          <button onClick={onCancel} style={{
            padding: '10px 20px', borderRadius: colors.radius, border: `1px solid ${colors.border}`,
            background: colors.surface, color: colors.text, fontSize: '0.875rem',
            fontWeight: 500, cursor: 'pointer', transition: 'all var(--transition)'
          }} onMouseOver={e => e.target.style.background = colors.border} onMouseOut={e => e.target.style.background = colors.surface}>
            Cancel
          </button>
          <button onClick={handleComplete} disabled={autoSpeakers.length === 0} style={{
            padding: '10px 20px', borderRadius: colors.radius, border: 'none',
            background: colors.primary, color: 'white', fontSize: '0.875rem',
            fontWeight: 500, cursor: 'pointer', transition: 'all var(--transition)',
            opacity: autoSpeakers.length === 0 ? 0.5 : 1, display: 'flex', alignItems: 'center', gap: '8px'
          }} onMouseOver={e => !e.target.disabled && (e.target.style.background = colors.primaryHover)} onMouseOut={e => !e.target.disabled && (e.target.style.background = colors.primary)}>
            <CheckIcon size={18} />
            Save & Continue ({autoSpeakers.length})
          </button>
        </div>
      </div>
    </div>
  )
}