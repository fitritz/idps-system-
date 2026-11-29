import { useState, useEffect } from 'react';
import {
  Box, Paper, Typography, Grid, Card, CardContent, Chip, Alert, CircularProgress,
  LinearProgress, Divider
} from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ErrorIcon from '@mui/icons-material/Error';
import { modelsAPI } from '../services/api';

const Metric = ({ label, value }) => (
  <Grid item xs={6} md={3}>
    <Typography variant="body2" color="text.secondary">{label}</Typography>
    <Typography variant="body1">{value ?? 'N/A'}</Typography>
  </Grid>
);

const Score = ({ label, value }) => {
  const score = Number(value || 0);
  return (
    <Grid item xs={12} md={6}>
      <Typography variant="body2" color="text.secondary">{label}</Typography>
      <Box sx={{ display: 'flex', alignItems: 'center', mt: 0.5 }}>
        <LinearProgress variant="determinate" value={score * 100} sx={{ flexGrow: 1, mr: 1, height: 8, borderRadius: 4 }} />
        <Typography variant="body2">{(score * 100).toFixed(1)}%</Typography>
      </Box>
    </Grid>
  );
};

const ModelsPage = () => {
  const [modelStatus, setModelStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    modelsAPI.getStatus()
      .then(setModelStatus)
      .catch((err) => {
        setError('Failed to load model status');
        console.error(err);
      })
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}><CircularProgress /></Box>;
  if (error) return <Box sx={{ p: 3 }}><Alert severity="error">{error}</Alert></Box>;

  const system = modelStatus?.system || {};
  const models = modelStatus?.models || [];

  return (
    <Box sx={{ p: 3 }}>
      <Typography variant="h4" gutterBottom>Model and Pipeline Status</Typography>

      <Paper sx={{ p: 3, mb: 3 }}>
        <Typography variant="h6" gutterBottom>Runtime</Typography>
        <Grid container spacing={2}>
          <Grid item xs={12} sm={4}>
            <Typography variant="body2" color="text.secondary">Status</Typography>
            <Chip icon={system.status === 'operational' ? <CheckCircleIcon /> : <ErrorIcon />}
              label={system.status || 'Unavailable'} color={system.status === 'operational' ? 'success' : 'error'} sx={{ mt: 1 }} />
          </Grid>
          <Grid item xs={12} sm={4}>
            <Typography variant="body2" color="text.secondary">Predictions this run</Typography>
            <Typography variant="h6">{Number(system.total_predictions || 0).toLocaleString()}</Typography>
          </Grid>
          <Grid item xs={12} sm={4}>
            <Typography variant="body2" color="text.secondary">Alerts stored</Typography>
            <Typography variant="h6">{Number(system.total_alerts || 0).toLocaleString()}</Typography>
          </Grid>
        </Grid>
      </Paper>

      <Grid container spacing={2}>
        {models.map((model) => (
          <Grid item xs={12} md={6} key={model.name}>
            <Card sx={{ height: '100%' }}>
              <CardContent>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
                  <Typography variant="h6">{model.name}</Typography>
                  <Chip icon={model.loaded ? <CheckCircleIcon /> : <ErrorIcon />}
                    label={model.loaded ? 'Loaded' : 'Not loaded'} color={model.loaded ? 'success' : 'error'} size="small" />
                </Box>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>{model.role}</Typography>
                <Divider sx={{ mb: 2 }} />
                <Grid container spacing={2}>
                  <Metric label="Features" value={model.feature_count} />
                  <Metric label="Training rows" value={Number(model.train_rows || 0).toLocaleString()} />
                  <Metric label="Holdout rows" value={Number(model.holdout_rows || 0).toLocaleString()} />
                  <Metric label="Trained at" value={model.trained_at ? new Date(model.trained_at).toLocaleString() : 'N/A'} />
                  <Score label="Holdout accuracy" value={model.holdout_accuracy} />
                  <Score label="Holdout macro F1" value={model.holdout_macro_f1} />
                  <Grid item xs={12}>
                    <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>Classes</Typography>
                    <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                      {(model.classes || []).map((name) => <Chip key={name} label={name} size="small" />)}
                    </Box>
                  </Grid>
                </Grid>
                <Typography variant="body2" sx={{ mt: 2 }}>Explainability: {model.explanation_method || 'Unavailable'}</Typography>
                {model.epochs_run && <Typography variant="body2" sx={{ mt: 1 }}>Training epochs: {model.epochs_run}</Typography>}
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>

      <Paper sx={{ p: 3, mt: 2 }}>
        <Typography variant="h6" gutterBottom>Explainability and SOAR</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
          Per-alert SHAP values explain the XGBoost member in raw-margin space. Random Forest and LightGBM votes contribute to the ML ensemble, while the neural model votes independently; SHAP is not presented as an attribution for the full ML ensemble or DL model.
        </Typography>
        <Typography variant="body2" color="text.secondary">
          SOAR mode: {modelStatus?.soar?.mode || 'simulation'} — {modelStatus?.soar?.execution || 'audit records only'}. High-confidence attack alerts create simulated block-IP entries; lower-confidence alerts are logged for review. No firewall rules are applied.
        </Typography>
      </Paper>
    </Box>
  );
};

export default ModelsPage;
