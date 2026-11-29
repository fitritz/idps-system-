import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Box, Grid, Card, CardContent, Typography, Paper, Table, TableBody,
  TableCell, TableContainer, TableHead, TableRow, IconButton, Tooltip,
  Button, ButtonGroup, LinearProgress, alpha, Skeleton
} from '@mui/material';
import {
  Security, Warning, TrendingUp, Speed, Refresh, ArrowUpward, ArrowDownward, FiberManualRecord
} from '@mui/icons-material';
import {
  LineChart, Line, AreaChart, Area, PieChart, Pie, Cell, BarChart, Bar,
  XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, Legend, ResponsiveContainer
} from 'recharts';
import api from '../services/api';
import SeverityChip from '../components/common/SeverityChip';
import StatusChip from '../components/common/StatusChip';
import { formatTimeAgo, formatDateTime, formatConfidence } from '../utils/formatters';
import { getSeverityConfig } from '../utils/severity';

const DashboardImproved = () => {
  const [stats, setStats] = useState({
    total_alerts: 0,
    critical_alerts: 0,
    high_alerts: 0,
    open_alerts: 0,
    resolved_today: 0,
  });
  const [alerts, setAlerts] = useState([]);
  const [alertTrend, setAlertTrend] = useState([]);
  const [severityDistribution, setSeverityDistribution] = useState([]);
  const [topAttackTypes, setTopAttackTypes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState(null);
  const [liveUpdates, setLiveUpdates] = useState(true);
  const [timeRange, setTimeRange] = useState('7d');
  const navigate = useNavigate();

  // Reset local display state immediately on mount so stale numbers never flash
  useEffect(() => {
    setStats({ total_alerts: 0, critical_alerts: 0, high_alerts: 0, open_alerts: 0, resolved_today: 0 });
    setAlerts([]);
    setAlertTrend([]);
    setSeverityDistribution([]);
    setTopAttackTypes([]);
  }, []);

  useEffect(() => {
    loadDashboardData();
    if (!liveUpdates) return undefined;
    const interval = setInterval(loadDashboardData, 5000);
    return () => clearInterval(interval);
  }, [timeRange, liveUpdates]);

  const loadDashboardData = async () => {
    try {
      // Fetch ALL alerts (not just 100) to get accurate counts
      const alertsResponse = await api.get('/alerts?per_page=1000');
      const allAlerts = alertsResponse.data.items || alertsResponse.data.alerts || [];
      
      setAlerts(allAlerts);
      
      // Calculate accurate stats
      const critical = allAlerts.filter(a => a.severity === 'critical').length;
      const high = allAlerts.filter(a => a.severity === 'high').length;
      const open = allAlerts.filter(a => a.status === 'open').length;
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const resolvedToday = allAlerts.filter(a => 
        a.status === 'resolved' && new Date(a.updated_at) >= today
      ).length;
      
      setStats({
        total_alerts: alertsResponse.data.total ?? allAlerts.length,
        critical_alerts: critical,
        high_alerts: high,
        open_alerts: open,
        resolved_today: resolvedToday,
      });

      // Calculate REAL severity distribution (not mock data)
      const severityCounts = {
        critical: critical,
        high: high,
        medium: allAlerts.filter(a => a.severity === 'medium').length,
        low: allAlerts.filter(a => a.severity === 'low').length,
      };

      setSeverityDistribution([
        { name: 'Critical', value: severityCounts.critical, color: '#EF4444' },
        { name: 'High', value: severityCounts.high, color: '#F59E0B' },
        { name: 'Medium', value: severityCounts.medium, color: '#3B82F6' },
        { name: 'Low', value: severityCounts.low, color: '#10B981' },
      ].filter(d => d.value > 0)); // Only show non-zero values

      // Calculate REAL trend from actual alert timestamps
      const days = timeRange === '24h' ? 1 : timeRange === '7d' ? 7 : 30;
      const trendData = [];
      for (let i = days - 1; i >= 0; i--) {
        const date = new Date();
        date.setDate(date.getDate() - i);
        date.setHours(0, 0, 0, 0);
        const nextDate = new Date(date);
        nextDate.setDate(nextDate.getDate() + 1);
        
        const count = allAlerts.filter(a => {
          const alertDate = new Date(a.created_at);
          return alertDate >= date && alertDate < nextDate;
        }).length;
        
        trendData.push({
          date: date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
          alerts: count,
          critical: allAlerts.filter(a => {
            const alertDate = new Date(a.created_at);
            return alertDate >= date && alertDate < nextDate && a.severity === 'critical';
          }).length,
        });
      }
      setAlertTrend(trendData);

      // Calculate top attack types
      const attackTypeCounts = {};
      allAlerts.forEach(a => {
        attackTypeCounts[a.attack_type] = (attackTypeCounts[a.attack_type] || 0) + 1;
      });
      const topAttacks = Object.entries(attackTypeCounts)
        .map(([type, count]) => ({ type, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 5);
      setTopAttackTypes(topAttacks);

      setLastUpdated(new Date());
    } catch (error) {
      console.error('Failed to load dashboard data:', error);
    } finally {
      setLoading(false);
    }
  };

  const StatCard = ({ title, value, trend, icon, color, onClick, subtitle }) => (
    <Card 
      sx={{ 
        height: '100%',
        cursor: onClick ? 'pointer' : 'default',
        transition: 'all 0.15s ease',
        border: '1px solid',
        borderColor: 'divider',
        '&:hover': onClick ? {
          transform: 'translateY(-2px)',
          boxShadow: 3,
          borderColor: color,
        } : {},
      }}
      onClick={onClick}
    >
      <CardContent>
        <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', mb: 2 }}>
          <Box>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 0.5, fontSize: 13 }}>
              {title}
            </Typography>
            <Typography variant="h3" fontWeight="bold" sx={{ color, mb: 0.5 }}>
              {loading ? <Skeleton width={60} /> : value}
            </Typography>
            {subtitle && (
              <Typography variant="caption" color="text.secondary">
                {subtitle}
              </Typography>
            )}
          </Box>
          <Box sx={{ 
            width: 48, 
            height: 48, 
            borderRadius: 2,
            background: alpha(color, 0.1),
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: color
          }}>
            {icon}
          </Box>
        </Box>
        {trend !== undefined && (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
            {trend > 0 ? (
              <ArrowUpward sx={{ fontSize: 16, color: '#EF4444' }} />
            ) : trend < 0 ? (
              <ArrowDownward sx={{ fontSize: 16, color: '#10B981' }} />
            ) : null}
            <Typography variant="caption" color="text.secondary">
              {trend > 0 ? '+' : ''}{trend}% vs yesterday
            </Typography>
          </Box>
        )}
      </CardContent>
    </Card>
  );

  const totalAlerts = severityDistribution.reduce((sum, d) => sum + d.value, 0);

  return (
    <Box>
      {/* Page Header */}
      <Box sx={{ mb: 4, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <Box>
          <Typography variant="h4" fontWeight="bold" gutterBottom>
            Security Overview
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Detection activity and alert review
            {lastUpdated && ` • Last updated ${formatTimeAgo(lastUpdated)}`}
          </Typography>
        </Box>
        <Box sx={{ display: 'flex', gap: 2 }}>
          <Tooltip title="Toggle five-second dashboard updates from the replay feed">
            <Button
              variant={liveUpdates ? 'contained' : 'outlined'}
              color={liveUpdates ? 'success' : 'inherit'}
              size="small"
              startIcon={<FiberManualRecord />}
              onClick={() => setLiveUpdates((enabled) => !enabled)}
              aria-pressed={liveUpdates}
            >
              {liveUpdates ? 'Live replay' : 'Updates paused'}
            </Button>
          </Tooltip>
          <Button
            variant="outlined"
            size="small"
            startIcon={<Refresh />}
            onClick={loadDashboardData}
            disabled={loading}
          >
            Refresh
          </Button>
        </Box>
      </Box>

      {/* KPI Cards */}
      <Grid container spacing={2} sx={{ mb: 3 }}>
        <Grid item xs={12} sm={6} md={3}>
          <StatCard 
            title="Total Alerts"
            value={stats.total_alerts}
            icon={<Security sx={{ fontSize: 28 }} />}
            color="#6366F1"
            onClick={() => navigate('/alerts')}
            subtitle="All time"
          />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <StatCard 
            title="Critical"
            value={stats.critical_alerts}
            icon={<Warning sx={{ fontSize: 28 }} />}
            color="#EF4444"
            onClick={() => navigate('/alerts?severity=critical')}
            subtitle="Requires immediate action"
          />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <StatCard 
            title="Open Alerts"
            value={stats.open_alerts}
            icon={<TrendingUp sx={{ fontSize: 28 }} />}
            color="#F59E0B"
            onClick={() => navigate('/alerts?status=open')}
            subtitle="Pending investigation"
          />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <StatCard 
            title="Resolved Today"
            value={stats.resolved_today}
            icon={<Speed sx={{ fontSize: 28 }} />}
            color="#10B981"
            subtitle="Actions taken"
          />
        </Grid>
      </Grid>

      {/* Charts Row */}
      <Grid container spacing={2} sx={{ mb: 3 }}>
        {/* Alert Trend */}
        <Grid item xs={12} md={8}>
          <Paper sx={{ p: 3 }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
              <Typography variant="h6" fontWeight="600">
                Alert Trend
              </Typography>
              <ButtonGroup size="small" variant="outlined">
                <Button 
                  onClick={() => setTimeRange('24h')}
                  variant={timeRange === '24h' ? 'contained' : 'outlined'}
                >
                  24h
                </Button>
                <Button 
                  onClick={() => setTimeRange('7d')}
                  variant={timeRange === '7d' ? 'contained' : 'outlined'}
                >
                  7d
                </Button>
                <Button 
                  onClick={() => setTimeRange('30d')}
                  variant={timeRange === '30d' ? 'contained' : 'outlined'}
                >
                  30d
                </Button>
              </ButtonGroup>
            </Box>
            {loading ? (
              <Skeleton variant="rectangular" height={250} />
            ) : (
              <ResponsiveContainer width="100%" height={250}>
                <AreaChart data={alertTrend}>
                  <defs>
                    <linearGradient id="colorAlerts" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#6366F1" stopOpacity={0.3}/>
                      <stop offset="95%" stopColor="#6366F1" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#374151" />
                  <XAxis dataKey="date" stroke="#9CA3AF" fontSize={12} />
                  <YAxis stroke="#9CA3AF" fontSize={12} />
                  <RechartsTooltip 
                    contentStyle={{ 
                      backgroundColor: '#1F2937', 
                      border: '1px solid #374151',
                      borderRadius: 8,
                    }}
                  />
                  <Area 
                    type="monotone" 
                    dataKey="alerts" 
                    stroke="#6366F1" 
                    strokeWidth={2}
                    fill="url(#colorAlerts)"
                    name="Total Alerts"
                  />
                  <Area 
                    type="monotone" 
                    dataKey="critical" 
                    stroke="#EF4444" 
                    strokeWidth={2}
                    fillOpacity={0}
                    name="Critical"
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </Paper>
        </Grid>

        {/* Severity Distribution - FIXED DONUT with center total */}
        <Grid item xs={12} md={4}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h6" fontWeight="600" sx={{ mb: 2 }}>
              Severity Distribution
            </Typography>
            {loading ? (
              <Skeleton variant="circular" width={200} height={200} sx={{ mx: 'auto' }} />
            ) : (
              <ResponsiveContainer width="100%" height={250}>
                <PieChart>
                  <Pie
                    data={severityDistribution}
                    cx="50%"
                    cy="50%"
                    innerRadius={60}
                    outerRadius={90}
                    paddingAngle={2}
                    dataKey="value"
                  >
                    {severityDistribution.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <RechartsTooltip 
                    content={({ active, payload }) => {
                      if (active && payload && payload.length) {
                        const data = payload[0];
                        return (
                          <Box sx={{ 
                            bgcolor: '#1F2937', 
                            p: 1.5, 
                            border: '1px solid #374151',
                            borderRadius: 1 
                          }}>
                            <Typography variant="body2" fontWeight="600">
                              {data.name}: {data.value}
                            </Typography>
                            <Typography variant="caption" color="text.secondary">
                              {((data.value / totalAlerts) * 100).toFixed(1)}% of total
                            </Typography>
                          </Box>
                        );
                      }
                      return null;
                    }}
                  />
                  <text 
                    x="50%" 
                    y="50%" 
                    textAnchor="middle" 
                    dominantBaseline="middle"
                    style={{ fontSize: 32, fontWeight: 'bold', fill: '#F3F4F6' }}
                  >
                    {totalAlerts}
                  </text>
                  <text 
                    x="50%" 
                    y="60%" 
                    textAnchor="middle" 
                    dominantBaseline="middle"
                    style={{ fontSize: 12, fill: '#9CA3AF' }}
                  >
                    Total Alerts
                  </text>
                </PieChart>
              </ResponsiveContainer>
            )}
          </Paper>
        </Grid>
      </Grid>

      {/* Bottom Row */}
      <Grid container spacing={2}>
        {/* Top Attack Types */}
        <Grid item xs={12} md={6}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h6" fontWeight="600" sx={{ mb: 2 }}>
              Top Attack Types
            </Typography>
            {loading ? (
              <Skeleton variant="rectangular" height={200} />
            ) : (
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={topAttackTypes} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="#374151" />
                  <XAxis type="number" stroke="#9CA3AF" fontSize={12} />
                  <YAxis dataKey="type" type="category" width={100} stroke="#9CA3AF" fontSize={11} />
                  <RechartsTooltip 
                    contentStyle={{ 
                      backgroundColor: '#1F2937', 
                      border: '1px solid #374151',
                      borderRadius: 8,
                    }}
                  />
                  <Bar dataKey="count" fill="#6366F1" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </Paper>
        </Grid>

        {/* Recent Critical Alerts - FIXED: Shows actual data */}
        <Grid item xs={12} md={6}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h6" fontWeight="600" sx={{ mb: 2 }}>
              Recent Critical Alerts
            </Typography>
            {loading ? (
              <Box>
                {[1, 2, 3].map(i => <Skeleton key={i} height={40} sx={{ mb: 1 }} />)}
              </Box>
            ) : (
              <TableContainer sx={{ maxHeight: 200 }}>
                <Table size="small">
                  <TableBody>
                    {alerts
                      .filter(a => a.severity === 'critical' || a.severity === 'high')
                      .slice(0, 5)
                      .map((alert) => (
                        <TableRow 
                          key={alert.id}
                          hover
                          sx={{ cursor: 'pointer' }}
                          onClick={() => navigate(`/alerts/${alert.id}`)}
                        >
                          <TableCell sx={{ py: 1 }}>
                            <SeverityChip severity={alert.severity} />
                          </TableCell>
                          <TableCell sx={{ py: 1 }}>
                            <Typography variant="body2" fontWeight="500">
                              {alert.attack_type}
                            </Typography>
                            <Typography variant="caption" color="text.secondary">
                              {alert.src_ip} → {alert.dst_ip}
                            </Typography>
                          </TableCell>
                          <TableCell sx={{ py: 1 }} align="right">
                            <Typography variant="caption" color="text.secondary">
                              {formatTimeAgo(alert.created_at)}
                            </Typography>
                          </TableCell>
                        </TableRow>
                      ))}
                    {alerts.filter(a => a.severity === 'critical' || a.severity === 'high').length === 0 && (
                      <TableRow>
                        <TableCell colSpan={3} align="center" sx={{ py: 3 }}>
                          <Typography variant="body2" color="text.secondary">
                            No critical or high severity alerts
                          </Typography>
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </Paper>
        </Grid>
      </Grid>
    </Box>
  );
};

export default DashboardImproved;
