import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Box } from '@mui/material';
import { replayAPI, resetSimulation } from '../services/api';

const ROWS     = 100;
const INTERVAL = 0.3;

export default function SimulationButtons() {
  const [mode,  setMode]  = useState(null);
  const [busy,  setBusy]  = useState(false);
  const pollRef = useRef(null);

  const sync = useCallback(async () => {
    try {
      const d = await replayAPI.getStatus();
      if (d.running && d.config?.mode) setMode(d.config.mode);
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    sync();
    pollRef.current = setInterval(sync, 5000);
    return () => clearInterval(pollRef.current);
  }, [sync]);

  const startSafe = async () => {
    if (busy) return;
    setBusy(true);
    setMode('safe');
    try {
      await replayAPI.stop().catch(() => {});
      await new Promise(r => setTimeout(r, 600));
      await resetSimulation().catch(() => {});
      await new Promise(r => setTimeout(r, 300));
      await replayAPI.start({ rows: ROWS, interval: INTERVAL, mode: 'safe' });
    } catch { /* ignore */ }
    finally { setBusy(false); }
  };

  const startAttack = async () => {
    if (busy) return;
    setBusy(true);
    setMode('attack');
    try {
      await replayAPI.stop().catch(() => {});
      await new Promise(r => setTimeout(r, 600));
      await replayAPI.start({ rows: ROWS, interval: INTERVAL, mode: 'attack' });
    } catch { /* ignore */ }
    finally { setBusy(false); }
  };

  // Always 12% — static, never changes
  const safeOpacity   = 0.12;
  const attackOpacity = 0.12;

  const btnBase = {
    display:       'inline-flex',
    alignItems:    'center',
    justifyContent:'center',
    flex:          1,
    padding:       '4px 0',
    fontSize:      10,
    fontWeight:    700,
    letterSpacing: 0.8,
    border:        '1px solid rgba(255,255,255,0.25)',
    borderRadius:  4,
    color:         'rgba(255,255,255,0.6)',
    background:    'transparent',
    cursor:        'pointer',
    userSelect:    'none',
    outline:       'none',
    transition:    'opacity 0.3s ease',
    // kill all browser/MUI default active/focus visuals
    WebkitTapHighlightColor: 'transparent',
  };

  return (
    <Box sx={{ px: 1.5, py: 0.75, userSelect: 'none' }}>
      <Box sx={{ display: 'flex', gap: 0.75 }}>

        {/* SAFE */}
        <button
          style={{ ...btnBase, opacity: safeOpacity }}
          onClick={startSafe}
          disabled={busy}
        >
          {busy && mode === 'safe' ? '…' : 'SAFE'}
        </button>

        {/* ATTACK */}
        <button
          style={{ ...btnBase, opacity: attackOpacity }}
          onClick={startAttack}
          disabled={busy}
        >
          {busy && mode === 'attack' ? '…' : 'ATTACK'}
        </button>

      </Box>
    </Box>
  );
}
