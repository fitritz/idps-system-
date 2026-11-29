// Design tokens for IDPS Dashboard
export const tokens = {
  // Color Palette
  colors: {
    // Severity colors (consistent across all components)
    severity: {
      critical: { main: '#EF4444', light: '#FCA5A5', dark: '#DC2626', bg: '#FEE2E2' },
      high: { main: '#F59E0B', light: '#FCD34D', dark: '#D97706', bg: '#FEF3C7' },
      medium: { main: '#3B82F6', light: '#93C5FD', dark: '#2563EB', bg: '#DBEAFE' },
      low: { main: '#10B981', light: '#6EE7B7', dark: '#059669', bg: '#D1FAE5' },
    },
    
    // Status colors
    status: {
      open: { main: '#EF4444', light: '#FCA5A5' },
      acknowledged: { main: '#F59E0B', light: '#FCD34D' },
      resolved: { main: '#10B981', light: '#6EE7B7' },
      closed: { main: '#6B7280', light: '#D1D5DB' },
    },
    
    // Brand colors
    brand: {
      primary: '#6366F1',
      secondary: '#8B5CF6',
      accent: '#EC4899',
    },
    
    // Neutral colors (for dark/light mode)
    neutral: {
      50: '#FAFAFA',
      100: '#F5F5F5',
      200: '#E5E5E5',
      300: '#D4D4D4',
      400: '#A3A3A3',
      500: '#737373',
      600: '#525252',
      700: '#404040',
      800: '#262626',
      900: '#171717',
      950: '#0A0A0A',
    },
  },
  
  // Spacing scale (4px base)
  spacing: {
    xs: 4,
    sm: 8,
    md: 16,
    lg: 24,
    xl: 32,
    '2xl': 48,
    '3xl': 64,
  },
  
  // Border radius
  radius: {
    sm: 4,
    md: 8,
    lg: 12,
    xl: 16,
    full: 9999,
  },
  
  // Shadows
  shadows: {
    sm: '0 1px 2px 0 rgba(0, 0, 0, 0.05)',
    md: '0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06)',
    lg: '0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -2px rgba(0, 0, 0, 0.05)',
    xl: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)',
  },
  
  // Typography scale
  typography: {
    fontFamily: '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    fontSize: {
      xs: 11,
      sm: 13,
      base: 14,
      lg: 16,
      xl: 18,
      '2xl': 20,
      '3xl': 24,
      '4xl': 32,
      '5xl': 40,
    },
    fontWeight: {
      normal: 400,
      medium: 500,
      semibold: 600,
      bold: 700,
    },
    lineHeight: {
      tight: 1.25,
      normal: 1.5,
      relaxed: 1.75,
    },
  },
  
  // Transitions
  transitions: {
    fast: '150ms cubic-bezier(0.4, 0, 0.2, 1)',
    base: '200ms cubic-bezier(0.4, 0, 0.2, 1)',
    slow: '300ms cubic-bezier(0.4, 0, 0.2, 1)',
  },
};

export default tokens;
