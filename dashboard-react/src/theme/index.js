import { createTheme } from '@mui/material/styles';
import { tokens } from './tokens';

export const getTheme = (mode = 'dark') => {
  const isDark = mode === 'dark';
  
  return createTheme({
    palette: {
      mode,
      primary: {
        main: tokens.colors.brand.primary,
      },
      secondary: {
        main: tokens.colors.brand.secondary,
      },
      background: {
        default: isDark ? tokens.colors.neutral[950] : tokens.colors.neutral[50],
        paper: isDark ? tokens.colors.neutral[900] : '#FFFFFF',
      },
      text: {
        primary: isDark ? tokens.colors.neutral[100] : tokens.colors.neutral[900],
        secondary: isDark ? tokens.colors.neutral[400] : tokens.colors.neutral[600],
      },
      divider: isDark ? tokens.colors.neutral[800] : tokens.colors.neutral[200],
      error: {
        main: tokens.colors.severity.critical.main,
      },
      warning: {
        main: tokens.colors.severity.high.main,
      },
      info: {
        main: tokens.colors.severity.medium.main,
      },
      success: {
        main: tokens.colors.severity.low.main,
      },
    },
    typography: {
      fontFamily: tokens.typography.fontFamily,
      fontSize: tokens.typography.fontSize.base,
      h1: {
        fontSize: tokens.typography.fontSize['5xl'],
        fontWeight: tokens.typography.fontWeight.bold,
        lineHeight: tokens.typography.lineHeight.tight,
      },
      h2: {
        fontSize: tokens.typography.fontSize['4xl'],
        fontWeight: tokens.typography.fontWeight.bold,
        lineHeight: tokens.typography.lineHeight.tight,
      },
      h3: {
        fontSize: tokens.typography.fontSize['3xl'],
        fontWeight: tokens.typography.fontWeight.semibold,
        lineHeight: tokens.typography.lineHeight.tight,
      },
      h4: {
        fontSize: tokens.typography.fontSize['2xl'],
        fontWeight: tokens.typography.fontWeight.semibold,
        lineHeight: tokens.typography.lineHeight.tight,
      },
      h5: {
        fontSize: tokens.typography.fontSize.xl,
        fontWeight: tokens.typography.fontWeight.semibold,
      },
      h6: {
        fontSize: tokens.typography.fontSize.lg,
        fontWeight: tokens.typography.fontWeight.semibold,
      },
      body1: {
        fontSize: tokens.typography.fontSize.base,
        lineHeight: tokens.typography.lineHeight.normal,
      },
      body2: {
        fontSize: tokens.typography.fontSize.sm,
        lineHeight: tokens.typography.lineHeight.normal,
      },
      caption: {
        fontSize: tokens.typography.fontSize.xs,
        lineHeight: tokens.typography.lineHeight.normal,
      },
    },
    shape: {
      borderRadius: tokens.radius.md,
    },
    shadows: [
      'none',
      tokens.shadows.sm,
      tokens.shadows.md,
      tokens.shadows.lg,
      tokens.shadows.xl,
      // Add more shadows as needed
      ...Array(20).fill(tokens.shadows.xl),
    ],
    components: {
      MuiButton: {
        styleOverrides: {
          root: {
            textTransform: 'none',
            fontWeight: tokens.typography.fontWeight.medium,
            borderRadius: tokens.radius.md,
            transition: tokens.transitions.fast,
          },
        },
      },
      MuiCard: {
        styleOverrides: {
          root: {
            borderRadius: tokens.radius.lg,
            border: `1px solid ${isDark ? tokens.colors.neutral[800] : tokens.colors.neutral[200]}`,
          },
        },
      },
      MuiPaper: {
        styleOverrides: {
          root: {
            backgroundImage: 'none',
          },
        },
      },
      MuiChip: {
        styleOverrides: {
          root: {
            borderRadius: tokens.radius.md,
            fontWeight: tokens.typography.fontWeight.medium,
          },
        },
      },
      MuiTableCell: {
        styleOverrides: {
          root: {
            borderBottom: `1px solid ${isDark ? tokens.colors.neutral[800] : tokens.colors.neutral[200]}`,
          },
        },
      },
    },
  });
};

export { tokens };
