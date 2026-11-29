import React, { useState } from 'react';
import {
  Box,
  Card,
  CardContent,
  Typography,
  TextField,
  Button,
  Switch,
  FormControlLabel,
  Grid,
  Divider,
  Alert,
  Select,
  MenuItem,
  FormControl,
  InputLabel,
} from '@mui/material';
import SaveIcon from '@mui/icons-material/Save';
import NotificationsIcon from '@mui/icons-material/Notifications';
import SecurityIcon from '@mui/icons-material/Security';
import SettingsIcon from '@mui/icons-material/Settings';

const Settings = () => {
  const [settings, setSettings] = useState({
    // Alert Settings
    alertThreshold: 'medium',
    autoBlock: true,
    notifyEmail: true,
    notifySlack: false,
    emailAddress: 'admin@example.com',
    slackWebhook: '',
    
    // Detection Settings
    mlEnabled: true,
    dlEnabled: true,
    anomalyDetection: true,
    minConfidence: 0.75,
    
    // System Settings
    logLevel: 'info',
    retentionDays: 30,
    maxAlertsPerDay: 1000,
    
    // SOAR Settings
    autoResponse: false,
    approvalRequired: true,
    rollbackEnabled: true,
  });

  const [saved, setSaved] = useState(false);

  const handleChange = (field, value) => {
    setSettings(prev => ({ ...prev, [field]: value }));
    setSaved(false);
  };

  const handleSave = () => {
    // In real app, send to backend API
    console.log('Saving settings:', settings);
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  };

  return (
    <Box sx={{ p: 3 }}>
      <Typography variant="h4" gutterBottom>
        <SettingsIcon sx={{ mr: 1, verticalAlign: 'middle' }} />
        System Settings
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        Configure detection thresholds, notifications, and automation rules
      </Typography>

      {saved && (
        <Alert severity="success" sx={{ mb: 3 }}>
          Settings saved successfully!
        </Alert>
      )}

      <Grid container spacing={3}>
        {/* Alert Settings */}
        <Grid item xs={12} md={6}>
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>
                <NotificationsIcon sx={{ mr: 1, verticalAlign: 'middle' }} />
                Alert Settings
              </Typography>
              <Divider sx={{ mb: 2 }} />

              <FormControl fullWidth sx={{ mb: 2 }}>
                <InputLabel>Alert Threshold</InputLabel>
                <Select
                  value={settings.alertThreshold}
                  onChange={(e) => handleChange('alertThreshold', e.target.value)}
                  label="Alert Threshold"
                >
                  <MenuItem value="low">Low (All alerts)</MenuItem>
                  <MenuItem value="medium">Medium (Medium & High)</MenuItem>
                  <MenuItem value="high">High (High only)</MenuItem>
                  <MenuItem value="critical">Critical (Critical only)</MenuItem>
                </Select>
              </FormControl>

              <FormControlLabel
                control={
                  <Switch
                    checked={settings.autoBlock}
                    onChange={(e) => handleChange('autoBlock', e.target.checked)}
                  />
                }
                label="Auto-block malicious IPs"
                sx={{ mb: 2 }}
              />

              <Typography variant="subtitle2" sx={{ mt: 2, mb: 1 }}>
                Notifications
              </Typography>
              
              <FormControlLabel
                control={
                  <Switch
                    checked={settings.notifyEmail}
                    onChange={(e) => handleChange('notifyEmail', e.target.checked)}
                  />
                }
                label="Email notifications"
              />

              {settings.notifyEmail && (
                <TextField
                  fullWidth
                  label="Email Address"
                  value={settings.emailAddress}
                  onChange={(e) => handleChange('emailAddress', e.target.value)}
                  sx={{ mt: 1, mb: 2 }}
                />
              )}

              <FormControlLabel
                control={
                  <Switch
                    checked={settings.notifySlack}
                    onChange={(e) => handleChange('notifySlack', e.target.checked)}
                  />
                }
                label="Slack notifications"
              />

              {settings.notifySlack && (
                <TextField
                  fullWidth
                  label="Slack Webhook URL"
                  value={settings.slackWebhook}
                  onChange={(e) => handleChange('slackWebhook', e.target.value)}
                  placeholder="https://hooks.slack.com/services/..."
                  sx={{ mt: 1 }}
                />
              )}
            </CardContent>
          </Card>
        </Grid>

        {/* Detection Settings */}
        <Grid item xs={12} md={6}>
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>
                <SecurityIcon sx={{ mr: 1, verticalAlign: 'middle' }} />
                Detection Settings
              </Typography>
              <Divider sx={{ mb: 2 }} />

              <FormControlLabel
                control={
                  <Switch
                    checked={settings.mlEnabled}
                    onChange={(e) => handleChange('mlEnabled', e.target.checked)}
                  />
                }
                label="Enable ML Models (XGBoost, Random Forest)"
                sx={{ mb: 1 }}
              />

              <FormControlLabel
                control={
                  <Switch
                    checked={settings.dlEnabled}
                    onChange={(e) => handleChange('dlEnabled', e.target.checked)}
                  />
                }
                label="Enable Deep Learning (Transformer, VAE)"
                sx={{ mb: 1 }}
              />

              <FormControlLabel
                control={
                  <Switch
                    checked={settings.anomalyDetection}
                    onChange={(e) => handleChange('anomalyDetection', e.target.checked)}
                  />
                }
                label="Enable Anomaly Detection"
                sx={{ mb: 2 }}
              />

              <TextField
                fullWidth
                type="number"
                label="Minimum Confidence Threshold"
                value={settings.minConfidence}
                onChange={(e) => handleChange('minConfidence', parseFloat(e.target.value))}
                inputProps={{ min: 0, max: 1, step: 0.05 }}
                helperText="Minimum confidence score (0.0 - 1.0)"
                sx={{ mb: 2 }}
              />

              <Divider sx={{ my: 2 }} />

              <Typography variant="subtitle2" sx={{ mb: 1 }}>
                System Configuration
              </Typography>

              <FormControl fullWidth sx={{ mb: 2 }}>
                <InputLabel>Log Level</InputLabel>
                <Select
                  value={settings.logLevel}
                  onChange={(e) => handleChange('logLevel', e.target.value)}
                  label="Log Level"
                >
                  <MenuItem value="debug">Debug</MenuItem>
                  <MenuItem value="info">Info</MenuItem>
                  <MenuItem value="warning">Warning</MenuItem>
                  <MenuItem value="error">Error</MenuItem>
                </Select>
              </FormControl>

              <TextField
                fullWidth
                type="number"
                label="Alert Retention (Days)"
                value={settings.retentionDays}
                onChange={(e) => handleChange('retentionDays', parseInt(e.target.value))}
                inputProps={{ min: 1, max: 365 }}
                helperText="How long to keep alerts in database"
                sx={{ mb: 2 }}
              />

              <TextField
                fullWidth
                type="number"
                label="Max Alerts Per Day"
                value={settings.maxAlertsPerDay}
                onChange={(e) => handleChange('maxAlertsPerDay', parseInt(e.target.value))}
                inputProps={{ min: 100, max: 10000 }}
                helperText="Rate limit for alert generation"
              />
            </CardContent>
          </Card>
        </Grid>

        {/* SOAR Settings */}
        <Grid item xs={12}>
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>
                SOAR Automation Settings
              </Typography>
              <Divider sx={{ mb: 2 }} />

              <Grid container spacing={3}>
                <Grid item xs={12} md={4}>
                  <FormControlLabel
                    control={
                      <Switch
                        checked={settings.autoResponse}
                        onChange={(e) => handleChange('autoResponse', e.target.checked)}
                      />
                    }
                    label="Enable Automated Response"
                  />
                  <Typography variant="caption" color="text.secondary" display="block">
                    Automatically execute actions based on severity
                  </Typography>
                </Grid>

                <Grid item xs={12} md={4}>
                  <FormControlLabel
                    control={
                      <Switch
                        checked={settings.approvalRequired}
                        onChange={(e) => handleChange('approvalRequired', e.target.checked)}
                        disabled={!settings.autoResponse}
                      />
                    }
                    label="Require Manual Approval"
                  />
                  <Typography variant="caption" color="text.secondary" display="block">
                    High/Critical actions need human approval
                  </Typography>
                </Grid>

                <Grid item xs={12} md={4}>
                  <FormControlLabel
                    control={
                      <Switch
                        checked={settings.rollbackEnabled}
                        onChange={(e) => handleChange('rollbackEnabled', e.target.checked)}
                      />
                    }
                    label="Enable Rollback"
                  />
                  <Typography variant="caption" color="text.secondary" display="block">
                    Allow undoing automated actions
                  </Typography>
                </Grid>
              </Grid>
            </CardContent>
          </Card>
        </Grid>

        {/* Save Button */}
        <Grid item xs={12}>
          <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
            <Button
              variant="contained"
              size="large"
              startIcon={<SaveIcon />}
              onClick={handleSave}
            >
              Save Settings
            </Button>
          </Box>
        </Grid>
      </Grid>
    </Box>
  );
};

export default Settings;
