import React from 'react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell
} from 'recharts';
import { Box, Typography } from '@mui/material';

function ShapChart({ explanation, shapExplanation }) {
  const data = explanation || shapExplanation;
  if (!data) {
    return <Typography>No SHAP explanation available</Typography>;
  }

  const topFeatures = (data.top_features || data.features || []).map((feature) => ({
    feature: feature.feature || feature.name,
    value: feature.value ?? feature.feature_value,
    shap_value: Number(feature.shap_value ?? 0),
    direction: feature.direction || (Number(feature.shap_value ?? 0) >= 0 ? 'attack' : 'normal'),
  }));

  if (topFeatures.length === 0) {
    return <Typography>No SHAP features are available for this prediction.</Typography>;
  }

  const isRawMargin = data.output_space === 'xgboost_raw_margin';
  const confidence = data.confidence;
  const CustomTooltip = ({ active, payload }) => {
    if (!active || !payload?.length) return null;
    const feature = payload[0].payload;
    return (
      <Box sx={{ bgcolor: 'background.paper', p: 1.5, border: '1px solid #ccc', borderRadius: 1 }}>
        <Typography variant="subtitle2" fontWeight="bold">{feature.feature}</Typography>
        <Typography variant="body2">Feature value: {String(feature.value ?? 'N/A')}</Typography>
        <Typography variant="body2">SHAP impact: {feature.shap_value > 0 ? '+' : ''}{feature.shap_value.toFixed(4)}</Typography>
        <Typography variant="body2">
          {feature.shap_value >= 0 ? 'Raises' : 'Lowers'} the {isRawMargin ? 'predicted class score' : 'attack score'}
        </Typography>
      </Box>
    );
  };

  return (
    <Box sx={{ width: '100%' }}>
      <Typography variant="body2" sx={{ mb: 2, color: 'text.secondary' }}>
        SHAP contributions for the predicted class ({isRawMargin ? 'XGBoost raw margin' : 'model output'}).
        {data.predicted_class ? ` Predicted class: ${data.predicted_class}.` : ''}
      </Typography>
      {Number.isFinite(data.base_value) && Number.isFinite(data.predicted_value) && (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1 }}>
          Base value {Number(data.base_value).toFixed(4)} · model output {Number(data.predicted_value).toFixed(4)}
        </Typography>
      )}
      {confidence !== undefined && (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1 }}>
          Model confidence: {(Number(confidence) * 100).toFixed(1)}%
        </Typography>
      )}
      <Box sx={{ width: '100%', height: Math.max(300, topFeatures.length * 42) }}>
        <ResponsiveContainer>
          <BarChart data={topFeatures} layout="vertical" margin={{ left: 12, right: 24 }}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis type="number" />
            <YAxis dataKey="feature" type="category" width={160} />
            <Tooltip content={<CustomTooltip />} />
            <Bar dataKey="shap_value" name="SHAP impact">
              {topFeatures.map((feature) => (
                <Cell
                  key={feature.feature}
                  fill={feature.shap_value >= 0 ? '#f44336' : '#2196f3'}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </Box>
      <Box sx={{ mt: 1 }}>
        {topFeatures.map((feature) => (
          <Typography key={`impact-${feature.feature}`} variant="caption" component="div" color="text.secondary">
            {feature.feature}: {feature.value ?? 'N/A'} · SHAP {feature.shap_value > 0 ? '+' : ''}{feature.shap_value.toFixed(4)}
          </Typography>
        ))}
      </Box>
    </Box>
  );
}

export default ShapChart;
