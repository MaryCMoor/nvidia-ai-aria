import { useState, useEffect } from 'react'

/**
 * Hook to detect mobile/tablet/desktop and orientation
 * Returns device info and updates on resize/orientation change
 */
export function useDeviceDetection() {
  const [deviceInfo, setDeviceInfo] = useState({
    isMobile: false,
    isTablet: false,
    isDesktop: true,
    isTouch: false,
    orientation: 'landscape',
    width: typeof window !== 'undefined' ? window.innerWidth : 1024,
    height: typeof window !== 'undefined' ? window.innerHeight : 768,
    pixelRatio: typeof window !== 'undefined' ? window.devicePixelRatio : 1,
    reducedMotion: false,
  })

  useEffect(() => {
    const updateDeviceInfo = () => {
      const width = window.innerWidth
      const height = window.innerHeight
      const userAgent = navigator.userAgent.toLowerCase()
      
      // Touch detection
      const isTouch = 'ontouchstart' in window || 
                      navigator.maxTouchPoints > 0 ||
                      navigator.msMaxTouchPoints > 0
      
      // Mobile/tablet detection - use both UA and screen size
      const isMobileUA = /android|webos|iphone|ipad|ipod|blackberry|iemobile|opera mini/i.test(userAgent)
      const isTabletUA = /ipad|android(?!.*mobile)|tablet/i.test(userAgent)
      
      // Size-based detection (responsive breakpoints)
      const isMobileSize = width < 640
      const isTabletSize = width >= 640 && width < 1024
      
      // Combine UA and size detection
      const isMobile = isMobileUA || isMobileSize
      const isTablet = isTabletUA || (isTabletSize && isTouch)
      const isDesktop = !isMobile && !isTablet
      
      // Orientation
      const orientation = width > height ? 'landscape' : 'portrait'
      
      // Reduced motion preference
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

      setDeviceInfo({
        isMobile,
        isTablet,
        isDesktop,
        isTouch,
        orientation,
        width,
        height,
        pixelRatio: window.devicePixelRatio || 1,
        reducedMotion,
      })
    }

    // Initial detection
    updateDeviceInfo()

    // Update on resize/orientation change
    let resizeTimeout
    const handleResize = () => {
      clearTimeout(resizeTimeout)
      resizeTimeout = setTimeout(updateDeviceInfo, 50)
    }

    window.addEventListener('resize', handleResize)
    window.addEventListener('orientationchange', () => {
      // Small delay to let dimensions settle
      setTimeout(updateDeviceInfo, 100)
    })

    // Listen for reduced motion changes
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    const handleMotionChange = () => updateDeviceInfo()
    mediaQuery.addEventListener?.('change', handleMotionChange)

    return () => {
      window.removeEventListener('resize', handleResize)
      window.removeEventListener('orientationchange', handleResize)
      mediaQuery.removeEventListener?.('change', handleMotionChange)
      clearTimeout(resizeTimeout)
    }
  }, [])

  return deviceInfo
}

/**
 * Hook for responsive canvas sizing based on device
 */
export function useResponsiveCanvas(deviceInfo, baseWidth = 1200, baseHeight = 700) {
  const [canvasSize, setCanvasSize] = useState({ width: baseWidth, height: baseHeight })

  useEffect(() => {
    const { isMobile, isTablet, width, height, pixelRatio, orientation } = deviceInfo
    
    let targetWidth, targetHeight
    
    if (isMobile) {
      // Mobile: use full screen width, reduced height for controls
      const availableHeight = orientation === 'portrait' 
        ? height * 0.55  // Leave room for header, controls, transcript
        : height * 0.7   // Landscape: more space for visualizer
      targetWidth = Math.min(width, 480) // Cap max width
      targetHeight = Math.min(availableHeight, 400)
    } else if (isTablet) {
      // Tablet: larger canvas but still responsive
      const availableHeight = orientation === 'portrait'
        ? height * 0.6
        : height * 0.75
      targetWidth = Math.min(width - 48, 800) // Account for padding
      targetHeight = Math.min(availableHeight, 550)
    } else {
      // Desktop: use configured base size
      targetWidth = baseWidth
      targetHeight = baseHeight
    }
    
    // Apply pixel ratio for crisp rendering (cap at 2 for performance)
    const effectivePixelRatio = Math.min(pixelRatio, 2)
    targetWidth = Math.floor(targetWidth * effectivePixelRatio)
    targetHeight = Math.floor(targetHeight * effectivePixelRatio)
    
    setCanvasSize({ width: targetWidth, height: targetHeight })
  }, [deviceInfo, baseWidth, baseHeight])

  return canvasSize
}

/**
 * Hook for adaptive visual settings based on device capabilities
 */
export function useAdaptiveVisuals(deviceInfo) {
  const [settings, setSettings] = useState({
    enableWaterfall: true,
    enableParticles: true,
    enableAnimations: true,
    frameRateTarget: 60,
    spectrumHistoryLength: 100,
    simplifiedMode: false,
  })

  useEffect(() => {
    const { isMobile, isTablet, isTouch, reducedMotion, pixelRatio } = deviceInfo
    
    // Adaptive settings based on device
    const newSettings = {
      // Mobile: simplify visuals for performance
      enableWaterfall: !isMobile || (isTablet && pixelRatio <= 1.5),
      enableParticles: !isMobile,
      enableAnimations: !reducedMotion,
      frameRateTarget: isMobile ? 30 : (isTablet ? 45 : 60),
      spectrumHistoryLength: isMobile ? 50 : (isTablet ? 75 : 100),
      simplifiedMode: isMobile || reducedMotion,
    }
    
    setSettings(newSettings)
  }, [deviceInfo])

  return settings
}