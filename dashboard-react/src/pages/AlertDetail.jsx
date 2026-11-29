import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Box, Paper, Typography, Chip, Button, Grid, Card, CardContent,
  Alert, CircularProgress
} from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import api from '../services/api';
import ShapChart from '../components/ShapChart';

const severityColors = {
  critical: 'error',
  high: 'warning',
  medium: 'info',
  low: 'success',
};

function AlertDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [alert, setAlert] = useState(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [message, setMessage] = useState(null);

  useEffect(() => {
    loadAlert();
  }, [id]);

  const loadAlert = async () => {
    try {
      const response = await api.get(`/alerts/${id}`);
      setAlert(response.data);
    } catch (error) {
      console.error('Failed to load alert:', error);
      setMessage({ type: 'error', text: 'Failed to load alert' });
    } finally {
      setLoading(false);
    }
  };

  const handleAction = async (action, target) => {
    setActionLoading(true);
    try {
      if (action === 'block') {
        await api.post('/actions/block-ip', {
          ip: target,
          reason: `Blocking IP from alert ${id}`
        });
        setMessage({ type: 'info', text: `Block action for ${target} was simulated. No firewall rule was changed.` });
      } else if (action === 'isolate') {
        await api.post('/actions/isolate-host', {
          host: target,
          reason: `Isolating host from alert ${id}`
        });
        setMessage({ type: 'info', text: `Isolation action for ${target} was simulated. No host or network setting was changed.` });
      } else if (action === 'acknowledge') {
        await api.patch(`/alerts/${id}`, { status: 'acknowledged' });
        setMessage({ type: 'success', text: 'Alert acknowledged' });
        loadAlert();
      } else if (action === 'escalate') {
        await api.patch(`/alerts/${id}`, { status: 'escalated' });
        setMessage({ type: 'warning', text: 'Alert escalated to security team' });
        loadAlert();
      } else if (action === 'resolve') {
        await api.patch(`/alerts/${id}`, { status: 'resolved' });
        setMessage({ type: 'success', text: 'Alert marked as resolved' });
        loadAlert();
      }
    } catch (error) {
      setMessage({ 
        type: 'error', 
        text: error.response?.data?.detail || 'Action failed' 
      });
    } finally {
      setActionLoading(false);
    }
  };

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
        <CircularProgress />
      </Box>
    );
  }

  if (!alert) {
    return <Alert severity="error">Alert not found</Alert>;
  }

  return (
    <Box sx={{ p: 3 }}>
      <Button
        startIcon={<ArrowBackIcon />}
        onClick={() => navigate('/alerts')}
        sx={{ mb: 2 }}
      >
        Back to Alerts
      </Button>

      {message && (
        <Alert severity={message.type} sx={{ mb: 2 }} onClose={() => setMessage(null)}>
          {message.text}
        </Alert>
      )}

      {alert.synthetic_ips && (
        <Alert severity="info" sx={{ mb: 2 }}>
          This alert came from offline UNSW-NB15 replay. The displayed IPs are reserved demo placeholders, not captured hosts.
        </Alert>
      )}

      <Paper sx={{ p: 3, mb: 3 }}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 2 }}>
          <Typography variant="h5">Alert Details</Typography>
          <Chip 
            label={alert.severity} 
            color={severityColors[alert.severity]} 
          />
        </Box>

        <Grid container spacing={2}>
          <Grid item xs={12} md={6}>
            <Card>
              <CardContent>
                <Typography variant="subtitle2" color="text.secondary">
                  Attack Type
                </Typography>
                <Typography variant="h6">{alert.attack_type}</Typography>
              </CardContent>
            </Card>
          </Grid>

          <Grid item xs={12} md={6}>
            <Card>
              <CardContent>
                <Typography variant="subtitle2" color="text.secondary">ML ensemble vote (XGBoost + RF + LightGBM)</Typography>
                <Typography variant="h6">{alert.ml_prediction || 'N/A'}</Typography>
                <Typography variant="body2" color="text.secondary">
                  {alert.ml_confidence == null ? 'Legacy alert' : `${(alert.ml_confidence * 100).toFixed(1)}% confidence`}
                </Typography>
                {alert.ml_member_votes && Object.entries(alert.ml_member_votes).map(([name, vote]) => (
                  <Typography key={name} variant="caption" display="block" color="text.secondary">
                    {name}: {vote.prediction} ({(vote.confidence * 100).toFixed(1)}%)
                  </Typography>
                ))}
              </CardContent>
            </Card>
          </Grid>

          <Grid item xs={12} md={6}>
            <Card>
              <CardContent>
                <Typography variant="subtitle2" color="text.secondary">DL vote (per-flow MLP demo)</Typography>
                <Typography variant="h6">{alert.dl_prediction || 'N/A'}</Typography>
                <Typography variant="body2" color="text.secondary">
                  {alert.dl_confidence == null ? 'Legacy alert' : `${(alert.dl_confidence * 100).toFixed(1)}% confidence`}
                  {alert.model_agreement === true ? ' · agrees with ML' : alert.model_agreement === false ? ' · differs from ML' : ''}
                </Typography>
              </CardContent>
            </Card>
          </Grid>

          <Grid item xs={12}>
            <Typography variant="body2" color="text.secondary">
              Combined verdict source: {alert.verdict_source || 'legacy alert'}.
              {alert.verdict_strategy ? ` ${alert.verdict_strategy}` : ''}
            </Typography>
          </Grid>

          <Grid item xs={12}>
            <Alert severity={alert.response?.action_type === 'block_ip' ? 'warning' : 'info'}>
              SOAR simulation: {alert.response?.action_type || 'no recorded policy'} — {alert.response?.reason || 'No policy response is stored for this alert.'} No firewall rule was applied.
            </Alert>
          </Grid>

          <Grid item xs={12} md={6}>
            <Card>
              <CardContent>
                <Typography variant="subtitle2" color="text.secondary">
                  Confidence
                </Typography>
                <Typography variant="h6">
                  {(alert.confidence * 100).toFixed(1)}%
                </Typography>
              </CardContent>
            </Card>
          </Grid>

          <Grid item xs={12} md={6}>
            <Card>
              <CardContent>
                <Typography variant="subtitle2" color="text.secondary">
                  Source IP
                </Typography>
                <Typography variant="h6">{alert.src_ip}</Typography>
              </CardContent>
            </Card>
          </Grid>

          <Grid item xs={12} md={6}>
            <Card>
              <CardContent>
                <Typography variant="subtitle2" color="text.secondary">
                  Destination IP
                </Typography>
                <Typography variant="h6">{alert.dst_ip}</Typography>
              </CardContent>
            </Card>
          </Grid>

          <Grid item xs={12} md={6}>
            <Card>
              <CardContent>
                <Typography variant="subtitle2" color="text.secondary">
                  Model
                </Typography>
                <Typography variant="h6">{alert.model_name}</Typography>
              </CardContent>
            </Card>
          </Grid>

          <Grid item xs={12} md={6}>
            <Card>
              <CardContent>
                <Typography variant="subtitle2" color="text.secondary">
                  Status
                </Typography>
                <Chip label={alert.status} variant="outlined" />
              </CardContent>
            </Card>
          </Grid>
        </Grid>

        <Box sx={{ mt: 3, display: 'flex', gap: 2, flexWrap: 'wrap' }}>
          <Button
            variant="contained"
            color="primary"
            onClick={() => handleAction('acknowledge')}
            disabled={actionLoading || alert.status !== 'open'}
          >
            Acknowledge
          </Button>
          <Button
            variant="contained"
            color="warning"
            onClick={() => handleAction('escalate')}
            disabled={actionLoading || alert.status === 'resolved'}
          >
            Escalate
          </Button>
          <Button
            variant="contained"
            color="success"
            onClick={() => handleAction('resolve')}
            disabled={actionLoading || alert.status === 'resolved'}
          >
            Resolve
          </Button>
          <Button
            variant="contained"
            color="error"
            onClick={() => handleAction('block', alert.src_ip)}
            disabled={actionLoading}
          >
            Block Source IP
          </Button>
          <Button
            variant="outlined"
            color="error"
            onClick={() => handleAction('isolate', alert.src_ip)}
            disabled={actionLoading}
          >
            Isolate Host
          </Button>
        </Box>
      </Paper>

      {alert.shap_explanation && (
        <Paper sx={{ p: 3 }}>
          <Typography variant="h6" gutterBottom>
            SHAP Explanation (XGBoost ensemble member)
          </Typography>
          <ShapChart explanation={alert.shap_explanation} />
        </Paper>
      )}
      {!alert.shap_explanation && alert.attack_type !== 'Normal' && (
        <Alert severity="info" sx={{ mt: 2 }}>
          {alert.shap_scope_note || (alert.ml_prediction === 'Normal'
            ? 'This is a DL-only alert; the local profile has no DL SHAP attribution model.'
            : 'No SHAP attribution is available for this alert.')}
        </Alert>
      )}
    </Box>
  );
}

export default AlertDetail;
