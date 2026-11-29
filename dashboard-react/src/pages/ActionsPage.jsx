import { useState, useEffect } from 'react';
import {
  Box, Paper, Typography, Button, TextField, Grid, Card, CardContent,
  Alert, CircularProgress, Chip,
  Dialog, DialogTitle, DialogContent, DialogActions
} from '@mui/material';
import {
  Timeline, TimelineItem, TimelineSeparator,
  TimelineConnector, TimelineContent, TimelineDot, TimelineOppositeContent
} from '@mui/lab';
import BlockIcon from '@mui/icons-material/Block';
import SecurityIcon from '@mui/icons-material/Security';
import { actionsAPI } from '../services/api';

const ActionsPage = () => {
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  
  // Dialog states
  const [blockIpDialog, setBlockIpDialog] = useState(false);
  const [isolateHostDialog, setIsolateHostDialog] = useState(false);
  
  // Form states
  const [blockIpForm, setBlockIpForm] = useState({ ip: '', reason: '' });
  const [isolateHostForm, setIsolateHostForm] = useState({ host: '', reason: '' });

  useEffect(() => {
    fetchHistory();
    const interval = setInterval(fetchHistory, 5000);
    return () => clearInterval(interval);
  }, []);

  const fetchHistory = async () => {
    try {
      const response = await actionsAPI.getHistory({ limit: 50 });
      setHistory(response.items || response || []);
    } catch (err) {
      setError('Failed to load action history');
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleBlockIp = async () => {
    if (!blockIpForm.ip || !blockIpForm.reason) {
      setError('Please fill in all fields');
      return;
    }

    try {
      await actionsAPI.blockIp(blockIpForm.ip, blockIpForm.reason);
      setSuccess(`Block action for ${blockIpForm.ip} was simulated. No firewall rule was changed.`);
      setBlockIpDialog(false);
      setBlockIpForm({ ip: '', reason: '' });
      fetchHistory();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to block IP');
    }
  };

  const handleIsolateHost = async () => {
    if (!isolateHostForm.host || !isolateHostForm.reason) {
      setError('Please fill in all fields');
      return;
    }

    try {
      await actionsAPI.isolateHost(isolateHostForm.host, isolateHostForm.reason);
      setSuccess(`Isolation action for ${isolateHostForm.host} was simulated. No host or network setting was changed.`);
      setIsolateHostDialog(false);
      setIsolateHostForm({ host: '', reason: '' });
      fetchHistory();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to isolate host');
    }
  };

  return (
    <Box sx={{ p: 3 }}>
      <Typography variant="h4" gutterBottom>Security Actions</Typography>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
          {error}
        </Alert>
      )}
      
      {success && (
        <Alert severity="success" sx={{ mb: 2 }} onClose={() => setSuccess(null)}>
          {success}
        </Alert>
      )}

      {/* Quick Actions */}
      <Grid container spacing={2} sx={{ mb: 4 }}>
        <Grid item xs={12} md={6}>
          <Card>
            <CardContent>
              <Box sx={{ display: 'flex', alignItems: 'center', mb: 2 }}>
                <BlockIcon color="error" sx={{ mr: 1 }} />
                <Typography variant="h6">Block IP Address</Typography>
              </Box>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                Record a simulated block request for review. No firewall rule is applied.
              </Typography>
              <Button
                variant="contained"
                color="error"
                fullWidth
                onClick={() => setBlockIpDialog(true)}
              >
                Block IP
              </Button>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} md={6}>
          <Card>
            <CardContent>
              <Box sx={{ display: 'flex', alignItems: 'center', mb: 2 }}>
                <SecurityIcon color="warning" sx={{ mr: 1 }} />
                <Typography variant="h6">Isolate Host</Typography>
              </Box>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                Record a simulated isolation request for review. No host setting is changed.
              </Typography>
              <Button
                variant="contained"
                color="warning"
                fullWidth
                onClick={() => setIsolateHostDialog(true)}
              >
                Isolate Host
              </Button>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {/* Action History Timeline */}
      <Paper sx={{ p: 3 }}>
        <Typography variant="h5" gutterBottom>Action History</Typography>
        
        {loading ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
            <CircularProgress />
          </Box>
        ) : history.length === 0 ? (
          <Alert severity="info">No actions recorded yet</Alert>
        ) : (
          <Timeline position="right">
            {history.map((action, index) => (
              <TimelineItem key={action.id || index}>
                <TimelineOppositeContent color="text.secondary">
                  {new Date(action.created_at || action.timestamp).toLocaleString()}
                </TimelineOppositeContent>
                <TimelineSeparator>
                  <TimelineDot color={action.action_type?.includes('block') ? 'error' : 'warning'} />
                  {index < history.length - 1 && <TimelineConnector />}
                </TimelineSeparator>
                <TimelineContent>
                  <Paper elevation={3} sx={{ p: 2 }}>
                    <Typography variant="h6" component="span">
                      {action.action_type || 'Unknown Action'}
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      Target: {action.target}
                    </Typography>
                    {action.metadata_json?.reason && (
                      <Typography variant="body2" sx={{ mt: 1 }}>
                        Reason: {action.metadata_json.reason}
                      </Typography>
                    )}
                    <Chip
                      label={`Status: ${action.status || 'unknown'}`}
                      size="small"
                      sx={{ mt: 1 }}
                    />
                    <Chip
                      label={action.created_by ? `By: ${action.created_by}` : 'System'}
                      size="small"
                      variant="outlined"
                      sx={{ mt: 1, ml: 1 }}
                    />
                  </Paper>
                </TimelineContent>
              </TimelineItem>
            ))}
          </Timeline>
        )}
      </Paper>

      {/* Block IP Dialog */}
      <Dialog open={blockIpDialog} onClose={() => setBlockIpDialog(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Block IP Address</DialogTitle>
        <DialogContent>
          <TextField
            label="IP Address"
            fullWidth
            margin="normal"
            value={blockIpForm.ip}
            onChange={(e) => setBlockIpForm({ ...blockIpForm, ip: e.target.value })}
            placeholder="e.g., 192.168.1.100"
          />
          <TextField
            label="Reason"
            fullWidth
            margin="normal"
            multiline
            rows={3}
            value={blockIpForm.reason}
            onChange={(e) => setBlockIpForm({ ...blockIpForm, reason: e.target.value })}
            placeholder="Describe why this IP should be blocked"
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setBlockIpDialog(false)}>Cancel</Button>
          <Button onClick={handleBlockIp} variant="contained" color="error">
            Block IP
          </Button>
        </DialogActions>
      </Dialog>

      {/* Isolate Host Dialog */}
      <Dialog open={isolateHostDialog} onClose={() => setIsolateHostDialog(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Isolate Host</DialogTitle>
        <DialogContent>
          <TextField
            label="Host IP"
            fullWidth
            margin="normal"
            helperText="Enter a valid IPv4 or IPv6 address. This action is logged as simulated only."
            value={isolateHostForm.host}
            onChange={(e) => setIsolateHostForm({ ...isolateHostForm, host: e.target.value })}
            placeholder="e.g., 192.168.1.50"
          />
          <TextField
            label="Reason"
            fullWidth
            margin="normal"
            multiline
            rows={3}
            value={isolateHostForm.reason}
            onChange={(e) => setIsolateHostForm({ ...isolateHostForm, reason: e.target.value })}
            placeholder="Describe why this host should be isolated"
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setIsolateHostDialog(false)}>Cancel</Button>
          <Button onClick={handleIsolateHost} variant="contained" color="warning">
            Isolate Host
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default ActionsPage;
