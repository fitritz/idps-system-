import React, { useState } from 'react';
import {
  Box,
  Card,
  CardContent,
  Typography,
  Grid,
  Select,
  MenuItem,
  FormControl,
  InputLabel,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  Chip,
  LinearProgress,
} from '@mui/material';
import BarChartIcon from '@mui/icons-material/BarChart';
import TrendingUpIcon from '@mui/icons-material/TrendingUp';
import SpeedIcon from '@mui/icons-material/Speed';
import SecurityIcon from '@mui/icons-material/Security';

const Metrics = () => {
  const [timeRange, setTimeRange] = useState('24h');

  const stats = {
    totalAlerts: 1247,
    blockedIPs: 89,
    avgDetectionTime: '0.34s',
    accuracy: 96.5,
    falsePositives: 12,
    threatsBlocked: 156,
  };

  const modelPerformance = [
    { model: 'XGBoost Binary', accuracy: 97.2, precision: 96.5, recall: 97.8, f1: 97.1 },
    { model: 'Random Forest', accuracy: 96.8, precision: 95.9, recall: 97.2, f1: 96.5 },
    { model: 'LightGBM', accuracy: 96.3, precision: 95.4, recall: 96.8, f1: 96.1 },
    { model: 'Transformer DL', accuracy: 98.1, precision: 97.8, recall: 98.3, f1: 98.0 },
    { model: 'VAE Anomaly', accuracy: 94.5, precision: 92.1, recall: 95.2, f1: 93.6 },
  ];

  const attackTypeDistribution = [
    { type: 'Port Scan', count: 345, percentage: 27.7 },
    { type: 'DDoS', count: 298, percentage: 23.9 },
    { type: 'Brute Force', count: 234, percentage: 18.8 },
    { type: 'SQL Injection', count: 187, percentage: 15.0 },
    { type: 'XSS', count: 123, percentage: 9.9 },
    { type: 'Other', count: 60, percentage: 4.8 },
  ];

  const systemPerformance = {
    cpu: 42,
    memory: 68,
    disk: 35,
    network: 56,
  };

  return (
    <Box sx={{ p: 3 }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
        <Box>
          <Typography variant="h4" gutterBottom>
            <BarChartIcon sx={{ mr: 1, verticalAlign: 'middle' }} />
            Metrics & Performance
          </Typography>
          <Typography variant="body2" color="text.secondary">
            System performance, detection accuracy, and threat statistics
          </Typography>
        </Box>
        <FormControl sx={{ minWidth: 150 }}>
          <InputLabel>Time Range</InputLabel>
          <Select
            value={timeRange}
            onChange={(e) => setTimeRange(e.target.value)}
            label="Time Range"
          >
            <MenuItem value="1h">Last Hour</MenuItem>
            <MenuItem value="24h">Last 24 Hours</MenuItem>
            <MenuItem value="7d">Last 7 Days</MenuItem>
            <MenuItem value="30d">Last 30 Days</MenuItem>
          </Select>
        </FormControl>
      </Box>

      <Grid container spacing={3}>
        {/* Overview Stats */}
        <Grid item xs={12} sm={6} md={2}>
          <Card>
            <CardContent>
              <Typography variant="subtitle2" color="text.secondary">
                Total Alerts
              </Typography>
              <Typography variant="h4">{stats.totalAlerts.toLocaleString()}</Typography>
              <Chip label="+12% vs yesterday" size="small" color="error" sx={{ mt: 1 }} />
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} sm={6} md={2}>
          <Card>
            <CardContent>
              <Typography variant="subtitle2" color="text.secondary">
                Blocked IPs
              </Typography>
              <Typography variant="h4">{stats.blockedIPs}</Typography>
              <Chip label="+5 new" size="small" color="warning" sx={{ mt: 1 }} />
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} sm={6} md={2}>
          <Card>
            <CardContent>
              <Typography variant="subtitle2" color="text.secondary">
                Avg Detection
              </Typography>
              <Typography variant="h4">{stats.avgDetectionTime}</Typography>
              <Chip label="Fast" size="small" color="success" sx={{ mt: 1 }} />
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} sm={6} md={2}>
          <Card>
            <CardContent>
              <Typography variant="subtitle2" color="text.secondary">
                Accuracy
              </Typography>
              <Typography variant="h4">{stats.accuracy}%</Typography>
              <Chip label="Excellent" size="small" color="success" sx={{ mt: 1 }} />
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} sm={6} md={2}>
          <Card>
            <CardContent>
              <Typography variant="subtitle2" color="text.secondary">
                False Positives
              </Typography>
              <Typography variant="h4">{stats.falsePositives}</Typography>
              <Chip label="0.96%" size="small" color="success" sx={{ mt: 1 }} />
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} sm={6} md={2}>
          <Card>
            <CardContent>
              <Typography variant="subtitle2" color="text.secondary">
                Threats Blocked
              </Typography>
              <Typography variant="h4">{stats.threatsBlocked}</Typography>
              <Chip label="12.5% of total" size="small" color="info" sx={{ mt: 1 }} />
            </CardContent>
          </Card>
        </Grid>

        {/* Model Performance */}
        <Grid item xs={12} md={7}>
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>
                <SecurityIcon sx={{ mr: 1, verticalAlign: 'middle' }} />
                ML Model Performance
              </Typography>
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Model</TableCell>
                      <TableCell align="right">Accuracy</TableCell>
                      <TableCell align="right">Precision</TableCell>
                      <TableCell align="right">Recall</TableCell>
                      <TableCell align="right">F1 Score</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {modelPerformance.map((model) => (
                      <TableRow key={model.model}>
                        <TableCell>{model.model}</TableCell>
                        <TableCell align="right">
                          <Chip
                            label={`${model.accuracy}%`}
                            size="small"
                            color={model.accuracy >= 97 ? 'success' : 'warning'}
                          />
                        </TableCell>
                        <TableCell align="right">{model.precision}%</TableCell>
                        <TableCell align="right">{model.recall}%</TableCell>
                        <TableCell align="right">{model.f1}%</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            </CardContent>
          </Card>
        </Grid>

        {/* Attack Type Distribution */}
        <Grid item xs={12} md={5}>
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>
                <TrendingUpIcon sx={{ mr: 1, verticalAlign: 'middle' }} />
                Attack Type Distribution
              </Typography>
              {attackTypeDistribution.map((attack) => (
                <Box key={attack.type} sx={{ mb: 2 }}>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.5 }}>
                    <Typography variant="body2">{attack.type}</Typography>
                    <Typography variant="body2" color="text.secondary">
                      {attack.count} ({attack.percentage}%)
                    </Typography>
                  </Box>
                  <LinearProgress
                    variant="determinate"
                    value={attack.percentage}
                    sx={{ height: 8, borderRadius: 1 }}
                  />
                </Box>
              ))}
            </CardContent>
          </Card>
        </Grid>

        {/* System Performance */}
        <Grid item xs={12}>
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>
                <SpeedIcon sx={{ mr: 1, verticalAlign: 'middle' }} />
                System Resource Usage
              </Typography>
              <Grid container spacing={3}>
                <Grid item xs={12} sm={6} md={3}>
                  <Typography variant="subtitle2" color="text.secondary" gutterBottom>
                    CPU Usage
                  </Typography>
                  <Box sx={{ display: 'flex', alignItems: 'center' }}>
                    <Box sx={{ flexGrow: 1, mr: 2 }}>
                      <LinearProgress
                        variant="determinate"
                        value={systemPerformance.cpu}
                        sx={{ height: 12, borderRadius: 1 }}
                        color={systemPerformance.cpu > 80 ? 'error' : 'primary'}
                      />
                    </Box>
                    <Typography variant="h6">{systemPerformance.cpu}%</Typography>
                  </Box>
                </Grid>

                <Grid item xs={12} sm={6} md={3}>
                  <Typography variant="subtitle2" color="text.secondary" gutterBottom>
                    Memory Usage
                  </Typography>
                  <Box sx={{ display: 'flex', alignItems: 'center' }}>
                    <Box sx={{ flexGrow: 1, mr: 2 }}>
                      <LinearProgress
                        variant="determinate"
                        value={systemPerformance.memory}
                        sx={{ height: 12, borderRadius: 1 }}
                        color={systemPerformance.memory > 80 ? 'error' : 'primary'}
                      />
                    </Box>
                    <Typography variant="h6">{systemPerformance.memory}%</Typography>
                  </Box>
                </Grid>

                <Grid item xs={12} sm={6} md={3}>
                  <Typography variant="subtitle2" color="text.secondary" gutterBottom>
                    Disk Usage
                  </Typography>
                  <Box sx={{ display: 'flex', alignItems: 'center' }}>
                    <Box sx={{ flexGrow: 1, mr: 2 }}>
                      <LinearProgress
                        variant="determinate"
                        value={systemPerformance.disk}
                        sx={{ height: 12, borderRadius: 1 }}
                        color="success"
                      />
                    </Box>
                    <Typography variant="h6">{systemPerformance.disk}%</Typography>
                  </Box>
                </Grid>

                <Grid item xs={12} sm={6} md={3}>
                  <Typography variant="subtitle2" color="text.secondary" gutterBottom>
                    Network I/O
                  </Typography>
                  <Box sx={{ display: 'flex', alignItems: 'center' }}>
                    <Box sx={{ flexGrow: 1, mr: 2 }}>
                      <LinearProgress
                        variant="determinate"
                        value={systemPerformance.network}
                        sx={{ height: 12, borderRadius: 1 }}
                        color="info"
                      />
                    </Box>
                    <Typography variant="h6">{systemPerformance.network}%</Typography>
                  </Box>
                </Grid>
              </Grid>
            </CardContent>
          </Card>
        </Grid>
      </Grid>
    </Box>
  );
};

export default Metrics;
