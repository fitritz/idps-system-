import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Box, Button, Typography, Chip } from '@mui/material';
import { replayAPI, resetSimulation } from '../services/api';

const ROWS     = 100;
const INTERVAL = 0.3;

export default function ReplayControlPanel() {
  const [mode,   setMode]   = useState(null);   // null | 'safe' | 'attack'
  const [busy,   setBusy]   = useState(false);
  const [sent,   setSent]   = useState(0);
  const [alerts, setAlerts] = useState(0);
  const pollRef = useRef(null);

  const sync = useCallback(async () => {
    try {
      const d = await replayAPI.getStatus();
      if (d.running && d.config?.mode) setMode(d.config.mode);
      setSent(d.sent  ?? 0);
      setAlerts(d.alerts ?? 0);
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    sync();
    pollRef.current = setInterval(sync, 3000);
    return () => clearInterval(pollRef.current);
  }, [sync]);

  const startSafe = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await replayAPI.stop().catch(() => {});
      await new Promise(r => setTimeout(r, 600));
      await resetSimulation().catch(() => {});
      await new Promise(r => setTimeout(r, 300));
      await replayAPI.start({ rows: ROWS, interval: INTERVAL, mode: 'safe' });
      setMode('safe');
      setSent(0);
      setAlerts(0);
    } catch { /* ignore */ }
    finally { setBusy(false); }
  };

  const startAttack = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await replayAPI.stop().catch(() => {});
      await new Promise(r => setTimeout(r, 600));
      await replayAPI.start({ rows: ROWS, interval: INTERVAL, mode: 'attack' });
      setMode('attack');
      setSent(0);
      setAlerts(0);
    } catch { /* ignore */ }
    finally { setBusy(false); }
  };

  return (
    <Box sx={{
      position: 'fixed',
      bottom: 24,
      right: 24,
      zIndex: 1300,
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'flex-end',
      gap: 1,
    }}>
      {/* live stats */}
      {mode && (
        <Box sx={{ display: 'flex', gap: 0.5, mb: 0.5 }}>
          <Chip
            label={`${sent} flows`}
            size="small"
            sx={{ fontSize: 10, height: 18, bgcolor: 'rgba(0,0,0,0.6)', color: '#ccc' }}
          />
          <Chip
            label={`${alerts} alerts`}
            size="small"
            sx={{
              fontSize: 10, height: 18,
              bgcolor: mode === 'attack' ? 'rgba(239,68,68,0.3)' : 'rgba(34,197,94,0.2)',
              color:   mode === 'attack' ? '#fca5a5' : '#86efac',
            }}
          />
        </Box>
      )}

      {/* two separate buttons */}
      <Box sx={{ display: 'flex', gap: 1 }}>
        <Button
          variant={mode === 'safe' ? 'contained' : 'outlined'}
          size="small"
          disabled={busy}
          onClick={startSafe}
          sx={{
            fontWeight: 700,
            fontSize: 11,
            px: 1.5,
            py: 0.5,
            minWidth: 0,
            bgcolor:      mode === 'safe' ? '#16a34a' : undefined,
            borderColor:  '#16a34a',
            color:        mode === 'safe' ? '#fff' : '#16a34a',
            '&:hover': {
              bgcolor:    '#15803d',
              borderColor:'#15803d',
              color:      '#fff',
            },
          }}
        >
          {busy && mode !== 'attack' ? '...' : 'SAFE'}
        </Button>

        <Button
          variant={mode === 'attack' ? 'contained' : 'outlined'}
          size="small"
          disabled={busy}
          onClick={startAttack}
          sx={{
            fontWeight: 700,
            fontSize: 11,
            px: 1.5,
            py: 0.5,
            minWidth: 0,
            bgcolor:      mode === 'attack' ? '#dc2626' : undefined,
            borderColor:  '#dc2626',
            color:        mode === 'attack' ? '#fff' : '#dc2626',
            '&:hover': {
              bgcolor:    '#b91c1c',
              borderColor:'#b91c1c',
              color:      '#fff',
            },
          }}
        >
          {busy && mode !== 'safe' ? '...' : 'ATTACK'}
        </Button>
      </Box>
    </Box>
  );
}
