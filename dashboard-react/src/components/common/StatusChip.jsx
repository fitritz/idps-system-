import React from 'react';
import { Chip } from '@mui/material';

const STATUS_CONFIG = {
  open: { label: 'Open', color: '#EF4444' },
  acknowledged: { label: 'Acknowledged', color: '#F59E0B' },
  resolved: { label: 'Resolved', color: '#10B981' },
  closed: { label: 'Closed', color: '#6B7280' },
};

const StatusChip = ({ status, size = 'small' }) => {
  const config = STATUS_CONFIG[status] || STATUS_CONFIG.open;

  return (
    <Chip
      label={config.label}
      size={size}
      variant="outlined"
      sx={{
        borderColor: config.color,
        color: config.color,
        fontWeight: 500,
        fontSize: size === 'small' ? 11 : 13,
        height: size === 'small' ? 20 : 24,
      }}
    />
  );
};

export default StatusChip;
