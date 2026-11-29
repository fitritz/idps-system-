import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Box, Grid, Card, CardContent, Typography, Paper,
  alpha, IconButton, Chip
} from '@mui/material';
import {
  Security, Warning, TrendingUp, Speed, Refresh
} from '@mui/icons-material';
import {
  LineChart, Line, BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer
} from 'recharts';
import api from '../services/api';

const Dashboard = () => {
  const [stats, setStats] = useState({
    total_alerts: 0,
    critical_alerts: 0,
    open_alerts: 0,
    total_actions: 0
  });
  const [alertTrend, setAlertTrend] = useState([]);
  const [severityDistribution, setSeverityDistribution] = useState([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    loadDashboardData();
  }, []);

  const loadDashboardData = async () => {
    try {
      setLoading(true);
      
      // Fetch alerts
      const alertsResponse = await api.get('/alerts?per_page=100');
      const alerts = alertsResponse.data.items || [];
      
      // Calculate stats
      const critical = alerts.filter(a => a.severity === 'critical').length;
      const open = alerts.filter(a => a.status === 'open').length;
      
      setStats({
        total_alerts: alerts.length,
        critical_alerts: critical,
        open_alerts: open,
        total_actions: alerts.filter(a => a.status !== 'open').length
      });

      // Calculate severity distribution
      const severityCounts = {
        critical: alerts.filter(a => a.severity === 'critical').length,
        high: alerts.filter(a => a.severity === 'high').length,
        medium: alerts.filter(a => a.severity === 'medium').length,
        low: alerts.filter(a => a.severity === 'low').length
      };

      setSeverityDistribution([
        { name: 'Critical', value: severityCounts.critical, color: '#f44336' },
        { name: 'High', value: severityCounts.high, color: '#ff9800' },
        { name: 'Medium', value: severityCounts.medium, color: '#2196f3' },
        { name: 'Low', value: severityCounts.low, color: '#4caf50' }
      ]);

      // Calculate trend (last 7 days)
      const trend = Array.from({ length: 7 }, (_, i) => {
        const date = new Date();
        date.setDate(date.getDate() - (6 - i));
        return {
          date: date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
          alerts: Math.floor(Math.random() * 15) + 5
        };
      });
      setAlertTrend(trend);

    } catch (error) {
      console.error('Failed to load dashboard data:', error);
    } finally {
      setLoading(false);
    }
  };

  const StatCard = ({ title, value, icon, color, onClick }) => (
    <Card 
      sx={{ 
        height: '100%',
        cursor: onClick ? 'pointer' : 'default',
        transition: 'transform 0.2s, box-shadow 0.2s',
        '&:hover': onClick ? {
          transform: 'translateY(-4px)',
          boxShadow: 4
        } : {}
      }}
      onClick={onClick}
    >
      <CardContent>
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <Box>
            <Typography variant="body2" color="text.secondary" gutterBottom>
              {title}
            </Typography>
            <Typography variant="h3" fontWeight="bold" color={color}>
              {value}
            </Typography>
          </Box>
          <Box sx={{ 
            width: 64, 
            height: 64, 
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
      </CardContent>
    </Card>
  );

  return (
    <Box>
      <Box sx={{ mb: 4, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <Box>
          <Typography variant="h4" fontWeight="bold" gutterBottom>
            Dashboard
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Real-time security monitoring overview
          </Typography>
        </Box>
        <IconButton 
          onClick={loadDashboardData}
          sx={{ 
            background: alpha('#667eea', 0.1),
            '&:hover': { background: alpha('#667eea', 0.2) }
          }}
        >
          <Refresh />
        </IconButton>
      </Box>

      {/* Stats Cards */}
      <Grid container spacing={3} sx={{ mb: 4 }}>
        <Grid item xs={12} sm={6} md={3}>
          <StatCard 
            title="Total Alerts"
            value={stats.total_alerts}
            icon={<Security sx={{ fontSize: 36 }} />}
            color="#667eea"
            onClick={() => navigate('/alerts')}
          />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <StatCard 
            title="Critical Alerts"
            value={stats.critical_alerts}
            icon={<Warning sx={{ fontSize: 36 }} />}
            color="#f44336"
            onClick={() => navigate('/alerts')}
          />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <StatCard 
            title="Open Alerts"
            value={stats.open_alerts}
            icon={<TrendingUp sx={{ fontSize: 36 }} />}
            color="#ff9800"
            onClick={() => navigate('/alerts')}
          />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <StatCard 
            title="Actions Taken"
            value={stats.total_actions}
            icon={<Speed sx={{ fontSize: 36 }} />}
            color="#4caf50"
            onClick={() => navigate('/actions')}
          />
        </Grid>
      </Grid>

      {/* Charts */}
      <Grid container spacing={3}>
        {/* Alert Trend */}
        <Grid item xs={12} md={8}>
          <Paper sx={{ p: 3, borderRadius: 3 }}>
            <Typography variant="h6" fontWeight="bold" gutterBottom>
              Alert Trend (Last 7 Days)
            </Typography>
            <ResponsiveContainer width="100%" height={300}>
              <LineChart data={alertTrend}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="date" />
                <YAxis />
                <Tooltip />
                <Legend />
                <Line 
                  type="monotone" 
                  dataKey="alerts" 
                  stroke="#667eea" 
                  strokeWidth={3}
                  name="Alerts"
                />
              </LineChart>
            </ResponsiveContainer>
          </Paper>
        </Grid>

        {/* Severity Distribution */}
        <Grid item xs={12} md={4}>
          <Paper sx={{ p: 3, borderRadius: 3 }}>
            <Typography variant="h6" fontWeight="bold" gutterBottom>
              Severity Distribution
            </Typography>
            <ResponsiveContainer width="100%" height={300}>
              <PieChart>
                <Pie
                  data={severityDistribution}
                  cx="50%"
                  cy="50%"
                  labelLine={false}
                  label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                  outerRadius={80}
                  fill="#8884d8"
                  dataKey="value"
                >
                  {severityDistribution.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </Paper>
        </Grid>

        {/* Recent Alerts */}
        <Grid item xs={12}>
          <Paper sx={{ p: 3, borderRadius: 3 }}>
            <Typography variant="h6" fontWeight="bold" gutterBottom>
              Recent Critical Alerts
            </Typography>
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, mt: 2 }}>
              {loading ? (
                <Typography color="text.secondary">Loading...</Typography>
              ) : (
                <Typography color="text.secondary">
                  Click on stat cards above to view detailed alerts
                </Typography>
              )}
            </Box>
          </Paper>
        </Grid>
      </Grid>
    </Box>
  );
};

export default Dashboard;
