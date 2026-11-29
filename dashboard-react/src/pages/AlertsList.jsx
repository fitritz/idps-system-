import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { DataGrid } from '@mui/x-data-grid';
import { 
  Box, Chip, TextField, MenuItem, Button, Typography, Paper,
  Card, CardContent, Grid, alpha, IconButton, Tooltip
} from '@mui/material';
import {
  Warning, Security, CheckCircle, Info, Refresh, FilterList
} from '@mui/icons-material';
import api from '../services/api';
import websocket from '../services/websocket';

const severityColors = {
  critical: 'error',
  high: 'warning',
  medium: 'info',
  low: 'success',
};

const severityIcons = {
  critical: <Warning />,
  high: <Warning />,
  medium: <Info />,
  low: <CheckCircle />,
};

function AlertsList() {
  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(10);
  const [total, setTotal] = useState(0);
  const [stats, setStats] = useState({
    total: 0,
    critical: 0,
    high: 0,
    open: 0
  });
  
  const [filters, setFilters] = useState({
    severity: '',
    status: '',
  });

  const navigate = useNavigate();

  const loadAlerts = async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams({
        page: page + 1,
        per_page: pageSize,
        ...(filters.severity && { severity: filters.severity }),
        ...(filters.status && { status: filters.status }),
      });
      
      const response = await api.get(`/alerts?${params}`);
      setAlerts(response.data.items);
      setTotal(response.data.total);
      
      // Calculate stats
      const criticalCount = response.data.items.filter(a => a.severity === 'critical').length;
      const highCount = response.data.items.filter(a => a.severity === 'high').length;
      const openCount = response.data.items.filter(a => a.status === 'open').length;
      
      setStats({
        total: response.data.total,
        critical: criticalCount,
        high: highCount,
        open: openCount
      });
    } catch (error) {
      console.error('Failed to load alerts:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAlerts();
  }, [page, pageSize, filters]);

  // Auto-poll every 5 seconds so new rows appear without manual refresh
  useEffect(() => {
    const interval = setInterval(() => {
      loadAlerts();
    }, 5000);
    return () => clearInterval(interval);
  }, [page, pageSize, filters]);

  useEffect(() => {
    websocket.connect();
    
    const handleNewAlert = (data) => {
      console.log('New alert:', data);
      loadAlerts();
    };
    
    websocket.on('new_alert', handleNewAlert);
    
    return () => {
      websocket.off('new_alert', handleNewAlert);
    };
  }, []);

  const columns = [
    {
      field: 'severity',
      headerName: 'Severity',
      width: 130,
      renderCell: (params) => (
        <Chip 
          icon={severityIcons[params.value]}
          label={params.value.toUpperCase()} 
          color={severityColors[params.value]} 
          size="small"
          sx={{ fontWeight: 'bold' }}
        />
      ),
    },
    { 
      field: 'attack_type', 
      headerName: 'Attack Type', 
      width: 180,
      renderCell: (params) => (
        <Typography variant="body2" fontWeight="600">
          {params.value}
        </Typography>
      )
    },
    { field: 'src_ip', headerName: 'Source IP', width: 140 },
    { field: 'dst_ip', headerName: 'Dest IP', width: 140 },
    { 
      field: 'confidence', 
      headerName: 'Confidence', 
      width: 130,
      renderCell: (params) => {
        const confidence = params.value * 100;
        const color = confidence > 80 ? 'error' : confidence > 60 ? 'warning' : 'success';
        return (
          <Chip 
            label={`${confidence.toFixed(1)}%`}
            color={color}
            size="small"
            variant="outlined"
          />
        );
      }
    },
    {
      field: 'status',
      headerName: 'Status',
      width: 140,
      renderCell: (params) => (
        <Chip 
          label={params.value} 
          size="small" 
          variant="outlined"
          color={params.value === 'open' ? 'error' : params.value === 'acknowledged' ? 'warning' : 'success'}
        />
      ),
    },
    {
      field: 'created_at',
      headerName: 'Time',
      width: 180,
      valueFormatter: (params) => new Date(params.value).toLocaleString(),
    },
  ];

  const StatCard = ({ title, value, icon, color, bgGradient }) => (
    <Card 
      sx={{ 
        height: '100%',
        background: bgGradient,
        position: 'relative',
        overflow: 'hidden',
        '&::before': {
          content: '""',
          position: 'absolute',
          top: -50,
          right: -50,
          width: 150,
          height: 150,
          borderRadius: '50%',
          background: `radial-gradient(circle, ${alpha(color, 0.3)} 0%, transparent 70%)`,
        }
      }}
    >
      <CardContent>
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <Box>
            <Typography variant="body2" color="text.secondary" gutterBottom>
              {title}
            </Typography>
            <Typography variant="h3" fontWeight="bold">
              {value}
            </Typography>
          </Box>
          <Box sx={{ 
            width: 60, 
            height: 60, 
            borderRadius: 2,
            background: alpha(color, 0.2),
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
            Security Alerts
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Real-time monitoring and threat detection
          </Typography>
        </Box>
        <Tooltip title="Refresh">
          <IconButton 
            onClick={loadAlerts}
            sx={{ 
              background: alpha('#667eea', 0.1),
              '&:hover': { background: alpha('#667eea', 0.2) }
            }}
          >
            <Refresh />
          </IconButton>
        </Tooltip>
      </Box>

      <Grid container spacing={3} sx={{ mb: 3 }}>
        <Grid item xs={12} sm={6} md={3}>
          <StatCard 
            title="Total Alerts"
            value={stats.total}
            icon={<Security sx={{ fontSize: 32 }} />}
            color="#667eea"
            bgGradient="linear-gradient(135deg, rgba(102, 126, 234, 0.1) 0%, rgba(118, 75, 162, 0.1) 100%)"
          />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <StatCard 
            title="Critical"
            value={stats.critical}
            icon={<Warning sx={{ fontSize: 32 }} />}
            color="#f44336"
            bgGradient="linear-gradient(135deg, rgba(244, 67, 54, 0.1) 0%, rgba(211, 47, 47, 0.1) 100%)"
          />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <StatCard 
            title="High Priority"
            value={stats.high}
            icon={<Warning sx={{ fontSize: 32 }} />}
            color="#ff9800"
            bgGradient="linear-gradient(135deg, rgba(255, 152, 0, 0.1) 0%, rgba(245, 124, 0, 0.1) 100%)"
          />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <StatCard 
            title="Open"
            value={stats.open}
            icon={<Info sx={{ fontSize: 32 }} />}
            color="#2196f3"
            bgGradient="linear-gradient(135deg, rgba(33, 150, 243, 0.1) 0%, rgba(25, 118, 210, 0.1) 100%)"
          />
        </Grid>
      </Grid>

      <Paper 
        sx={{ 
          p: 3, 
          mb: 2,
          background: alpha('#667eea', 0.05),
          borderRadius: 3
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 2 }}>
          <FilterList color="primary" />
          <Typography variant="h6" fontWeight="bold">
            Filters
          </Typography>
        </Box>
        <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
          <TextField
            select
            label="Severity"
            value={filters.severity}
            onChange={(e) => setFilters({ ...filters, severity: e.target.value })}
            sx={{ minWidth: 150 }}
            size="small"
          >
            <MenuItem value="">All Severities</MenuItem>
            <MenuItem value="critical">Critical</MenuItem>
            <MenuItem value="high">High</MenuItem>
            <MenuItem value="medium">Medium</MenuItem>
            <MenuItem value="low">Low</MenuItem>
          </TextField>

          <TextField
            select
            label="Status"
            value={filters.status}
            onChange={(e) => setFilters({ ...filters, status: e.target.value })}
            sx={{ minWidth: 150 }}
            size="small"
          >
            <MenuItem value="">All Statuses</MenuItem>
            <MenuItem value="open">Open</MenuItem>
            <MenuItem value="acknowledged">Acknowledged</MenuItem>
            <MenuItem value="resolved">Resolved</MenuItem>
          </TextField>

          <Button 
            variant="outlined" 
            onClick={() => setFilters({ severity: '', status: '' })}
            sx={{ borderRadius: 2 }}
          >
            Clear Filters
          </Button>
        </Box>
      </Paper>

      <Paper 
        sx={{ 
          height: 600,
          borderRadius: 3,
          overflow: 'hidden'
        }}
      >
        <DataGrid
          rows={alerts}
          columns={columns}
          paginationModel={{ page, pageSize }}
          onPaginationModelChange={(model) => {
            setPage(model.page);
            setPageSize(model.pageSize);
          }}
          rowCount={total}
          paginationMode="server"
          loading={loading}
          onRowClick={(params) => navigate(`/alerts/${params.id}`)}
          pageSizeOptions={[10, 25, 50]}
          sx={{
            border: 'none',
            '& .MuiDataGrid-cell:hover': {
              cursor: 'pointer',
            },
            '& .MuiDataGrid-row:hover': {
              background: alpha('#667eea', 0.05),
            }
          }}
        />
      </Paper>
    </Box>
  );
}

export default AlertsList;
