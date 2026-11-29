import React from 'react';
import { Chip, Tooltip } from '@mui/material';
import { getSeverityConfig } from '../../utils/severity';

const SeverityChip = ({ severity, size = 'small', showTooltip = false, attackType, confidence }) => {
  const config = getSeverityConfig(severity);

  const chip = (
    <Chip
      label={config.label.toUpperCase()}
      size={size}
      sx={{
        backgroundColor: config.color,
        color: 'white',
        fontWeight: 600,
        fontSize: size === 'small' ? 11 : 13,
        height: size === 'small' ? 20 : 24,
        '& .MuiChip-label': {
          px: 1,
        },
      }}
    />
  );

  if (showTooltip && attackType && confidence) {
    return (
      <Tooltip title={`${attackType} detected with ${(confidence * 100).toFixed(1)}% confidence`}>
        {chip}
      </Tooltip>
    );
  }

  return chip;
};

export default SeverityChip;
